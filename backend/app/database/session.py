"""SQLAlchemy DeclarativeBase, session management, and DB health checks."""

from collections.abc import Generator

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Shared SQLAlchemy declarative base for domain models."""


_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def normalize_database_url(database_url: str) -> str:
    """Ensure PostgreSQL URLs use psycopg3 even when providers emit postgres(ql)://."""
    cleaned = database_url.strip()
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


def reset_db_state() -> None:
    """Dispose cached engine/session factory (useful for configuration reloads/tests)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


def get_engine() -> Engine:
    """Create or return the cached SQLAlchemy engine from DATABASE_URL."""
    global _engine
    if _engine is None:
        settings = get_settings()
        if not settings.DATABASE_URL:
            raise RuntimeError(
                "DATABASE_URL is not configured. Set it in .env before opening database sessions."
            )
        db_url = normalize_database_url(settings.DATABASE_URL)
        connect_args: dict[str, object] = {}
        engine_kwargs: dict[str, object] = {
            "pool_pre_ping": True,
            "future": True,
            "connect_args": connect_args,
        }
        if db_url.startswith("sqlite"):
            connect_args["check_same_thread"] = False
        else:
            # Recycle pooled Postgres connections every 5 min to survive serverless idle suspension cleanly.
            engine_kwargs["pool_recycle"] = 300
        _engine = create_engine(db_url, **engine_kwargs)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Create or return the cached SQLAlchemy sessionmaker."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )
    return _session_factory


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session."""
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()


def check_database_health() -> tuple[bool, str]:
    """Verify PostgreSQL connectivity by executing a lightweight SELECT 1 query."""
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True, "connected"
    except RuntimeError as exc:
        return False, str(exc)
    except SQLAlchemyError:
        return False, "database connection failed"
