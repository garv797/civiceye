# CivicEye — AI-Powered Smart City Infrastructure Monitoring

> **Intelligent Civic Issue Detection, Geospatial Deduplication & Municipal Dispatch Platform**

CivicEye is a full-stack smart-city command-centre platform that empowers citizens to report urban infrastructure issues using photos or videos, automatically analyzes evidence with **YOLOv8 + OpenCV**, deduplicates nearby reports using **PostGIS + perceptual hashing**, and routes prioritized tickets to municipal departments through a real-time operations dashboard.

---

## Problem Statement

Municipalities face three chronic bottlenecks in urban infrastructure maintenance:
1. **Slow manual triage** — Citizen complaints arrive as unstructured text or unverified photos, requiring manual categorization and severity assessment.
2. **Duplicate report flooding** — Dozens of citizens report the same pothole or water main leak, inflating ticket queues without aggregating urgency.
3. **Lack of spatial visibility** — City authorities lack real-time geospatial heatmaps, SLA tracking, and closed-loop resolution verification.

**CivicEye** solves this end-to-end by combining computer vision, spatial databases, and role-based command workflows into a single platform.

---

## Key Features

### Citizen Portal
- **Media Upload & Live AI Overlay**: Drag-and-drop photos or videos (`JPG`, `PNG`, `MP4`, `WebM`) with real-time YOLO bounding boxes, confidence scores, and OpenCV visual telemetry.
- **GPS & Interactive Map Picker**: Capture browser GPS coordinates or click directly on the dark-themed Leaflet/OpenStreetMap canvas.
- **Instant Tracking IDs**: Generates unique `CE-YYYY-XXXXXX` complaint codes with a live status audit trail.
- **Community Upvoting**: Search, filter, and upvote existing civic reports to boost priority.

### AI Detection & Deduplication Engine
- **YOLOv8n + OpenCV Pipeline**: Runs Ultralytics `yolov8n` object detection alongside OpenCV feature extraction (Canny edge density, Laplacian texture roughness, dark-pit contours, water specular ratios, clutter density, and luminance analysis).
- **Honest Inference**: Reports actual model detections and computed visual metrics — never fabricates predictions or accuracy scores. Includes graceful OpenCV-only fallback if weights are unavailable offline.
- **Severity & Priority Scoring**: Calculates severity (`Low`, `Medium`, `High`, `Critical`) and a 0–100 priority score combining severity, AI confidence, community upvotes, and duplicate reports.
- **Duplicate Detection**: Combines 64-bit perceptual image hashing (`dHash`) with geospatial proximity (`PostGIS ST_DWithin` / Haversine within 150m) to flag and link duplicate reports.

### Admin & Official Command Dashboard
- **Interactive City Map**: Severity-coded markers with a toggleable hotspot heatmap layer.
- **Priority Dispatch Queue**: Filter by category, severity, status, and keyword search.
- **Full Ticket Lifecycle**: Assign departments and staff; transition statuses (`Reported` → `Verified` → `Assigned` → `In Progress` → `Resolved`); upload resolution photographs; export CSV reports.

### Analytics Dashboard
- **Live KPIs**: Total complaints, resolved cases, pending queue, and average resolution time (hours).
- **Visualizations**: Issue distribution by category, monthly reporting vs. resolution trends, department SLA performance, and area-wise problem heatmaps.

### Security & Demo Mode
- **JWT + Role-Based Access Control**: Enforces `citizen`, `official`, and `admin` permissions across API routes and UI views.
- **In-App Notifications**: Alerts citizens and assigned staff on ticket routing and status transitions.
- **Demo Mode**: Pre-seeded sample data clearly labelled with `is_demo=true` and `DEMO MODE` badges.

---

## Screenshots

> *Add captured UI screenshots to `docs/screenshots/` before final submission.*

| Command Overview | Citizen Portal (AI Detection) |
|---|---|
| ![Command Overview Placeholder](docs/screenshots/command-overview.png) | ![Citizen Portal Placeholder](docs/screenshots/citizen-portal.png) |

| Admin Dispatch Console | Analytics Dashboard |
|---|---|
| ![Admin Dashboard Placeholder](docs/screenshots/admin-dashboard.png) | ![Analytics Dashboard Placeholder](docs/screenshots/analytics-dashboard.png) |

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Recharts, Leaflet (`react-leaflet`), Lucide Icons |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, SQLAlchemy, GeoAlchemy2, Pydantic v2 |
| **AI / Computer Vision** | Ultralytics YOLOv8 (`yolov8n`), OpenCV (`opencv-python-headless`), NumPy, Pillow |
| **Database** | PostgreSQL 16 + PostGIS 3.4 (SQLite fallback for local unit testing) |
| **Authentication** | JWT (`python-jose`), `bcrypt` / `passlib` |
| **Deployment** | Docker, Docker Compose, Nginx |

---

## Architecture Overview

```text
┌─────────────────────┐        HTTP / Proxy        ┌──────────────────────────┐
│   React + Vite UI   │ ◄────────────────────────► │   FastAPI REST Backend   │
│  (Nginx :3000)      │   /api/*  &  /uploads/*    │       (:8000 / :8001)    │
└─────────────────────┘                            └───────┬──────────┬───────┘
                                                           │          │
                                          ┌────────────────▼─┐      ┌─▼──────────────────┐
                                          │ YOLOv8n + OpenCV │      │ PostgreSQL 16      │
                                          │ Detection Engine │      │ + PostGIS 3.4      │
                                          │ & dHash Dedup    │      │ (:5432 / :5433)    │
                                          └──────────────────┘      └────────────────────┘
```

For full database schema and API contracts, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Project Structure

```text
civiceye/
├── .env.example                 # Environment variable template (placeholders only)
├── .gitignore                   # Excludes secrets, venvs, node_modules, weights, uploads
├── ARCHITECTURE.md              # System architecture, schema, and API contract
├── README.md                    # Project documentation
├── docker-compose.yml           # PostGIS + FastAPI + Nginx multi-container stack
├── backend/
│   ├── Dockerfile
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py              # FastAPI app entrypoint & lifespan
│   │   ├── core/                # Config, database/PostGIS setup, JWT & RBAC security
│   │   ├── models/              # SQLAlchemy ORM models
│   │   ├── schemas/             # Pydantic v2 request/response schemas
│   │   ├── services/            # AI engine, duplicate detector, storage, demo seeder
│   │   └── api/                 # Auth, complaints, analytics, departments, notifications
│   └── tests/                   # Pytest unit/workflow suites & live E2E script
└── frontend/
    ├── Dockerfile
    ├── nginx.conf               # SPA routing + reverse proxy to backend
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── api/                 # Typed REST client
        ├── components/          # Navbar, IssueMap, DetectionOverlay, ComplaintModal, etc.
        ├── context/             # Auth & notifications context
        ├── pages/               # LandingPage, CitizenPortal, AdminDashboard, AnalyticsDashboard
        ├── types/               # TypeScript interfaces
        └── utils/               # Formatters & CSV export
```

---

## Docker Deployment (Recommended)

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd civiceye
   ```

2. **Configure environment variables (optional)**
   ```bash
   cp .env.example .env
   # Edit .env with your own POSTGRES_PASSWORD and JWT_SECRET
   ```

3. **Build and start all services**
   ```bash
   docker compose up --build -d
   ```

4. **Access CivicEye**
   - **Frontend**: http://localhost:3000
   - **Backend Swagger Docs**: http://localhost:8001/docs
   - **PostgreSQL / PostGIS**: `localhost:5433`

5. **Stop services**
   ```bash
   docker compose down
   ```

---

## Local Development Setup (Without Docker)

### Backend
```bash
cd backend
python -m venv .venv

# Windows:
.venv\Scripts\activate
# Linux / macOS:
source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
*Note: When `DATABASE_URL` is not set, local development defaults to SQLite (`sqlite:///./civiceye.db`).*

### Frontend
```bash
cd frontend
npm install
npm run dev
```
The Vite dev server runs at `http://localhost:5173` and proxies `/api` and `/uploads` to `http://localhost:8000`.

### Demo Accounts (Seeded Automatically)
| Role | Email | Password |
|---|---|---|
| Citizen | `citizen@civiceye.io` | `Citizen@123` |
| Official | `official@civiceye.io` | `Official@123` |
| Admin | `admin@civiceye.io` | `Admin@123` |

---

## API Documentation

Interactive OpenAPI / Swagger documentation is served automatically at:
- **Docker**: http://localhost:8001/docs
- **Local**: http://localhost:8000/docs

### Core Endpoints
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/health` | Service, database dialect & AI engine status | Public |
| `POST` | `/api/auth/register` | Register a new user account | Public |
| `POST` | `/api/auth/login` | Authenticate & receive JWT | Public |
| `POST` | `/api/complaints/analyze` | Run YOLOv8 + OpenCV + duplicate check on media | Public |
| `POST` | `/api/complaints` | Submit complaint (JSON or multipart with media) | Optional |
| `GET` | `/api/complaints` | List, filter, search, and sort complaints | Public |
| `POST` | `/api/complaints/{id}/upvote` | Toggle upvote & recalculate priority | Authenticated |
| `PATCH` | `/api/complaints/{id}/assign` | Assign department & staff | Official / Admin |
| `PATCH` | `/api/complaints/{id}/status` | Update status & upload resolution photo | Official / Admin |
| `GET` | `/api/analytics/overview` | KPIs, trends, department stats & heatmap points | Public |
| `GET` | `/api/notifications` | Fetch user notifications | Authenticated |

---

## Testing

### Backend Unit & Workflow Tests (SQLite, no Docker required)
```bash
cd backend
pytest -v
```

### Live End-to-End Integration Tests (Requires Docker stack running)
```bash
cd backend
python tests/test_live_e2e.py
```

### Frontend Type Check & Production Build
```bash
cd frontend
npm run build
```
