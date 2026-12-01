
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.repositories import language_repo
from app.schemas import LanguagePairCreateRequest, LanguagePairResponse, LanguageResponse

router = APIRouter(prefix="/languages", tags=["Languages"])


@router.get("", response_model=list[LanguageResponse])
async def list_languages(db: AsyncSession = Depends(get_db)):
    return await language_repo.get_all_languages(db)


@router.get("/pairs", response_model=list[LanguagePairResponse])
async def list_language_pairs(db: AsyncSession = Depends(get_db)):
    return await language_repo.get_all_pairs(db)


@router.post("/pairs", response_model=LanguagePairResponse)
async def create_or_get_pair(req: LanguagePairCreateRequest, db: AsyncSession = Depends(get_db)):
    origin = await language_repo.get_by_code(db, req.origin_language_code.lower())
    target = await language_repo.get_by_code(db, req.target_language_code.lower())
    if not origin or not target:
        raise HTTPException(status_code=404, detail="Unsupported language code.")
    return await language_repo.get_or_create_pair(db, origin.code, target.code)
