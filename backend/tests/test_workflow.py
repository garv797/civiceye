"""End-to-end citizen-to-resolution workflow, RBAC, duplicate detection, and notification tests."""

import cv2
import numpy as np
from fastapi.testclient import TestClient


def _encode_png(img: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def _make_sample_pothole_png() -> bytes:
    img = np.full((480, 640, 3), (110, 122, 132), dtype=np.uint8)
    for cx, cy in [(180, 200), (340, 260), (480, 180)]:
        cv2.ellipse(img, (cx, cy), (34, 14), 0, 0, 360, (20, 20, 20), -1)
    return _encode_png(img)


def _make_resolution_png() -> bytes:
    img = np.full((240, 320, 3), 135, dtype=np.uint8)
    cv2.putText(img, "FIXED", (80, 130), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (40, 200, 40), 3)
    return _encode_png(img)


def _login(client: TestClient, email: str, password: str) -> dict:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_auth_register_login_and_me(client: TestClient) -> None:
    """Verify registration, duplicate email conflict, login, /me, and 401 on missing token."""
    # Unauthenticated /me fails
    assert client.get("/api/auth/me").status_code == 401

    reg_resp = client.post(
        "/api/auth/register",
        json={
            "email": "newcitizen@civiceye.io",
            "full_name": "Alex Rivera",
            "password": "Password123!",
            "role": "citizen",
        },
    )
    assert reg_resp.status_code == 201, reg_resp.text
    reg_data = reg_resp.json()
    assert reg_data["user"]["email"] == "newcitizen@civiceye.io"
    assert reg_data["user"]["role"] == "citizen"
    token = reg_data["access_token"]

    # Duplicate email rejected
    dup_resp = client.post(
        "/api/auth/register",
        json={
            "email": "newcitizen@civiceye.io",
            "full_name": "Alex Rivera",
            "password": "Password123!",
        },
    )
    assert dup_resp.status_code == 409

    # Login succeeds
    login_data = _login(client, "newcitizen@civiceye.io", "Password123!")
    assert login_data["user"]["email"] == "newcitizen@civiceye.io"

    # /me returns authenticated profile
    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["full_name"] == "Alex Rivera"


def test_full_citizen_to_resolution_workflow(client: TestClient) -> None:
    """E2E test: register -> analyze -> create -> duplicate check -> upvote -> RBAC -> assign -> resolve -> history -> notifications."""
    # 1. Register a new citizen
    reg_resp = client.post(
        "/api/auth/register",
        json={
            "email": "reporter@civiceye.io",
            "full_name": "Jordan Lee",
            "password": "SecurePass99!",
            "role": "citizen",
        },
    )
    assert reg_resp.status_code == 201
    citizen_token = reg_resp.json()["access_token"]
    citizen_headers = {"Authorization": f"Bearer {citizen_token}"}

    # Login seeded official and admin
    official_login = _login(client, "official@civiceye.io", "Official@123")
    official_id = official_login["user"]["id"]
    official_headers = {"Authorization": f"Bearer {official_login['access_token']}"}

    admin_login = _login(client, "admin@civiceye.io", "Admin@123")
    admin_headers = {"Authorization": f"Bearer {admin_login['access_token']}"}

    pothole_bytes = _make_sample_pothole_png()
    lat, lon = 37.7751, -122.4183

    # 2. Analyze media before submission
    analyze_resp = client.post(
        "/api/complaints/analyze",
        files={"file": ("pothole.png", pothole_bytes, "image/png")},
        data={"latitude": str(lat), "longitude": str(lon)},
    )
    assert analyze_resp.status_code == 200, analyze_resp.text
    analyze_data = analyze_resp.json()
    assert analyze_data["analysis"]["predicted_category"] == "pothole"
    assert len(analyze_data["analysis"]["image_phash"]) == 16

    # 3. Citizen submits complaint with image upload
    create_resp = client.post(
        "/api/complaints",
        headers=citizen_headers,
        files={"file": ("pothole.png", pothole_bytes, "image/png")},
        data={
            "title": "Deep pothole outside Oak St station",
            "description": "Hazard for cyclists and cars.",
            "category": "other",  # Should be overridden by AI predicted_category
            "latitude": str(lat),
            "longitude": str(lon),
            "address": "Oak St & Market St",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    complaint = create_resp.json()
    complaint_id = complaint["id"]
    assert complaint["status"] == "Reported"
    assert complaint["category"] == "pothole"
    assert complaint["department_name"] == "Roads & Highways"
    assert complaint["media_url"].startswith("/uploads/complaints/")
    assert len(complaint["history"]) == 1
    assert complaint["history"][0]["new_status"] == "Reported"

    # 4. Duplicate detection on nearby identical image (~22m away)
    dup_analyze_resp = client.post(
        "/api/complaints/analyze",
        files={"file": ("pothole_dup.png", pothole_bytes, "image/png")},
        data={"latitude": str(lat + 0.0002), "longitude": str(lon)},
    )
    assert dup_analyze_resp.status_code == 200
    dups = dup_analyze_resp.json()["potential_duplicates"]
    assert len(dups) >= 1
    assert dups[0]["complaint_id"] == complaint_id
    assert dups[0]["hash_distance"] == 0
    assert dups[0]["similarity_score"] == 1.0

    # Submitting a second complaint at nearby location auto-links as duplicate
    dup_create_resp = client.post(
        "/api/complaints",
        headers=citizen_headers,
        files={"file": ("pothole_dup.png", pothole_bytes, "image/png")},
        data={
            "title": "Duplicate pothole report nearby",
            "latitude": str(lat + 0.00015),
            "longitude": str(lon),
        },
    )
    assert dup_create_resp.status_code == 201
    assert dup_create_resp.json()["duplicate_of_id"] == complaint_id

    # 5. Upvote toggle
    assert client.post(f"/api/complaints/{complaint_id}/upvote").status_code == 401

    up_resp = client.post(f"/api/complaints/{complaint_id}/upvote", headers=citizen_headers)
    assert up_resp.status_code == 200
    assert up_resp.json()["upvoted"] is True
    assert up_resp.json()["upvote_count"] == 1

    down_resp = client.post(f"/api/complaints/{complaint_id}/upvote", headers=citizen_headers)
    assert down_resp.status_code == 200
    assert down_resp.json()["upvoted"] is False
    assert down_resp.json()["upvote_count"] == 0

    # 6. RBAC checks: citizen cannot assign or update status
    assert (
        client.patch(
            f"/api/complaints/{complaint_id}/assign",
            headers=citizen_headers,
            json={"assigned_to_id": official_id},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/complaints/{complaint_id}/status",
            headers=citizen_headers,
            json={"status": "In Progress"},
        ).status_code
        == 403
    )

    # 7. Admin assigns complaint to official
    assign_resp = client.patch(
        f"/api/complaints/{complaint_id}/assign",
        headers=admin_headers,
        json={"assigned_to_id": official_id, "note": "Dispatched Roads crew #4."},
    )
    assert assign_resp.status_code == 200, assign_resp.text
    assigned_data = assign_resp.json()
    assert assigned_data["status"] == "Assigned"
    assert assigned_data["assigned_to_id"] == official_id

    # 8. Official transitions status to In Progress, then Resolved with resolution photo
    in_prog_resp = client.patch(
        f"/api/complaints/{complaint_id}/status",
        headers=official_headers,
        json={"status": "In Progress", "note": "Crew on site patching asphalt."},
    )
    assert in_prog_resp.status_code == 200
    assert in_prog_resp.json()["status"] == "In Progress"

    # Invalid status rejected with 422
    bad_status_resp = client.patch(
        f"/api/complaints/{complaint_id}/status",
        headers=official_headers,
        json={"status": "InvalidStatus"},
    )
    assert bad_status_resp.status_code == 422

    res_bytes = _make_resolution_png()
    resolved_resp = client.patch(
        f"/api/complaints/{complaint_id}/status",
        headers=official_headers,
        files={"file": ("resolved.png", res_bytes, "image/png")},
        data={"status": "Resolved", "note": "Pothole filled and compacted."},
    )
    assert resolved_resp.status_code == 200, resolved_resp.text
    resolved_data = resolved_resp.json()
    assert resolved_data["status"] == "Resolved"
    assert resolved_data["resolved_at"] is not None
    assert resolved_data["resolution_media_url"].startswith("/uploads/resolutions/")

    # 9. Verify full complaint history
    detail_resp = client.get(f"/api/complaints/{complaint_id}", headers=citizen_headers)
    assert detail_resp.status_code == 200
    history = detail_resp.json()["history"]
    statuses = [h["new_status"] for h in history]
    assert statuses == ["Reported", "Assigned", "In Progress", "Resolved"]

    # 10. Verify citizen notifications & mark-as-read
    notif_resp = client.get("/api/notifications", headers=citizen_headers)
    assert notif_resp.status_code == 200
    notifs = notif_resp.json()
    assert len(notifs) >= 4  # submission + dup submission + assign + in progress + resolved
    unread_id = notifs[0]["id"]
    assert notifs[0]["is_read"] is False

    read_resp = client.post(f"/api/notifications/{unread_id}/read", headers=citizen_headers)
    assert read_resp.status_code == 200
    assert read_resp.json()["is_read"] is True
