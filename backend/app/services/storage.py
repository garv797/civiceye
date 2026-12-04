"""Media storage abstraction with local filesystem and S3-compatible backends."""

import uuid
from abc import ABC, abstractmethod
from pathlib import Path

from app.core.config import settings


class StorageBackend(ABC):
    """Abstract storage backend for uploaded complaint and resolution media."""

    @abstractmethod
    def save(self, data: bytes, filename: str, subdir: str = "complaints") -> str:
        """Persist bytes and return the accessible URL or path."""

    @abstractmethod
    def delete(self, url_or_path: str) -> bool:
        """Remove stored object if it exists."""


class LocalStorageBackend(StorageBackend):
    """Saves uploaded files to UPLOAD_DIR and returns /uploads/... URLs."""

    def __init__(self, upload_dir: str | None = None) -> None:
        self.base_dir = Path(upload_dir or settings.UPLOAD_DIR)
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save(self, data: bytes, filename: str, subdir: str = "complaints") -> str:
        ext = Path(filename).suffix.lower() or ".bin"
        safe_name = f"{uuid.uuid4().hex}{ext}"
        target_dir = self.base_dir / subdir
        target_dir.mkdir(parents=True, exist_ok=True)
        target_path = target_dir / safe_name
        target_path.write_bytes(data)
        return f"/uploads/{subdir}/{safe_name}"

    def delete(self, url_or_path: str) -> bool:
        rel = url_or_path.lstrip("/")
        if rel.startswith("uploads/"):
            rel = rel[len("uploads/"):]
        target_path = self.base_dir / rel
        if target_path.exists() and target_path.is_file():
            target_path.unlink()
            return True
        return False


class S3StorageBackend(StorageBackend):
    """Cloud S3-compatible storage backend abstraction."""

    def __init__(
        self,
        bucket: str | None = None,
        region: str | None = None,
        endpoint_url: str | None = None,
    ) -> None:
        self.bucket = bucket or settings.S3_BUCKET or "civiceye-media"
        self.region = region or settings.S3_REGION or "us-east-1"
        self.endpoint_url = endpoint_url or settings.S3_ENDPOINT_URL

    def save(self, data: bytes, filename: str, subdir: str = "complaints") -> str:
        ext = Path(filename).suffix.lower() or ".bin"
        key = f"{subdir}/{uuid.uuid4().hex}{ext}"
        try:
            import boto3  # type: ignore

            client = boto3.client(
                "s3",
                region_name=self.region,
                endpoint_url=self.endpoint_url,
            )
            client.put_object(Bucket=self.bucket, Key=key, Body=data)
            if self.endpoint_url:
                return f"{self.endpoint_url.rstrip('/')}/{self.bucket}/{key}"
            return f"https://{self.bucket}.s3.{self.region}.amazonaws.com/{key}"
        except ImportError as exc:
            raise RuntimeError(
                "boto3 is required when STORAGE_BACKEND='s3'"
            ) from exc

    def delete(self, url_or_path: str) -> bool:
        return False


def get_storage_backend() -> StorageBackend:
    """Return configured storage backend instance."""
    if settings.STORAGE_BACKEND.lower() == "s3":
        return S3StorageBackend()
    return LocalStorageBackend()
