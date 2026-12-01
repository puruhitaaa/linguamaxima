
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models import (
    CEFRLevel,
    Language,
    LanguagePair,
    SpeakingAttempt,
    SpeakingPrompt,
    SpeakingSourceType,
)


class SpeakingRepository:
    async def get_prompt_by_id(
        self, session: AsyncSession, prompt_id: int
    ) -> SpeakingPrompt | None:
        stmt = (
            select(SpeakingPrompt)
            .where(SpeakingPrompt.id == prompt_id)
            .options(
                joinedload(SpeakingPrompt.language_pair).joinedload(LanguagePair.origin_language),
                joinedload(SpeakingPrompt.language_pair).joinedload(LanguagePair.target_language),
            )
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def find_cached_prompt(
        self,
        session: AsyncSession,
        language_pair_id: int | None,
        source_type: SpeakingSourceType,
        source_key: str,
        cefr_level: CEFRLevel,
    ) -> SpeakingPrompt | None:
        stmt = (
            select(SpeakingPrompt)
            .where(
                SpeakingPrompt.language_pair_id == language_pair_id,
                SpeakingPrompt.source_type == source_type,
                SpeakingPrompt.source_key == source_key,
                SpeakingPrompt.cefr_level == cefr_level,
            )
            .order_by(desc(SpeakingPrompt.created_at), desc(SpeakingPrompt.id))
            .limit(1)
            .options(
                joinedload(SpeakingPrompt.language_pair).joinedload(LanguagePair.origin_language),
                joinedload(SpeakingPrompt.language_pair).joinedload(LanguagePair.target_language),
            )
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def create_prompt(
        self, session: AsyncSession, prompt: SpeakingPrompt
    ) -> SpeakingPrompt:
        session.add(prompt)
        await session.commit()
        return await self.get_prompt_by_id(session, prompt.id)  # type: ignore[return-value]

    async def get_prompt_attempt_summary(
        self, session: AsyncSession, prompt_id: int
    ) -> tuple[int, int | None]:
        stmt = select(
            func.count(SpeakingAttempt.id),
            func.max(SpeakingAttempt.overall_score),
        ).where(SpeakingAttempt.prompt_id == prompt_id)
        row = (await session.execute(stmt)).first()
        if not row:
            return 0, None
        return int(row[0] or 0), (int(row[1]) if row[1] is not None else None)

    async def create_attempt(
        self, session: AsyncSession, attempt: SpeakingAttempt
    ) -> SpeakingAttempt:
        session.add(attempt)
        await session.commit()
        return await self.get_attempt_by_id(session, attempt.id)  # type: ignore[return-value]

    async def get_attempt_by_id(
        self, session: AsyncSession, attempt_id: int
    ) -> SpeakingAttempt | None:
        stmt = (
            select(SpeakingAttempt)
            .where(SpeakingAttempt.id == attempt_id)
            .options(
                joinedload(SpeakingAttempt.prompt),
                joinedload(SpeakingAttempt.language_pair).joinedload(LanguagePair.origin_language),
                joinedload(SpeakingAttempt.language_pair).joinedload(LanguagePair.target_language),
            )
        )
        res = await session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_recent_baseline_attempts(
        self,
        session: AsyncSession,
        language_pair_id: int | None,
        cefr_level: CEFRLevel,
        exclude_attempt_id: int | None = None,
        limit: int = 5,
    ) -> list[SpeakingAttempt]:
        stmt = select(SpeakingAttempt).where(SpeakingAttempt.cefr_level == cefr_level)
        if language_pair_id is not None:
            stmt = stmt.where(SpeakingAttempt.language_pair_id == language_pair_id)
        if exclude_attempt_id is not None:
            stmt = stmt.where(SpeakingAttempt.id != exclude_attempt_id)
        stmt = stmt.order_by(desc(SpeakingAttempt.created_at), desc(SpeakingAttempt.id)).limit(limit)
        res = await session.execute(stmt)
        return list(res.scalars().all())

    async def list_attempts(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        cefr_level: CEFRLevel | None = None,
        prompt_id: int | None = None,
        page: int = 1,
        limit: int = 20,
    ) -> tuple[list[SpeakingAttempt], int]:
        stmt = select(SpeakingAttempt).options(
            joinedload(SpeakingAttempt.prompt),
            joinedload(SpeakingAttempt.language_pair).joinedload(LanguagePair.origin_language),
            joinedload(SpeakingAttempt.language_pair).joinedload(LanguagePair.target_language),
        )
        count_stmt = select(func.count(SpeakingAttempt.id))

        conditions = []
        if origin_language_code:
            conditions.append(
                SpeakingAttempt.language_pair.has(
                    LanguagePair.origin_language.has(Language.code == origin_language_code)
                )
            )
        if target_language_code:
            conditions.append(
                SpeakingAttempt.language_pair.has(
                    LanguagePair.target_language.has(Language.code == target_language_code)
                )
            )
        if cefr_level:
            conditions.append(SpeakingAttempt.cefr_level == cefr_level)
        if prompt_id:
            conditions.append(SpeakingAttempt.prompt_id == prompt_id)

        for cond in conditions:
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = (await session.execute(count_stmt)).scalar() or 0
        offset = (page - 1) * limit
        stmt = (
            stmt.order_by(desc(SpeakingAttempt.created_at), desc(SpeakingAttempt.id))
            .offset(offset)
            .limit(limit)
        )
        items = list((await session.execute(stmt)).scalars().unique().all())
        return items, int(total)

    async def mark_flashcards_boosted(
        self, session: AsyncSession, attempt: SpeakingAttempt
    ) -> SpeakingAttempt:
        attempt.flashcards_boosted = True
        await session.commit()
        await session.refresh(attempt)
        return attempt

    async def get_all_attempts_for_stats(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        cefr_level: CEFRLevel | None = None,
        limit: int = 100,
    ) -> list[SpeakingAttempt]:
        stmt = select(SpeakingAttempt).options(joinedload(SpeakingAttempt.prompt))
        if origin_language_code:
            stmt = stmt.where(
                SpeakingAttempt.language_pair.has(
                    LanguagePair.origin_language.has(Language.code == origin_language_code)
                )
            )
        if target_language_code:
            stmt = stmt.where(
                SpeakingAttempt.language_pair.has(
                    LanguagePair.target_language.has(Language.code == target_language_code)
                )
            )
        if cefr_level:
            stmt = stmt.where(SpeakingAttempt.cefr_level == cefr_level)

        stmt = stmt.order_by(desc(SpeakingAttempt.created_at), desc(SpeakingAttempt.id)).limit(limit)
        return list((await session.execute(stmt)).scalars().unique().all())


speaking_repo = SpeakingRepository()
