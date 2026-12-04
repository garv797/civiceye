# CivicEye — System Architecture & API Contract

## 1. Repository Structure

```text
civiceye/
├── docker-compose.yml
├── .env.example
├── README.md
├── ARCHITECTURE.md
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pytest.ini
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                  # FastAPI entrypoint, CORS, static uploads, lifespan
│   │   ├── core/
│   │   │   ├── config.py            # Settings (DATABASE_URL, JWT_SECRET, STORAGE_BACKEND, etc.)
│   │   │   ├── database.py          # SQLAlchemy engine, SessionLocal, Base, PostGIS/SQLite compat
│   │   │   └── security.py          # JWT creation/verification, password hashing, RBAC deps
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── domain.py            # User, Department, Complaint, ComplaintHistory, Upvote, Notification
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   └── schemas.py           # Pydantic request/response schemas
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── storage.py           # StorageBackend ABC + LocalStorageBackend + CloudStorageStub
│   │   │   ├── ai_engine.py         # YOLO + OpenCV civic issue detection, severity, image hash
│   │   │   ├── duplicate.py         # Geo-proximity (PostGIS/Haversine) + perceptual hash similarity
│   │   │   └── seed.py              # Demo mode sample data seeder (clearly tagged is_demo=True)
│   │   └── api/
│   │       ├── __init__.py
│   │       ├── auth.py              # /api/auth/register, /api/auth/login, /api/auth/me
│   │       ├── complaints.py        # /api/complaints CRUD, upload, AI detect, upvote, status, resolve
│   │       ├── analytics.py         # /api/analytics summary, trends, heatmap, departments
│   │       ├── notifications.py     # /api/notifications list, mark-read
│   │       └── departments.py       # /api/departments list
│   └── tests/
│       ├── conftest.py
│       ├── test_ai_engine.py
│       ├── test_workflow.py         # Full citizen-to-resolution E2E API test
│       └── test_analytics.py
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── index.css
        ├── types/index.ts
        ├── api/client.ts
        ├── context/AuthContext.tsx
        ├── components/
        │   ├── Navbar.tsx
        │   ├── StatCard.tsx
        │   ├── StatusBadge.tsx
        │   ├── SeverityBadge.tsx
        │   ├── IssueMap.tsx         # Leaflet + OpenStreetMap interactive map & heatmap
        │   ├── DetectionOverlay.tsx # Bounding box visualizer on uploaded media
        │   └── ComplaintModal.tsx   # Detail, history, status update, resolution photo
        └── pages/
            ├── LandingPage.tsx
            ├── CitizenPortal.tsx
            ├── AdminDashboard.tsx
            ├── AnalyticsDashboard.tsx
            └── LoginModal.tsx
```

## 2. Database Schema (PostgreSQL + PostGIS)

- **users**: `id`, `email`, `full_name`, `password_hash`, `role` (`citizen` | `official` | `admin`), `department_id`, `created_at`
- **departments**: `id`, `name`, `code`, `description` (Roads & Highways, Sanitation & Waste, Water & Drainage, Street Lighting, General Infrastructure)
- **complaints**:
  - `id` (UUID/int), `complaint_code` (`CE-2026-XXXXXX`), `title`, `description`
  - `category` (`pothole` | `garbage` | `water_leakage` | `damaged_road` | `broken_streetlight` | `other`)
  - `status` (`Reported` | `Verified` | `Assigned` | `In Progress` | `Resolved`)
  - `severity` (`Low` | `Medium` | `High` | `Critical`)
  - `priority_score` (float)
  - `latitude` (float), `longitude` (float), `location_geom` (PostGIS `GEOMETRY(POINT, 4326)` when on Postgres), `address`
  - `media_url`, `media_type` (`image` | `video`), `resolution_media_url`
  - `ai_detections` (JSON: bounding boxes, labels, confidence scores, model info, visual metrics — never fabricated)
  - `ai_confidence` (float | null), `image_phash` (str)
  - `duplicate_of_id` (FK nullable), `duplicate_count` (int), `upvote_count` (int)
  - `reporter_id` (FK users), `department_id` (FK departments), `assigned_to_id` (FK users)
  - `is_demo` (bool, default False)
  - `created_at`, `updated_at`, `resolved_at`
- **complaint_history**: `id`, `complaint_id`, `changed_by_id`, `old_status`, `new_status`, `note`, `created_at`
- **upvotes**: `id`, `complaint_id`, `user_id`, `created_at` (unique `(complaint_id, user_id)`)
- **notifications**: `id`, `user_id`, `complaint_id`, `message`, `is_read`, `created_at`

## 3. REST API Endpoints

- `GET /api/health` — Health & AI model status
- `POST /api/auth/register` — Register citizen/user
- `POST /api/auth/login` — Login -> JWT token + user profile
- `GET /api/auth/me` — Current user
- `POST /api/complaints/analyze` — Run YOLO + OpenCV detection on uploaded image/video (returns real detections, severity estimate, perceptual hash, potential duplicates)
- `POST /api/complaints` — Create complaint (multipart form or JSON + uploaded media URL)
- `GET /api/complaints` — List/filter complaints (`category`, `severity`, `status`, `search`, `demo_only`, `exclude_demo`, `sort_by=priority|recent|upvotes`)
- `GET /api/complaints/{id}` — Complaint detail + history
- `POST /api/complaints/{id}/upvote` — Toggle upvote (authenticated)
- `PATCH /api/complaints/{id}/assign` — Assign department & official (Admin/Official)
- `PATCH /api/complaints/{id}/status` — Update status + optional note + optional resolution photo (Admin/Official)
- `GET /api/analytics/overview` — KPIs, category distribution, monthly trends, department performance, heatmap points
- `GET /api/departments` — List departments & staff
- `GET /api/notifications` — List user notifications
- `POST /api/notifications/{id}/read` — Mark notification read
- `POST /api/demo/seed` — Ensure demo sample data is loaded (idempotent)
