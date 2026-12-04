"""Tests for health, departments, demo seed, and analytics overview endpoints."""

from fastapi.testclient import TestClient


def test_health_endpoint(client: TestClient) -> None:
    """GET /api/health returns ok status, sqlite dialect, and AI engine info."""
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["database_dialect"] == "sqlite"
    assert "ai_engine" in data
    assert data["ai_engine"]["cv_engine"] == "opencv"


def test_departments_endpoint(client: TestClient) -> None:
    """GET /api/departments returns all 5 seeded municipal departments."""
    resp = client.get("/api/departments")
    assert resp.status_code == 200
    depts = resp.json()
    assert len(depts) == 5
    codes = {d["code"] for d in depts}
    assert codes == {"ROADS", "SANITATION", "WATER", "LIGHTING", "GENERAL"}

    roads = next(d for d in depts if d["code"] == "ROADS")
    assert any(s["email"] == "official@civiceye.io" for s in roads["staff"])


def test_demo_seed_idempotent(client: TestClient) -> None:
    """POST /api/demo/seed is idempotent when demo data already exists."""
    resp = client.post("/api/demo/seed")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "seeded"
    assert data["created"] == {"departments": 0, "users": 0, "complaints": 0}


def test_analytics_overview(client: TestClient) -> None:
    """GET /api/analytics/overview returns accurate KPIs, breakdowns, trends, and heatmap."""
    resp = client.get("/api/analytics/overview")
    assert resp.status_code == 200
    data = resp.json()

    assert data["total"] == 12
    assert data["resolved"] == 5
    assert data["pending"] == 7
    assert data["avg_resolution_hours"] > 0

    assert sum(data["by_category"].values()) == 12
    assert sum(data["by_severity"].values()) == 12
    assert sum(data["by_status"].values()) == 12
    assert data["by_status"]["Resolved"] == 5

    assert len(data["monthly_trends"]) >= 1
    assert sum(m["total"] for m in data["monthly_trends"]) == 12

    assert len(data["department_performance"]) == 5
    assert len(data["heatmap_points"]) == 12

    # exclude_demo=true should return 0 before any real citizen complaint is filed
    excl_resp = client.get("/api/analytics/overview?exclude_demo=true")
    assert excl_resp.status_code == 200
    excl_data = excl_resp.json()
    assert excl_data["total"] == 0
    assert excl_data["resolved"] == 0
    assert excl_data["pending"] == 0
    assert excl_data["heatmap_points"] == []
