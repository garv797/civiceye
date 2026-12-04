"""Departments endpoint."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.models.domain import Department
from app.schemas.schemas import DepartmentOut

router = APIRouter(prefix="/api/departments", tags=["Departments"])


@router.get("", response_model=list[DepartmentOut])
def list_departments(db: Session = Depends(get_db)) -> list[DepartmentOut]:
    """Return all municipal departments along with their assigned staff."""
    departments = (
        db.query(Department)
        .options(joinedload(Department.staff))
        .order_by(Department.id.asc())
        .all()
    )
    return [DepartmentOut.model_validate(dept) for dept in departments]
