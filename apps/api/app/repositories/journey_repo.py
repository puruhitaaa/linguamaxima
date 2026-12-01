from datetime import UTC, datetime

from sqlalchemy import asc, case, delete, desc, exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models import (
    CEFRLevel,
    Flashcard,
    JourneyPhase,
    JourneyStatus,
    JourneyStep,
    JourneyVocabulary,
    Language,
    LanguagePair,
    LearningJourney,
    Story,
)
from app.schemas import (
    ClarificationAnswerItem,
    GeneratedJourneyCurriculum,
)

CEFR_ORDER = {
    CEFRLevel.A1: 1,
    CEFRLevel.A2: 2,
    CEFRLevel.B1: 3,
    CEFRLevel.B2: 4,
    CEFRLevel.C1: 5,
    CEFRLevel.C2: 6,
}


class JourneyRepository:
    async def create_journey_tree(
        self,
        session: AsyncSession,
        language_pair_id: int | None,
        cefr_level: CEFRLevel,
        purpose_input: str,
        clarifications: list[ClarificationAnswerItem],
        synthesized_prompt: str,
        curriculum: GeneratedJourneyCurriculum,
        ai_model: str,
        ai_provider: str,
    ) -> LearningJourney:
        now = datetime.now(UTC)
        journey = LearningJourney(
            language_pair_id=language_pair_id,
            cefr_level=cefr_level,
            title=curriculum.title,
            purpose_input=purpose_input,
            clarifications_json=[c.model_dump() for c in clarifications],
            synthesized_prompt=synthesized_prompt,
            sector_tag=curriculum.sector_tag,
            summary=curriculum.summary,
            status=JourneyStatus.NOT_STARTED,
            is_pinned=False,
            total_steps=0,
            completed_steps=0,
            ai_model=ai_model,
            ai_provider=ai_provider,
            last_accessed_at=now,
        )
        session.add(journey)
        await session.flush()

        step_counter = 0
        for p_idx, phase_data in enumerate(curriculum.phases, start=1):
            phase = JourneyPhase(
                journey_id=journey.id,
                phase_number=phase_data.phase_number or p_idx,
                title=phase_data.title,
                title_translated=phase_data.title_translated,
                description=phase_data.description,
                milestone_goal=phase_data.milestone_goal,
            )
            session.add(phase)
            await session.flush()

            for step_data in phase_data.steps:
                step_counter += 1
                checkpoint_payload = (
                    [q.model_dump() for q in step_data.checkpoint_questions]
                    if step_data.checkpoint_questions
                    else None
                )
                step = JourneyStep(
                    phase_id=phase.id,
                    journey_id=journey.id,
                    step_order=step_counter,
                    step_type=step_data.step_type,
                    title=step_data.title,
                    title_translated=step_data.title_translated,
                    description=step_data.description,
                    grammar_focus=step_data.grammar_focus,
                    story_topic_prompt=step_data.story_topic_prompt,
                    story_type=step_data.story_type or "dialogue",
                    checkpoint_questions_json=checkpoint_payload,
                    is_completed=False,
                )
                session.add(step)
                await session.flush()

                for vocab_data in step_data.vocabularies:
                    jv = JourneyVocabulary(
                        journey_id=journey.id,
                        step_id=step.id,
                        word=vocab_data.word,
                        translation=vocab_data.translation,
                        part_of_speech=vocab_data.part_of_speech,
                        gender=vocab_data.gender,
                        phonetic=vocab_data.phonetic,
                        example_sentence=vocab_data.example_sentence,
                        example_translation=vocab_data.example_translation,
                        is_mastered=False,
                    )
                    session.add(jv)

        journey.total_steps = step_counter
        await session.commit()
        return await self.get_journey_by_id(session, journey.id)

    async def get_journey_header(
        self, session: AsyncSession, journey_id: int
    ) -> LearningJourney | None:
        stmt = (
            select(LearningJourney)
            .where(LearningJourney.id == journey_id)
            .options(
                joinedload(LearningJourney.language_pair).joinedload(LanguagePair.origin_language),
                joinedload(LearningJourney.language_pair).joinedload(LanguagePair.target_language),
            )
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_journey_by_id(
        self, session: AsyncSession, journey_id: int
    ) -> LearningJourney | None:
        stmt = (
            select(LearningJourney)
            .where(LearningJourney.id == journey_id)
            .options(
                joinedload(LearningJourney.language_pair).joinedload(LanguagePair.origin_language),
                joinedload(LearningJourney.language_pair).joinedload(LanguagePair.target_language),
                selectinload(LearningJourney.phases)
                .selectinload(JourneyPhase.steps)
                .selectinload(JourneyStep.vocabularies),
            )
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_journey_metrics_map(
        self, session: AsyncSession, journey_ids: list[int]
    ) -> dict[int, dict]:
        if not journey_ids:
            return {}

        metrics: dict[int, dict] = {
            jid: {
                "total_steps": 0,
                "completed_steps": 0,
                "progress_percentage": 0,
                "total_vocab_count": 0,
                "mastered_vocab_count": 0,
                "next_step_id": None,
                "next_step_title": None,
            }
            for jid in journey_ids
        }

        step_rows = (
            await session.execute(
                select(
                    JourneyStep.journey_id,
                    JourneyStep.id,
                    JourneyStep.title,
                    JourneyStep.is_completed,
                )
                .join(JourneyPhase, JourneyPhase.id == JourneyStep.phase_id)
                .where(JourneyStep.journey_id.in_(journey_ids))
                .order_by(JourneyPhase.phase_number, JourneyStep.step_order, JourneyStep.id)
            )
        ).all()

        for jid, step_id, step_title, is_completed in step_rows:
            entry = metrics[jid]
            entry["total_steps"] += 1
            if is_completed:
                entry["completed_steps"] += 1
            elif entry["next_step_id"] is None:
                entry["next_step_id"] = step_id
                entry["next_step_title"] = step_title

        for entry in metrics.values():
            total = entry["total_steps"]
            if total > 0:
                entry["progress_percentage"] = int(
                    round((entry["completed_steps"] / total) * 100)
                )

        vocab_rows = (
            await session.execute(
                select(
                    JourneyVocabulary.journey_id,
                    func.count(JourneyVocabulary.id),
                    func.sum(case((JourneyVocabulary.is_mastered.is_(True), 1), else_=0)),
                )
                .where(JourneyVocabulary.journey_id.in_(journey_ids))
                .group_by(JourneyVocabulary.journey_id)
            )
        ).all()

        for jid, total_v, mastered_v in vocab_rows:
            entry = metrics[jid]
            entry["total_vocab_count"] = int(total_v or 0)
            entry["mastered_vocab_count"] = int(mastered_v or 0)

        return metrics

    async def list_journeys(
        self,
        session: AsyncSession,
        search: str | None = None,
        target_language_code: str | None = None,
        origin_language_code: str | None = None,
        cefr_level: CEFRLevel | None = None,
        status: JourneyStatus | None = None,
        is_pinned: bool | None = None,
        sort_by: str = "recent",
        page: int = 1,
        limit: int = 50,
    ) -> tuple[list[LearningJourney], int, dict[int, dict]]:
        stmt = select(LearningJourney).options(
            joinedload(LearningJourney.language_pair).joinedload(LanguagePair.origin_language),
            joinedload(LearningJourney.language_pair).joinedload(LanguagePair.target_language),
        )

        if search and search.strip():
            raw_term = (
                search.strip()
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            term = f"%{raw_term}%"
            vocab_match = exists().where(
                (JourneyVocabulary.journey_id == LearningJourney.id)
                & (
                    JourneyVocabulary.word.ilike(term, escape="\\")
                    | JourneyVocabulary.translation.ilike(term, escape="\\")
                )
            )
            stmt = stmt.where(
                or_(
                    LearningJourney.title.ilike(term, escape="\\"),
                    LearningJourney.purpose_input.ilike(term, escape="\\"),
                    LearningJourney.sector_tag.ilike(term, escape="\\"),
                    LearningJourney.summary.ilike(term, escape="\\"),
                    vocab_match,
                )
            )

        if cefr_level:
            stmt = stmt.where(LearningJourney.cefr_level == cefr_level)
        if status:
            stmt = stmt.where(LearningJourney.status == status)
        if is_pinned is not None:
            stmt = stmt.where(LearningJourney.is_pinned.is_(is_pinned))

        if origin_language_code:
            stmt = stmt.where(
                LearningJourney.language_pair.has(
                    LanguagePair.origin_language.has(Language.code == origin_language_code)
                )
            )
        if target_language_code:
            stmt = stmt.where(
                LearningJourney.language_pair.has(
                    LanguagePair.target_language.has(Language.code == target_language_code)
                )
            )

        offset = (page - 1) * limit
        if sort_by in {"progress_desc", "progress_asc", "level_asc", "level_desc"}:
            res = await session.execute(stmt)
            all_journeys = list(res.scalars().unique().all())
            if sort_by == "progress_desc":
                all_journeys.sort(
                    key=lambda j: (
                        (j.completed_steps / j.total_steps) if j.total_steps > 0 else 0.0,
                        j.last_accessed_at or j.created_at,
                    ),
                    reverse=True,
                )
            elif sort_by == "progress_asc":
                all_journeys.sort(
                    key=lambda j: (
                        (j.completed_steps / j.total_steps) if j.total_steps > 0 else 0.0,
                        -(j.id),
                    )
                )
            elif sort_by == "level_asc":
                all_journeys.sort(
                    key=lambda j: (CEFR_ORDER.get(j.cefr_level, 99), j.title.lower())
                )
            elif sort_by == "level_desc":
                all_journeys.sort(
                    key=lambda j: (-CEFR_ORDER.get(j.cefr_level, 0), j.title.lower())
                )
            total = len(all_journeys)
            journeys = all_journeys[offset : offset + limit]
        else:
            count_stmt = select(func.count()).select_from(stmt.subquery())
            total = (await session.execute(count_stmt)).scalar() or 0
            if sort_by == "newest":
                stmt = stmt.order_by(desc(LearningJourney.created_at), desc(LearningJourney.id))
            elif sort_by == "oldest":
                stmt = stmt.order_by(asc(LearningJourney.created_at), asc(LearningJourney.id))
            elif sort_by == "title_asc":
                stmt = stmt.order_by(asc(LearningJourney.title))
            else:
                stmt = stmt.order_by(
                    desc(LearningJourney.last_accessed_at), desc(LearningJourney.id)
                )
            res = await session.execute(stmt.offset(offset).limit(limit))
            journeys = list(res.scalars().unique().all())

        metrics_map = await self.get_journey_metrics_map(
            session, [j.id for j in journeys]
        )
        return journeys, total, metrics_map

    async def get_saved_flashcard_vocab_ids(
        self, session: AsyncSession, journey_id: int | None = None
    ) -> set[int]:
        stmt = select(Flashcard.journey_vocabulary_id).where(
            Flashcard.journey_vocabulary_id.isnot(None)
        )
        if journey_id is not None:
            stmt = stmt.join(
                JourneyVocabulary,
                Flashcard.journey_vocabulary_id == JourneyVocabulary.id,
            ).where(JourneyVocabulary.journey_id == journey_id)
        res = await session.execute(stmt)
        return {vid for vid in res.scalars().all() if vid is not None}

    async def mark_accessed(
        self, session: AsyncSession, journey: LearningJourney
    ) -> LearningJourney:
        journey.last_accessed_at = datetime.now(UTC)
        if journey.status == JourneyStatus.NOT_STARTED:
            journey.status = JourneyStatus.IN_PROGRESS
        await session.commit()
        await session.refresh(journey)
        return journey

    async def toggle_pin(
        self, session: AsyncSession, journey: LearningJourney
    ) -> bool:
        journey.is_pinned = not journey.is_pinned
        await session.commit()
        return journey.is_pinned

    async def delete_journey(
        self, session: AsyncSession, journey: LearningJourney
    ) -> None:
        story_ids = list(
            (
                await session.execute(
                    select(JourneyStep.story_id).where(
                        JourneyStep.journey_id == journey.id,
                        JourneyStep.story_id.isnot(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        # Explicitly decouple saved flashcards before deleting journey_vocabularies so snapshots survive across all DB engines
        vocab_ids_subq = select(JourneyVocabulary.id).where(
            JourneyVocabulary.journey_id == journey.id
        )
        await session.execute(
            update(Flashcard)
            .where(Flashcard.journey_vocabulary_id.in_(vocab_ids_subq))
            .values(journey_vocabulary_id=None)
        )
        await session.delete(journey)
        await session.flush()

        # Remove orphaned journey-only stories after journey deletion (flashcards already keep snapshots)
        clean_story_ids = [sid for sid in story_ids if sid is not None]
        if clean_story_ids:
            referenced = set(
                (
                    await session.execute(
                        select(JourneyStep.story_id).where(
                            JourneyStep.story_id.in_(clean_story_ids)
                        )
                    )
                )
                .scalars()
                .all()
            )
            orphan_ids = [sid for sid in clean_story_ids if sid not in referenced]
            if orphan_ids:
                await session.execute(
                    delete(Story).where(
                        Story.id.in_(orphan_ids),
                        Story.is_journey_story.is_(True),
                    )
                )

        await session.commit()

    async def save_step_vocabs_bulk(
        self,
        session: AsyncSession,
        journey: LearningJourney,
        step: JourneyStep,
    ) -> tuple[int, int, list[int]]:
        vocabs = list(step.vocabularies or [])
        if not vocabs:
            return 0, 0, []

        vocab_ids = [v.id for v in vocabs]
        existing_rows = (
            await session.execute(
                select(Flashcard.journey_vocabulary_id, Flashcard.id).where(
                    Flashcard.journey_vocabulary_id.in_(vocab_ids)
                )
            )
        ).all()
        existing_map = {jv_id: fc_id for jv_id, fc_id in existing_rows if jv_id is not None}

        pair = journey.language_pair
        origin_code = pair.origin_language.code if pair and pair.origin_language else None
        target_code = pair.target_language.code if pair and pair.target_language else None
        now = datetime.now(UTC)

        new_cards: list[Flashcard] = []
        for v in vocabs:
            if v.id in existing_map:
                continue
            new_cards.append(
                Flashcard(
                    vocabulary_id=None,
                    word_id=None,
                    journey_vocabulary_id=v.id,
                    snapshot_word=v.word,
                    snapshot_translation=v.translation,
                    snapshot_meta={
                        "part_of_speech": v.part_of_speech,
                        "gender": v.gender,
                        "phonetic": v.phonetic,
                        "example_sentence": v.example_sentence,
                        "example_translation": v.example_translation,
                        "pronunciation_url": v.pronunciation_url,
                    },
                    origin_language_code=origin_code,
                    target_language_code=target_code,
                    ease_factor=2.5,
                    interval_days=0,
                    repetitions=0,
                    next_review=now,
                )
            )

        if new_cards:
            session.add_all(new_cards)
            try:
                await session.commit()
            except IntegrityError:
                await session.rollback()
                # Re-query all matching flashcards if raced cleanly
                refetched = (
                    await session.execute(
                        select(Flashcard.journey_vocabulary_id, Flashcard.id).where(
                            Flashcard.journey_vocabulary_id.in_(vocab_ids)
                        )
                    )
                ).all()
                all_ids = [fc_id for _, fc_id in refetched]
                saved_cnt = max(0, len(all_ids) - len(existing_map))
                return saved_cnt, len(existing_map), all_ids

        all_rows = (
            await session.execute(
                select(Flashcard.journey_vocabulary_id, Flashcard.id).where(
                    Flashcard.journey_vocabulary_id.in_(vocab_ids)
                )
            )
        ).all()
        all_map = {jv_id: fc_id for jv_id, fc_id in all_rows if jv_id is not None}
        ordered_ids = [all_map[v.id] for v in vocabs if v.id in all_map]
        saved_count = len(new_cards)
        already_saved_count = len(vocab_ids) - saved_count
        return saved_count, already_saved_count, ordered_ids

    async def get_step(
        self, session: AsyncSession, journey_id: int, step_id: int
    ) -> JourneyStep | None:
        stmt = (
            select(JourneyStep)
            .where(JourneyStep.id == step_id, JourneyStep.journey_id == journey_id)
            .options(selectinload(JourneyStep.vocabularies))
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_phase_vocab_words(
        self, session: AsyncSession, phase_id: int
    ) -> list[str]:
        stmt = (
            select(JourneyVocabulary.word)
            .join(JourneyStep, JourneyVocabulary.step_id == JourneyStep.id)
            .where(JourneyStep.phase_id == phase_id)
            .order_by(JourneyVocabulary.id)
        )
        res = await session.execute(stmt)
        return [w for w in res.scalars().all() if w]

    async def get_vocab_by_id(
        self, session: AsyncSession, vocab_id: int
    ) -> JourneyVocabulary | None:
        stmt = select(JourneyVocabulary).where(JourneyVocabulary.id == vocab_id)
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def recalculate_journey_progress(
        self, session: AsyncSession, journey: LearningJourney
    ) -> LearningJourney:
        steps_stmt = select(JourneyStep).where(JourneyStep.journey_id == journey.id)
        steps = list((await session.execute(steps_stmt)).scalars().all())
        total = len(steps)
        completed = sum(1 for s in steps if s.is_completed)
        journey.total_steps = total
        journey.completed_steps = completed
        journey.last_accessed_at = datetime.now(UTC)
        if total > 0 and completed >= total:
            journey.status = JourneyStatus.COMPLETED
        elif completed > 0:
            journey.status = JourneyStatus.IN_PROGRESS
        await session.commit()
        return journey


journey_repo = JourneyRepository()
