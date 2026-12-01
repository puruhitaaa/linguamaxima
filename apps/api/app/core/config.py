import os
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # App Metadata
    app_name: str = "LinguaMaxima API"
    app_version: str = "1.0.0"
    debug: bool = False

    # Serverless & Execution Mode
    is_serverless: bool = bool(
        os.getenv("VERCEL") == "1"
        or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
        or os.getenv("IS_SERVERLESS", "").lower() in ("true", "1")
    )

    # Database
    database_url: str = "postgresql+asyncpg://linguamaxima:linguamaxima@localhost:5433/linguamaxima"
    sqlite_fallback_url: str = f"sqlite+aiosqlite:///{'/tmp' if os.getenv('VERCEL') == '1' else BASE_DIR}/linguamaxima.db"
    use_sqlite_fallback: bool = not bool(
        os.getenv("VERCEL") == "1"
        or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
        or os.getenv("IS_SERVERLESS", "").lower() in ("true", "1")
    )
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_use_null_pool: bool = False

    @staticmethod
    def extract_asyncpg_ssl_config(url: str) -> tuple[str, dict[str, object]]:
        """Normalize an async DB URL and extract explicit SSL connect_args for asyncpg."""
        import ssl

        if not url:
            return url, {}
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql://") and not url.startswith("postgresql+"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        elif url.startswith("sqlite://") and not url.startswith("sqlite+"):
            url = url.replace("sqlite://", "sqlite+aiosqlite://", 1)

        connect_args: dict[str, object] = {}
        if "asyncpg" in url and "?" in url:
            parsed = urlparse(url)
            if parsed.query:
                query_params = parse_qs(parsed.query)
                clean_params: dict[str, list[str]] = {}
                ssl_mode: str | None = None
                for k, val in query_params.items():
                    mode = val[0] if isinstance(val, list) and val else str(val)
                    if k in {"sslmode", "ssl"}:
                        ssl_mode = mode.lower()
                    elif k in {"channel_binding", "target_session_attrs", "gssencmode"}:
                        continue
                    else:
                        clean_params[k] = val

                if ssl_mode in {"verify-full", "verify-ca"}:
                    ctx = ssl.create_default_context()
                    if ssl_mode == "verify-ca":
                        ctx.check_hostname = False
                    connect_args["ssl"] = ctx
                elif ssl_mode in {"require", "prefer", "true", "1"}:
                    connect_args["ssl"] = "require"
                elif ssl_mode in {"disable", "false", "0"}:
                    connect_args["ssl"] = False

                new_query = urlencode(clean_params, doseq=True)
                url = urlunparse(parsed._replace(query=new_query))

        return url, connect_args

    @field_validator("database_url", mode="before")
    @classmethod
    def assemble_database_url(cls, v: str) -> str:
        if isinstance(v, str):
            if v.startswith("postgres://"):
                v = v.replace("postgres://", "postgresql+asyncpg://", 1)
            elif v.startswith("postgresql://") and not v.startswith("postgresql+"):
                v = v.replace("postgresql://", "postgresql+asyncpg://", 1)
            elif v.startswith("sqlite://") and not v.startswith("sqlite+"):
                v = v.replace("sqlite://", "sqlite+aiosqlite://", 1)

            if "asyncpg" in v and "?" in v:
                parsed = urlparse(v)
                if parsed.query:
                    query_params = parse_qs(parsed.query)
                    clean_params = {}
                    for k, val in query_params.items():
                        if k == "sslmode":
                            mode = (val[0] if isinstance(val, list) and val else str(val)).lower()
                            if mode in ("verify-full", "verify-ca"):
                                clean_params["ssl"] = [mode]
                            elif mode in ("require", "prefer"):
                                clean_params["ssl"] = ["require"]
                            elif mode == "disable":
                                clean_params["ssl"] = ["disable"]
                        elif k == "ssl":
                            clean_params["ssl"] = val
                        elif k in {"channel_binding", "target_session_attrs", "gssencmode"}:
                            continue
                        else:
                            clean_params[k] = val
                    new_query = urlencode(clean_params, doseq=True)
                    v = urlunparse(parsed._replace(query=new_query))
        return v

    # CORS
    cors_origins: list[str] | str = [
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: str | list[str]) -> list[str]:
        import json

        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        return [str(i).strip().rstrip("/") for i in parsed if str(i).strip()]
                except json.JSONDecodeError:
                    pass
            return [i.strip().rstrip("/") for i in raw.split(",") if i.strip()]
        elif isinstance(v, list):
            return [str(i).strip().rstrip("/") for i in v if str(i).strip()]
        return ["http://localhost:3001", "http://127.0.0.1:3001"]

    # AI Configuration (via LiteLLM)
    default_ai_model: str = "gemini/gemini-3.1-flash-lite"
    fallback_ai_model: str = "groq/openai/gpt-oss-120b"
    ai_timeout_seconds: int = 30
    allow_ai_mock_fallback: bool = False

    # API Keys
    gemini_api_key: str = ""
    groq_api_key: str = ""
    openai_api_key: str = ""
    pixabay_api_key: str = ""
    pexels_api_key: str = ""

    # TTS Settings
    tts_provider: str = "edge-tts"
    default_target_voice: str = "de-DE-ConradNeural"
    default_origin_voice: str = "id-ID-ArdiNeural"

    # STT & Speaking Practice Settings
    stt_provider: str = "groq"
    groq_stt_model: str = "whisper-large-v3-turbo"
    stt_timeout_seconds: int = 30
    max_audio_upload_bytes: int = 4_000_000
    speaking_rate_limit: int = 15

    # Storage Backend Configuration ("local" | "r2" | "s3")
    audio_storage_backend: str = "local"

    # Cloudflare R2 / S3 Configuration
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = "linguamaxima-audio"
    r2_public_url_prefix: str = ""  # e.g., "https://pub-xxx.r2.dev" or custom domain

    # Local Media Storage
    media_dir: Path = BASE_DIR / "media"
    audio_dir: Path = BASE_DIR / "media" / "audio"
    images_dir: Path = BASE_DIR / "media" / "images"

    # Generation Rate Limit (per minute) & Security
    generation_rate_limit: int = 10
    tts_rate_limit: int = 30
    api_admin_token: str = ""
    protect_destructive_routes: bool = True
    protect_ai_generation: bool = False
    trust_proxy_headers: bool = False
    max_request_body_bytes: int = 256_000
    upstash_redis_rest_url: str = ""
    upstash_redis_rest_token: str = ""

settings = Settings()
