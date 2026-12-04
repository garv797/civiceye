"""Database engine, session management, and PostGIS/SQLite compatibility."""

from collections.abc import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, declarative_base, sessionmaker

from app.core.config import settings


def is_postgres(database_url: str | None = None) -> bool:
    """Return True when the configured database URL targets PostgreSQL."""
    url = database_url or settings.DATABASE_URL
    return url.startswith("postgresql")


def _build_engine():
    url = settings.DATABASE_URL
    if url.startswith("sqlite"):
        return create_engine(
            url,
            connect_args={"check_same_thread": False},
            future=True,
        )
    return create_engine(
        url,
        pool_pre_ping=True,
        future=True,
    )


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def make_point_geom(latitude: float, longitude: float) -> str:
    """Return a PostGIS EWKT or SQLite WKT point string for (lat, lon)."""
    if is_postgres():
        return f"SRID=4326;POINT({longitude} {latitude})"
    return f"POINT({longitude} {latitude})"


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Initialize database extensions (PostGIS on Postgres) and create tables."""
    if is_postgres():
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))

    # Import models so all tables are registered on Base.metadata before create_all.
    from app.models import domain  # noqa: F401

    Base.metadata.create_all(bind=engine)
