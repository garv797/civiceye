"""Duplicate complaint detection using geo-proximity and perceptual hashing.

Supports PostGIS ``ST_DWithin`` on PostgreSQL (when ``Complaint.location_geom``
is populated) with automatic Haversine bounding-box + exact spherical distance
fallback on SQLite or when PostGIS is unavailable.
"""

from __future__ import annotations

import logging
import math
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.domain import Complaint
from app.services.ai_engine import hamming_distance_hex

logger = logging.getLogger(__name__)

EARTH_RADIUS_METERS = 6_371_000.0


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_METERS * c


def _is_postgresql(db: Session) -> bool:
    """Return True if the active SQLAlchemy session is bound to PostgreSQL."""
    try:
        bind = db.get_bind() if hasattr(db, "get_bind") else getattr(db, "bind", None)
        return bool(bind is not None and bind.dialect.name == "postgresql")
    except Exception:
        return False


def _query_nearby_candidates(
    db: Session,
    latitude: float,
    longitude: float,
    category: str,
    radius_meters: float,
) -> list[Complaint]:
    """Fetch active (non-duplicate) complaints within ``radius_meters``."""
    base_query = db.query(Complaint).filter(
        Complaint.duplicate_of_id.is_(None),
        Complaint.status != "Resolved",
    )
    if category:
        base_query = base_query.filter(Complaint.category == category)

    # Prefer PostGIS ST_DWithin when running on PostgreSQL with location_geom
    if _is_postgresql(db) and hasattr(Complaint, "location_geom"):
        try:
            from geoalchemy2 import Geography  # type: ignore[import-untyped]
            from sqlalchemy import cast

            point_expr = func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)
            pg_query = base_query.filter(
                Complaint.location_geom.isnot(None),
                func.ST_DWithin(
                    cast(Complaint.location_geom, Geography),
                    cast(point_expr, Geography),
                    radius_meters,
                ),
            )
            return pg_query.all()
        except Exception as exc:
            logger.debug("PostGIS ST_DWithin unavailable, falling back to Haversine: %s", exc)

    # Bounding-box pre-filter (~1 deg lat ~= 111.32 km) before exact Haversine check
    lat_delta = radius_meters / 111_320.0
    cos_lat = max(0.01, abs(math.cos(math.radians(latitude))))
    lon_delta = radius_meters / (111_320.0 * cos_lat)

    return (
        base_query.filter(
            Complaint.latitude.between(latitude - lat_delta, latitude + lat_delta),
            Complaint.longitude.between(longitude - lon_delta, longitude + lon_delta),
        ).all()
    )


def find_potential_duplicates(
    db: Session,
    latitude: float,
    longitude: float,
    image_phash: str,
    category: str,
    radius_meters: float = 150.0,
    max_hamming: int = 12,
) -> list[dict[str, Any]]:
    """Find active complaints matching both geo-proximity and perceptual image hash.

    Args:
        db: SQLAlchemy database session.
        latitude: Latitude of the newly reported issue.
        longitude: Longitude of the newly reported issue.
        image_phash: 64-bit dHash hex string of the uploaded media.
        category: Issue category to match against active complaints.
        radius_meters: Maximum geographic search radius in meters (default 150m).
        max_hamming: Maximum dHash Hamming distance to consider a visual match (default 12).

    Returns:
        List of matching complaint dicts sorted by ``similarity_score`` descending,
        then ``distance_meters`` ascending.
    """
    if not image_phash:
        return []

    candidates = _query_nearby_candidates(
        db=db,
        latitude=latitude,
        longitude=longitude,
        category=category,
        radius_meters=radius_meters,
    )

    matches: list[dict[str, Any]] = []
    for complaint in candidates:
        if complaint.latitude is None or complaint.longitude is None:
            continue

        distance_m = haversine_meters(
            latitude,
            longitude,
            float(complaint.latitude),
            float(complaint.longitude),
        )
        if distance_m > radius_meters:
            continue

        candidate_hash = getattr(complaint, "image_phash", None)
        if not candidate_hash:
            continue

        hash_dist = hamming_distance_hex(image_phash, candidate_hash)
        if hash_dist > max_hamming:
            continue

        similarity_score = round(max(0.0, 1.0 - (hash_dist / 64.0)), 4)
        matches.append(
            {
                "complaint_id": complaint.id,
                "complaint_code": complaint.complaint_code,
                "title": complaint.title,
                "category": complaint.category,
                "distance_meters": round(distance_m, 2),
                "hash_distance": int(hash_dist),
                "similarity_score": similarity_score,
            }
        )

    matches.sort(key=lambda m: (-m["similarity_score"], m["distance_meters"]))
    return matches
