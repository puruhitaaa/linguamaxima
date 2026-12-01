import base64
import logging
from pathlib import Path

import httpx
from fastapi import HTTPException

from app.core.config import settings

logger = logging.getLogger("linguamaxima.stt")

ALLOWED_AUDIO_EXTENSIONS = {".webm", ".mp4", ".m4a", ".ogg", ".opus", ".wav", ".mp3"}
ALLOWED_AUDIO_MIME_PREFIXES = (
    "audio/webm",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/ogg",
    "audio/opus",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "video/webm",  # Chrome/MediaRecorder sometimes emits video/webm for opus tracks
)

_stt_client: httpx.AsyncClient | None = None


def _get_stt_client() -> httpx.AsyncClient:
    global _stt_client
    if _stt_client is None:
        _stt_client = httpx.AsyncClient(timeout=settings.stt_timeout_seconds)
    return _stt_client


async def close_stt_client() -> None:
    global _stt_client
    if _stt_client is not None:
        await _stt_client.aclose()
        _stt_client = None


def _normalize_iso2_language(language_code: str) -> str:
    clean = (language_code or "de").strip().lower()
    return clean.split("-")[0].split("_")[0] or "de"


def _compute_speech_telemetry(
    transcript: str,
    duration_seconds: float,
    segments: list[dict] | None = None,
) -> tuple[int, float, int]:
    """Compute word_count, words_per_minute, and long-pause count (>1.5s gap)."""
    cleaned = transcript.strip()
    words = [w for w in cleaned.split() if w]
    word_count = len(words)

    # CJK scripts without spaces: estimate word units if whitespace split yields very few tokens
    if word_count <= 2 and len(cleaned) >= 6 and " " not in cleaned:
        word_count = max(word_count, len(cleaned) // 2)

    safe_duration = max(duration_seconds, 1.0) if word_count > 0 else max(duration_seconds, 0.0)
    wpm = round((word_count / (safe_duration / 60.0)), 1) if safe_duration > 0 and word_count > 0 else 0.0

    pause_count = 0
    if segments and len(segments) > 1:
        prev_end = float(segments[0].get("end", 0.0) or 0.0)
        for seg in segments[1:]:
            seg_start = float(seg.get("start", 0.0) or 0.0)
            if seg_start - prev_end > 1.5:
                pause_count += 1
            seg_end = float(seg.get("end", seg_start) or seg_start)
            prev_end = max(prev_end, seg_end)

    return word_count, wpm, pause_count


def _validate_audio_upload(audio_bytes: bytes, filename: str, content_type: str | None) -> str:
    if not audio_bytes:
        raise HTTPException(status_code=422, detail="Audio recording is empty. Please record before submitting.")
    if len(audio_bytes) > settings.max_audio_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Audio file exceeds maximum size ({settings.max_audio_upload_bytes // 1_000_000} MB).",
        )

    ext = Path(filename or "recording.webm").suffix.lower()
    mime = (content_type or "").split(";")[0].strip().lower()

    ext_ok = ext in ALLOWED_AUDIO_EXTENSIONS if ext else False
    mime_ok = any(mime.startswith(prefix) for prefix in ALLOWED_AUDIO_MIME_PREFIXES) if mime else False

    if not (ext_ok or mime_ok):
        raise HTTPException(
            status_code=422,
            detail="Unsupported audio format. Please record using WebM, MP4/M4A, OGG, WAV, or MP3.",
        )

    resolved_ext = ext if ext in ALLOWED_AUDIO_EXTENSIONS else ".webm"
    return f"recording{resolved_ext}"


class STTService:
    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        filename: str = "recording.webm",
        content_type: str | None = "audio/webm",
        language_code: str = "de",
        vocab_hints: list[str] | None = None,
        client_duration_seconds: float | None = None,
    ) -> dict:
        """
        Transcribe learner audio using Groq whisper-large-v3-turbo (primary),
        with OpenAI Whisper or Gemini audio fallback if configured.
        """
        safe_filename = _validate_audio_upload(audio_bytes, filename, content_type)
        iso_lang = _normalize_iso2_language(language_code)
        mime_clean = (content_type or "audio/webm").split(";")[0].strip() or "audio/webm"

        hint_prompt = ""
        if vocab_hints:
            joined = ", ".join(h.strip() for h in vocab_hints if h and h.strip())
            hint_prompt = joined[:200]

        # 1. Primary: Groq Whisper
        if settings.groq_api_key:
            try:
                result = await self._transcribe_openai_compatible(
                    url="https://api.groq.com/openai/v1/audio/transcriptions",
                    api_key=settings.groq_api_key,
                    model=settings.groq_stt_model,
                    audio_bytes=audio_bytes,
                    filename=safe_filename,
                    mime_type=mime_clean,
                    iso_lang=iso_lang,
                    hint_prompt=hint_prompt,
                    provider_name="groq",
                    client_duration_seconds=client_duration_seconds,
                )
                return result
            except Exception as exc:
                logger.warning("Groq Whisper transcription failed: %s", exc)

        # 2. Secondary: OpenAI Whisper if key available
        if settings.openai_api_key:
            try:
                result = await self._transcribe_openai_compatible(
                    url="https://api.openai.com/v1/audio/transcriptions",
                    api_key=settings.openai_api_key,
                    model="whisper-1",
                    audio_bytes=audio_bytes,
                    filename=safe_filename,
                    mime_type=mime_clean,
                    iso_lang=iso_lang,
                    hint_prompt=hint_prompt,
                    provider_name="openai",
                    client_duration_seconds=client_duration_seconds,
                )
                return result
            except Exception as exc:
                logger.warning("OpenAI Whisper transcription failed: %s", exc)

        # 3. Tertiary: Gemini Multimodal Audio transcription
        if settings.gemini_api_key:
            try:
                text = await self._transcribe_with_gemini(
                    audio_bytes=audio_bytes,
                    mime_type=mime_clean,
                    iso_lang=iso_lang,
                    hint_prompt=hint_prompt,
                )
                if text:
                    duration = float(client_duration_seconds or 15.0)
                    wc, wpm, pauses = _compute_speech_telemetry(text, duration)
                    return {
                        "transcript": text,
                        "duration_seconds": round(duration, 2),
                        "word_count": wc,
                        "words_per_minute": wpm,
                        "pause_count": pauses,
                        "stt_provider": "gemini",
                        "language_detected": iso_lang,
                    }
            except Exception as exc:
                logger.warning("Gemini audio transcription failed: %s", exc)

        # 4. Offline / Test Mock Fallback
        if settings.allow_ai_mock_fallback:
            sample_text = (
                f"Hallo, heute möchte ich über das Thema sprechen. {' '.join((vocab_hints or [])[:4])}."
                if iso_lang == "de"
                else f"Hello, today I want to practice speaking using {' '.join((vocab_hints or [])[:4])}."
            )
            duration = float(client_duration_seconds or 12.0)
            wc, wpm, pauses = _compute_speech_telemetry(sample_text, duration)
            return {
                "transcript": sample_text,
                "duration_seconds": round(duration, 2),
                "word_count": wc,
                "words_per_minute": wpm,
                "pause_count": pauses,
                "stt_provider": "mock-stt",
                "language_detected": iso_lang,
            }

        raise HTTPException(
            status_code=503,
            detail="Speech-to-text is temporarily unavailable. Please verify GROQ_API_KEY configuration.",
        )

    async def _transcribe_openai_compatible(
        self,
        *,
        url: str,
        api_key: str,
        model: str,
        audio_bytes: bytes,
        filename: str,
        mime_type: str,
        iso_lang: str,
        hint_prompt: str,
        provider_name: str,
        client_duration_seconds: float | None,
    ) -> dict:
        client = _get_stt_client()
        data: dict[str, str] = {
            "model": model,
            "language": iso_lang,
            "response_format": "verbose_json",
            "temperature": "0",
        }
        if hint_prompt:
            data["prompt"] = hint_prompt

        response = await client.post(
            url,
            headers={"Authorization": f"Bearer {api_key}"},
            data=data,
            files={"file": (filename, audio_bytes, mime_type)},
        )
        response.raise_for_status()
        payload = response.json()

        transcript = str(payload.get("text", "")).strip()
        segments = payload.get("segments") if isinstance(payload.get("segments"), list) else None
        raw_duration = payload.get("duration")
        duration = (
            float(raw_duration)
            if isinstance(raw_duration, (int, float)) and raw_duration > 0
            else float(client_duration_seconds or 0.0)
        )
        if duration <= 0 and segments:
            last_end = segments[-1].get("end")
            if isinstance(last_end, (int, float)):
                duration = float(last_end)
        if duration <= 0:
            duration = 10.0

        wc, wpm, pauses = _compute_speech_telemetry(transcript, duration, segments)
        return {
            "transcript": transcript,
            "duration_seconds": round(duration, 2),
            "word_count": wc,
            "words_per_minute": wpm,
            "pause_count": pauses,
            "stt_provider": provider_name,
            "language_detected": str(payload.get("language") or iso_lang),
        }

    async def _transcribe_with_gemini(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        iso_lang: str,
        hint_prompt: str,
    ) -> str | None:
        encoded = base64.b64encode(audio_bytes).decode("ascii")
        model_id = settings.default_ai_model.split("/", 1)[-1]
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
        prompt_text = (
            f"Transcribe the spoken {iso_lang} audio verbatim. Return ONLY the plain transcript text without commentary."
        )
        if hint_prompt:
            prompt_text += f" Expected vocabulary may include: {hint_prompt}."

        client = _get_stt_client()
        res = await client.post(
            url,
            params={"key": settings.gemini_api_key},
            json={
                "contents": [
                    {
                        "parts": [
                            {"text": prompt_text},
                            {"inline_data": {"mime_type": mime_type, "data": encoded}},
                        ]
                    }
                ],
                "generationConfig": {"temperature": 0.0},
            },
        )
        res.raise_for_status()
        body = res.json()
        candidates = body.get("candidates") or []
        if not candidates:
            return None
        parts = (candidates[0].get("content") or {}).get("parts") or []
        return " ".join(str(p.get("text", "")).strip() for p in parts if p.get("text")).strip() or None

    async def analyze_pronunciation_audio(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        target_lang: str,
        origin_lang: str,
        transcript: str,
    ) -> str | None:
        """Optional Phase 3 Pronunciation & Intonation check using Gemini multimodal audio."""
        if not settings.gemini_api_key or not audio_bytes:
            return None

        mime_clean = (mime_type or "audio/webm").split(";")[0].strip() or "audio/webm"
        encoded = base64.b64encode(audio_bytes).decode("ascii")
        model_id = settings.default_ai_model.split("/", 1)[-1]
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"

        prompt_text = (
            f"You are a friendly {target_lang} pronunciation coach speaking to a native {origin_lang} learner. "
            f"Listen to this short recording (transcript: '{transcript[:400]}'). "
            f"Give 2-3 concise, encouraging sentences in {origin_lang} noting pronunciation clarity, stress/rhythm, "
            f"and 1 specific sound or intonation tip to practice next."
        )

        try:
            client = _get_stt_client()
            res = await client.post(
                url,
                params={"key": settings.gemini_api_key},
                json={
                    "contents": [
                        {
                            "parts": [
                                {"text": prompt_text},
                                {"inline_data": {"mime_type": mime_clean, "data": encoded}},
                            ]
                        }
                    ],
                    "generationConfig": {"temperature": 0.3, "maxOutputTokens": 240},
                },
            )
            res.raise_for_status()
            body = res.json()
            candidates = body.get("candidates") or []
            if not candidates:
                return None
            parts = (candidates[0].get("content") or {}).get("parts") or []
            note = " ".join(str(p.get("text", "")).strip() for p in parts if p.get("text")).strip()
            return note or None
        except Exception as exc:
            logger.warning("Gemini pronunciation analysis failed (non-fatal): %s", exc)
            return None


stt_service = STTService()
