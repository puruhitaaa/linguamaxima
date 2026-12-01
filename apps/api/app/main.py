import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import check_db_health, get_db
from app.core.rate_limit import close_rate_limit_client
from app.services.image_service import close_image_client
from app.services.stt_service import close_stt_client

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("linguamaxima")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup actions
    logger.info(
        f"Initializing LinguaMaxima API (Serverless Mode: {settings.is_serverless}, "
        f"Storage: {settings.audio_storage_backend})..."
    )

    # Ensure local media dirs only if local storage is used
    if not settings.is_serverless or settings.audio_storage_backend == "local":
        try:
            settings.media_dir.mkdir(parents=True, exist_ok=True)
            settings.audio_dir.mkdir(parents=True, exist_ok=True)
            settings.images_dir.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            logger.warning(f"Could not create media directories: {e}")

    await check_db_health(allow_fallback=True)
    if not settings.debug and not settings.api_admin_token:
        logger.warning(
            "API_ADMIN_TOKEN is not set; destructive routes remain unprotected."
        )

    logger.info("LinguaMaxima API ready.")
    yield
    # Shutdown actions
    logger.info("Shutting down LinguaMaxima API...")
    await close_rate_limit_client()
    await close_image_client()
    await close_stt_client()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None,
    openapi_url="/openapi.json" if settings.debug else None,
)


class RequestLimitAndHeadersMiddleware(BaseHTTPMiddleware):
    """Enforce request body size bounds, security headers, and immutable media caching."""

    async def dispatch(self, request, call_next):
        if request.method in {"POST", "PUT", "PATCH"}:
            max_bytes = (
                settings.max_audio_upload_bytes
                if request.url.path.startswith("/api/v1/speaking/transcribe")
                else settings.max_request_body_bytes
            )
            content_length = request.headers.get("content-length")
            if content_length:
                try:
                    if int(content_length) > max_bytes:
                        return JSONResponse(
                            status_code=413,
                            content={"detail": "Request payload too large."},
                        )
                except ValueError:
                    return JSONResponse(
                        status_code=400,
                        content={"detail": "Invalid Content-Length header."},
                    )

        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.url.path.startswith(("/media/", "/api/v1/media/")) and response.status_code < 400:
            response.headers.setdefault(
                "Cache-Control",
                "public, max-age=31536000, immutable",
            )
        return response


app.add_middleware(RequestLimitAndHeadersMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1024)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
    expose_headers=["X-Total-Count", "X-Page", "X-Limit"],
)

# Mount local media static files if directory exists
try:
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    app.mount(
        "/api/v1/media",
        StaticFiles(directory=str(settings.media_dir)),
        name="media",
    )
except Exception as e:
    logger.info(f"Local static media mount skipped (e.g. serverless environment): {e}")

# Include v1 router
app.include_router(api_router)

@app.get("/health", tags=["Health"])
@app.get("/api/v1/health", tags=["Health"])
async def health_check(db: AsyncSession = Depends(get_db)):
    db_ok = await check_db_health(db)
    payload: dict[str, object] = {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
    }
    if settings.debug:
        payload["version"] = settings.app_version
        payload["is_serverless"] = settings.is_serverless
        payload["storage_backend"] = settings.audio_storage_backend
    return JSONResponse(status_code=200 if db_ok else 503, content=payload)
