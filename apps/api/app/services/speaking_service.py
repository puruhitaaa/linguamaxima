import hashlib
import logging
import re
import unicodedata
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models import (
    CEFRLevel,
    Flashcard,
    JourneyStep,
    JourneyVocabulary,
    LearningJourney,
    SpeakingAttempt,
    SpeakingPrompt,
    SpeakingSourceType,
    Word,
)
from app.repositories import flashcard_repo, language_repo, story_repo
from app.repositories.journey_repo import journey_repo
from app.repositories.speaking_repo import speaking_repo
from app.schemas import (
    SpeakingAttemptResponse,
    SpeakingErrorTagStat,
    SpeakingEvaluateRequest,
    SpeakingFlashcardBoostResponse,
    SpeakingHistoryItemResponse,
    SpeakingProgressDelta,
    SpeakingPromptPrepareRequest,
    SpeakingPromptResponse,
    SpeakingRubricScores,
    SpeakingScoreTrendPoint,
    SpeakingStatsResponse,
    SpeakingUpgradeDiff,
    SpeakingWordBank,
    VocabMissedItem,
    VocabUsedItem,
    WordBankItem,
)
from app.services import flashcard_service
from app.services.ai_service import ai_service

logger = logging.getLogger("linguamaxima.speaking")

CJK_LANG_CODES = {"ja", "zh"}


def _normalize_text(value: str) -> str:
    return unicodedata.normalize("NFKC", value).strip().lower()


def _form_matches_transcript(candidate: str, normalized_transcript: str, target_lang_code: str) -> bool:
    clean = _normalize_text(candidate)
    if not clean:
        return False

    if target_lang_code.lower() in CJK_LANG_CODES:
        return clean in normalized_transcript

    # Multi-word phrase or single token with Unicode-aware word boundaries
    escaped = re.escape(clean)
    pattern = rf"(?<!\w){escaped}(?!\w)"
    return bool(re.search(pattern, normalized_transcript, flags=re.UNICODE))


def match_word_bank_usage(
    transcript: str,
    word_bank: SpeakingWordBank,
    target_lang_code: str = "de",
) -> tuple[list[VocabUsedItem], list[VocabMissedItem]]:
    """Deterministically match spoken lemmas and morphological variants against a SpeakingWordBank."""
    normalized_transcript = _normalize_text(transcript)
    all_items: list[tuple[str, WordBankItem]] = [
        *[("verb", item) for item in word_bank.verbs],
        *[("noun", item) for item in word_bank.nouns],
        *[("adjective", item) for item in word_bank.adjectives],
        *[("connector", item) for item in word_bank.connectors],
    ]

    used: list[VocabUsedItem] = []
    missed: list[VocabMissedItem] = []
    seen_words: set[str] = set()

    for bucket_pos, item in all_items:
        base_key = _normalize_text(item.word)
        if not base_key or base_key in seen_words:
            continue
        seen_words.add(base_key)

        pos_label = item.part_of_speech or bucket_pos
        matched_form: str | None = None

        # Check exact morphological variants first so the displayed form reflects the inflection used
        for variant in item.variants:
            if _form_matches_transcript(variant, normalized_transcript, target_lang_code):
                matched_form = variant
                break

        if matched_form is None and _form_matches_transcript(item.word, normalized_transcript, target_lang_code):
            matched_form = item.word

        if matched_form is not None:
            used.append(
                VocabUsedItem(
                    word=item.word,
                    matched_form=matched_form,
                    part_of_speech=pos_label,
                    flashcard_id=item.flashcard_id,
                )
            )
        else:
            missed.append(
                VocabMissedItem(
                    word=item.word,
                    translation=item.translation,
                    part_of_speech=pos_label,
                )
            )

    return used, missed


class SpeakingService:
    def _build_source_key(self, req: SpeakingPromptPrepareRequest) -> str:
        if req.source_type == SpeakingSourceType.STORY and req.story_id:
            return f"story:{req.story_id}"
        if req.source_type == SpeakingSourceType.JOURNEY_STEP and req.journey_step_id:
            return f"journey_step:{req.journey_step_id}"
        if req.source_type == SpeakingSourceType.FLASHCARDS:
            ids_part = ",".join(str(i) for i in sorted(set(req.flashcard_ids))) or "due"
            return f"flashcards:{ids_part}"
        if req.source_type == SpeakingSourceType.WORDS:
            ids_part = ",".join(str(i) for i in sorted(set(req.word_ids)))
            return f"words:{ids_part}"
        raw_topic = (req.topic_hint or req.category_slug or "daily-conversation").strip().lower()
        digest = hashlib.sha256(f"{req.category_slug or ''}:{raw_topic}".encode()).hexdigest()[:16]
        return f"topic:{digest}"

    def _format_prompt_response(
        self,
        prompt: SpeakingPrompt,
        attempts_count: int = 0,
        best_score: int | None = None,
    ) -> SpeakingPromptResponse:
        word_bank = SpeakingWordBank.model_validate(prompt.word_bank_json or {})
        guiding_questions = [str(q) for q in (prompt.guiding_questions_json or [])]
        return SpeakingPromptResponse(
            id=prompt.id,
            language_pair=prompt.language_pair,
            cefr_level=prompt.cefr_level,
            source_type=prompt.source_type,
            story_id=prompt.story_id,
            journey_step_id=prompt.journey_step_id,
            category_slug=prompt.category_slug,
            title=prompt.title,
            title_translated=prompt.title_translated,
            scenario_prompt=prompt.scenario_prompt,
            scenario_prompt_translated=prompt.scenario_prompt_translated,
            guiding_questions=guiding_questions,
            word_bank=word_bank,
            target_duration_seconds=prompt.target_duration_seconds,
            ai_model=prompt.ai_model,
            ai_provider=prompt.ai_provider,
            attempts_count=attempts_count,
            best_score=best_score,
            created_at=prompt.created_at,
        )

    def _format_attempt_response(
        self,
        attempt: SpeakingAttempt,
        *,
        progress_delta: SpeakingProgressDelta | None = None,
        boostable_flashcard_ids: list[int] | None = None,
        journey_step_completed: bool = False,
    ) -> SpeakingAttemptResponse:
        feedback = attempt.feedback_json or {}
        rubric = SpeakingRubricScores.model_validate(attempt.rubric_scores_json or {})
        upgrade_diffs = [
            SpeakingUpgradeDiff.model_validate(d)
            for d in (feedback.get("upgrade_diffs") or [])
        ]
        vocab_used = [VocabUsedItem.model_validate(v) for v in (attempt.vocab_used_json or [])]
        vocab_missed = [VocabMissedItem.model_validate(v) for v in (attempt.vocab_missed_json or [])]

        return SpeakingAttemptResponse(
            id=attempt.id,
            prompt_id=attempt.prompt_id,
            prompt_title=attempt.prompt.title if attempt.prompt else None,
            cefr_level=attempt.cefr_level,
            language_pair=attempt.language_pair,
            transcript=attempt.transcript,
            duration_seconds=attempt.duration_seconds,
            word_count=attempt.word_count,
            words_per_minute=attempt.words_per_minute,
            pause_count=attempt.pause_count,
            overall_score=attempt.overall_score,
            rubric_scores=rubric,
            performed_cefr=attempt.performed_cefr,
            summary=str(feedback.get("summary") or ""),
            strengths=[str(s) for s in (feedback.get("strengths") or [])],
            upgrade_diffs=upgrade_diffs,
            error_tags=[str(t) for t in (attempt.error_tags_json or [])],
            next_focus_tip=str(feedback.get("next_focus_tip") or ""),
            pronunciation_note=feedback.get("pronunciation_note"),
            vocab_used=vocab_used,
            vocab_missed=vocab_missed,
            progress_delta=progress_delta or SpeakingProgressDelta(),
            boostable_flashcard_ids=boostable_flashcard_ids or [],
            flashcards_boosted=attempt.flashcards_boosted,
            journey_step_completed=journey_step_completed,
            stt_provider=attempt.stt_provider,
            ai_model=attempt.ai_model,
            ai_provider=attempt.ai_provider,
            created_at=attempt.created_at,
        )

    async def prepare_prompt(
        self, session: AsyncSession, req: SpeakingPromptPrepareRequest
    ) -> SpeakingPromptResponse:
        origin_code = req.origin_language_code
        target_code = req.target_language_code
        cefr_level = req.cefr_level
        topic_hint = req.topic_hint
        context_summary: str | None = None
        seed_words: list[dict] = []

        # Resolve source context before checking/creating language pair so story/journey pair wins
        if req.source_type == SpeakingSourceType.STORY and req.story_id:
            story = await story_repo.get_story_by_id(session, req.story_id)
            if not story:
                raise HTTPException(status_code=404, detail="Story not found")
            if story.language_pair:
                origin_code = story.language_pair.origin_language.code
                target_code = story.language_pair.target_language.code
            cefr_level = story.cefr_level
            topic_hint = topic_hint or f"Retell or discuss '{story.title}'"
            context_summary = (
                f"Story title: {story.title}. Summary: {story.summary or ''}. "
                f"Content excerpt: {(story.content or '')[:450]}"
            )
            for v in story.vocabulary or []:
                seed_words.append(
                    {
                        "word": v.word,
                        "translation": v.translation,
                        "part_of_speech": v.part_of_speech or "noun",
                        "gender": v.gender,
                        "example_sentence": v.example_sentence,
                        "example_translation": v.example_translation,
                    }
                )

        elif req.source_type == SpeakingSourceType.JOURNEY_STEP and req.journey_step_id:
            step = (
                await session.execute(
                    select(JourneyStep)
                    .where(JourneyStep.id == req.journey_step_id)
                    .options(selectinload(JourneyStep.vocabularies))
                )
            ).scalar_one_or_none()
            if not step:
                raise HTTPException(status_code=404, detail="Journey step not found")

            journey = (
                await session.execute(
                    select(LearningJourney)
                    .where(LearningJourney.id == step.journey_id)
                    .options(
                        joinedload(LearningJourney.language_pair),
                    )
                )
            ).scalar_one_or_none()
            if not journey:
                raise HTTPException(status_code=404, detail="Learning journey not found")

            if journey.language_pair:
                origin_code = journey.language_pair.origin_language.code
                target_code = journey.language_pair.target_language.code
            cefr_level = journey.cefr_level
            topic_hint = topic_hint or step.story_topic_prompt or step.title
            context_summary = (
                f"Journey goal: {journey.title}. Step: {step.title}. "
                f"Grammar focus: {step.grammar_focus or 'General'}. "
                f"Description: {step.description or ''}"
            )
            phase_vocabs = (
                await session.execute(
                    select(JourneyVocabulary)
                    .join(JourneyStep, JourneyVocabulary.step_id == JourneyStep.id)
                    .where(JourneyStep.phase_id == step.phase_id)
                    .order_by(JourneyVocabulary.id)
                )
            ).scalars().all()
            for v in phase_vocabs:
                seed_words.append(
                    {
                        "word": v.word,
                        "translation": v.translation,
                        "part_of_speech": v.part_of_speech or "noun",
                        "gender": v.gender,
                        "phonetic": v.phonetic,
                        "example_sentence": v.example_sentence,
                        "example_translation": v.example_translation,
                    }
                )

        elif req.source_type == SpeakingSourceType.FLASHCARDS:
            if req.flashcard_ids:
                cards = list(
                    (
                        await session.execute(
                            select(Flashcard).where(Flashcard.id.in_(req.flashcard_ids))
                        )
                    )
                    .scalars()
                    .unique()
                    .all()
                )
            else:
                cards = await flashcard_repo.get_due_flashcards(
                    session,
                    origin_language_code=origin_code,
                    target_language_code=target_code,
                    limit=8,
                )
                if not cards:
                    all_cards, _ = await flashcard_repo.get_all_flashcards(
                        session,
                        origin_language_code=origin_code,
                        target_language_code=target_code,
                        page=1,
                        limit=8,
                    )
                    cards = all_cards
            if not cards:
                raise HTTPException(
                    status_code=400,
                    detail="No flashcards available to practice speaking. Save some words first.",
                )
            for fc in cards[:10]:
                meta = fc.snapshot_meta or {}
                word_txt = (
                    fc.snapshot_word
                    or (fc.word.lemma if fc.word else None)
                    or (fc.vocabulary.word if fc.vocabulary else None)
                    or (fc.journey_vocabulary.word if fc.journey_vocabulary else None)
                )
                trans_txt = (
                    fc.snapshot_translation
                    or (fc.word.translation if fc.word else None)
                    or (fc.vocabulary.translation if fc.vocabulary else None)
                    or (fc.journey_vocabulary.translation if fc.journey_vocabulary else None)
                )
                if word_txt:
                    seed_words.append(
                        {
                            "word": word_txt,
                            "translation": trans_txt or word_txt,
                            "part_of_speech": meta.get("part_of_speech") or "noun",
                            "gender": meta.get("gender"),
                            "phonetic": meta.get("phonetic"),
                            "example_sentence": meta.get("example_sentence"),
                            "example_translation": meta.get("example_translation"),
                            "flashcard_id": fc.id,
                        }
                    )
            topic_hint = topic_hint or "Speak naturally weaving your saved flashcard vocabulary"

        elif req.source_type == SpeakingSourceType.WORDS:
            if not req.word_ids:
                raise HTTPException(status_code=400, detail="word_ids must not be empty when source_type is 'words'.")
            words = list(
                (await session.execute(select(Word).where(Word.id.in_(req.word_ids))))
                .scalars()
                .all()
            )
            if not words:
                raise HTTPException(status_code=404, detail="Selected dictionary words not found.")
            for w in words[:12]:
                seed_words.append(
                    {
                        "word": w.lemma,
                        "translation": w.translation,
                        "part_of_speech": w.part_of_speech or "noun",
                        "gender": w.gender,
                        "phonetic": w.phonetic,
                        "example_sentence": w.example_sentence,
                        "example_translation": w.example_translation,
                    }
                )
            topic_hint = topic_hint or f"Conversation using {', '.join(w.lemma for w in words[:4])}"

        pair = await language_repo.get_or_create_pair(session, origin_code, target_code)
        pair_id = pair.id if pair else None
        origin_name = pair.origin_language.name if pair and pair.origin_language else origin_code.upper()
        target_name = pair.target_language.name if pair and pair.target_language else target_code.upper()

        source_key = self._build_source_key(req)
        if not req.force_regenerate:
            cached = await speaking_repo.find_cached_prompt(
                session=session,
                language_pair_id=pair_id,
                source_type=req.source_type,
                source_key=source_key,
                cefr_level=cefr_level,
            )
            if cached is not None:
                cnt, best = await speaking_repo.get_prompt_attempt_summary(session, cached.id)
                return self._format_prompt_response(cached, attempts_count=cnt, best_score=best)

        bundle, ai_model, ai_provider = await ai_service.generate_speaking_prompt_bundle(
            cefr_level=cefr_level,
            target_lang=target_name,
            origin_lang=origin_name,
            topic_hint=topic_hint,
            category_slug=req.category_slug,
            context_summary=context_summary,
            seed_words=seed_words,
        )

        # Attach any known flashcard IDs from seed words onto matching WordBankItems
        flashcard_id_map = {
            _normalize_text(sw["word"]): sw["flashcard_id"]
            for sw in seed_words
            if sw.get("word") and sw.get("flashcard_id")
        }
        if flashcard_id_map:
            for bucket in (
                bundle.word_bank.verbs,
                bundle.word_bank.nouns,
                bundle.word_bank.adjectives,
                bundle.word_bank.connectors,
            ):
                for item in bucket:
                    norm = _normalize_text(item.word)
                    if norm in flashcard_id_map and item.flashcard_id is None:
                        item.flashcard_id = flashcard_id_map[norm]

        prompt = SpeakingPrompt(
            language_pair_id=pair_id,
            cefr_level=cefr_level,
            source_type=req.source_type,
            source_key=source_key,
            story_id=req.story_id,
            journey_step_id=req.journey_step_id,
            category_slug=req.category_slug,
            title=bundle.title,
            title_translated=bundle.title_translated,
            scenario_prompt=bundle.scenario_prompt,
            scenario_prompt_translated=bundle.scenario_prompt_translated,
            guiding_questions_json=bundle.guiding_questions,
            word_bank_json=bundle.word_bank.model_dump(),
            target_duration_seconds=bundle.target_duration_seconds or 60,
            ai_model=ai_model,
            ai_provider=ai_provider,
        )
        saved = await speaking_repo.create_prompt(session, prompt)
        return self._format_prompt_response(saved, attempts_count=0, best_score=None)

    async def get_prompt(self, session: AsyncSession, prompt_id: int) -> SpeakingPromptResponse:
        prompt = await speaking_repo.get_prompt_by_id(session, prompt_id)
        if not prompt:
            raise HTTPException(status_code=404, detail="Speaking prompt not found")
        cnt, best = await speaking_repo.get_prompt_attempt_summary(session, prompt.id)
        return self._format_prompt_response(prompt, attempts_count=cnt, best_score=best)

    async def get_prompt_vocab_hints(self, session: AsyncSession, prompt_id: int) -> list[str]:
        prompt = await speaking_repo.get_prompt_by_id(session, prompt_id)
        if not prompt:
            return []
        wb = SpeakingWordBank.model_validate(prompt.word_bank_json or {})
        items = [*wb.verbs, *wb.nouns, *wb.adjectives, *wb.connectors]
        return [i.word for i in items if i.word]

    async def _find_boostable_flashcard_ids(
        self,
        session: AsyncSession,
        target_lang_code: str,
        vocab_used: list[VocabUsedItem],
    ) -> list[int]:
        ids: list[int] = [v.flashcard_id for v in vocab_used if v.flashcard_id]
        used_norm = {_normalize_text(v.word) for v in vocab_used if v.word}
        if not used_norm:
            return list(dict.fromkeys(ids))

        stmt = select(Flashcard.id, Flashcard.snapshot_word).where(
            Flashcard.target_language_code == target_lang_code
        )
        rows = (await session.execute(stmt)).all()
        for fc_id, snap_word in rows:
            if snap_word and _normalize_text(snap_word) in used_norm:
                ids.append(fc_id)
        return list(dict.fromkeys(ids))

    def _compute_progress_delta(
        self,
        *,
        baseline: list[SpeakingAttempt],
        overall_score: int,
        wpm: float,
        vocab_rate: float,
        rubric: SpeakingRubricScores,
    ) -> SpeakingProgressDelta:
        if not baseline:
            return SpeakingProgressDelta(baseline_attempt_count=0)

        n = len(baseline)
        avg_score = sum(a.overall_score for a in baseline) / n
        avg_wpm = sum(a.words_per_minute for a in baseline) / n

        vocab_rates: list[float] = []
        pillar_sums = {
            "task_coherence": 0.0,
            "grammar_inflection": 0.0,
            "vocabulary_range": 0.0,
            "naturalness_clarity": 0.0,
        }
        for a in baseline:
            used_c = len(a.vocab_used_json or [])
            missed_c = len(a.vocab_missed_json or [])
            tot = used_c + missed_c
            vocab_rates.append((used_c / tot) if tot > 0 else 0.0)
            rs = a.rubric_scores_json or {}
            for key in pillar_sums:
                pillar_sums[key] += float(rs.get(key, 0) or 0)

        avg_vocab_rate = sum(vocab_rates) / n
        pillar_deltas = {
            "task_coherence": round(rubric.task_coherence - (pillar_sums["task_coherence"] / n), 1),
            "grammar_inflection": round(rubric.grammar_inflection - (pillar_sums["grammar_inflection"] / n), 1),
            "vocabulary_range": round(rubric.vocabulary_range - (pillar_sums["vocabulary_range"] / n), 1),
            "naturalness_clarity": round(rubric.naturalness_clarity - (pillar_sums["naturalness_clarity"] / n), 1),
        }

        return SpeakingProgressDelta(
            baseline_attempt_count=n,
            score_delta=round(overall_score - avg_score, 1),
            wpm_delta=round(wpm - avg_wpm, 1),
            vocab_rate_delta=round((vocab_rate - avg_vocab_rate) * 100.0, 1),
            pillar_deltas=pillar_deltas,
        )

    async def evaluate_attempt(
        self, session: AsyncSession, req: SpeakingEvaluateRequest
    ) -> SpeakingAttemptResponse:
        prompt = await speaking_repo.get_prompt_by_id(session, req.prompt_id)
        if not prompt:
            raise HTTPException(status_code=404, detail="Speaking prompt not found")

        pair = prompt.language_pair
        target_code = pair.target_language.code if pair and pair.target_language else "de"
        origin_name = pair.origin_language.name if pair and pair.origin_language else "Indonesian"
        target_name = pair.target_language.name if pair and pair.target_language else "German"

        word_bank = SpeakingWordBank.model_validate(prompt.word_bank_json or {})
        vocab_used, vocab_missed = match_word_bank_usage(
            req.transcript,
            word_bank,
            target_lang_code=target_code,
        )

        words_list = [w for w in req.transcript.strip().split() if w]
        word_count = len(words_list)
        if word_count <= 2 and len(req.transcript.strip()) >= 6 and " " not in req.transcript.strip():
            word_count = max(word_count, len(req.transcript.strip()) // 2)

        computed_wpm = (
            req.words_per_minute
            if req.words_per_minute > 0
            else (round(word_count / (max(req.duration_seconds, 1.0) / 60.0), 1) if word_count > 0 else 0.0)
        )

        evaluation, ai_model, ai_provider = await ai_service.evaluate_speaking_attempt(
            cefr_level=prompt.cefr_level,
            target_lang=target_name,
            origin_lang=origin_name,
            scenario_prompt=prompt.scenario_prompt,
            transcript=req.transcript,
            duration_seconds=req.duration_seconds,
            words_per_minute=computed_wpm,
            vocab_used=[v.word for v in vocab_used],
            vocab_missed=[v.word for v in vocab_missed],
        )

        rubric = evaluation.rubric_scores
        overall_score = max(
            0,
            min(
                100,
                rubric.task_coherence
                + rubric.grammar_inflection
                + rubric.vocabulary_range
                + rubric.naturalness_clarity,
            ),
        )

        baseline = await speaking_repo.get_recent_baseline_attempts(
            session=session,
            language_pair_id=prompt.language_pair_id,
            cefr_level=prompt.cefr_level,
            limit=5,
        )
        total_target_vocab = len(vocab_used) + len(vocab_missed)
        vocab_rate = (len(vocab_used) / total_target_vocab) if total_target_vocab > 0 else 0.0
        progress_delta = self._compute_progress_delta(
            baseline=baseline,
            overall_score=overall_score,
            wpm=computed_wpm,
            vocab_rate=vocab_rate,
            rubric=rubric,
        )

        feedback_payload = {
            "summary": evaluation.summary,
            "strengths": evaluation.strengths,
            "upgrade_diffs": [d.model_dump() for d in evaluation.upgrade_diffs],
            "next_focus_tip": evaluation.next_focus_tip,
            "pronunciation_note": req.pronunciation_note,
        }

        attempt = SpeakingAttempt(
            prompt_id=prompt.id,
            language_pair_id=prompt.language_pair_id,
            cefr_level=prompt.cefr_level,
            transcript=req.transcript.strip(),
            duration_seconds=round(req.duration_seconds, 2),
            word_count=word_count,
            words_per_minute=round(computed_wpm, 1),
            pause_count=req.pause_count,
            overall_score=overall_score,
            rubric_scores_json=rubric.model_dump(),
            performed_cefr=evaluation.performed_cefr,
            vocab_used_json=[v.model_dump() for v in vocab_used],
            vocab_missed_json=[v.model_dump() for v in vocab_missed],
            error_tags_json=list(dict.fromkeys(evaluation.error_tags)),
            feedback_json=feedback_payload,
            stt_provider=req.stt_provider,
            ai_model=ai_model,
            ai_provider=ai_provider,
            flashcards_boosted=False,
        )
        saved_attempt = await speaking_repo.create_attempt(session, attempt)

        # Sync JourneyStep completion if prompt is linked to a journey step
        journey_step_completed = False
        if prompt.journey_step_id:
            step = (
                await session.execute(
                    select(JourneyStep).where(JourneyStep.id == prompt.journey_step_id)
                )
            ).scalar_one_or_none()
            if step:
                if step.best_score is None or overall_score > step.best_score:
                    step.best_score = overall_score
                if overall_score >= 60:
                    step.is_completed = True
                    step.completed_at = datetime.now(UTC)
                    journey_step_completed = True
                    used_norm = {_normalize_text(v.word) for v in vocab_used}
                    if used_norm:
                        phase_vocabs = (
                            await session.execute(
                                select(JourneyVocabulary)
                                .join(JourneyStep, JourneyVocabulary.step_id == JourneyStep.id)
                                .where(JourneyStep.phase_id == step.phase_id)
                            )
                        ).scalars().all()
                        for jv in phase_vocabs:
                            if _normalize_text(jv.word) in used_norm:
                                jv.is_mastered = True

                await session.commit()
                journey = await journey_repo.get_journey_header(session, step.journey_id)
                if journey:
                    await journey_repo.recalculate_journey_progress(session, journey)

        boostable_ids = await self._find_boostable_flashcard_ids(session, target_code, vocab_used)

        return self._format_attempt_response(
            saved_attempt,
            progress_delta=progress_delta,
            boostable_flashcard_ids=boostable_ids,
            journey_step_completed=journey_step_completed,
        )

    async def boost_attempt_flashcards(
        self, session: AsyncSession, attempt_id: int
    ) -> SpeakingFlashcardBoostResponse:
        attempt = await speaking_repo.get_attempt_by_id(session, attempt_id)
        if not attempt:
            raise HTTPException(status_code=404, detail="Speaking attempt not found")

        if attempt.flashcards_boosted:
            return SpeakingFlashcardBoostResponse(
                attempt_id=attempt.id,
                boosted_count=0,
                already_boosted=True,
                flashcard_ids=[],
            )

        target_code = (
            attempt.language_pair.target_language.code
            if attempt.language_pair and attempt.language_pair.target_language
            else "de"
        )
        vocab_used = [VocabUsedItem.model_validate(v) for v in (attempt.vocab_used_json or [])]
        fc_ids = await self._find_boostable_flashcard_ids(session, target_code, vocab_used)

        boosted_ids: list[int] = []
        for fc_id in fc_ids:
            try:
                await flashcard_service.review_flashcard(session, fc_id, quality=4)
                boosted_ids.append(fc_id)
            except HTTPException:
                continue

        await speaking_repo.mark_flashcards_boosted(session, attempt)
        return SpeakingFlashcardBoostResponse(
            attempt_id=attempt.id,
            boosted_count=len(boosted_ids),
            already_boosted=False,
            flashcard_ids=boosted_ids,
        )

    async def list_history(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        cefr_level: CEFRLevel | None = None,
        prompt_id: int | None = None,
        page: int = 1,
        limit: int = 20,
    ) -> tuple[list[SpeakingHistoryItemResponse], int]:
        attempts, total = await speaking_repo.list_attempts(
            session=session,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            cefr_level=cefr_level,
            prompt_id=prompt_id,
            page=page,
            limit=limit,
        )
        items: list[SpeakingHistoryItemResponse] = []
        for a in attempts:
            feedback = a.feedback_json or {}
            rubric = SpeakingRubricScores.model_validate(a.rubric_scores_json or {})
            used_c = len(a.vocab_used_json or [])
            missed_c = len(a.vocab_missed_json or [])
            items.append(
                SpeakingHistoryItemResponse(
                    id=a.id,
                    prompt_id=a.prompt_id,
                    prompt_title=a.prompt.title if a.prompt else "Speaking Practice",
                    source_type=a.prompt.source_type if a.prompt else SpeakingSourceType.TOPIC,
                    cefr_level=a.cefr_level,
                    overall_score=a.overall_score,
                    performed_cefr=a.performed_cefr,
                    rubric_scores=rubric,
                    words_per_minute=a.words_per_minute,
                    word_count=a.word_count,
                    duration_seconds=a.duration_seconds,
                    vocab_used_count=used_c,
                    vocab_total_count=used_c + missed_c,
                    error_tags=[str(t) for t in (a.error_tags_json or [])],
                    transcript=a.transcript,
                    summary=str(feedback.get("summary") or ""),
                    upgrade_diffs=[
                        SpeakingUpgradeDiff.model_validate(d)
                        for d in (feedback.get("upgrade_diffs") or [])
                    ],
                    next_focus_tip=feedback.get("next_focus_tip"),
                    created_at=a.created_at,
                )
            )
        return items, total

    async def get_stats(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        cefr_level: CEFRLevel | None = None,
    ) -> SpeakingStatsResponse:
        attempts = await speaking_repo.get_all_attempts_for_stats(
            session=session,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            cefr_level=cefr_level,
            limit=100,
        )
        if not attempts:
            return SpeakingStatsResponse()

        n = len(attempts)
        avg_score = round(sum(a.overall_score for a in attempts) / n, 1)
        avg_wpm = round(sum(a.words_per_minute for a in attempts) / n, 1)
        latest_cefr = attempts[0].performed_cefr

        pillar_totals = {
            "task_coherence": 0.0,
            "grammar_inflection": 0.0,
            "vocabulary_range": 0.0,
            "naturalness_clarity": 0.0,
        }
        tag_counts: dict[str, int] = {}
        tag_recent: dict[str, int] = {}
        tag_previous: dict[str, int] = {}

        for idx, a in enumerate(attempts):
            rs = a.rubric_scores_json or {}
            for k in pillar_totals:
                pillar_totals[k] += float(rs.get(k, 0) or 0)
            for raw_tag in a.error_tags_json or []:
                tag = str(raw_tag).strip()
                if not tag:
                    continue
                tag_counts[tag] = tag_counts.get(tag, 0) + 1
                if idx < 5:
                    tag_recent[tag] = tag_recent.get(tag, 0) + 1
                elif idx < 10:
                    tag_previous[tag] = tag_previous.get(tag, 0) + 1

        avg_rubric = {k: round(v / n, 1) for k, v in pillar_totals.items()}
        top_tags = [
            SpeakingErrorTagStat(
                tag=tag,
                count=cnt,
                recent_count=tag_recent.get(tag, 0),
                previous_count=tag_previous.get(tag, 0),
            )
            for tag, cnt in sorted(tag_counts.items(), key=lambda x: x[1], reverse=True)[:6]
        ]

        # Chronological trend (oldest -> newest across last 20 attempts)
        trend_slice = list(reversed(attempts[:20]))
        score_trend = [
            SpeakingScoreTrendPoint(
                attempt_id=a.id,
                prompt_title=a.prompt.title if a.prompt else "Speaking Practice",
                cefr_level=a.cefr_level,
                overall_score=a.overall_score,
                performed_cefr=a.performed_cefr,
                words_per_minute=a.words_per_minute,
                created_at=a.created_at,
            )
            for a in trend_slice
        ]

        return SpeakingStatsResponse(
            total_sessions=n,
            average_score=avg_score,
            average_wpm=avg_wpm,
            latest_performed_cefr=latest_cefr,
            average_rubric=avg_rubric,
            top_error_tags=top_tags,
            score_trend=score_trend,
        )


speaking_service = SpeakingService()
