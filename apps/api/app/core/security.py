import secrets

from fastapi import HTTPException, Request, status

from app.core.config import settings


def _verify_bearer_token(request: Request, expected_token: str) -> None:
    auth_header = request.headers.get("authorization", "")
    scheme, _, provided = auth_header.partition(" ")
    if (
        scheme.lower() != "bearer"
        or not provided
        or not secrets.compare_digest(provided.strip(), expected_token)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing authorization token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def require_destructive_access(request: Request) -> None:
    """Enforce admin Bearer token on destructive operations when configured."""
    if not settings.protect_destructive_routes:
        return
    if not settings.api_admin_token:
        return
    _verify_bearer_token(request, settings.api_admin_token)


async def require_ai_access(request: Request) -> None:
    """Enforce admin Bearer token on AI generation routes only when enabled."""
    if not settings.protect_ai_generation:
        return
    if not settings.api_admin_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI generation protection is enabled but API_ADMIN_TOKEN is not configured.",
        )
    _verify_bearer_token(request, settings.api_admin_token)
