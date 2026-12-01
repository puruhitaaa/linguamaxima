import logging
from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.core.config import Settings, settings

logger = logging.getLogger("linguamaxima.database")

class Base(DeclarativeBase):
    pass

_engine: AsyncEngine | None = None
_session_maker: async_sessionmaker[AsyncSession] | None = None
_using_sqlite_fallback: bool = False


def normalize_db_url(url: str) -> str:
    clean_url, _ = Settings.extract_asyncpg_ssl_config(url)
    return clean_url


def create_engine_instance(url: str) -> AsyncEngine:
    clean_url, ssl_args = Settings.extract_asyncpg_ssl_config(url)
    if clean_url.startswith("sqlite"):
        return create_async_engine(
            clean_url,
            echo=settings.debug,
            connect_args={"check_same_thread": False},
        )

    # In serverless environments (Vercel/Lambda/Supabase Pooler), use NullPool
    # to avoid holding persistent connections across stateless function invocations
    if settings.is_serverless or settings.db_use_null_pool:
        logger.info("Initializing PostgreSQL engine with NullPool for serverless execution.")
        connect_args: dict[str, object] = {
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0,
            **ssl_args,
        }
        return create_async_engine(
            clean_url,
            echo=settings.debug,
            poolclass=NullPool,
            pool_pre_ping=True,
            connect_args=connect_args,
        )

    engine_kwargs: dict[str, object] = {
        "echo": settings.debug,
        "pool_size": settings.db_pool_size,
        "max_overflow": settings.db_max_overflow,
        "pool_pre_ping": True,
    }
    if ssl_args:
        engine_kwargs["connect_args"] = ssl_args
    return create_async_engine(clean_url, **engine_kwargs)

def get_engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        db_url = settings.sqlite_fallback_url if _using_sqlite_fallback else settings.database_url
        _engine = create_engine_instance(db_url)
    return _engine

def get_session_maker() -> async_sessionmaker[AsyncSession]:
    global _session_maker
    if _session_maker is None:
        engine = get_engine()
        _session_maker = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _session_maker

def switch_to_sqlite():
    global _engine, _session_maker, _using_sqlite_fallback
    if not _using_sqlite_fallback:
        logger.warning(f"Switching database engine to SQLite fallback: {settings.sqlite_fallback_url}")
        if _engine is not None:
            _engine.sync_engine.dispose()
        _using_sqlite_fallback = True
        _engine = create_engine_instance(settings.sqlite_fallback_url)
        _session_maker = async_sessionmaker(
            bind=_engine,
            class_=AsyncSession,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )


async def check_db_health(
    session: AsyncSession | None = None,
    *,
    allow_fallback: bool = False,
) -> bool:
    try:
        if session is not None:
            result = await session.execute(text("SELECT 1"))
            return result.scalar() == 1
        session_maker = get_session_maker()
        async with session_maker() as local_session:
            result = await local_session.execute(text("SELECT 1"))
            return result.scalar() == 1
    except Exception as e:
        logger.warning(f"Database health check failed: {e}")
        if allow_fallback and settings.use_sqlite_fallback and not _using_sqlite_fallback:
            switch_to_sqlite()
            try:
                session_maker = get_session_maker()
                async with session_maker() as local_session:
                    result = await local_session.execute(text("SELECT 1"))
                    return result.scalar() == 1
            except Exception as e2:
                logger.error(f"Fallback DB check failed: {e2}")
                return False
        return False

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency for getting async database session in route handlers."""
    session_maker = get_session_maker()
    async with session_maker() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
