"""Application configuration using Pydantic Settings."""

import secrets
from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables or .env."""

    APP_NAME: str = "CivicEye API"
    APP_VERSION: str = "1.0.0"

    DATABASE_URL: str = "sqlite:///./civiceye.db"

    JWT_SECRET: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    UPLOAD_DIR: str = "uploads"
    STORAGE_BACKEND: str = "local"
    CORS_ORIGINS: list[str] = ["*"]

    # Optional S3 settings when STORAGE_BACKEND="s3"
    S3_BUCKET: str | None = None
    S3_REGION: str | None = None
    S3_ENDPOINT_URL: str | None = None

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()


settings = get_settings()
