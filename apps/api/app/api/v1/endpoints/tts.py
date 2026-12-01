
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.rate_limit import enforce_tts_rate_limit
from app.services.tts_service import tts_service

router = APIRouter(prefix="/tts", tags=["TTS"])


class TTSGenerateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: str = Field(default="de", max_length=16, pattern=r"^[a-zA-Z-]+$")
    voice: str | None = Field(default=None, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")


class TTSGenerateResponse(BaseModel):
    audio_url: str


@router.post(
    "/generate",
    response_model=TTSGenerateResponse,
    dependencies=[Depends(enforce_tts_rate_limit)],
)
async def generate_tts(req: TTSGenerateRequest):
    if req.voice and not tts_service.is_allowed_voice(req.voice):
        raise HTTPException(status_code=422, detail="Unsupported TTS voice.")
    if req.voice is None:
        url = await tts_service.generate_story_audio(
            text=req.text,
            language=req.language,
        )
    else:
        url = await tts_service.generate_audio(
            text=req.text,
            voice=req.voice,
            language=req.language,
        )
    if not url:
        raise HTTPException(status_code=503, detail="Audio generation failed.")
    return TTSGenerateResponse(audio_url=url)
