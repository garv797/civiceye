"""Unit tests for the CivicEye AI detection engine and geospatial helpers."""

from pathlib import Path

import cv2
import numpy as np
import pytest

from app.services.ai_engine import (
    VALID_CATEGORIES,
    SEVERITY_LEVELS,
    analyze_media,
    calculate_priority_score,
    compute_dhash,
    hamming_distance_hex,
)
from app.services.duplicate import haversine_meters


def _make_pothole_image(width: int = 640, height: int = 480) -> np.ndarray:
    """Generate a synthetic warm-gray asphalt road image with dark enclosed pits."""
    img = np.full((height, width, 3), (110, 122, 132), dtype=np.uint8)
    for cx, cy in [(180, 200), (340, 260), (480, 180)]:
        cv2.ellipse(img, (cx, cy), (34, 14), 0, 0, 360, (20, 20, 20), -1)
    return img


def _make_dark_streetlight_image(width: int = 320, height: int = 240) -> np.ndarray:
    """Generate a dark night scene simulating a broken streetlight."""
    img = np.full((height, width, 3), 12, dtype=np.uint8)
    cv2.rectangle(img, (150, 40), (160, 220), (30, 30, 35), -1)
    return img


def _make_garbage_image(width: int = 320, height: int = 240) -> np.ndarray:
    """Generate a high-clutter, colorful image simulating scattered waste."""
    rng = np.random.default_rng(99)
    img = np.full((height, width, 3), 215, dtype=np.uint8)
    for _ in range(180):
        x = int(rng.integers(8, width - 24))
        y = int(rng.integers(8, height - 24))
        w = int(rng.integers(8, 22))
        h = int(rng.integers(8, 22))
        color = tuple(int(c) for c in rng.integers(80, 255, size=3))
        cv2.rectangle(img, (x, y), (x + w, y + h), color, -1)
        cv2.rectangle(img, (x, y), (x + w, y + h), (240, 240, 240), 1)
    return img


def _make_water_image(width: int = 320, height: int = 240) -> np.ndarray:
    """Generate a smooth blue-cyan surface with bright specular highlights."""
    img = np.full((height, width, 3), (185, 145, 70), dtype=np.uint8)  # BGR: blue-ish
    cv2.ellipse(img, (120, 110), (45, 18), 0, 0, 360, (245, 245, 245), -1)
    cv2.ellipse(img, (210, 150), (35, 12), 0, 0, 360, (240, 240, 240), -1)
    return img


def test_compute_dhash_and_hamming_distance() -> None:
    """dHash produces 16-char hex; identical images have distance 0, distinct images > 0."""
    img1 = _make_pothole_image()
    img2 = _make_garbage_image()

    h1 = compute_dhash(img1)
    h1_again = compute_dhash(img1.copy())
    h2 = compute_dhash(img2)

    assert len(h1) == 16
    assert int(h1, 16) >= 0
    assert h1 == h1_again
    assert hamming_distance_hex(h1, h1_again) == 0
    assert hamming_distance_hex(h1, h2) > 0


def test_compute_dhash_empty_raises() -> None:
    """Empty array raises ValueError."""
    with pytest.raises(ValueError):
        compute_dhash(np.array([], dtype=np.uint8))


def test_hamming_distance_hex_edge_cases() -> None:
    """Test exact bit differences and malformed/empty inputs."""
    assert hamming_distance_hex("0000000000000000", "0000000000000000") == 0
    assert hamming_distance_hex("0000000000000000", "0000000000000001") == 1
    assert hamming_distance_hex("0000000000000000", "ffffffffffffffff") == 64
    assert hamming_distance_hex("", "0000000000000000") == 64
    assert hamming_distance_hex("not-hex", "0000000000000000") == 64


def test_calculate_priority_score() -> None:
    """Priority score increases with severity, upvotes, and duplicates and respects caps."""
    low = calculate_priority_score("Low", 0, 0)
    med = calculate_priority_score("Medium", 0, 0)
    high = calculate_priority_score("High", 0, 0)
    crit = calculate_priority_score("Critical", 0, 0)

    assert low < med < high < crit
    assert low == 20.0
    assert crit == 95.0

    # Upvote and duplicate boost caps (max +40 upvotes, +35 duplicates)
    boosted = calculate_priority_score("Low", 100, 100)
    assert boosted == 20.0 + 40.0 + 35.0

    # Negative counts clamped to 0
    assert calculate_priority_score("Medium", -5, -3) == 45.0


def test_haversine_meters() -> None:
    """Haversine returns 0 for identical coordinates and accurate distances otherwise."""
    assert haversine_meters(37.7749, -122.4194, 37.7749, -122.4194) == pytest.approx(0.0, abs=1e-6)

    # 1 degree of latitude is ~111,195 meters
    dist_lat = haversine_meters(0.0, 0.0, 1.0, 0.0)
    assert 111_000.0 <= dist_lat <= 111_400.0

    # Short urban distance (~111m for 0.001 deg lat)
    short_dist = haversine_meters(37.7749, -122.4194, 37.7759, -122.4194)
    assert 105.0 <= short_dist <= 115.0


@pytest.mark.parametrize(
    ("image_fn", "expected_category"),
    [
        (_make_pothole_image, "pothole"),
        (_make_dark_streetlight_image, "broken_streetlight"),
        (_make_garbage_image, "garbage"),
        (_make_water_image, "water_leakage"),
    ],
)
def test_analyze_media_on_generated_pngs(
    tmp_path: Path,
    image_fn,
    expected_category: str,
) -> None:
    """analyze_media returns valid structure, dHash, metrics, and expected category on synthetic PNGs."""
    img = image_fn()
    img_path = tmp_path / f"{expected_category}.png"
    assert cv2.imwrite(str(img_path), img)

    result = analyze_media(str(img_path), media_type="image")

    assert result["predicted_category"] in VALID_CATEGORIES
    assert result["predicted_category"] == expected_category
    assert 0.25 <= result["confidence"] <= 0.92
    assert result["severity"] in SEVERITY_LEVELS
    assert isinstance(result["detections"], list)
    assert isinstance(result["visual_metrics"], dict)
    assert len(result["image_phash"]) == 16
    assert result["image_width"] == img.shape[1]
    assert result["image_height"] == img.shape[0]
    assert result["model_info"]["cv_engine"] == "opencv"


def test_analyze_media_invalid_inputs(tmp_path: Path) -> None:
    """Missing or corrupt image files raise expected exceptions."""
    with pytest.raises(FileNotFoundError):
        analyze_media(str(tmp_path / "does_not_exist.png"))

    corrupt_path = tmp_path / "corrupt.png"
    corrupt_path.write_bytes(b"not a valid png image")
    with pytest.raises(ValueError):
        analyze_media(str(corrupt_path), media_type="image")
