import asyncio
import hashlib
import logging

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CEFRLevel
from app.repositories import (
    category_repo,
    flashcard_repo,
    language_repo,
    progress_repo,
    story_repo,
)
from app.schemas import (
    FlashcardResponse,
    FlashcardReviewResponse,
    JourneyVocabularyResponse,
    ProgressSummaryResponse,
    QuestionResult,
    QuizResponse,
    QuizSubmissionItem,
    QuizSubmissionRequest,
    QuizSubmissionResponse,
    StoryCompleteResponse,
    StoryDetailResponse,
    StoryGenerateRequest,
    StoryListItemResponse,
    VocabularyResponse,
    WordResponse,
)
from app.services.ai_service import ai_service
from app.services.dictionary_service import dictionary_service as dictionary_service
from app.services.image_service import image_service
from app.services.srs_service import calculate_sm2
from app.services.tts_service import tts_service

logger = logging.getLogger("linguamaxima.services")

class StoryService:
    async def list_stories(
        self,
        session: AsyncSession,
        cefr_level: CEFRLevel | None = None,
        category_slug: str | None = None,
        search: str | None = None,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        language_pair_id: int | None = None,
        is_favorite: bool | None = None,
        is_completed: bool | None = None,
        include_journey_stories: bool = False,
        page: int = 1,
        limit: int = 20,
    ) -> tuple[list[StoryListItemResponse], int]:
        offset = (page - 1) * limit
        stories, total = await story_repo.list_stories(
            session=session,
            cefr_level=cefr_level,
            category_slug=category_slug,
            search=search,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            language_pair_id=language_pair_id,
            is_favorite=is_favorite,
            is_completed=is_completed,
            include_journey_stories=include_journey_stories,
            limit=limit,
            offset=offset,
        )

        items = []
        for s in stories:
            prog = s.progress[0] if s.progress else None
            is_fav = prog.is_favorite if prog else False
            is_comp = prog.completed_at is not None if prog else False
            q_score = prog.quiz_score if prog else None

            items.append(
                StoryListItemResponse(
                    id=s.id,
                    title=s.title,
                    title_translated=s.title_translated,
                    summary=s.summary,
                    cefr_level=s.cefr_level,
                    category=s.category,
                    language_pair=s.language_pair,
                    image_url=s.image_url,
                    audio_url=s.audio_url,
                    estimated_reading_minutes=s.estimated_reading_minutes,
                    word_count=s.word_count,
                    is_favorite=is_fav,
                    is_completed=is_comp,
                    quiz_score=q_score,
                    created_at=s.created_at,
                )
            )
        return items, total

    async def get_story_detail(self, session: AsyncSession, story_id: int) -> StoryDetailResponse:
        story = await story_repo.get_story_by_id(session, story_id)
        if not story:
            raise HTTPException(status_code=404, detail="Story not found")

        prog = story.progress[0] if story.progress else None
        is_fav = prog.is_favorite if prog else False
        is_comp = prog.completed_at is not None if prog else False
        q_score = prog.quiz_score if prog else None

        # Build vocabulary items with saved flashcard check (scoped to story vocab IDs)
        vocab_ids = [v.id for v in story.vocabulary]
        saved_vocab_ids = await flashcard_repo.get_saved_vocabulary_ids(session, vocab_ids)
        story_lang_code = (
            story.language_pair.target_language.code
            if story.language_pair and story.language_pair.target_language
            else None
        )

        vocab_responses = []
        for v in story.vocabulary:
            vocab_responses.append(
                VocabularyResponse(
                    id=v.id,
                    story_id=v.story_id,
                    word=v.word,
                    translation=v.translation,
                    part_of_speech=v.part_of_speech,
                    gender=v.gender,
                    example_sentence=v.example_sentence,
                    example_translation=v.example_translation,
                    pronunciation_url=v.pronunciation_url,
                    difficulty_rank=v.difficulty_rank,
                    is_saved_as_flashcard=(v.id in saved_vocab_ids),
                    story_language_code=story_lang_code,
                )
            )

        # Build quiz items with process-deterministic shuffling and option deduplication
        quiz_responses = []
        for q in story.quizzes:
            raw_options = [q.correct_answer, *(q.wrong_answers or [])]
            options = list(dict.fromkeys(opt for opt in raw_options if opt))
            options.sort(
                key=lambda opt: hashlib.sha256(f"{q.id}:{opt}".encode()).hexdigest()
            )
            quiz_responses.append(
                QuizResponse(
                    id=q.id,
                    story_id=q.story_id,
                    question_type=q.question_type,
                    question=q.question,
                    question_translated=q.question_translated,
                    options=options,
                    explanation=q.explanation,
                    sort_order=q.sort_order,
                )
            )

        return StoryDetailResponse(
            id=story.id,
            title=story.title,
            title_translated=story.title_translated,
            content=story.content,
            content_translated=story.content_translated,
            summary=story.summary,
            cefr_level=story.cefr_level,
            category=story.category,
            language_pair=story.language_pair,
            image_url=story.image_url,
            audio_url=story.audio_url,
            estimated_reading_minutes=story.estimated_reading_minutes,
            word_count=story.word_count,
            ai_model=story.ai_model,
            ai_provider=story.ai_provider,
            is_favorite=is_fav,
            is_completed=is_comp,
            quiz_score=q_score,
            vocabulary=vocab_responses,
            grammar_tips=story.grammar_tips,
            quizzes=quiz_responses,
            created_at=story.created_at,
        )

    async def generate_and_save_story(
        self,
        session: AsyncSession,
        req: StoryGenerateRequest,
        is_journey_story: bool = False,
        required_vocabulary: list[str] | None = None,
    ) -> StoryDetailResponse:
        category = await category_repo.get_by_slug(session, req.category_slug)
        category_name = category.name if category else req.category_slug.capitalize()
        category_id = category.id if category else None

        lang_pair = await language_repo.get_or_create_pair(
            session, req.origin_language_code, req.target_language_code
        )
        lang_pair_id = lang_pair.id if lang_pair else None
        target_name = lang_pair.target_language.name if (lang_pair and lang_pair.target_language) else req.target_language_code.upper()
        origin_name = lang_pair.origin_language.name if (lang_pair and lang_pair.origin_language) else req.origin_language_code.upper()

        # 1. AI generation
        bundle, ai_model, ai_provider = await ai_service.generate_story(
            cefr_level=req.cefr_level,
            category=category_name,
            topic_hint=req.topic_hint,
            target_lang=target_name,
            origin_lang=origin_name,
            story_type=req.story_type or "auto",
            required_vocabulary=required_vocabulary,
        )

        # 2 & 3. Cover image fetch + story audio generation in parallel
        image_res, audio_res = await asyncio.gather(
            image_service.fetch_story_image(
                category_slug=req.category_slug, query=bundle.title
            ),
            tts_service.generate_story_audio(
                text=bundle.content,
                language=req.target_language_code,
                speaker_gender=bundle.speaker_gender,
                speaker_name=bundle.speaker_name,
                speaker_genders=bundle.speaker_genders,
            ),
            return_exceptions=True,
        )
        image_url = (
            image_res
            if isinstance(image_res, str)
            else "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=800&auto=format&fit=crop&q=80"
        )
        audio_url = audio_res if isinstance(audio_res, str) or audio_res is None else None

        # 4. Generate audio for vocabulary words (bounded concurrency to avoid edge-tts spikes)
        tts_semaphore = asyncio.Semaphore(5)

        async def populate_vocab_audio(item):
            async with tts_semaphore:
                audio_path = await tts_service.generate_audio(
                    text=item.word,
                    language=req.target_language_code,
                )
            # Attach generated audio url or keep None
            item.pronunciation_url = audio_path
            item.example_sentence = item.example_sentence or ""

        await asyncio.gather(*[populate_vocab_audio(v) for v in bundle.vocabulary], return_exceptions=True)

        # 5. Persist to DB
        saved_story = await story_repo.create_story_bundle(
            session=session,
            bundle=bundle,
            cefr_level=req.cefr_level,
            category_id=category_id,
            language_pair_id=lang_pair_id,
            image_url=image_url,
            audio_url=audio_url,
            ai_model=ai_model,
            ai_provider=ai_provider,
            is_journey_story=is_journey_story,
        )

        return await self.get_story_detail(session, saved_story.id)

    async def toggle_favorite(self, session: AsyncSession, story_id: int) -> bool:
        return await story_repo.toggle_favorite(session, story_id)

    async def mark_completed(
        self, session: AsyncSession, story_id: int
    ) -> StoryCompleteResponse:
        progress = await story_repo.mark_story_completed(session, story_id)
        if not progress or not progress.completed_at:
            raise HTTPException(status_code=404, detail="Story not found")
        return StoryCompleteResponse(
            story_id=story_id,
            is_completed=True,
            completed_at=progress.completed_at,
        )

class QuizService:
    async def check_answer(
        self, session: AsyncSession, story_id: int, req: QuizSubmissionItem
    ) -> QuestionResult:
        story = await story_repo.get_story_by_id(session, story_id)
        if not story:
            raise HTTPException(status_code=404, detail="Story not found")

        quiz = next((q for q in story.quizzes if q.id == req.question_id), None)
        if not quiz:
            raise HTTPException(status_code=404, detail="Quiz question not found")

        is_correct = (
            req.selected_answer.strip().lower()
            == quiz.correct_answer.strip().lower()
        )
        return QuestionResult(
            question_id=quiz.id,
            question=quiz.question,
            selected_answer=req.selected_answer,
            correct_answer=quiz.correct_answer,
            is_correct=is_correct,
            explanation=quiz.explanation,
        )

    async def submit_quiz(
        self, session: AsyncSession, story_id: int, req: QuizSubmissionRequest
    ) -> QuizSubmissionResponse:
        story = await story_repo.get_story_by_id(session, story_id)
        if not story:
            raise HTTPException(status_code=404, detail="Story not found")

        quiz_map = {q.id: q for q in story.quizzes}
        if not quiz_map:
            raise HTTPException(status_code=400, detail="No quiz available for this story")

        results = []
        correct_count = 0
        deduped_answers = {sub.question_id: sub for sub in req.answers}

        for submission in deduped_answers.values():
            quiz = quiz_map.get(submission.question_id)
            if not quiz:
                continue
            is_correct = submission.selected_answer.strip().lower() == quiz.correct_answer.strip().lower()
            if is_correct:
                correct_count += 1

            results.append(
                QuestionResult(
                    question_id=quiz.id,
                    question=quiz.question,
                    selected_answer=submission.selected_answer,
                    correct_answer=quiz.correct_answer,
                    is_correct=is_correct,
                    explanation=quiz.explanation,
                )
            )

        total_questions = len(quiz_map)
        score_pct = int(round((correct_count / max(1, total_questions)) * 100))
        passed = score_pct >= 70

        await story_repo.record_quiz_submission(session, story_id, score_pct)

        return QuizSubmissionResponse(
            story_id=story_id,
            total_questions=total_questions,
            correct_answers=correct_count,
            score_percentage=score_pct,
            passed=passed,
            results=results,
        )

class FlashcardService:
    def _format_flashcard(self, fc) -> FlashcardResponse:
        vocab_resp = None
        if fc.vocabulary:
            story_lang_code = (
                fc.vocabulary.story.language_pair.target_language.code
                if fc.vocabulary.story
                and fc.vocabulary.story.language_pair
                and fc.vocabulary.story.language_pair.target_language
                else None
            )
            vocab_resp = VocabularyResponse(
                id=fc.vocabulary.id,
                story_id=fc.vocabulary.story_id,
                word=fc.vocabulary.word,
                translation=fc.vocabulary.translation,
                part_of_speech=fc.vocabulary.part_of_speech,
                gender=fc.vocabulary.gender,
                example_sentence=fc.vocabulary.example_sentence,
                example_translation=fc.vocabulary.example_translation,
                pronunciation_url=fc.vocabulary.pronunciation_url,
                difficulty_rank=fc.vocabulary.difficulty_rank,
                is_saved_as_flashcard=True,
                story_language_code=story_lang_code,
            )

        word_resp = None
        if fc.word:
            word_resp = WordResponse(
                id=fc.word.id,
                language_id=fc.word.language_id,
                lemma=fc.word.lemma,
                normalized_level=fc.word.normalized_level,
                native_level=fc.word.native_level,
                part_of_speech=fc.word.part_of_speech,
                gender=fc.word.gender,
                phonetic=fc.word.phonetic,
                translation=fc.word.translation,
                definition=fc.word.definition,
                example_sentence=fc.word.example_sentence,
                example_translation=fc.word.example_translation,
                audio_url=fc.word.audio_url,
                frequency_rank=fc.word.frequency_rank,
                is_saved_as_flashcard=True,
                created_at=fc.word.created_at,
            )

        journey_vocab_resp = None
        if fc.journey_vocabulary:
            jv = fc.journey_vocabulary
            journey_vocab_resp = JourneyVocabularyResponse(
                id=jv.id,
                journey_id=jv.journey_id,
                step_id=jv.step_id,
                word=jv.word,
                translation=jv.translation,
                part_of_speech=jv.part_of_speech,
                gender=jv.gender,
                phonetic=jv.phonetic,
                example_sentence=jv.example_sentence,
                example_translation=jv.example_translation,
                pronunciation_url=jv.pronunciation_url,
                is_mastered=jv.is_mastered,
                is_saved_as_flashcard=True,
            )

        return FlashcardResponse(
            id=fc.id,
            vocabulary_id=fc.vocabulary_id,
            vocabulary=vocab_resp,
            word_id=fc.word_id,
            word=word_resp,
            journey_vocabulary_id=fc.journey_vocabulary_id,
            journey_vocabulary=journey_vocab_resp,
            snapshot_word=fc.snapshot_word,
            snapshot_translation=fc.snapshot_translation,
            snapshot_meta=fc.snapshot_meta,
            origin_language_code=fc.origin_language_code,
            target_language_code=fc.target_language_code,
            ease_factor=fc.ease_factor,
            interval_days=fc.interval_days,
            repetitions=fc.repetitions,
            next_review=fc.next_review,
            last_reviewed=fc.last_reviewed,
            created_at=fc.created_at,
        )

    async def get_due_flashcards(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        limit: int = 100,
    ) -> list[FlashcardResponse]:
        flashcards = await flashcard_repo.get_due_flashcards(
            session,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            limit=limit,
        )
        return [self._format_flashcard(fc) for fc in flashcards]

    async def get_all_flashcards(
        self,
        session: AsyncSession,
        search: str | None = None,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        page: int = 1,
        limit: int = 100,
    ) -> tuple[list[FlashcardResponse], int]:
        flashcards, total = await flashcard_repo.get_all_flashcards(
            session,
            search=search,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            page=page,
            limit=limit,
        )
        return [self._format_flashcard(fc) for fc in flashcards], total

    async def delete_flashcard(self, session: AsyncSession, flashcard_id: int) -> None:
        deleted = await flashcard_repo.delete_by_id(session, flashcard_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Flashcard not found")

    async def save_flashcard(
        self,
        session: AsyncSession,
        vocabulary_id: int | None = None,
        word_id: int | None = None,
        journey_vocabulary_id: int | None = None,
    ) -> FlashcardResponse:
        try:
            if word_id:
                fc = await flashcard_repo.save_word_to_flashcard(session, word_id)
            elif vocabulary_id:
                fc = await flashcard_repo.save_vocabulary_to_flashcard(session, vocabulary_id)
            elif journey_vocabulary_id:
                fc, _ = await flashcard_repo.save_journey_vocabulary_to_flashcard(
                    session, journey_vocabulary_id
                )
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Either vocabulary_id, word_id, or journey_vocabulary_id must be provided",
                )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        loaded = await flashcard_repo.get_by_id(session, fc.id)
        return self._format_flashcard(loaded)

    async def review_flashcard(
        self, session: AsyncSession, flashcard_id: int, quality: int
    ) -> FlashcardReviewResponse:
        fc = await flashcard_repo.get_by_id(session, flashcard_id)
        if not fc:
            raise HTTPException(status_code=404, detail="Flashcard not found")

        srs_result = calculate_sm2(
            quality=quality,
            current_ease_factor=fc.ease_factor,
            current_interval=fc.interval_days,
            current_repetitions=fc.repetitions,
        )

        updated = await flashcard_repo.update_flashcard(
            session=session,
            flashcard_id=fc.id,
            ease_factor=srs_result.ease_factor,
            interval_days=srs_result.interval_days,
            repetitions=srs_result.repetitions,
            next_review=srs_result.next_review,
        )

        msg = (
            f"Card reviewed! Next review in {srs_result.interval_days} day(s)."
            if srs_result.interval_days > 0
            else "Card will be reviewed again today."
        )

        return FlashcardReviewResponse(
            id=updated.id,
            ease_factor=updated.ease_factor,
            interval_days=updated.interval_days,
            repetitions=updated.repetitions,
            next_review=updated.next_review,
            message=msg,
        )

class ProgressService:
    async def get_summary(
        self,
        session: AsyncSession,
        origin_language_code: str | None = None,
        target_language_code: str | None = None,
        tz_offset_minutes: int = 0,
    ) -> ProgressSummaryResponse:
        summary_dict = await progress_repo.get_summary(
            session,
            origin_language_code=origin_language_code,
            target_language_code=target_language_code,
            tz_offset_minutes=tz_offset_minutes,
        )
        return ProgressSummaryResponse(**summary_dict)

story_service = StoryService()
quiz_service = QuizService()
flashcard_service = FlashcardService()
progress_service = ProgressService()
