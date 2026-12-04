"""SQLAlchemy ORM models for CivicEye."""

from datetime import datetime, timezone
from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, is_postgres

if is_postgres():
    from geoalchemy2 import Geometry

    LocationGeomType = Geometry("POINT", srid=4326)
else:
    # Store WKT string on SQLite so local dev/tests run without spatialite.
    LocationGeomType = Text


def utcnow() -> datetime:
    """Return current UTC timestamp."""
    return datetime.now(timezone.utc)


class Department(Base):
    """Municipal department responsible for resolving civic issues."""

    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), unique=True, nullable=False)
    code = Column(String(50), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)

    staff = relationship("User", back_populates="department")
    complaints = relationship("Complaint", back_populates="department")


class User(Base):
    """Registered user (citizen, department official, or administrator)."""

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default="citizen", index=True)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    department = relationship("Department", back_populates="staff")
    reported_complaints = relationship(
        "Complaint",
        foreign_keys="Complaint.reporter_id",
        back_populates="reporter",
    )
    assigned_complaints = relationship(
        "Complaint",
        foreign_keys="Complaint.assigned_to_id",
        back_populates="assigned_to",
    )
    notifications = relationship(
        "Notification",
        back_populates="user",
        cascade="all, delete-orphan",
    )


class Complaint(Base):
    """Civic issue report with geospatial location, AI detections, and workflow state."""

    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    complaint_code = Column(String(32), unique=True, index=True, nullable=False)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(64), nullable=False, default="other", index=True)
    status = Column(String(32), nullable=False, default="Reported", index=True)
    severity = Column(String(32), nullable=False, default="Medium", index=True)
    priority_score = Column(Float, nullable=False, default=50.0, index=True)

    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    location_geom = Column(LocationGeomType, nullable=True)
    address = Column(String(512), nullable=True)

    media_url = Column(String(512), nullable=True)
    media_type = Column(String(32), nullable=True, default="image")
    resolution_media_url = Column(String(512), nullable=True)

    ai_detections = Column(JSON, nullable=True)
    ai_confidence = Column(Float, nullable=True)
    image_phash = Column(String(64), nullable=True, index=True)

    duplicate_of_id = Column(Integer, ForeignKey("complaints.id"), nullable=True)
    duplicate_count = Column(Integer, nullable=False, default=0)
    upvote_count = Column(Integer, nullable=False, default=0)

    reporter_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=True)
    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    is_demo = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = Column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    reporter = relationship(
        "User", foreign_keys=[reporter_id], back_populates="reported_complaints"
    )
    department = relationship("Department", back_populates="complaints")
    assigned_to = relationship(
        "User", foreign_keys=[assigned_to_id], back_populates="assigned_complaints"
    )
    duplicate_of = relationship("Complaint", remote_side=[id])
    history = relationship(
        "ComplaintHistory",
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintHistory.created_at.asc()",
    )
    upvotes = relationship(
        "Upvote",
        back_populates="complaint",
        cascade="all, delete-orphan",
    )


class ComplaintHistory(Base):
    """Audit trail of status transitions and notes for a complaint."""

    __tablename__ = "complaint_history"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(
        Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    changed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    old_status = Column(String(32), nullable=True)
    new_status = Column(String(32), nullable=False)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    complaint = relationship("Complaint", back_populates="history")
    changed_by = relationship("User")


class Upvote(Base):
    """Unique citizen upvote on a complaint."""

    __tablename__ = "upvotes"
    __table_args__ = (
        UniqueConstraint("complaint_id", "user_id", name="uq_upvote_complaint_user"),
    )

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(
        Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    complaint = relationship("Complaint", back_populates="upvotes")


class Notification(Base):
    """In-app notification for complaint status updates and assignments."""

    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    complaint_id = Column(
        Integer, ForeignKey("complaints.id", ondelete="CASCADE"), nullable=True
    )
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    user = relationship("User", back_populates="notifications")
