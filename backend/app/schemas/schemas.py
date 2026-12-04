"""Pydantic v2 request and response schemas for CivicEye API."""

import re
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------------------------------------------------------------------------
# Auth & Users
# ---------------------------------------------------------------------------


class UserRegister(BaseModel):
    email: str = Field(..., max_length=255)
    full_name: str = Field(..., min_length=2, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: str = Field(default="citizen")
    department_id: int | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL_REGEX.match(v):
            raise ValueError("Invalid email address format")
        return v

    @field_validator("role")
    @classmethod
    def validate_role(cls, v: str) -> str:
        allowed = {"citizen", "official", "admin"}
        if v not in allowed:
            raise ValueError(f"Role must be one of {sorted(allowed)}")
        return v


class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: str
    department_id: int | None = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------------------------------------------------------------------------
# Departments
# ---------------------------------------------------------------------------


class DepartmentStaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str


class DepartmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str | None = None
    staff: list[DepartmentStaffOut] = []


# ---------------------------------------------------------------------------
# AI Analysis & Duplicate Detection
# ---------------------------------------------------------------------------


class DuplicateCandidate(BaseModel):
    complaint_id: int
    complaint_code: str
    title: str
    category: str
    distance_meters: float
    hash_distance: int
    similarity_score: float


class AnalyzeMediaResponse(BaseModel):
    analysis: dict[str, Any]
    potential_duplicates: list[DuplicateCandidate] = []


# ---------------------------------------------------------------------------
# Complaints
# ---------------------------------------------------------------------------


class ComplaintCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str | None = None
    category: str = Field(default="other")
    severity: str = Field(default="Medium")
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    address: str | None = None
    media_url: str | None = None
    media_type: str | None = "image"
    ai_detections: dict[str, Any] | None = None
    ai_confidence: float | None = None
    image_phash: str | None = None
    duplicate_of_id: int | None = None


class ComplaintHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    complaint_id: int
    changed_by_id: int | None = None
    changed_by_name: str | None = None
    old_status: str | None = None
    new_status: str
    note: str | None = None
    created_at: datetime


class ComplaintOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    complaint_code: str
    title: str
    description: str | None = None
    category: str
    status: str
    severity: str
    priority_score: float
    latitude: float
    longitude: float
    address: str | None = None
    media_url: str | None = None
    media_type: str | None = None
    resolution_media_url: str | None = None
    ai_detections: dict[str, Any] | None = None
    ai_confidence: float | None = None
    image_phash: str | None = None
    duplicate_of_id: int | None = None
    duplicate_count: int = 0
    upvote_count: int = 0
    reporter_id: int | None = None
    department_id: int | None = None
    department_name: str | None = None
    assigned_to_id: int | None = None
    assigned_to_name: str | None = None
    is_demo: bool = False
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None
    user_has_upvoted: bool = False


class ComplaintDetailOut(ComplaintOut):
    history: list[ComplaintHistoryOut] = []


class ComplaintAssign(BaseModel):
    department_id: int | None = None
    assigned_to_id: int | None = None
    note: str | None = None


class ComplaintStatusUpdate(BaseModel):
    status: str
    note: str | None = None


class UpvoteResponse(BaseModel):
    complaint_id: int
    upvote_count: int
    upvoted: bool


# ---------------------------------------------------------------------------
# Analytics
# ---------------------------------------------------------------------------


class MonthlyTrendItem(BaseModel):
    month: str
    total: int
    resolved: int


class DepartmentPerfItem(BaseModel):
    department_id: int
    department_name: str
    department_code: str
    total: int
    resolved: int
    pending: int
    avg_resolution_hours: float | None = None


class HeatmapPoint(BaseModel):
    latitude: float
    longitude: float
    weight: float
    category: str
    severity: str
    complaint_code: str


class AnalyticsOverviewOut(BaseModel):
    total: int
    resolved: int
    pending: int
    avg_resolution_hours: float
    by_category: dict[str, int]
    by_severity: dict[str, int]
    by_status: dict[str, int]
    monthly_trends: list[MonthlyTrendItem]
    department_performance: list[DepartmentPerfItem]
    heatmap_points: list[HeatmapPoint]


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    complaint_id: int | None = None
    message: str
    is_read: bool
    created_at: datetime
