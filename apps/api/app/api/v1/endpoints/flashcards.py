
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import require_destructive_access
from app.schemas import (
    FlashcardCreateRequest,
    FlashcardResponse,
    FlashcardReviewRequest,
    FlashcardReviewResponse,
)
from app.services import flashcard_service

router = APIRouter(prefix="/flashcards", tags=["Flashcards"])


@router.get("", response_model=list[FlashcardResponse])
async def list_all_flashcards(
    response: Response,
    search: str | None = Query(
        None, max_length=120, description="Search vocabulary word or translation"
    ),
    origin_language_code: str | None = Query(
        None, min_length=2, max_length=10, description="Filter by origin language code"
    ),
    target_language_code: str | None = Query(
        None, min_length=2, max_length=10, description="Filter by target language code"
    ),
    page: int = Query(1, ge=1),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    items, total = await flashcard_service.get_all_flashcards(
        db,
        search=search,
        origin_language_code=origin_language_code,
        target_language_code=target_language_code,
        page=page,
        limit=limit,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Page"] = str(page)
    response.headers["X-Limit"] = str(limit)
    return items


@router.get("/due", response_model=list[FlashcardResponse])
async def list_due_flashcards(
    origin_language_code: str | None = Query(
        None, min_length=2, max_length=10, description="Filter by origin language code"
    ),
    target_language_code: str | None = Query(
        None, min_length=2, max_length=10, description="Filter by target language code"
    ),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    return await flashcard_service.get_due_flashcards(
        db,
        origin_language_code=origin_language_code,
        target_language_code=target_language_code,
        limit=limit,
    )

@router.post("", response_model=FlashcardResponse)
async def save_flashcard(
    req: FlashcardCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    return await flashcard_service.save_flashcard(
        db,
        vocabulary_id=req.vocabulary_id,
        word_id=req.word_id,
        journey_vocabulary_id=req.journey_vocabulary_id,
    )

@router.patch("/{flashcard_id}/review", response_model=FlashcardReviewResponse)
async def review_flashcard(
    flashcard_id: int,
    req: FlashcardReviewRequest,
    db: AsyncSession = Depends(get_db),
):
    return await flashcard_service.review_flashcard(db, flashcard_id, req.quality)

@router.delete(
    "/{flashcard_id}",
    status_code=204,
    dependencies=[Depends(require_destructive_access)],
)
async def delete_flashcard(
    flashcard_id: int,
    db: AsyncSession = Depends(get_db),
):
    await flashcard_service.delete_flashcard(db, flashcard_id)
    return Response(status_code=204)
