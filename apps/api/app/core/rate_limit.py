import logging
import time
from collections import deque

import httpx
from fastapi import HTTPException, Request

from app.core.config import settings

logger = logging.getLogger("linguamaxima.rate_limit")


class SlidingWindowRateLimiter:
    """Bounded per-client sliding-window rate limiter with LRU & TTL eviction."""

    def __init__(self, window_seconds: int = 60, max_keys: int = 10_000) -> None:
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._buckets: dict[str, deque[float]] = {}

    def _prune(self, cutoff: float) -> None:
        stale = [
            key
            for key, bucket in self._buckets.items()
            if not bucket or bucket[-1] < cutoff
        ]
        for key in stale:
            del self._buckets[key]

    def check(self, key: str, limit: int) -> None:
        if limit <= 0:
            return
        now = time.monotonic()
        cutoff = now - self.window_seconds

        bucket = self._buckets.pop(key, None)
        if bucket is None:
            if len(self._buckets) >= self.max_keys:
                self._prune(cutoff)
                while len(self._buckets) >= self.max_keys:
                    oldest_key = next(iter(self._buckets))
                    del self._buckets[oldest_key]
            bucket = deque()
        else:
            while bucket and bucket[0] < cutoff:
                bucket.popleft()

        self._buckets[key] = bucket

        if len(bucket) >= limit:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please wait a minute before trying again.",
                headers={"Retry-After": str(self.window_seconds)},
            )
        bucket.append(now)

    def reset(self) -> None:
        self._buckets.clear()


generation_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)
tts_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)
speaking_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)

_redis_client: httpx.AsyncClient | None = None


def _get_redis_client() -> httpx.AsyncClient:
    global _redis_client
    if _redis_client is None:
        _redis_client = httpx.AsyncClient(timeout=2.0)
    return _redis_client


async def close_rate_limit_client() -> None:
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


def extract_client_ip(request: Request) -> str:
    if settings.trust_proxy_headers or settings.is_serverless:
        forwarded_for = request.headers.get("x-forwarded-for", "")
        if forwarded_for:
            first_ip = forwarded_for.split(",")[0].strip()
            if first_ip:
                return first_ip
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            return real_ip
    return request.client.host if request.client else "unknown"


async def _check_upstash_rate_limit(
    bucket_key: str,
    limit: int,
    window_seconds: int = 60,
) -> bool:
    """Return True if distributed check succeeded & allowed; False if Redis unconfigured/unavailable."""
    if not settings.upstash_redis_rest_url or not settings.upstash_redis_rest_token:
        return False

    now_ms = int(time.time() * 1000)
    cutoff_ms = now_ms - window_seconds * 1000
    member = f"{now_ms}:{id(bucket_key)}"
    redis_key = f"rl:{bucket_key}"
    url = f"{settings.upstash_redis_rest_url.rstrip('/')}/pipeline"
    commands = [
        ["ZREMRANGEBYSCORE", redis_key, "0", str(cutoff_ms)],
        ["ZCARD", redis_key],
        ["ZADD", redis_key, str(now_ms), member],
        ["EXPIRE", redis_key, str(window_seconds + 5)],
    ]

    try:
        client = _get_redis_client()
        response = await client.post(
            url,
            headers={"Authorization": f"Bearer {settings.upstash_redis_rest_token}"},
            json=commands,
        )
        response.raise_for_status()
        results = response.json()
        current_count = int(results[1]["result"])
        if current_count >= limit:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please wait a minute before trying again.",
                headers={"Retry-After": str(window_seconds)},
            )
        return True
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Distributed rate limit check failed, falling back to local limiter: %s", exc)
        return False


async def _enforce_bucket(
    group: str,
    request: Request,
    limit: int,
    fallback_limiter: SlidingWindowRateLimiter,
) -> None:
    if limit <= 0:
        return
    client_ip = extract_client_ip(request)
    bucket_key = f"{group}:{client_ip}"
    if await _check_upstash_rate_limit(bucket_key, limit):
        return
    fallback_limiter.check(bucket_key, limit)


async def enforce_ai_rate_limit(request: Request) -> None:
    await _enforce_bucket(
        "ai_generation",
        request,
        settings.generation_rate_limit,
        generation_rate_limiter,
    )


async def enforce_tts_rate_limit(request: Request) -> None:
    await _enforce_bucket(
        "tts",
        request,
        settings.tts_rate_limit,
        tts_rate_limiter,
    )


async def enforce_speaking_rate_limit(request: Request) -> None:
    await _enforce_bucket(
        "speaking",
        request,
        settings.speaking_rate_limit,
        speaking_rate_limiter,
    )


async def enforce_generation_rate_limit(request: Request) -> None:
    await enforce_ai_rate_limit(request)
