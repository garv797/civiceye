"""Complaints CRUD, AI analysis, duplicate linking, upvoting, and workflow endpoints."""

import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db, make_point_geom
from app.core.security import get_current_user, get_optional_user, require_roles
from app.models.domain import (
    Complaint,
    ComplaintHistory,
    Department,
    Notification,
    Upvote,
    User,
)
from app.schemas.schemas import (
    AnalyzeMediaResponse,
    ComplaintAssign,
    ComplaintCreate,
    ComplaintDetailOut,
    ComplaintHistoryOut,
    ComplaintOut,
    UpvoteResponse,
)
from app.services.seed import CATEGORY_TO_DEPT_CODE
from app.services.storage import get_storage_backend

router = APIRouter(prefix="/api/complaints", tags=["Complaints"])

ALLOWED_STATUSES = {"Reported", "Verified", "Assigned", "In Progress", "Resolved"}
ALLOWED_SEVERITIES = {"Low", "Medium", "High", "Critical"}
SEVERITY_BASE_SCORE = {
    "Critical": 88.0,
    "High": 72.0,
    "Medium": 52.0,
    "Low": 32.0,
}


def compute_priority_score(
    severity: str,
    ai_confidence: float | None = None,
    upvote_count: int = 0,
    duplicate_count: int = 0,
) -> float:
    """Compute a 0-100 priority score from severity, AI confidence, upvotes, and duplicates."""
    base = SEVERITY_BASE_SCORE.get(severity, 50.0)
    conf_bonus = (ai_confidence or 0.0) * 5.0
    upvote_bonus = min(upvote_count * 0.5, 8.0)
    dup_bonus = min(duplicate_count * 2.0, 8.0)
    return round(min(100.0, base + conf_bonus + upvote_bonus + dup_bonus), 2)


def _detect_media_type(upload: UploadFile) -> str:
    ct = (upload.content_type or "").lower()
    name = (upload.filename or "").lower()
    if ct.startswith("video/") or name.endswith((".mp4", ".mov", ".avi", ".webm", ".mkv")):
        return "video"
    return "image"


def _analyze_bytes(data: bytes, filename: str, media_type: str) -> dict[str, Any]:
    """Write uploaded bytes to a temporary file and run ai_engine.analyze_media."""
    from app.services import ai_engine

    suffix = Path(filename).suffix.lower() or (".mp4" if media_type == "video" else ".jpg")
    tmp_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(data)
            tmp_path = tmp.name
        return ai_engine.analyze_media(tmp_path, media_type=media_type)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def _serialize_complaint(
    complaint: Complaint,
    upvoted_ids: set[int] | None = None,
) -> ComplaintOut:
    return ComplaintOut(
        id=complaint.id,
        complaint_code=complaint.complaint_code,
        title=complaint.title,
        description=complaint.description,
        category=complaint.category,
        status=complaint.status,
        severity=complaint.severity,
        priority_score=complaint.priority_score,
        latitude=complaint.latitude,
        longitude=complaint.longitude,
        address=complaint.address,
        media_url=complaint.media_url,
        media_type=complaint.media_type,
        resolution_media_url=complaint.resolution_media_url,
        ai_detections=complaint.ai_detections,
        ai_confidence=complaint.ai_confidence,
        image_phash=complaint.image_phash,
        duplicate_of_id=complaint.duplicate_of_id,
        duplicate_count=complaint.duplicate_count,
        upvote_count=complaint.upvote_count,
        reporter_id=complaint.reporter_id,
        department_id=complaint.department_id,
        department_name=complaint.department.name if complaint.department else None,
        assigned_to_id=complaint.assigned_to_id,
        assigned_to_name=complaint.assigned_to.full_name if complaint.assigned_to else None,
        is_demo=complaint.is_demo,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
        resolved_at=complaint.resolved_at,
        user_has_upvoted=(complaint.id in upvoted_ids) if upvoted_ids else False,
    )


def _serialize_complaint_detail(
    complaint: Complaint,
    upvoted_ids: set[int] | None = None,
) -> ComplaintDetailOut:
    base = _serialize_complaint(complaint, upvoted_ids=upvoted_ids)
    history_items = [
        ComplaintHistoryOut(
            id=h.id,
            complaint_id=h.complaint_id,
            changed_by_id=h.changed_by_id,
            changed_by_name=h.changed_by.full_name if h.changed_by else None,
            old_status=h.old_status,
            new_status=h.new_status,
            note=h.note,
            created_at=h.created_at,
        )
        for h in complaint.history
    ]
    return ComplaintDetailOut(**base.model_dump(), history=history_items)


@router.post("/analyze", response_model=AnalyzeMediaResponse)
async def analyze_complaint_media(
    file: UploadFile = File(...),
    latitude: float | None = Form(None),
    longitude: float | None = Form(None),
    db: Session = Depends(get_db),
) -> AnalyzeMediaResponse:
    """Run YOLO + OpenCV civic issue detection and duplicate proximity check."""
    from app.services import duplicate

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )

    media_type = _detect_media_type(file)
    analysis = _analyze_bytes(
        file_bytes,
        filename=file.filename or "upload.jpg",
        media_type=media_type,
    )

    potential_duplicates: list[dict[str, Any]] = []
    if latitude is not None and longitude is not None and analysis.get("image_phash"):
        potential_duplicates = duplicate.find_potential_duplicates(
            db=db,
            latitude=latitude,
            longitude=longitude,
            image_phash=analysis["image_phash"],
            category=analysis.get("predicted_category") or "other",
        )

    return AnalyzeMediaResponse(
        analysis=analysis,
        potential_duplicates=potential_duplicates,
    )


@router.post("", response_model=ComplaintDetailOut, status_code=status.HTTP_201_CREATED)
async def create_complaint(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ComplaintDetailOut:
    """Create a new civic complaint via JSON or multipart/form-data."""
    from app.services import ai_engine, duplicate

    content_type = request.headers.get("content-type", "").lower()
    uploaded_bytes: bytes | None = None
    uploaded_filename: str | None = None
    uploaded_media_type: str = "image"

    try:
        if "application/json" in content_type:
            raw = await request.json()
            payload = ComplaintCreate(**raw)
        else:
            form = await request.form()
            raw_ai = form.get("ai_detections")
            parsed_ai: dict[str, Any] | None = None
            if isinstance(raw_ai, str) and raw_ai.strip():
                try:
                    parsed_ai = json.loads(raw_ai)
                except json.JSONDecodeError:
                    parsed_ai = None

            file_obj = form.get("file")
            if file_obj is not None and hasattr(file_obj, "read"):
                uploaded_bytes = await file_obj.read()
                uploaded_filename = getattr(file_obj, "filename", None) or "upload.jpg"
                uploaded_media_type = _detect_media_type(file_obj)

            payload = ComplaintCreate(
                title=str(form.get("title", "")),
                description=str(form["description"]) if form.get("description") else None,
                category=str(form.get("category") or "other"),
                severity=str(form.get("severity") or "Medium"),
                latitude=float(form.get("latitude", 0.0)),
                longitude=float(form.get("longitude", 0.0)),
                address=str(form["address"]) if form.get("address") else None,
                media_url=str(form["media_url"]) if form.get("media_url") else None,
                media_type=str(form.get("media_type") or uploaded_media_type),
                ai_detections=parsed_ai,
                ai_confidence=(
                    float(form["ai_confidence"]) if form.get("ai_confidence") else None
                ),
                image_phash=str(form["image_phash"]) if form.get("image_phash") else None,
                duplicate_of_id=(
                    int(form["duplicate_of_id"]) if form.get("duplicate_of_id") else None
                ),
            )
    except (ValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    # Save uploaded media and run AI analysis if not already performed
    media_url = payload.media_url
    ai_detections = payload.ai_detections
    ai_confidence = payload.ai_confidence
    image_phash = payload.image_phash
    category = payload.category
    severity = payload.severity if payload.severity in ALLOWED_SEVERITIES else "Medium"

    if uploaded_bytes:
        storage = get_storage_backend()
        media_url = storage.save(uploaded_bytes, uploaded_filename or "upload.jpg", subdir="complaints")
        if ai_detections is None:
            analysis = _analyze_bytes(
                uploaded_bytes,
                filename=uploaded_filename or "upload.jpg",
                media_type=uploaded_media_type,
            )
            ai_detections = analysis
            ai_confidence = analysis.get("confidence")
            image_phash = analysis.get("image_phash")
            if category == "other" and analysis.get("predicted_category"):
                category = analysis["predicted_category"]
            if analysis.get("severity") in ALLOWED_SEVERITIES:
                severity = analysis["severity"]

    # Duplicate linking
    duplicate_of_id = payload.duplicate_of_id
    if duplicate_of_id is not None:
        parent = db.query(Complaint).filter(Complaint.id == duplicate_of_id).first()
        if parent:
            parent.duplicate_count += 1
            parent.priority_score = compute_priority_score(
                severity=parent.severity,
                ai_confidence=parent.ai_confidence,
                upvote_count=parent.upvote_count,
                duplicate_count=parent.duplicate_count,
            )
        else:
            duplicate_of_id = None
    elif image_phash:
        candidates = duplicate.find_potential_duplicates(
            db=db,
            latitude=payload.latitude,
            longitude=payload.longitude,
            image_phash=image_phash,
            category=category,
        )
        if candidates and candidates[0].get("similarity_score", 0.0) >= 0.85:
            best_id = candidates[0]["complaint_id"]
            parent = db.query(Complaint).filter(Complaint.id == best_id).first()
            if parent:
                duplicate_of_id = parent.id
                parent.duplicate_count += 1
                parent.priority_score = compute_priority_score(
                    severity=parent.severity,
                    ai_confidence=parent.ai_confidence,
                    upvote_count=parent.upvote_count,
                    duplicate_count=parent.duplicate_count,
                )

    # Department auto-routing
    dept_code = CATEGORY_TO_DEPT_CODE.get(category, "GENERAL")
    dept = db.query(Department).filter(Department.code == dept_code).first()

    year = datetime.now(timezone.utc).year
    complaint_code = f"CE-{year}-{uuid.uuid4().hex[:6].upper()}"
    priority_score = compute_priority_score(
        severity=severity,
        ai_confidence=ai_confidence,
    )

    complaint = Complaint(
        complaint_code=complaint_code,
        title=payload.title,
        description=payload.description,
        category=category,
        status="Reported",
        severity=severity,
        priority_score=priority_score,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_geom=make_point_geom(payload.latitude, payload.longitude),
        address=payload.address,
        media_url=media_url,
        media_type=payload.media_type or uploaded_media_type,
        ai_detections=ai_detections,
        ai_confidence=ai_confidence,
        image_phash=image_phash,
        duplicate_of_id=duplicate_of_id,
        reporter_id=current_user.id if current_user else None,
        department_id=dept.id if dept else None,
        is_demo=False,
    )
    db.add(complaint)
    db.flush()

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            changed_by_id=current_user.id if current_user else None,
            old_status=None,
            new_status="Reported",
            note="Complaint submitted via CivicEye portal.",
        )
    )

    if current_user:
        db.add(
            Notification(
                user_id=current_user.id,
                complaint_id=complaint.id,
                message=f"Complaint {complaint.complaint_code} submitted and routed to {dept.name if dept else 'General Infrastructure'}.",
            )
        )

    db.commit()
    db.refresh(complaint)
    return _serialize_complaint_detail(complaint)


@router.get("", response_model=list[ComplaintOut])
def list_complaints(
    category: str | None = None,
    severity: str | None = None,
    status_filter: str | None = Query(None, alias="status"),
    search: str | None = None,
    demo_only: bool = False,
    exclude_demo: bool = False,
    sort_by: str = Query("priority", pattern="^(priority|recent|upvotes)$"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> list[ComplaintOut]:
    """List complaints with filtering, search, demo toggle, and sorting."""
    query = db.query(Complaint).options(
        joinedload(Complaint.department),
        joinedload(Complaint.assigned_to),
    )

    if category:
        query = query.filter(Complaint.category == category)
    if severity:
        query = query.filter(Complaint.severity == severity)
    if status_filter:
        query = query.filter(Complaint.status == status_filter)
    if demo_only:
        query = query.filter(Complaint.is_demo.is_(True))
    elif exclude_demo:
        query = query.filter(Complaint.is_demo.is_(False))

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Complaint.title.ilike(term),
                Complaint.description.ilike(term),
                Complaint.complaint_code.ilike(term),
                Complaint.address.ilike(term),
            )
        )

    if sort_by == "recent":
        query = query.order_by(Complaint.created_at.desc())
    elif sort_by == "upvotes":
        query = query.order_by(Complaint.upvote_count.desc(), Complaint.created_at.desc())
    else:
        query = query.order_by(Complaint.priority_score.desc(), Complaint.created_at.desc())

    complaints = query.offset(offset).limit(limit).all()

    upvoted_ids: set[int] = set()
    if current_user and complaints:
        c_ids = [c.id for c in complaints]
        rows = (
            db.query(Upvote.complaint_id)
            .filter(Upvote.user_id == current_user.id, Upvote.complaint_id.in_(c_ids))
            .all()
        )
        upvoted_ids = {r[0] for r in rows}

    return [_serialize_complaint(c, upvoted_ids=upvoted_ids) for c in complaints]


@router.get("/{complaint_id}", response_model=ComplaintDetailOut)
def get_complaint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> ComplaintDetailOut:
    """Retrieve full complaint details and audit history."""
    complaint = (
        db.query(Complaint)
        .options(
            joinedload(Complaint.department),
            joinedload(Complaint.assigned_to),
            joinedload(Complaint.history).joinedload(ComplaintHistory.changed_by),
        )
        .filter(Complaint.id == complaint_id)
        .first()
    )
    if not complaint:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found",
        )

    upvoted_ids: set[int] = set()
    if current_user:
        exists = (
            db.query(Upvote)
            .filter(Upvote.complaint_id == complaint.id, Upvote.user_id == current_user.id)
            .first()
        )
        if exists:
            upvoted_ids.add(complaint.id)

    return _serialize_complaint_detail(complaint, upvoted_ids=upvoted_ids)


@router.post("/{complaint_id}/upvote", response_model=UpvoteResponse)
def toggle_upvote(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UpvoteResponse:
    """Toggle an authenticated user's upvote on a complaint."""
    complaint = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not complaint:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found",
        )

    existing = (
        db.query(Upvote)
        .filter(Upvote.complaint_id == complaint_id, Upvote.user_id == current_user.id)
        .first()
    )
    if existing:
        db.delete(existing)
        complaint.upvote_count = max(0, complaint.upvote_count - 1)
        upvoted = False
    else:
        db.add(Upvote(complaint_id=complaint_id, user_id=current_user.id))
        complaint.upvote_count += 1
        upvoted = True

    complaint.priority_score = compute_priority_score(
        severity=complaint.severity,
        ai_confidence=complaint.ai_confidence,
        upvote_count=complaint.upvote_count,
        duplicate_count=complaint.duplicate_count,
    )
    db.commit()
    return UpvoteResponse(
        complaint_id=complaint.id,
        upvote_count=complaint.upvote_count,
        upvoted=upvoted,
    )


@router.patch("/{complaint_id}/assign", response_model=ComplaintDetailOut)
def assign_complaint(
    complaint_id: int,
    payload: ComplaintAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "official")),
) -> ComplaintDetailOut:
    """Assign a complaint to a department and/or official."""
    complaint = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not complaint:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found",
        )

    old_status = complaint.status
    if payload.department_id is not None:
        dept = db.query(Department).filter(Department.id == payload.department_id).first()
        if not dept:
            raise HTTPException(status_code=404, detail="Department not found")
        complaint.department_id = dept.id

    if payload.assigned_to_id is not None:
        assignee = db.query(User).filter(User.id == payload.assigned_to_id).first()
        if not assignee:
            raise HTTPException(status_code=404, detail="Assigned user not found")
        complaint.assigned_to_id = assignee.id

    if complaint.status in {"Reported", "Verified"}:
        complaint.status = "Assigned"

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            changed_by_id=current_user.id,
            old_status=old_status,
            new_status=complaint.status,
            note=payload.note or "Complaint assigned to department staff.",
        )
    )

    if complaint.assigned_to_id:
        db.add(
            Notification(
                user_id=complaint.assigned_to_id,
                complaint_id=complaint.id,
                message=f"You have been assigned complaint {complaint.complaint_code}.",
            )
        )
    if complaint.reporter_id:
        db.add(
            Notification(
                user_id=complaint.reporter_id,
                complaint_id=complaint.id,
                message=f"Complaint {complaint.complaint_code} has been assigned for action.",
            )
        )

    db.commit()
    return get_complaint(complaint_id=complaint.id, db=db, current_user=current_user)


@router.patch("/{complaint_id}/status", response_model=ComplaintDetailOut)
async def update_complaint_status(
    complaint_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "official")),
) -> ComplaintDetailOut:
    """Update complaint status with optional note and optional resolution photo."""
    complaint = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not complaint:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found",
        )

    content_type = request.headers.get("content-type", "").lower()
    note: str | None = None
    resolution_bytes: bytes | None = None
    resolution_filename: str | None = None

    if "application/json" in content_type:
        body = await request.json()
        new_status = str(body.get("status", ""))
        note = body.get("note")
    else:
        form = await request.form()
        new_status = str(form.get("status", ""))
        note = str(form["note"]) if form.get("note") else None
        file_obj = form.get("file") or form.get("resolution_photo")
        if file_obj is not None and hasattr(file_obj, "read"):
            resolution_bytes = await file_obj.read()
            resolution_filename = getattr(file_obj, "filename", None) or "resolution.jpg"

    if new_status not in ALLOWED_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid status. Must be one of {sorted(ALLOWED_STATUSES)}",
        )

    if resolution_bytes:
        storage = get_storage_backend()
        complaint.resolution_media_url = storage.save(
            resolution_bytes,
            resolution_filename or "resolution.jpg",
            subdir="resolutions",
        )

    old_status = complaint.status
    complaint.status = new_status
    if new_status == "Resolved" and complaint.resolved_at is None:
        complaint.resolved_at = datetime.now(timezone.utc)

    db.add(
        ComplaintHistory(
            complaint_id=complaint.id,
            changed_by_id=current_user.id,
            old_status=old_status,
            new_status=new_status,
            note=note or f"Status updated from {old_status} to {new_status}.",
        )
    )

    if complaint.reporter_id:
        db.add(
            Notification(
                user_id=complaint.reporter_id,
                complaint_id=complaint.id,
                message=f"Your complaint {complaint.complaint_code} is now {new_status}.",
            )
        )

    db.commit()
    return get_complaint(complaint_id=complaint.id, db=db, current_user=current_user)
