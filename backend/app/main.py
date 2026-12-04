"""FastAPI application entrypoint for CivicEye."""

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from app.api import analytics, auth, complaints, departments, notifications
from app.core.config import settings
from app.core.database import SessionLocal, get_db, init_db, is_postgres
from app.services.seed import seed_demo_data


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database schema, extensions, upload directory, and demo data."""
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    init_db()
    db = SessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-Powered Smart Civic Issue Reporting & Resolution Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure upload directory exists before mounting StaticFiles
Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Register API routers
app.include_router(auth.router)
app.include_router(complaints.router)
app.include_router(analytics.router)
app.include_router(departments.router)
app.include_router(notifications.router)


@app.get("/api/health", tags=["Health"])
def health_check() -> dict[str, Any]:
    """Return API health, database dialect, and AI engine status."""
    ai_status: dict[str, Any] = {"available": False, "engine": "not_loaded"}
    try:
        from app.services import ai_engine

        if hasattr(ai_engine, "get_model_status"):
            ai_status = ai_engine.get_model_status()
        else:
            ai_status = {"available": True, "engine": "loaded"}
    except Exception as exc:
        ai_status = {"available": False, "error": str(exc)}

    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database_dialect": "postgresql" if is_postgres() else "sqlite",
        "ai_engine": ai_status,
    }


@app.post("/api/demo/seed", tags=["Demo"])
def trigger_demo_seed(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Idempotently ensure demo departments, users, and sample complaints exist."""
    counts = seed_demo_data(db)
    return {"status": "seeded", "created": counts}
