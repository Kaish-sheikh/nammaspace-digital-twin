"""AprilTag (tag36h11) detection, anti-merge room tagging, and multi-view 3D metric scale recovery."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import numpy as np


def _build_apriltag_detector() -> "cv2.aruco.ArucoDetector":
    dictionary = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_APRILTAG_36h11)
    params = cv2.aruco.DetectorParameters()
    params.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_APRILTAG
    return cv2.aruco.ArucoDetector(dictionary, params)


def detect_apriltags_in_frames(
    frames_dir: Path,
    frame_filenames: list[str] | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """
    Scan frames for DICT_APRILTAG_36h11 markers.
    Returns {filename: [{"tag_id": int, "corners": [[x,y]x4], "width": int, "height": int}, ...]}.
    """
    detector = _build_apriltag_detector()
    names = frame_filenames if frame_filenames is not None else sorted(
        p.name for p in frames_dir.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"}
    )
    detections: dict[str, list[dict[str, Any]]] = {}
    for fname in names:
        fpath = frames_dir / fname
        if not fpath.exists():
            continue
        gray = cv2.imread(str(fpath), cv2.IMREAD_GRAYSCALE)
        if gray is None:
            continue
        h, w = gray.shape[:2]
        corners_list, ids, _ = detector.detectMarkers(gray)
        if ids is None or len(ids) == 0:
            continue
        flat_ids = np.asarray(ids).reshape(-1)
        frame_hits: list[dict[str, Any]] = []
        for idx, tag_id in enumerate(flat_ids):
            pts = np.asarray(corners_list[idx], dtype=np.float64).reshape(4, 2)
            frame_hits.append({
                "tag_id": int(tag_id),
                "corners": np.round(pts, 3).tolist(),
                "width": int(w),
                "height": int(h),
            })
        if frame_hits:
            detections[fname] = frame_hits
    return detections


def _triangulate_dlt(obs: list[tuple[np.ndarray, float, float]]) -> np.ndarray | None:
    """Linear DLT triangulation from [(3x4 P, x_norm, y_norm), ...]."""
    if len(obs) < 2:
        return None
    rows: list[np.ndarray] = []
    for P, xn, yn in obs:
        rows.append(xn * P[2, :] - P[0, :])
        rows.append(yn * P[2, :] - P[1, :])
    A = np.vstack(rows)
    _, _, vt = np.linalg.svd(A)
    xh = vt[-1]
    if abs(float(xh[3])) < 1e-10:
        return None
    x3 = xh[:3] / float(xh[3])
    # Cheirality: point must lie in front of most observing cameras
    in_front = sum(1 for P, _, _ in obs if float((P @ np.append(x3, 1.0))[2]) > 0)
    if in_front < max(2, len(obs) // 2):
        return None
    return x3


def estimate_metric_scale_from_apriltags(
    sparse_model_dir: Path,
    frames_dir: Path,
    tag_size_meters: float,
) -> dict[str, Any]:
    """
    Triangulate detected tag36h11 corners across registered COLMAP/GLOMAP views
    and compute exact 1:1 metric scale_factor = tag_size_meters / raw_3d_edge.
    """
    if tag_size_meters <= 0:
        raise ValueError("tag_size_meters must be positive.")
    if not sparse_model_dir.exists():
        raise FileNotFoundError(f"COLMAP sparse model not found: {sparse_model_dir}")

    import pycolmap

    rec = pycolmap.Reconstruction(str(sparse_model_dir))
    if rec.num_reg_images() < 2:
        raise RuntimeError("Need at least 2 registered COLMAP cameras to triangulate AprilTags.")

    by_name: dict[str, Any] = {}
    for img in rec.images.values():
        by_name[img.name] = img
        by_name[Path(img.name).name] = img

    frame_dets = detect_apriltags_in_frames(frames_dir)
    if not frame_dets:
        raise RuntimeError("No AprilTags (tag36h11) detected in frames.")

    # Group corner observations by tag_id
    per_tag_views: dict[int, list[tuple[np.ndarray, Any, np.ndarray, int, int]]] = {}
    for fname, hits in frame_dets.items():
        col_img = by_name.get(fname)
        if col_img is None:
            continue
        cam = rec.cameras[col_img.camera_id]
        P = np.asarray(col_img.cam_from_world().matrix(), dtype=np.float64)
        for hit in hits:
            per_tag_views.setdefault(hit["tag_id"], []).append(
                (P, cam, np.asarray(hit["corners"], dtype=np.float64), hit["width"], hit["height"])
            )

    tag_results: list[dict[str, Any]] = []
    all_edge_lengths: list[float] = []

    for tag_id, views in sorted(per_tag_views.items()):
        if len(views) < 2:
            continue
        corners_3d: list[np.ndarray] = []
        valid_tag = True
        for corner_idx in range(4):
            obs: list[tuple[np.ndarray, float, float]] = []
            for P, cam, c_px, img_w, img_h in views:
                sx = float(cam.width) / max(1, img_w)
                sy = float(cam.height) / max(1, img_h)
                uv = np.array([c_px[corner_idx, 0] * sx, c_px[corner_idx, 1] * sy], dtype=np.float64)
                xy_norm = np.asarray(cam.cam_from_img(uv), dtype=np.float64)
                obs.append((P, float(xy_norm[0]), float(xy_norm[1])))
            pt3 = _triangulate_dlt(obs)
            if pt3 is None:
                valid_tag = False
                break
            corners_3d.append(pt3)
        if not valid_tag or len(corners_3d) != 4:
            continue

        edges = [
            float(np.linalg.norm(corners_3d[(k + 1) % 4] - corners_3d[k]))
            for k in range(4)
        ]
        min_e, max_e = min(edges), max(edges)
        if min_e < 1e-6 or (max_e / min_e) > 1.35:
            continue
        med_e = float(np.median(edges))
        all_edge_lengths.append(med_e)
        tag_results.append({
            "tag_id": tag_id,
            "views": len(views),
            "raw_edge": round(med_e, 6),
            "scale_factor": round(tag_size_meters / med_e, 6),
        })

    if not all_edge_lengths:
        raise RuntimeError(
            "AprilTags were seen in single frames only or failed multi-view square triangulation."
        )

    med_raw_edge = float(np.median(all_edge_lengths))
    scale_factor = float(tag_size_meters / med_raw_edge)
    return {
        "tag_size_meters": round(float(tag_size_meters), 4),
        "raw_edge_units": round(med_raw_edge, 6),
        "scale_factor": round(scale_factor, 6),
        "tags": tag_results,
        # Virtual 2-point ruler inputs that produce exact scale_factor in Step 4 calibrate
        "p1": [0.0, 0.0, 0.0],
        "p2": [round(med_raw_edge, 6), 0.0, 0.0],
        "real_distance_meters": round(float(tag_size_meters), 4),
    }
