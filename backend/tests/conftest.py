"""Pytest configuration and isolated test fixtures for CivicEye backend."""

import os
import tempfile
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Create an isolated temporary directory for SQLite DB and uploaded media
# BEFORE importing any app modules so Settings/engine bind to it.
_TEST_TMP_DIR = tempfile.TemporaryDirectory(prefix="civiceye_test_", ignore_cleanup_errors=True)
_TEST_DB_PATH = Path(_TEST_TMP_DIR.name) / "test_civiceye.db"
_TEST_UPLOAD_DIR = Path(_TEST_TMP_DIR.name) / "uploads"
_TEST_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"
os.environ["UPLOAD_DIR"] = str(_TEST_UPLOAD_DIR)
os.environ["STORAGE_BACKEND"] = "local"

from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.core.database import Base, SessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services.seed import seed_demo_data  # noqa: E402


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient backed by a fresh, seeded temporary SQLite DB."""
    Base.metadata.drop_all(bind=engine)
    init_db()
    db = SessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()

    with TestClient(app) as test_client:
        yield test_client

    engine.dispose()


@pytest.fixture()
def db_session() -> Generator:
    """Provide a direct SQLAlchemy session to the isolated test database."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
