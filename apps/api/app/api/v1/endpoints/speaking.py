from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rate_limit import enforce_speaking_rate_limit
from app.core.security import require_ai_access
from app.models import CEFRLevel
from app.schemas import (
    SpeakingAttemptResponse,
    SpeakingEvaluateRequest,
    SpeakingFlashcardBoostResponse,
    SpeakingHistoryItemResponse,
    SpeakingPromptPrepareRequest,
    SpeakingPromptResponse,
    SpeakingStatsResponse,
    SpeakingTranscribeResponse,
)
from app.services.speaking_service import speaking_service
from app.services.stt_service import stt_service

router = APIRouter(prefix="/speaking", tags=["Speaking Practice"])


@router.post(
    "/prompts/prepare",
    response_model=SpeakingPromptResponse,
    dependencies=[Depends(require_ai_access), Depends(enforce_speaking_rate_limit)],
)
async def prepare_speaking_prompt(
    req: SpeakingPromptPrepareRequest,
    db: AsyncSession = Depends(get_db),
):
    return await speaking_service.prepare_prompt(db, req)


@router.get("/prompts/{prompt_id}", response_model=SpeakingPromptResponse)
async def get_speaking_prompt(
    prompt_id: int,
    db: AsyncSession = Depends(get_db),
):
    return await speaking_service.get_prompt(db, prompt_id)


@router.post(
    "/transcribe",
    response_model=SpeakingTranscribeResponse,
    dependencies=[Depends(enforce_speaking_rate_limit)],
)
async def transcribe_speaking_audio(
    audio: Annotated[UploadFile, File(...)],
    language_code: Annotated[str, Form()] = "de",
    origin_language_code: Annotated[str, Form()] = "id",
    target_language_name: Annotated[str, Form()] = "German",
    origin_language_name: Annotated[str, Form()] = "Indonesian",
    prompt_id: Annotated[int | None, Form()] = None,
    duration_seconds: Annotated[float | None, Form()] = None,
    include_pronunciation: Annotated[bool, Form()] = False,
    db: AsyncSession = Depends(get_db),
):
    audio_bytes = await audio.read()
    vocab_hints: list[str] = []
    if prompt_id:
        vocab_hints = await speaking_service.get_prompt_vocab_hints(db, prompt_id)

    result = await stt_service.transcribe_audio(
        audio_bytes=audio_bytes,
        filename=audio.filename or "recording.webm",
        content_type=audio.content_type,
        language_code=language_code,
        vocab_hints=vocab_hints,
        client_duration_seconds=duration_seconds,
    )

    pronunciation_note: str | None = None
    if include_pronunciation and result.get("transcript"):
        pronunciation_note = await stt_service.analyze_pronunciation_audio(
            audio_bytes=audio_bytes,
            mime_type=audio.content_type or "audio/webm",
            target_lang=target_language_name,
            origin_lang=origin_language_name,
            transcript=result["transcript"],
        )

    return SpeakingTranscribeResponse(
        transcript=result["transcript"],
        duration_seconds=result["duration_seconds"],
        word_count=result["word_count"],
        words_per_minute=result["words_per_minute"],
        pause_count=result["pause_count"],
        stt_provider=result["stt_provider"],
        language_detected=result.get("language_detected"),
        pronunciation_note=pronunciation_note,
    )


@router.post(
    "/evaluate",
    response_model=SpeakingAttemptResponse,
    dependencies=[Depends(require_ai_access), Depends(enforce_speaking_rate_limit)],
)
async def evaluate_speaking_attempt(
    req: SpeakingEvaluateRequest,
    db: AsyncSession = Depends(get_db),
):
    return await speaking_service.evaluate_attempt(db, req)


@router.post(
    "/attempts/{attempt_id}/boost-flashcards",
    response_model=SpeakingFlashcardBoostResponse,
)
async def boost_attempt_flashcards(
    attempt_id: int,
    db: AsyncSession = Depends(get_db),
):
    return await speaking_service.boost_attempt_flashcards(db, attempt_id)


@router.get("/history", response_model=list[SpeakingHistoryItemResponse])
async def list_speaking_history(
    response: Response,
    origin_language_code: str | None = Query(None, min_length=2, max_length=10),
    target_language_code: str | None = Query(None, min_length=2, max_length=10),
    cefr_level: CEFRLevel | None = Query(None),
    prompt_id: int | None = Query(None, ge=1),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    items, total = await speaking_service.list_history(
        session=db,
        origin_language_code=origin_language_code,
        target_language_code=target_language_code,
        cefr_level=cefr_level,
        prompt_id=prompt_id,
        page=page,
        limit=limit,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Page"] = str(page)
    response.headers["X-Limit"] = str(limit)
    return items


@router.get("/stats", response_model=SpeakingStatsResponse)
async def get_speaking_stats(
    origin_language_code: str | None = Query(None, min_length=2, max_length=10),
    target_language_code: str | None = Query(None, min_length=2, max_length=10),
    cefr_level: CEFRLevel | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    return await speaking_service.get_stats(
        session=db,
        origin_language_code=origin_language_code,
        target_language_code=target_language_code,
        cefr_level=cefr_level,
    )
