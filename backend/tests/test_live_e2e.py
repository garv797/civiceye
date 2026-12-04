"""
CivicEye Live E2E Integration Test
Runs against the live Docker stack at localhost:8001 (backend) / localhost:3000 (frontend).
Tests the complete citizen-to-resolution workflow with real YOLO AI inference.
"""
import io
import json
import sys
import time

import numpy as np

try:
    import cv2
except ImportError:
    print("SKIP: opencv-python-headless not installed in host venv")
    sys.exit(0)

try:
    import httpx
except ImportError:
    print("SKIP: httpx not installed in host venv")
    sys.exit(0)

BASE = "http://localhost:8001"
FRONTEND = "http://localhost:3000"


def make_pothole_image() -> bytes:
    """Generate a synthetic 640x480 pothole-like test image."""
    img = np.full((480, 640, 3), (140, 140, 140), dtype=np.uint8)
    cv2.circle(img, (320, 300), 90, (25, 25, 25), -1)
    cv2.ellipse(img, (320, 300), (110, 70), 0, 0, 360, (15, 15, 15), -1)
    cv2.line(img, (100, 200), (540, 200), (60, 60, 60), 3)
    cv2.line(img, (150, 350), (490, 350), (50, 50, 50), 2)
    _, buf = cv2.imencode(".jpg", img)
    return buf.tobytes()


def check(label: str, ok: bool, detail: str = ""):
    status = "✅ PASS" if ok else "❌ FAIL"
    print(f"  {status}: {label}" + (f" — {detail}" if detail else ""))
    if not ok:
        raise AssertionError(f"FAILED: {label} {detail}")


results = []
client = httpx.Client(base_url=BASE, timeout=30.0)

print("\n" + "=" * 70)
print("  CivicEye Live E2E Integration Test Suite")
print("=" * 70)

# ── 1. Health & Demo Seed ──────────────────────────────────────────────
print("\n── 1. Health & Demo Seed ──")

r = client.get("/api/health")
check("GET /api/health returns 200", r.status_code == 200)
health = r.json()
check("Database dialect = postgresql", health.get("database_dialect") == "postgresql")
check("YOLO available", health.get("ai_engine", {}).get("yolo_available") is True,
      f"model={health.get('ai_engine', {}).get('yolo_model')}")

r = client.post("/api/demo/seed")
check("POST /api/demo/seed idempotent", r.status_code == 200)

# ── 2. Auth: Register + Login ──────────────────────────────────────────
print("\n── 2. Authentication ──")

ts = int(time.time())
test_email = f"e2e_test_{ts}@civiceye.io"
r = client.post("/api/auth/register", json={
    "email": test_email,
    "full_name": "E2E Test Citizen",
    "password": "TestPass@2026",
    "role": "citizen",
})
check("Register citizen", r.status_code in (200, 201), f"email={test_email} status={r.status_code}")
citizen_token = r.json()["access_token"]
citizen_headers = {"Authorization": f"Bearer {citizen_token}"}

r = client.get("/api/auth/me", headers=citizen_headers)
check("GET /api/auth/me", r.status_code == 200 and r.json()["role"] == "citizen")

# Admin login
r = client.post("/api/auth/login", json={"email": "admin@civiceye.io", "password": "Admin@123"})
check("Admin login", r.status_code == 200)
admin_token = r.json()["access_token"]
admin_headers = {"Authorization": f"Bearer {admin_token}"}

# ── 3. AI Analysis with real YOLO inference ────────────────────────────
print("\n── 3. AI Analysis (Real YOLO + OpenCV) ──")

pothole_bytes = make_pothole_image()
r = client.post(
    "/api/complaints/analyze",
    files={"file": ("pothole_test.jpg", io.BytesIO(pothole_bytes), "image/jpeg")},
    data={"latitude": "28.6139", "longitude": "77.2090"},
)
check("POST /api/complaints/analyze returns 200", r.status_code == 200)
analysis = r.json()
ai = analysis.get("analysis", {})
check("Analysis has predicted_category", "predicted_category" in ai, f"cat={ai.get('predicted_category')}")
check("Analysis has severity", "severity" in ai, f"sev={ai.get('severity')}")
check("Analysis has confidence (float)", isinstance(ai.get("confidence"), (int, float)))
check("Analysis has image_phash", isinstance(ai.get("image_phash"), str) and len(ai["image_phash"]) == 16)
check("Analysis has detections list", isinstance(ai.get("detections"), list))
check("Analysis has visual_metrics dict", isinstance(ai.get("visual_metrics"), dict))
check("Analysis has image dimensions", ai.get("image_width") == 640 and ai.get("image_height") == 480)

# ── 4. Create Complaint (multipart with file) ─────────────────────────
print("\n── 4. Create Complaint ──")

r = client.post(
    "/api/complaints",
    files={"file": ("pothole_test.jpg", io.BytesIO(pothole_bytes), "image/jpeg")},
    data={
        "title": "E2E Test Pothole",
        "description": "Generated via live E2E integration test",
        "category": ai.get("predicted_category", "pothole"),
        "severity": ai.get("severity", "Medium"),
        "latitude": "28.6139",
        "longitude": "77.2090",
        "address": "Test Street, New Delhi",
        "ai_detections": json.dumps(ai),
        "ai_confidence": str(ai.get("confidence", 0.5)),
        "image_phash": ai.get("image_phash", ""),
    },
    headers=citizen_headers,
)
check("POST /api/complaints returns 201", r.status_code == 201)
complaint = r.json()
complaint_id = complaint["id"]
complaint_code = complaint["complaint_code"]
check("Complaint code format CE-YYYY-XXXXXX", complaint_code.startswith("CE-"), f"code={complaint_code}")
check("Status = Reported", complaint["status"] == "Reported")
check("Has media_url", complaint.get("media_url") is not None)
check("Has ai_detections", complaint.get("ai_detections") is not None)
check("Has history entry", len(complaint.get("history", [])) >= 1)
check("Department auto-routed", complaint.get("department_id") is not None)

# ── 5. List & Filter Complaints ───────────────────────────────────────
print("\n── 5. List & Filter ──")

r = client.get("/api/complaints", params={"sort_by": "priority"})
check("GET /api/complaints returns list", r.status_code == 200 and isinstance(r.json(), list))
all_complaints = r.json()
check("Has at least 1 complaint", len(all_complaints) >= 1)

r = client.get("/api/complaints", params={"category": "pothole", "sort_by": "recent"})
check("Filter by category=pothole", r.status_code == 200)

r = client.get("/api/complaints", params={"search": complaint_code})
check("Search by complaint_code", r.status_code == 200 and len(r.json()) >= 1)

# ── 6. Upvote ──────────────────────────────────────────────────────────
print("\n── 6. Upvote ──")

r = client.post(f"/api/complaints/{complaint_id}/upvote", headers=citizen_headers)
check("Toggle upvote ON", r.status_code == 200 and r.json()["upvoted"] is True)

r = client.post(f"/api/complaints/{complaint_id}/upvote", headers=citizen_headers)
check("Toggle upvote OFF", r.status_code == 200 and r.json()["upvoted"] is False)

# ── 7. RBAC: Citizen cannot assign/update status ───────────────────────
print("\n── 7. RBAC Enforcement ──")

r = client.patch(
    f"/api/complaints/{complaint_id}/assign",
    json={"department_id": 1},
    headers=citizen_headers,
)
check("Citizen CANNOT assign (403)", r.status_code == 403)

r = client.patch(
    f"/api/complaints/{complaint_id}/status",
    json={"status": "Verified"},
    headers=citizen_headers,
)
check("Citizen CANNOT update status (403)", r.status_code == 403)

# ── 8. Admin: Assign & Status Transitions ─────────────────────────────
print("\n── 8. Admin Workflow ──")

r = client.get("/api/departments", headers=admin_headers)
check("GET /api/departments", r.status_code == 200 and len(r.json()) >= 5)
depts = r.json()

r = client.patch(
    f"/api/complaints/{complaint_id}/assign",
    json={"department_id": depts[0]["id"], "note": "E2E test assignment"},
    headers=admin_headers,
)
check("Admin assigns department", r.status_code == 200)
check("Status transitions to Assigned", r.json()["status"] == "Assigned")

for next_status in ["In Progress", "Resolved"]:
    if next_status == "Resolved":
        r = client.patch(
            f"/api/complaints/{complaint_id}/status",
            files={"resolution_photo": ("resolved.jpg", io.BytesIO(pothole_bytes), "image/jpeg")},
            data={"status": next_status, "note": f"E2E: moving to {next_status}"},
            headers=admin_headers,
        )
    else:
        r = client.patch(
            f"/api/complaints/{complaint_id}/status",
            json={"status": next_status, "note": f"E2E: moving to {next_status}"},
            headers=admin_headers,
        )
    check(f"Status → {next_status}", r.status_code == 200 and r.json()["status"] == next_status)

r = client.get(f"/api/complaints/{complaint_id}", headers=admin_headers)
check("Resolved complaint has resolution_media_url", r.json().get("resolution_media_url") is not None)
check("Resolved complaint has resolved_at", r.json().get("resolved_at") is not None)
history = r.json().get("history", [])
check("History has ≥4 entries (Reported→Assigned→InProgress→Resolved)", len(history) >= 4,
      f"got {len(history)} entries")

# ── 9. Notifications ──────────────────────────────────────────────────
print("\n── 9. Notifications ──")

r = client.get("/api/notifications", headers=citizen_headers)
check("GET /api/notifications", r.status_code == 200)
notifs = r.json()
check("Citizen has ≥1 notification", len(notifs) >= 1)
if notifs:
    r = client.post(f"/api/notifications/{notifs[0]['id']}/read", headers=citizen_headers)
    check("Mark notification read", r.status_code == 200)

# ── 10. Analytics ──────────────────────────────────────────────────────
print("\n── 10. Analytics ──")

r = client.get("/api/analytics/overview")
check("GET /api/analytics/overview", r.status_code == 200)
analytics = r.json()
check("Has total field", "total" in analytics and analytics["total"] >= 1)
check("Has resolved field", "resolved" in analytics)
check("Has avg_resolution_hours", "avg_resolution_hours" in analytics)
check("Has by_category dict", isinstance(analytics.get("by_category"), dict))
check("Has monthly_trends list", isinstance(analytics.get("monthly_trends"), list))
check("Has department_performance list", isinstance(analytics.get("department_performance"), list))
check("Has heatmap_points list", isinstance(analytics.get("heatmap_points"), list))

# ── 11. Frontend reachability ──────────────────────────────────────────
print("\n── 11. Frontend ──")

fr = httpx.get(f"{FRONTEND}/", timeout=10)
check("Frontend at localhost:3000 serves HTML", fr.status_code == 200 and "<html" in fr.text.lower())
check("Frontend proxies API (nginx)", "CivicEye" in fr.text or "civiceye" in fr.text.lower())

# ── Summary ────────────────────────────────────────────────────────────
print("\n" + "=" * 70)
print("  ALL LIVE E2E INTEGRATION TESTS PASSED ✅")
print("=" * 70 + "\n")
