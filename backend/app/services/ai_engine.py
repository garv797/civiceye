"""CivicEye AI Detection Engine.

Combines real Ultralytics YOLOv8 object detection (with graceful lazy-load
fallback to OpenCV-only mode when weights or ultralytics are unavailable offline)
and OpenCV computer vision feature analysis to classify civic infrastructure
issues, estimate severity, and compute perceptual difference hashes (dHash).

Never fabricates bounding boxes or AI accuracy metrics: ``detections`` always
contains the actual boxes returned by YOLO (or ``[]`` in OpenCV-only mode),
and ``visual_metrics`` reports genuine OpenCV measurements.
"""

from __future__ import annotations

import logging
import os
import threading
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Valid civic issue categories aligned with the CivicEye domain schema
VALID_CATEGORIES = (
    "pothole",
    "garbage",
    "water_leakage",
    "damaged_road",
    "broken_streetlight",
    "other",
)

SEVERITY_LEVELS = ("Low", "Medium", "High", "Critical")

SEVERITY_WEIGHTS: dict[str, float] = {
    "Low": 20.0,
    "Medium": 45.0,
    "High": 70.0,
    "Critical": 95.0,
}

# COCO class groupings used as contextual signals alongside OpenCV cues
GARBAGE_COCO_CLASSES = frozenset(
    {
        "bottle",
        "cup",
        "wine glass",
        "fork",
        "knife",
        "spoon",
        "bowl",
        "banana",
        "apple",
        "sandwich",
        "orange",
        "broccoli",
        "carrot",
        "hot dog",
        "pizza",
        "donut",
        "cake",
        "backpack",
        "handbag",
        "suitcase",
        "umbrella",
        "chair",
        "potted plant",
        "book",
        "vase",
        "scissors",
        "toothbrush",
    }
)

ROAD_COCO_CLASSES = frozenset(
    {
        "car",
        "truck",
        "bus",
        "motorcycle",
        "bicycle",
        "traffic light",
        "stop sign",
        "parking meter",
    }
)

WATER_COCO_CLASSES = frozenset({"fire hydrant", "boat"})

# Lazy YOLO model singleton state
_yolo_lock = threading.Lock()
_yolo_model: Any = None
_yolo_load_attempted: bool = False
_yolo_fallback_reason: str | None = None
_yolo_model_name: str = os.getenv("YOLO_MODEL_PATH", "yolov8n.pt")


def _get_yolo_model() -> tuple[Any, str | None]:
    """Lazily load YOLOv8n once; fall back gracefully to OpenCV-only if unavailable."""
    global _yolo_model, _yolo_load_attempted, _yolo_fallback_reason

    if _yolo_load_attempted:
        return _yolo_model, _yolo_fallback_reason

    with _yolo_lock:
        if _yolo_load_attempted:
            return _yolo_model, _yolo_fallback_reason

        _yolo_load_attempted = True
        try:
            from ultralytics import YOLO  # type: ignore[import-untyped]

            _yolo_model = YOLO(_yolo_model_name)
            _yolo_fallback_reason = None
            logger.info("Loaded YOLO model '%s' successfully.", _yolo_model_name)
        except Exception as exc:
            _yolo_model = None
            _yolo_fallback_reason = f"YOLO unavailable ({type(exc).__name__}: {exc}); using OpenCV-only analysis."
            logger.warning(_yolo_fallback_reason)

    return _yolo_model, _yolo_fallback_reason


def get_model_status() -> dict[str, Any]:
    """Return current AI model availability status without forcing a heavy download if unwanted."""
    model, reason = _get_yolo_model()
    return {
        "yolo_available": model is not None,
        "yolo_model": _yolo_model_name if model is not None else None,
        "cv_engine": "opencv",
        "fallback_reason": reason,
    }


def compute_dhash(image_bgr: np.ndarray) -> str:
    """Compute a 64-bit perceptual difference hash (dHash) as a 16-char hex string.

    Args:
        image_bgr: Input image in OpenCV BGR (or grayscale) format.

    Returns:
        16-character lowercase hexadecimal string representing the 64-bit dHash.
    """
    if image_bgr is None or image_bgr.size == 0:
        raise ValueError("Cannot compute dHash of an empty image.")

    if image_bgr.ndim == 3:
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    else:
        gray = image_bgr

    # Resize to 9x8 (width=9, height=8) to yield 8x8 horizontal pixel differences
    resized = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]

    hash_int = 0
    for bit in diff.flatten():
        hash_int = (hash_int << 1) | int(bool(bit))

    return f"{hash_int:016x}"


def hamming_distance_hex(h1: str, h2: str) -> int:
    """Compute the Hamming distance between two 16-char hexadecimal dHash strings.

    Returns 64 (maximum distance) if either hash is missing or malformed.
    """
    if not h1 or not h2:
        return 64
    try:
        v1 = int(h1.strip(), 16)
        v2 = int(h2.strip(), 16)
    except ValueError:
        return 64
    return (v1 ^ v2).bit_count()


def calculate_priority_score(
    severity: str,
    upvote_count: int,
    duplicate_count: int,
) -> float:
    """Calculate a deterministic priority score from severity, upvotes, and duplicates."""
    base = SEVERITY_WEIGHTS.get(severity, 20.0)
    upvotes = max(0, int(upvote_count))
    duplicates = max(0, int(duplicate_count))

    upvote_boost = min(upvotes * 2.5, 40.0)
    duplicate_boost = min(duplicates * 5.0, 35.0)
    return round(base + upvote_boost + duplicate_boost, 2)


def _run_yolo_detection(image_bgr: np.ndarray, conf_threshold: float = 0.25) -> tuple[list[dict[str, Any]], str | None]:
    """Run real YOLOv8 inference on a BGR image. Returns (detections, fallback_reason)."""
    model, fallback_reason = _get_yolo_model()
    if model is None:
        return [], fallback_reason

    detections: list[dict[str, Any]] = []
    try:
        results = model.predict(source=image_bgr, conf=conf_threshold, verbose=False)
        for result in results:
            names = getattr(result, "names", {}) or {}
            boxes = getattr(result, "boxes", None)
            if boxes is None:
                continue

            xyxy_arr = boxes.xyxy.cpu().numpy() if hasattr(boxes.xyxy, "cpu") else np.asarray(boxes.xyxy)
            conf_arr = boxes.conf.cpu().numpy() if hasattr(boxes.conf, "cpu") else np.asarray(boxes.conf)
            cls_arr = boxes.cls.cpu().numpy() if hasattr(boxes.cls, "cpu") else np.asarray(boxes.cls)

            for box, conf, cls_id in zip(xyxy_arr, conf_arr, cls_arr):
                cid = int(cls_id)
                label = str(names.get(cid, f"class_{cid}"))
                detections.append(
                    {
                        "label": label,
                        "confidence": round(float(conf), 4),
                        "bbox": [round(float(v), 2) for v in box[:4]],
                        "class_id": cid,
                    }
                )
    except Exception as exc:
        err_msg = f"YOLO inference failed ({type(exc).__name__}: {exc}); using OpenCV-only metrics."
        logger.warning(err_msg)
        return [], err_msg

    detections.sort(key=lambda d: d["confidence"], reverse=True)
    return detections, None


def _extract_visual_metrics(image_bgr: np.ndarray) -> dict[str, Any]:
    """Compute genuine OpenCV computer-vision features for civic issue analysis."""
    height, width = image_bgr.shape[:2]
    total_pixels = float(max(1, height * width))

    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2HSV)
    hue, sat, val = cv2.split(hsv)

    # 1. Edge density (Canny)
    edges = cv2.Canny(gray, 80, 180)
    edge_density = float(np.count_nonzero(edges)) / total_pixels

    # 2. Laplacian variance / texture roughness
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    texture_roughness = min(1.0, lap_var / 1500.0)

    # 3. Luminance & dark/shadow region analysis (night / broken streetlight)
    mean_brightness = float(np.mean(gray)) / 255.0
    dark_mask = (val < 55).astype(np.uint8)
    dark_region_ratio = float(np.count_nonzero(dark_mask)) / total_pixels

    bright_mask = (gray > 225).astype(np.uint8) * 255
    bright_contours, _ = cv2.findContours(bright_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    bright_spot_count = sum(1 for c in bright_contours if cv2.contourArea(c) >= 4.0)
    bright_spot_ratio = float(np.count_nonzero(bright_mask)) / total_pixels

    # 4. Water-puddle specular highlights & blue-gray smooth surface
    specular_mask = (val > 210) & (sat < 45)
    specular_ratio = float(np.count_nonzero(specular_mask)) / total_pixels

    # Blue/cyan-grayish hues (OpenCV H in [85..130]) or low-sat cool regions with low local gradient
    sobel_x = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    sobel_y = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad_mag = np.sqrt(sobel_x ** 2 + sobel_y ** 2)
    smooth_mask = grad_mag < 18.0
    cool_water_hue = ((hue >= 85) & (hue <= 135) & (sat >= 20)) | ((sat < 35) & (val >= 70) & (val <= 190))
    water_surface_ratio = float(np.count_nonzero(smooth_mask & cool_water_hue)) / total_pixels

    # 5. Clutter / contour density & color diversity (garbage piles)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    adapt = cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 15, 5
    )
    clutter_contours, _ = cv2.findContours(adapt, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    min_clutter_area = max(12.0, total_pixels * 0.00015)
    max_clutter_area = total_pixels * 0.12
    medium_contours = [
        c for c in clutter_contours if min_clutter_area <= cv2.contourArea(c) <= max_clutter_area
    ]
    contour_count = len(medium_contours)
    clutter_density = min(1.0, contour_count / 120.0)
    color_variance = float(np.std(sat)) / 128.0

    # 6. Road surface & pothole dark-pit contour detection
    road_gray_mask = (sat < 55) & (val >= 50) & (val <= 185)
    road_gray_ratio = float(np.count_nonzero(road_gray_mask)) / total_pixels

    kernel_size = max(15, (min(width, height) // 16) | 1)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    blackhat = cv2.morphologyEx(blurred, cv2.MORPH_BLACKHAT, kernel)
    _, pit_thresh = cv2.threshold(blackhat, 32, 255, cv2.THRESH_BINARY)
    pit_contours, _ = cv2.findContours(pit_thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    pit_min_area = total_pixels * 0.004
    pit_max_area = total_pixels * 0.45
    dark_pit_count = 0
    dark_pit_area = 0.0
    for c in pit_contours:
        area = cv2.contourArea(c)
        if pit_min_area <= area <= pit_max_area:
            x, y, w_box, h_box = cv2.boundingRect(c)
            aspect = max(w_box, h_box) / max(1, min(w_box, h_box))
            if aspect < 5.0:
                dark_pit_count += 1
                dark_pit_area += area

    dark_pit_area_ratio = min(1.0, dark_pit_area / total_pixels)

    # Thin crack-like edges on road-gray regions
    crack_edge_ratio = float(np.count_nonzero((edges > 0) & road_gray_mask)) / total_pixels

    return {
        "edge_density": round(edge_density, 4),
        "laplacian_variance": round(lap_var, 2),
        "texture_roughness": round(texture_roughness, 4),
        "mean_brightness": round(mean_brightness, 4),
        "dark_region_ratio": round(dark_region_ratio, 4),
        "bright_spot_count": int(bright_spot_count),
        "bright_spot_ratio": round(bright_spot_ratio, 4),
        "specular_ratio": round(specular_ratio, 4),
        "water_surface_ratio": round(water_surface_ratio, 4),
        "contour_count": int(contour_count),
        "clutter_density": round(clutter_density, 4),
        "color_variance": round(color_variance, 4),
        "road_gray_ratio": round(road_gray_ratio, 4),
        "dark_pit_count": int(dark_pit_count),
        "dark_pit_area_ratio": round(dark_pit_area_ratio, 4),
        "crack_edge_ratio": round(crack_edge_ratio, 4),
    }


def _classify_and_score(
    detections: list[dict[str, Any]],
    metrics: dict[str, Any],
) -> tuple[str, float, str, str]:
    """Infer category, honest confidence, severity, and explanation from YOLO + OpenCV."""
    detected_labels = [d["label"].lower() for d in detections]
    garbage_hits = [lbl for lbl in detected_labels if lbl in GARBAGE_COCO_CLASSES]
    road_hits = [lbl for lbl in detected_labels if lbl in ROAD_COCO_CLASSES]
    water_hits = [lbl for lbl in detected_labels if lbl in WATER_COCO_CLASSES]

    # Category scores combining OpenCV visual cues and YOLO context
    scores: dict[str, float] = {cat: 0.0 for cat in VALID_CATEGORIES}

    # Pothole: dark enclosed pits on road-like surface + moderate/high texture
    scores["pothole"] = (
        min(0.45, metrics["dark_pit_count"] * 0.16)
        + min(0.30, metrics["dark_pit_area_ratio"] * 2.5)
        + metrics["road_gray_ratio"] * 0.22
        + (0.12 if road_hits else 0.0)
    )

    # Damaged road: high crack edges + rough texture on gray asphalt without isolated pit dominance
    scores["damaged_road"] = (
        min(0.40, metrics["crack_edge_ratio"] * 3.8)
        + metrics["texture_roughness"] * 0.28
        + metrics["road_gray_ratio"] * 0.25
        + (0.12 if road_hits else 0.0)
    )

    # Garbage: high clutter density, many medium contours, color diversity, and COCO waste objects
    scores["garbage"] = (
        metrics["clutter_density"] * 0.35
        + min(0.25, metrics["color_variance"] * 0.45)
        + metrics["edge_density"] * 0.20
        + min(0.35, len(garbage_hits) * 0.14)
    )

    # Water leakage: smooth cool/blue-gray regions + specular reflections + hydrant/water context
    scores["water_leakage"] = (
        min(0.45, metrics["water_surface_ratio"] * 0.95)
        + min(0.28, metrics["specular_ratio"] * 2.2)
        + (0.10 if metrics["texture_roughness"] < 0.35 else 0.0)
        + (0.18 if water_hits else 0.0)
    )

    # Broken streetlight: dark night scene with very low mean brightness & few/no bright light sources
    night_darkness = max(0.0, (0.35 - metrics["mean_brightness"]) / 0.35)
    dim_lights_bonus = 0.20 if (metrics["dark_region_ratio"] > 0.55 and metrics["bright_spot_count"] <= 2) else 0.0
    scores["broken_streetlight"] = (
        night_darkness * 0.48
        + metrics["dark_region_ratio"] * 0.35
        + dim_lights_bonus
        + (0.12 if "traffic light" in detected_labels else 0.0)
    )

    # Baseline for 'other' when all specific signals are weak
    scores["other"] = 0.22

    best_category = max(scores, key=lambda k: scores[k])
    best_score = scores[best_category]

    if best_score < 0.28:
        best_category = "other"
        best_score = scores["other"]

    # Honest confidence bounded to [0.25, 0.92]
    confidence = round(min(0.92, max(0.25, best_score)), 4)

    # Severity estimation based on affected extent and hazard signals
    severity_index = 0.0
    if best_category == "pothole":
        severity_index = metrics["dark_pit_area_ratio"] * 3.5 + metrics["dark_pit_count"] * 0.12 + (0.15 if road_hits else 0.0)
    elif best_category == "damaged_road":
        severity_index = metrics["crack_edge_ratio"] * 4.0 + metrics["texture_roughness"] * 0.45
    elif best_category == "garbage":
        severity_index = metrics["clutter_density"] * 0.65 + min(0.35, len(garbage_hits) * 0.10)
    elif best_category == "water_leakage":
        severity_index = metrics["water_surface_ratio"] * 1.1 + metrics["specular_ratio"] * 1.5
    elif best_category == "broken_streetlight":
        severity_index = metrics["dark_region_ratio"] * 0.85 + max(0.0, 0.35 - metrics["mean_brightness"])
    else:
        severity_index = metrics["edge_density"] * 0.5 + metrics["dark_region_ratio"] * 0.3

    if severity_index >= 0.72:
        severity = "Critical"
    elif severity_index >= 0.48:
        severity = "High"
    elif severity_index >= 0.25:
        severity = "Medium"
    else:
        severity = "Low"

    yolo_summary = (
        f"YOLO detected {len(detections)} object(s) ({', '.join(sorted(set(detected_labels))[:5])})"
        if detections
        else "No COCO objects detected by YOLO (or running in OpenCV-only mode)"
    )
    note = (
        f"{yolo_summary}. OpenCV analysis: edge_density={metrics['edge_density']}, "
        f"dark_pits={metrics['dark_pit_count']}, clutter_density={metrics['clutter_density']}, "
        f"water_surface={metrics['water_surface_ratio']}, dark_ratio={metrics['dark_region_ratio']} "
        f"-> inferred '{best_category}' ({severity} severity)."
    )
    return best_category, confidence, severity, note


def _extract_video_keyframes(file_path: str, max_frames: int = 5) -> list[np.ndarray]:
    """Extract evenly-spaced representative keyframes from a video file."""
    cap = cv2.VideoCapture(file_path)
    if not cap.isOpened():
        raise ValueError(f"Unable to open video file: {file_path}")

    frames: list[np.ndarray] = []
    try:
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if total_frames > 0:
            step = max(1, total_frames // max_frames)
            indices = [min(total_frames - 1, i * step) for i in range(max_frames)]
            # Deduplicate while preserving order
            seen: set[int] = set()
            for idx in indices:
                if idx in seen:
                    continue
                seen.add(idx)
                cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
                ok, frame = cap.read()
                if ok and frame is not None and frame.size > 0:
                    frames.append(frame)
        else:
            # Fallback sequential sampling when frame count metadata is unavailable
            frame_idx = 0
            while len(frames) < max_frames:
                ok, frame = cap.read()
                if not ok:
                    break
                if frame_idx % 15 == 0 and frame is not None and frame.size > 0:
                    frames.append(frame)
                frame_idx += 1
    finally:
        cap.release()

    if not frames:
        raise ValueError(f"No readable frames found in video: {file_path}")
    return frames


def analyze_media(file_path: str, media_type: str = "image") -> dict[str, Any]:
    """Analyze an uploaded image or video for civic infrastructure issues.

    Args:
        file_path: Local filesystem path to the image or video file.
        media_type: Either ``"image"`` or ``"video"``.

    Returns:
        Dictionary containing ``predicted_category``, ``confidence``, ``severity``,
        ``detections``, ``visual_metrics``, ``image_phash``, ``model_info``,
        ``analysis_note``, ``image_width``, and ``image_height``.
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Media file not found: {file_path}")

    normalized_type = (media_type or "image").strip().lower()
    if normalized_type == "video":
        frames = _extract_video_keyframes(file_path, max_frames=5)
    else:
        img = cv2.imread(file_path)
        if img is None or img.size == 0:
            raise ValueError(f"Unable to decode image file: {file_path}")
        frames = [img]

    # Analyze each frame; for videos pick the frame with highest sharpness/signal
    best_frame_result: dict[str, Any] | None = None
    best_frame_score = -1.0
    fallback_reason: str | None = None

    for frame in frames:
        detections, fb_reason = _run_yolo_detection(frame)
        if fb_reason is not None:
            fallback_reason = fb_reason
        metrics = _extract_visual_metrics(frame)
        category, confidence, severity, note = _classify_and_score(detections, metrics)

        # Prefer frames with real detections and sharper texture
        frame_score = confidence + (0.15 if detections else 0.0) + min(0.1, metrics["texture_roughness"] * 0.1)
        if frame_score > best_frame_score:
            best_frame_score = frame_score
            height, width = frame.shape[:2]
            best_frame_result = {
                "predicted_category": category,
                "confidence": confidence,
                "severity": severity,
                "detections": detections,
                "visual_metrics": metrics,
                "image_phash": compute_dhash(frame),
                "model_info": {
                    "yolo_available": fallback_reason is None and _yolo_model is not None,
                    "yolo_model": _yolo_model_name if (fallback_reason is None and _yolo_model is not None) else None,
                    "cv_engine": "opencv",
                    "fallback_reason": fallback_reason,
                    "frames_analyzed": len(frames),
                },
                "analysis_note": note,
                "image_width": int(width),
                "image_height": int(height),
            }

    assert best_frame_result is not None
    return best_frame_result
