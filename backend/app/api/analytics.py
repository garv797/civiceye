"""Analytics overview endpoint for KPIs, trends, department performance, and heatmap."""

from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.domain import Complaint, Department
from app.schemas.schemas import (
    AnalyticsOverviewOut,
    DepartmentPerfItem,
    HeatmapPoint,
    MonthlyTrendItem,
)

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])

SEVERITY_WEIGHT = {
    "Critical": 1.0,
    "High": 0.8,
    "Medium": 0.5,
    "Low": 0.3,
}


def _to_naive_utc(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _resolution_hours(complaint: Complaint) -> float | None:
    if not complaint.resolved_at or not complaint.created_at:
        return None
    delta = _to_naive_utc(complaint.resolved_at) - _to_naive_utc(complaint.created_at)
    return max(0.0, delta.total_seconds() / 3600.0)


@router.get("/overview", response_model=AnalyticsOverviewOut)
def get_analytics_overview(
    exclude_demo: bool = False,
    db: Session = Depends(get_db),
) -> AnalyticsOverviewOut:
    """Return city-wide KPIs, breakdowns, monthly trends, department stats, and heatmap points."""
    query = db.query(Complaint)
    if exclude_demo:
        query = query.filter(Complaint.is_demo.is_(False))
    complaints = query.all()

    total = len(complaints)
    resolved_list = [c for c in complaints if c.status == "Resolved"]
    resolved = len(resolved_list)
    pending = total - resolved

    res_hours = [h for c in resolved_list if (h := _resolution_hours(c)) is not None]
    avg_resolution_hours = round(sum(res_hours) / len(res_hours), 2) if res_hours else 0.0

    by_category: dict[str, int] = defaultdict(int)
    by_severity: dict[str, int] = defaultdict(int)
    by_status: dict[str, int] = defaultdict(int)
    monthly_map: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "resolved": 0})
    dept_complaints: dict[int | None, list[Complaint]] = defaultdict(list)
    heatmap_points: list[HeatmapPoint] = []

    for c in complaints:
        by_category[c.category] += 1
        by_severity[c.severity] += 1
        by_status[c.status] += 1

        month_key = c.created_at.strftime("%Y-%m") if c.created_at else "unknown"
        monthly_map[month_key]["total"] += 1
        if c.status == "Resolved":
            monthly_map[month_key]["resolved"] += 1

        dept_complaints[c.department_id].append(c)

        heatmap_points.append(
            HeatmapPoint(
                latitude=c.latitude,
                longitude=c.longitude,
                weight=SEVERITY_WEIGHT.get(c.severity, 0.5),
                category=c.category,
                severity=c.severity,
                complaint_code=c.complaint_code,
            )
        )

    monthly_trends = [
        MonthlyTrendItem(month=m, total=vals["total"], resolved=vals["resolved"])
        for m, vals in sorted(monthly_map.items())
    ]

    departments = db.query(Department).order_by(Department.id.asc()).all()
    department_performance: list[DepartmentPerfItem] = []
    for dept in departments:
        items = dept_complaints.get(dept.id, [])
        d_total = len(items)
        d_resolved_items = [c for c in items if c.status == "Resolved"]
        d_resolved = len(d_resolved_items)
        d_pending = d_total - d_resolved
        d_hours = [h for c in d_resolved_items if (h := _resolution_hours(c)) is not None]
        d_avg = round(sum(d_hours) / len(d_hours), 2) if d_hours else None
        department_performance.append(
            DepartmentPerfItem(
                department_id=dept.id,
                department_name=dept.name,
                department_code=dept.code,
                total=d_total,
                resolved=d_resolved,
                pending=d_pending,
                avg_resolution_hours=d_avg,
            )
        )

    return AnalyticsOverviewOut(
        total=total,
        resolved=resolved,
        pending=pending,
        avg_resolution_hours=avg_resolution_hours,
        by_category=dict(by_category),
        by_severity=dict(by_severity),
        by_status=dict(by_status),
        monthly_trends=monthly_trends,
        department_performance=department_performance,
        heatmap_points=heatmap_points,
    )
