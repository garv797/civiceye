"""Idempotent demo data seeder for CivicEye."""

from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.database import make_point_geom
from app.core.security import get_password_hash
from app.models.domain import (
    Complaint,
    ComplaintHistory,
    Department,
    Notification,
    User,
)

DEPARTMENTS = [
    {
        "name": "Roads & Highways",
        "code": "ROADS",
        "description": "Potholes, asphalt cracks, sinkholes, and carriageway repairs.",
    },
    {
        "name": "Sanitation & Waste",
        "code": "SANITATION",
        "description": "Illegal dumping, overflowing bins, and street cleanliness.",
    },
    {
        "name": "Water & Drainage",
        "code": "WATER",
        "description": "Burst mains, storm drain blockages, and street flooding.",
    },
    {
        "name": "Street Lighting",
        "code": "LIGHTING",
        "description": "Broken streetlamps, dark intersections, and electrical poles.",
    },
    {
        "name": "General Infrastructure",
        "code": "GENERAL",
        "description": "Sidewalks, signage, parks, and public fixtures.",
    },
]

CATEGORY_TO_DEPT_CODE = {
    "pothole": "ROADS",
    "damaged_road": "ROADS",
    "garbage": "SANITATION",
    "water_leakage": "WATER",
    "broken_streetlight": "LIGHTING",
    "other": "GENERAL",
}


def seed_demo_data(db: Session) -> dict[str, int]:
    """Populate departments, demo accounts, 12 demo complaints, history, and notifications.

    Idempotent: safe to call repeatedly on startup or via /api/demo/seed.
    """
    now = datetime.now(timezone.utc)
    created_counts = {"departments": 0, "users": 0, "complaints": 0}

    # 1. Departments
    dept_map: dict[str, Department] = {}
    for dept_spec in DEPARTMENTS:
        dept = db.query(Department).filter(Department.code == dept_spec["code"]).first()
        if not dept:
            dept = Department(**dept_spec)
            db.add(dept)
            db.flush()
            created_counts["departments"] += 1
        dept_map[dept.code] = dept

    # 2. Demo Users
    demo_users_spec = [
        {
            "email": "citizen@civiceye.io",
            "full_name": "Maya Lin",
            "password": "Citizen@123",
            "role": "citizen",
            "department_id": None,
        },
        {
            "email": "official@civiceye.io",
            "full_name": "Marcus Vance",
            "password": "Official@123",
            "role": "official",
            "department_id": dept_map["ROADS"].id,
        },
        {
            "email": "admin@civiceye.io",
            "full_name": "Elena Rostova",
            "password": "Admin@123",
            "role": "admin",
            "department_id": None,
        },
    ]

    user_map: dict[str, User] = {}
    for u_spec in demo_users_spec:
        user = db.query(User).filter(User.email == u_spec["email"]).first()
        if not user:
            user = User(
                email=u_spec["email"],
                full_name=u_spec["full_name"],
                password_hash=get_password_hash(u_spec["password"]),
                role=u_spec["role"],
                department_id=u_spec["department_id"],
            )
            db.add(user)
            db.flush()
            created_counts["users"] += 1
        user_map[u_spec["role"]] = user

    citizen = user_map["citizen"]
    official = user_map["official"]
    admin = user_map["admin"]

    # 3. 12 Realistic Demo Complaints across past 6 months
    demo_complaints_spec = [
        {
            "complaint_code": "CE-2026-000101",
            "title": "Deep pothole near Market & 5th intersection",
            "description": "Large crater-like pothole in the right lane causing vehicles to swerve.",
            "category": "pothole",
            "status": "Resolved",
            "severity": "Critical",
            "priority_score": 94.5,
            "latitude": 37.7836,
            "longitude": -122.4089,
            "address": "Market St & 5th St, Metro Grid",
            "days_ago": 155,
            "resolved_hours": 36,
            "upvotes": 28,
            "confidence": 0.91,
        },
        {
            "complaint_code": "CE-2026-000102",
            "title": "Overflowing commercial waste bins behind Civic Plaza",
            "description": "Uncollected garbage bags spilling onto pedestrian walkway.",
            "category": "garbage",
            "status": "Resolved",
            "severity": "High",
            "priority_score": 81.0,
            "latitude": 37.7793,
            "longitude": -122.4192,
            "address": "120 Civic Center Plaza, Metro Grid",
            "days_ago": 132,
            "resolved_hours": 18,
            "upvotes": 19,
            "confidence": 0.87,
        },
        {
            "complaint_code": "CE-2026-000103",
            "title": "Water main seepage flooding bike lane",
            "description": "Continuous clean water leak bubbling through asphalt seam.",
            "category": "water_leakage",
            "status": "Resolved",
            "severity": "High",
            "priority_score": 85.0,
            "latitude": 37.7749,
            "longitude": -122.4294,
            "address": "Oak St & Octavia Blvd, Metro Grid",
            "days_ago": 108,
            "resolved_hours": 24,
            "upvotes": 22,
            "confidence": 0.84,
        },
        {
            "complaint_code": "CE-2026-000104",
            "title": "Darkened streetlight cluster along Embarcadero",
            "description": "Three consecutive streetlamps out near crosswalk.",
            "category": "broken_streetlight",
            "status": "Resolved",
            "severity": "Medium",
            "priority_score": 68.5,
            "latitude": 37.7955,
            "longitude": -122.3937,
            "address": "Embarcadero Promenade Pier 7, Metro Grid",
            "days_ago": 89,
            "resolved_hours": 48,
            "upvotes": 14,
            "confidence": 0.79,
        },
        {
            "complaint_code": "CE-2026-000105",
            "title": "Severe alligator cracking on Mission St bus corridor",
            "description": "Fractured pavement slab shifting under heavy transit buses.",
            "category": "damaged_road",
            "status": "Resolved",
            "severity": "High",
            "priority_score": 83.2,
            "latitude": 37.7648,
            "longitude": -122.4195,
            "address": "2100 Mission St, Metro Grid",
            "days_ago": 65,
            "resolved_hours": 54,
            "upvotes": 31,
            "confidence": 0.88,
        },
        {
            "complaint_code": "CE-2026-000106",
            "title": "Illegal construction debris dump near alley",
            "description": "Piles of drywall and broken pallets blocking service access.",
            "category": "garbage",
            "status": "In Progress",
            "severity": "Medium",
            "priority_score": 66.0,
            "latitude": 37.7712,
            "longitude": -122.4055,
            "address": "Harrison St & 8th St, Metro Grid",
            "days_ago": 42,
            "resolved_hours": None,
            "upvotes": 11,
            "confidence": 0.82,
        },
        {
            "complaint_code": "CE-2026-000107",
            "title": "Storm drain grate clogged causing intersection pooling",
            "description": "Standing water covering pedestrian ramp after light rain.",
            "category": "water_leakage",
            "status": "In Progress",
            "severity": "High",
            "priority_score": 79.4,
            "latitude": 37.7861,
            "longitude": -122.4153,
            "address": "Geary St & Leavenworth St, Metro Grid",
            "days_ago": 29,
            "resolved_hours": None,
            "upvotes": 17,
            "confidence": 0.80,
        },
        {
            "complaint_code": "CE-2026-000108",
            "title": "Sunken utility trench pothole on Van Ness",
            "description": "Sharp drop-off around steel plate edge damaging tires.",
            "category": "pothole",
            "status": "Assigned",
            "severity": "Critical",
            "priority_score": 91.8,
            "latitude": 37.7815,
            "longitude": -122.4214,
            "address": "950 Van Ness Ave, Metro Grid",
            "days_ago": 18,
            "resolved_hours": None,
            "upvotes": 25,
            "confidence": 0.93,
        },
        {
            "complaint_code": "CE-2026-000109",
            "title": "Leaning streetlight pole after minor collision",
            "description": "Pole tilted 15 degrees toward sidewalk; lamp flickering.",
            "category": "broken_streetlight",
            "status": "Assigned",
            "severity": "High",
            "priority_score": 77.5,
            "latitude": 37.7689,
            "longitude": -122.4281,
            "address": "14th St & Guerrero St, Metro Grid",
            "days_ago": 11,
            "resolved_hours": None,
            "upvotes": 9,
            "confidence": 0.85,
        },
        {
            "complaint_code": "CE-2026-000110",
            "title": "Damaged tactile paving at transit boarding island",
            "description": "Broken concrete tiles creating tripping hazard for commuters.",
            "category": "other",
            "status": "Verified",
            "severity": "Medium",
            "priority_score": 61.0,
            "latitude": 37.7765,
            "longitude": -122.3948,
            "address": "4th St & King St, Metro Grid",
            "days_ago": 6,
            "resolved_hours": None,
            "upvotes": 8,
            "confidence": 0.74,
        },
        {
            "complaint_code": "CE-2026-000111",
            "title": "Multiple potholes along Folsom bike corridor",
            "description": "Cluster of 3 medium potholes forcing cyclists into traffic.",
            "category": "pothole",
            "status": "Reported",
            "severity": "High",
            "priority_score": 76.2,
            "latitude": 37.7782,
            "longitude": -122.4012,
            "address": "Folsom St & 6th St, Metro Grid",
            "days_ago": 3,
            "resolved_hours": None,
            "upvotes": 12,
            "confidence": 0.89,
        },
        {
            "complaint_code": "CE-2026-000112",
            "title": "Buckled asphalt near delivery loading zone",
            "description": "Rutted surface retaining debris and rainwater.",
            "category": "damaged_road",
            "status": "Reported",
            "severity": "Low",
            "priority_score": 44.0,
            "latitude": 37.7888,
            "longitude": -122.4041,
            "address": "Montgomery St & Sutter St, Metro Grid",
            "days_ago": 1,
            "resolved_hours": None,
            "upvotes": 4,
            "confidence": 0.71,
        },
    ]

    for spec in demo_complaints_spec:
        existing = (
            db.query(Complaint)
            .filter(Complaint.complaint_code == spec["complaint_code"])
            .first()
        )
        if existing:
            continue

        created_at = now - timedelta(days=spec["days_ago"])
        resolved_at = (
            created_at + timedelta(hours=spec["resolved_hours"])
            if spec["resolved_hours"] is not None
            else None
        )
        dept_code = CATEGORY_TO_DEPT_CODE.get(spec["category"], "GENERAL")
        dept = dept_map[dept_code]

        assigned_to_id = (
            official.id
            if spec["status"] in {"Assigned", "In Progress", "Resolved"}
            else None
        )

        complaint = Complaint(
            complaint_code=spec["complaint_code"],
            title=spec["title"],
            description=spec["description"],
            category=spec["category"],
            status=spec["status"],
            severity=spec["severity"],
            priority_score=spec["priority_score"],
            latitude=spec["latitude"],
            longitude=spec["longitude"],
            location_geom=make_point_geom(spec["latitude"], spec["longitude"]),
            address=spec["address"],
            media_url=None,
            media_type="image",
            ai_detections={
                "source": "demo_sample",
                "detected_category": spec["category"],
                "severity": spec["severity"],
                "confidence": spec["confidence"],
                "detections": [
                    {
                        "label": spec["category"],
                        "confidence": spec["confidence"],
                        "bbox": [120.0, 140.0, 420.0, 360.0],
                    }
                ],
                "model_info": {"engine": "demo_sample", "note": "Sample seeded detection"},
            },
            ai_confidence=spec["confidence"],
            image_phash=f"demo{spec['complaint_code'][-6:]}",
            upvote_count=spec["upvotes"],
            reporter_id=citizen.id,
            department_id=dept.id,
            assigned_to_id=assigned_to_id,
            is_demo=True,
            created_at=created_at,
            updated_at=resolved_at or created_at,
            resolved_at=resolved_at,
        )
        db.add(complaint)
        db.flush()
        created_counts["complaints"] += 1

        # History trail
        db.add(
            ComplaintHistory(
                complaint_id=complaint.id,
                changed_by_id=citizen.id,
                old_status=None,
                new_status="Reported",
                note="Demo report submitted via CivicEye portal.",
                created_at=created_at,
            )
        )
        if spec["status"] != "Reported":
            db.add(
                ComplaintHistory(
                    complaint_id=complaint.id,
                    changed_by_id=admin.id,
                    old_status="Reported",
                    new_status=spec["status"],
                    note=f"Demo workflow transitioned to {spec['status']}.",
                    created_at=resolved_at or (created_at + timedelta(hours=4)),
                )
            )

        # Sample notification for citizen on active/resolved demo reports
        if spec["status"] in {"Assigned", "In Progress", "Resolved"}:
            db.add(
                Notification(
                    user_id=citizen.id,
                    complaint_id=complaint.id,
                    message=f"Update on {complaint.complaint_code}: status is now {spec['status']}.",
                    is_read=spec["status"] == "Resolved",
                    created_at=resolved_at or (created_at + timedelta(hours=4)),
                )
            )

    db.commit()
    return created_counts
