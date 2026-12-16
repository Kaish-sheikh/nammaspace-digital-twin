"""RANSAC Floor-Plane Leveling, 2-Point Metric Scale Calibration & Viewer Bundle Exporter."""

from __future__ import annotations

import json
import math
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from plyfile import PlyData

from .config import VIEWER_DIR, VIEWER_VENUES_DIR


@dataclass
class CalibrationReport:
    floor_normal_before: list[float]
    floor_inlier_ratio: float
    scale_factor: float
    measured_raw_distance: float
    target_real_meters: float
    splat_count: int
    floor_y_after: float
    bounds: dict[str, float]
    ksplat_path: str
    scene_json_path: str


def _rotation_matrix_from_vectors(vec_a: np.ndarray, vec_b: np.ndarray) -> np.ndarray:
    """Compute 3x3 rotation matrix R such that R @ vec_a == vec_b."""
    a = vec_a / (np.linalg.norm(vec_a) + 1e-12)
    b = vec_b / (np.linalg.norm(vec_b) + 1e-12)
    v = np.cross(a, b)
    c = float(np.dot(a, b))
    if np.linalg.norm(v) < 1e-8:
        if c > 0:
            return np.eye(3, dtype=np.float64)
        # 180-degree flip around an orthogonal axis
        ortho = np.array([1.0, 0.0, 0.0]) if abs(a[0]) < 0.9 else np.array([0.0, 0.0, 1.0])
        axis = np.cross(a, ortho)
        axis /= np.linalg.norm(axis)
        kx, ky, kz = axis
        K = np.array([[0, -kz, ky], [kz, 0, -kx], [-ky, kx, 0]], dtype=np.float64)
        return np.eye(3) + 2.0 * (K @ K)
    s = float(np.linalg.norm(v))
    vx, vy, vz = v
    K = np.array([[0, -vz, vy], [vz, 0, -vx], [-vy, vx, 0]], dtype=np.float64)
    return np.eye(3, dtype=np.float64) + K + (K @ K) * ((1.0 - c) / (s * s))


def _rot_mat_to_quat_wxyz(R: np.ndarray) -> np.ndarray:
    """Convert 3x3 rotation matrix to unit quaternion [w, x, y, z]."""
    tr = float(np.trace(R))
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (R[2, 1] - R[1, 2]) / s
        y = (R[0, 2] - R[2, 0]) / s
        z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2.0
        w = (R[2, 1] - R[1, 2]) / s
        x = 0.25 * s
        y = (R[0, 1] + R[1, 0]) / s
        z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2.0
        w = (R[0, 2] - R[2, 0]) / s
        x = (R[0, 1] + R[1, 0]) / s
        y = 0.25 * s
        z = (R[1, 2] + R[2, 1]) / s
    else:
        s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2.0
        w = (R[1, 0] - R[0, 1]) / s
        x = (R[0, 2] + R[2, 0]) / s
        y = (R[1, 2] + R[2, 1]) / s
        z = 0.25 * s
    q = np.array([w, x, y, z], dtype=np.float64)
    return q / (np.linalg.norm(q) + 1e-12)


def _quat_mul_batch(q_rot: np.ndarray, q_arr: np.ndarray) -> np.ndarray:
    """Multiply unit quaternion q_rot [w,x,y,z] on the left of Nx4 array q_arr [w,x,y,z]."""
    w1, x1, y1, z1 = q_rot
    w2 = q_arr[:, 0]
    x2 = q_arr[:, 1]
    y2 = q_arr[:, 2]
    z2 = q_arr[:, 3]
    out = np.column_stack([
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
    ])
    norms = np.linalg.norm(out, axis=1, keepdims=True) + 1e-12
    return out / norms


def load_gaussian_ply(ply_path: Path) -> dict[str, np.ndarray]:
    """Load 3DGS PLY vertex attributes into standardized numpy arrays."""
    ply = PlyData.read(str(ply_path))
    v = ply["vertex"].data
    names = v.dtype.names or ()

    xyz = np.column_stack([v["x"], v["y"], v["z"]]).astype(np.float64)

    if "scale_0" in names:
        raw_scales = np.column_stack([v["scale_0"], v["scale_1"], v["scale_2"]]).astype(np.float64)
        # Clamp pre-exp log-scales and drop corrupt/non-finite splats (e.g. > FP16 limit)
        raw_scales = np.clip(raw_scales, -30.0, 12.0)
        scales = np.exp(raw_scales)
    else:
        scales = np.full((len(xyz), 3), 0.015, dtype=np.float64)

    if "rot_0" in names:
        quats = np.column_stack([v["rot_0"], v["rot_1"], v["rot_2"], v["rot_3"]]).astype(np.float64)
        quats /= np.linalg.norm(quats, axis=1, keepdims=True) + 1e-12
    else:
        quats = np.tile(np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float64), (len(xyz), 1))

    if "f_dc_0" in names:
        SH_C0 = 0.28209479177387814
        dc = np.column_stack([v["f_dc_0"], v["f_dc_1"], v["f_dc_2"]]).astype(np.float64)
        rgb = np.clip((0.5 + SH_C0 * dc) * 255.0, 0, 255).astype(np.uint8)
    elif "red" in names:
        rgb = np.column_stack([v["red"], v["green"], v["blue"]]).astype(np.uint8)
    else:
        rgb = np.full((len(xyz), 3), 200, dtype=np.uint8)

    if "opacity" in names:
        op_raw = np.clip(v["opacity"].astype(np.float64), -30.0, 30.0)
        alpha = np.clip((1.0 / (1.0 + np.exp(-op_raw))) * 255.0, 0, 255).astype(np.uint8)
    else:
        alpha = np.full(len(xyz), 255, dtype=np.uint8)

    rgba = np.column_stack([rgb, alpha])
    valid_mask = (
        np.isfinite(xyz).all(axis=1)
        & np.isfinite(scales).all(axis=1)
        & np.isfinite(quats).all(axis=1)
        & (np.max(scales, axis=1) <= 65504.0)
    )
    if not np.all(valid_mask):
        xyz = xyz[valid_mask]
        scales = scales[valid_mask]
        quats = quats[valid_mask]
        rgba = rgba[valid_mask]
    return {"xyz": xyz, "scales": scales, "quats": quats, "rgba": rgba}


def load_sparse_points3d_txt(points3d_txt: Path) -> np.ndarray:
    """Load XYZ points from COLMAP points3D.txt for fast preview & 2-point ruler picking."""
    pts: list[list[float]] = []
    if not points3d_txt.exists():
        return np.zeros((0, 3), dtype=np.float64)
    for line in points3d_txt.read_text(encoding="utf-8", errors="ignore").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) >= 4:
            pts.append([float(parts[1]), float(parts[2]), float(parts[3])])
    return np.array(pts, dtype=np.float64) if pts else np.zeros((0, 3), dtype=np.float64)


def fit_floor_plane_ransac(
    points: np.ndarray,
    iterations: int = 4000,
    threshold: float | None = None,
    seed: int = 42,
    hint_up: np.ndarray | None = None,
    cam_centers: np.ndarray | None = None,
) -> tuple[np.ndarray, float, float]:
    """
    Fit dominant planar floor normal and offset d (n.x + d = 0),
    oriented so +normal points upward into the room (above the floor).
    Supports arbitrary unscaled clouds via adaptive span-relative thresholds
    and optional camera-up/position guidance to avoid locking onto the ceiling.
    Returns (normal, d, inlier_ratio).
    """
    if len(points) < 10:
        return np.array([0.0, 1.0, 0.0]), 0.0, 1.0

    # Filter extreme far floaters (keep 3%..97% core) and adapt threshold to cloud scale
    p_low, p_high = np.percentile(points, [3, 97], axis=0)
    core_mask = np.all((points >= p_low) & (points <= p_high), axis=1)
    core_pts = points[core_mask] if np.sum(core_mask) >= 30 else points
    span = float(np.linalg.norm(p_high - p_low))
    eff_thresh = threshold if threshold is not None else max(0.04, 0.005 * span)
    min_edge = max(0.10, 0.015 * span)

    # If camera poses are known, restrict floor plane search to points below camera median
    search_pts = core_pts
    if hint_up is not None and cam_centers is not None and len(cam_centers) > 0:
        cam_med_up = float(np.median(cam_centers @ hint_up))
        below = core_pts[(core_pts @ hint_up) < (cam_med_up - 0.02 * span)]
        if len(below) >= 100:
            search_pts = below

    rng = np.random.default_rng(seed)
    if len(search_pts) > 25000:
        idx = rng.choice(len(search_pts), size=25000, replace=False)
        sample = search_pts[idx]
    else:
        sample = search_pts

    best_score = -1.0
    best_inliers = -1
    best_normal = np.array([0.0, 1.0, 0.0])
    best_d = 0.0

    n_pts = len(sample)
    sub_idx = rng.choice(n_pts, size=min(2500, n_pts), replace=False)
    sub = sample[sub_idx]
    n_sub = len(sub)

    for _ in range(iterations):
        tri = rng.choice(n_pts, size=3, replace=False)
        p1, p2, p3 = sample[tri[0]], sample[tri[1]], sample[tri[2]]
        v1 = p2 - p1
        v2 = p3 - p1
        if np.linalg.norm(v1) < min_edge or np.linalg.norm(v2) < min_edge:
            continue
        normal = np.cross(v1, v2)
        norm_len = np.linalg.norm(normal)
        if norm_len < 1e-8:
            continue
        normal = normal / norm_len
        if hint_up is not None and abs(float(np.dot(normal, hint_up))) < 0.70:
            continue
        d = -float(np.dot(normal, p1))
        signed = sub @ normal + d
        inliers = int(np.sum(np.abs(signed) < eff_thresh))
        score = float(inliers)
        # Without camera hints, prefer exterior boundary planes (floor/ceiling) over mid-room slabs (beds/tables)
        if hint_up is None and cam_centers is None:
            pos_side = int(np.sum(signed >= eff_thresh))
            neg_side = int(np.sum(signed <= -eff_thresh))
            non_inliers = pos_side + neg_side
            if non_inliers >= max(20, int(0.10 * n_sub)):
                one_sided = max(pos_side, neg_side) / non_inliers
                score = float(inliers) * (one_sided ** 3)
        if score > best_score:
            best_score = score
            best_inliers = inliers
            best_normal = normal
            best_d = d

    if hint_up is not None:
        if float(np.dot(best_normal, hint_up)) < 0:
            best_normal = -best_normal
            best_d = -best_d
    else:
        signed = sample @ best_normal + best_d
        pos_count = int(np.sum(signed > 0.08))
        neg_count = int(np.sum(signed < -0.08))
        if neg_count > pos_count:
            best_normal = -best_normal
            best_d = -best_d

    full_inliers = int(np.sum(np.abs(sample @ best_normal + best_d) < eff_thresh))
    return best_normal, best_d, full_inliers / max(1, len(sample))


def write_standard_splat(
    out_path: Path,
    xyz: np.ndarray,
    scales: np.ndarray,
    quats_wxyz: np.ndarray,
    rgba: np.ndarray,
) -> None:
    """Write standard 32-byte .splat binary file compatible with convert_splat_to_ksplat.cjs."""
    n = len(xyz)
    dtype = np.dtype([
        ("pos", "<f4", 3),
        ("scale", "<f4", 3),
        ("rgba", "u1", 4),
        ("rot", "u1", 4),
    ])
    arr = np.empty(n, dtype=dtype)
    arr["pos"] = xyz.astype(np.float32)
    arr["scale"] = scales.astype(np.float32)
    arr["rgba"] = rgba.astype(np.uint8)
    q_u8 = np.clip(quats_wxyz * 128.0 + 128.0, 0, 255).astype(np.uint8)
    arr["rot"] = q_u8
    out_path.parent.mkdir(parents=True, exist_ok=True)
    arr.tofile(str(out_path))


def _auto_extract_obstacles_and_bounds(
    xyz: np.ndarray,
    rgba: np.ndarray,
    cam_xyz: np.ndarray | None = None,
) -> tuple[dict[str, float], list[dict[str, Any]]]:
    """Derive walkable bounds and 2D AABB obstacles from calibrated splat cloud (Y=0 floor)."""
    valid = (rgba[:, 3] >= 30) & (xyz[:, 1] >= -0.3) & (xyz[:, 1] <= 3.5)
    pts = xyz[valid]
    if len(pts) == 0:
        return {"minX": -4.0, "maxX": 4.0, "minZ": -4.0, "maxZ": 4.0}, []

    if cam_xyz is not None and len(cam_xyz) >= 6:
        c_low = np.percentile(cam_xyz[:, [0, 2]], 5, axis=0) - 2.5
        c_high = np.percentile(cam_xyz[:, [0, 2]], 95, axis=0) + 2.5
        min_x, min_z = float(c_low[0]), float(c_low[1])
        max_x, max_z = float(c_high[0]), float(c_high[1])
    else:
        min_x, max_x = np.percentile(pts[:, 0], [5, 95])
        min_z, max_z = np.percentile(pts[:, 2], [5, 95])

    bounds = {
        "minX": round(float(min_x), 2),
        "maxX": round(float(max_x), 2),
        "minZ": round(float(min_z), 2),
        "maxZ": round(float(max_z), 2),
    }

    # Voxelize torso-height obstacles (0.35m <= Y <= 1.75m) inside walkable bounds at 0.30m grid resolution
    cell = 0.30
    obs_pts = pts[
        (pts[:, 1] >= 0.35)
        & (pts[:, 1] <= 1.75)
        & (pts[:, 0] >= bounds["minX"])
        & (pts[:, 0] <= bounds["maxX"])
        & (pts[:, 2] >= bounds["minZ"])
        & (pts[:, 2] <= bounds["maxZ"])
    ]
    obstacles: list[dict[str, Any]] = []
    if len(obs_pts) > 0:
        cols = np.floor(obs_pts[:, 0] / cell).astype(int)
        rows = np.floor(obs_pts[:, 2] / cell).astype(int)
        counts: dict[tuple[int, int], int] = {}
        for c, r in zip(cols, rows):
            counts[(int(c), int(r))] = counts.get((int(c), int(r)), 0) + 1

        # Keep dense obstacle cells (ignore outer perimeter noise)
        thresh = max(12, int(np.percentile(list(counts.values()), 78)))
        dense = sorted(k for k, v in counts.items() if v >= thresh)
        for idx, (c, r) in enumerate(dense[:120]):
            x0 = round(c * cell, 2)
            z0 = round(r * cell, 2)
            obstacles.append({
                "id": f"auto_obs_{idx + 1}",
                "name": "Detected Structure",
                "minX": x0,
                "maxX": round(x0 + cell, 2),
                "minZ": z0,
                "maxZ": round(z0 + cell, 2),
                "type": "wall",
            })

    return bounds, obstacles


def _load_colmap_up_and_centers(sparse_model_dir: Path | None) -> tuple[np.ndarray | None, np.ndarray | None]:
    if sparse_model_dir is None or not sparse_model_dir.exists():
        return None, None
    try:
        import pycolmap

        rec = pycolmap.Reconstruction(str(sparse_model_dir))
        if rec.num_reg_images() == 0:
            return None, None
        ups = np.array([-img.cam_from_world().rotation.matrix()[1, :] for img in rec.images.values()], dtype=np.float64)
        mean_up = np.mean(ups, axis=0)
        mean_up /= np.linalg.norm(mean_up) + 1e-12
        centers = np.array([img.projection_center() for img in rec.images.values()], dtype=np.float64)
        return mean_up, centers
    except Exception:
        return None, None


def calibrate_and_export_venue(
    ply_path: Path,
    slug: str,
    venue_name: str,
    p1: tuple[float, float, float],
    p2: tuple[float, float, float],
    real_distance_meters: float,
    analysis: dict[str, Any] | None = None,
    convert_to_ksplat: bool = True,
    sparse_model_dir: Path | None = None,
) -> CalibrationReport:
    """
    1. Level the splat cloud via RANSAC floor-plane fitting (+Y up).
    2. Scale uniformly so ||p2 - p1|| equals `real_distance_meters`.
    3. Shift floor plane to Y = 0.0 and center XZ around (0, 0).
    4. Export `.splat`, `.ksplat` (via viewer converter), and `scene.json` bundle.
    """
    if real_distance_meters <= 0:
        raise ValueError("real_distance_meters must be positive.")

    data = load_gaussian_ply(ply_path)
    xyz = data["xyz"]
    scales = data["scales"]
    quats = data["quats"]
    rgba = data["rgba"]

    # Filter extreme outlier floaters for plane fitting
    max_s = np.max(scales, axis=1)
    scale_cap = max(0.8, float(np.percentile(max_s, 95)))
    valid_mask = (rgba[:, 3] >= 20) & (max_s <= scale_cap)
    sample_pts = xyz[valid_mask] if np.sum(valid_mask) > 50 else xyz

    hint_up, cam_centers = _load_colmap_up_and_centers(sparse_model_dir)
    normal, d_raw, inlier_ratio = fit_floor_plane_ransac(
        sample_pts, hint_up=hint_up, cam_centers=cam_centers
    )
    R = _rotation_matrix_from_vectors(normal, np.array([0.0, 1.0, 0.0]))
    q_rot = _rot_mat_to_quat_wxyz(R)

    # Compute exact metric scale from the two picked reference points
    p1_arr = np.array(p1, dtype=np.float64)
    p2_arr = np.array(p2, dtype=np.float64)
    raw_dist = float(np.linalg.norm(p2_arr - p1_arr))
    if raw_dist < 1e-6:
        raise ValueError("Reference points p1 and p2 must be distinct.")
    scale_factor = real_distance_meters / raw_dist

    # Apply rotation + metric scaling
    xyz_rot = (xyz @ R.T) * scale_factor
    scales_scaled = scales * scale_factor
    quats_rot = _quat_mul_batch(q_rot, quats)

    # Re-estimate floor Y from rotated+scaled points and place floor cleanly at Y = 0.0
    sample_rot = (sample_pts @ R.T) * scale_factor
    p_floor_y = float(np.dot(R @ (-d_raw * normal), np.array([0.0, 1.0, 0.0])) * scale_factor)
    near_floor = sample_rot[np.abs(sample_rot[:, 1] - p_floor_y) < 0.15]
    floor_y = float(np.median(near_floor[:, 1])) if len(near_floor) > 20 else p_floor_y

    cams_final: np.ndarray | None = None
    if cam_centers is not None and len(cam_centers) > 0:
        cams_rot = (cam_centers @ R.T) * scale_factor
        center_x = float(np.median(cams_rot[:, 0]))
        center_z = float(np.median(cams_rot[:, 2]))
        cams_final = cams_rot - np.array([center_x, floor_y, center_z], dtype=np.float64)
    else:
        center_x = float(np.median(sample_rot[:, 0]))
        center_z = float(np.median(sample_rot[:, 2]))

    xyz_final = xyz_rot - np.array([center_x, floor_y, center_z], dtype=np.float64)

    # Aggressive floater, fog & needle pruning for crisp architectural walls/rooms (>= 1,000 splats)
    if len(xyz_final) >= 1000:
        sorted_sc = np.sort(scales_scaled, axis=1)  # [min, med, max]
        min_sc = np.maximum(sorted_sc[:, 0], 1e-6)
        med_sc = np.maximum(sorted_sc[:, 1], 1e-6)
        max_sc = sorted_sc[:, 2]
        needle_ratio = max_sc / med_sc       # streaks/needles have max >> med
        flatness_ratio = max_sc / min_sc     # extreme paper needles exceed 40x
        keep = (
            (rgba[:, 3] >= 26)
            & (max_sc <= 0.18)
            & (needle_ratio <= 9.0)
            & (flatness_ratio <= 120.0)
            & (xyz_final[:, 1] >= -0.25)
            & (xyz_final[:, 1] <= 3.25)
        )
        if cams_final is not None and len(cams_final) >= 6:
            cx_low, cz_low = np.percentile(cams_final[:, [0, 2]], 5, axis=0) - 2.8
            cx_high, cz_high = np.percentile(cams_final[:, [0, 2]], 95, axis=0) + 2.8
            keep &= (
                (xyz_final[:, 0] >= cx_low)
                & (xyz_final[:, 0] <= cx_high)
                & (xyz_final[:, 2] >= cz_low)
                & (xyz_final[:, 2] <= cz_high)
            )
        if int(np.sum(keep)) >= 500:
            xyz_final = xyz_final[keep]
            scales_scaled = scales_scaled[keep]
            quats_rot = quats_rot[keep]
            rgba = rgba[keep]

    bounds, obstacles = _auto_extract_obstacles_and_bounds(xyz_final, rgba, cam_xyz=cams_final)

    venue_dir = VIEWER_VENUES_DIR / slug
    venue_dir.mkdir(parents=True, exist_ok=True)

    splat_out = venue_dir / "model.splat"
    ksplat_out = venue_dir / "model.ksplat"
    write_standard_splat(splat_out, xyz_final, scales_scaled, quats_rot, rgba)

    final_model_url = f"/venues/{slug}/model.splat"
    converter_js = VIEWER_DIR / "scripts" / "convert_splat_to_ksplat.cjs"
    if convert_to_ksplat and converter_js.exists():
        try:
            subprocess.run(
                ["node", str(converter_js), str(splat_out), str(ksplat_out), "1"],
                cwd=str(VIEWER_DIR),
                check=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            final_model_url = f"/venues/{slug}/model.ksplat"
        except Exception:
            pass

    # Build deduplicated auto-POIs and floorplan zones (1 per distinct room/zone)
    segments = (analysis or {}).get("segments", [])
    grouped_zones: dict[str, dict[str, Any]] = {}
    for seg in segments:
        zone_key = (seg.get("blueprint_zone") or seg.get("label") or seg["segment_id"]).strip()
        norm_key = zone_key.lower()
        if norm_key not in grouped_zones:
            grouped_zones[norm_key] = {
                "id": seg["segment_id"],
                "title": zone_key,
                "segment_ids": [seg["segment_id"]],
                "frame_count": len(seg.get("frame_filenames", [])),
            }
        else:
            grouped_zones[norm_key]["segment_ids"].append(seg["segment_id"])
            grouped_zones[norm_key]["frame_count"] += len(seg.get("frame_filenames", []))

    unique_zones = list(grouped_zones.values())[:8]
    if not unique_zones:
        unique_zones = [
            {"id": "zone_north", "title": "North Wing", "segment_ids": ["auto_n"], "frame_count": 0},
            {"id": "zone_east", "title": "East Wing", "segment_ids": ["auto_e"], "frame_count": 0},
            {"id": "zone_south", "title": "South Wing", "segment_ids": ["auto_s"], "frame_count": 0},
            {"id": "zone_west", "title": "West Wing", "segment_ids": ["auto_w"], "frame_count": 0},
        ]
    pois: list[dict[str, Any]] = []
    zones: list[dict[str, Any]] = []
    palette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899"]

    num_zones = max(1, len(unique_zones))
    span_x = max(2.0, bounds["maxX"] - bounds["minX"])
    span_z = max(2.0, bounds["maxZ"] - bounds["minZ"])
    cx = (bounds["minX"] + bounds["maxX"]) * 0.5
    cz = (bounds["minZ"] + bounds["maxZ"]) * 0.5
    for idx, zinfo in enumerate(unique_zones):
        angle = (2.0 * math.pi * idx) / num_zones
        px = round(cx + math.cos(angle) * span_x * 0.28, 2)
        pz = round(cz + math.sin(angle) * span_z * 0.28, 2)
        color = palette[idx % len(palette)]
        pois.append({
            "id": zinfo["id"],
            "title": zinfo["title"],
            "category": "room",
            "badge": zinfo["title"].upper()[:14],
            "roomName": zinfo["title"],
            "capacity": f"{zinfo['frame_count']} Frames • {len(zinfo['segment_ids'])} Pass(es)",
            "desc": f"AI-isolated spatial zone ({', '.join(zinfo['segment_ids'])}) with 1:1 metric floor calibration.",
            "keyEquipment": ["1:1 Metric Scale", "Anti-Merge Isolated"],
            "pos": {"x": px, "y": 0.9, "z": pz},
            "color": int(color.lstrip("#"), 16),
            "searchTags": [zinfo["title"], *zinfo["segment_ids"]],
            "status": "Available",
        })
        half_w = round(max(0.6, span_x * 0.22), 2)
        half_d = round(max(0.6, span_z * 0.22), 2)
        zones.append({
            "id": zinfo["id"],
            "name": zinfo["title"],
            "badge": f"Z{idx + 1}",
            "color": color,
            "fillColor": f"{color}28",
            "strokeColor": color,
            "bounds": {
                "minX": round(px - half_w, 2),
                "maxX": round(px + half_w, 2),
                "minZ": round(pz - half_d, 2),
                "maxZ": round(pz + half_d, 2),
            },
            "labelPos": {"x": px, "z": pz},
        })

    if cams_final is not None and len(cams_final) > 0:
        sx = float(np.clip(cams_final[0, 0], bounds["minX"] + 0.3, bounds["maxX"] - 0.3))
        sz = float(np.clip(cams_final[0, 2], bounds["minZ"] + 0.3, bounds["maxZ"] - 0.3))
        cam_spawn = {"x": round(sx, 2), "y": 1.6, "z": round(sz, 2)}
        cam_look = {"x": round(cx, 2), "y": 1.4, "z": round(cz, 2)}
    else:
        floor_candidates = xyz_final[(rgba[:, 3] >= 40) & (xyz_final[:, 1] >= -0.15) & (xyz_final[:, 1] <= 0.25)]
        sx, sz = cx, float(min(bounds["maxZ"] - 0.8, 2.0))
        if len(floor_candidates) > 0:
            # Prefer a floor sample near center that clears auto-extracted obstacle boxes
            order = np.argsort((floor_candidates[:, 0] - cx) ** 2 + (floor_candidates[:, 2] - cz) ** 2)
            for idx in order[:: max(1, len(order) // 400)]:
                px, pz = float(floor_candidates[idx, 0]), float(floor_candidates[idx, 2])
                if not (bounds["minX"] + 0.4 <= px <= bounds["maxX"] - 0.4 and bounds["minZ"] + 0.4 <= pz <= bounds["maxZ"] - 0.4):
                    continue
                blocked = any(
                    (o["minX"] - 0.35 <= px <= o["maxX"] + 0.35) and (o["minZ"] - 0.35 <= pz <= o["maxZ"] + 0.35)
                    for o in obstacles
                )
                if not blocked:
                    sx, sz = px, pz
                    break
        cam_spawn = {"x": round(sx, 2), "y": 1.6, "z": round(sz, 2)}
        cam_look = {"x": round(cx, 2), "y": 1.4, "z": round(cz, 2)}

    scene_json = {
        "id": slug,
        "name": venue_name,
        "path": final_model_url,
        "fallbackPath": f"/venues/{slug}/model.splat",
        "size": f"{len(xyz_final) / 1e6:.2f}M Splats",
        "splatCount": f"{len(xyz_final):,} Splats",
        "fidelity": "Metric 1:1 3DGS (Round 3)",
        "rotation": {"x": 0, "y": 0, "z": 0},
        "position": {"x": 0, "y": 0, "z": 0},
        "scale": {"x": 1.0, "y": 1.0, "z": 1.0},
        "splatScale": 1.15,
        "eyeHeight": 1.6,
        "cameraPos": cam_spawn,
        "cameraLook": cam_look,
        "splatAlphaRemovalThreshold": 24,
        "calibration": {
            "scaleFactor": round(scale_factor, 6),
            "floorNormalBefore": [round(float(x), 4) for x in normal],
            "floorInlierRatio": round(inlier_ratio, 4),
            "referenceDistanceMeters": real_distance_meters,
        },
        "walkableBounds": bounds,
        "roomBoundary": {
            "id": f"{slug}_shell",
            "name": f"{venue_name} Perimeter",
            **bounds,
            "doorways": [],
        },
        "obstacles": obstacles,
        "pois": pois,
        "floorplan": {
            "bounds": bounds,
            "zones": zones,
            "walls": [],
            "furniture": obstacles,
            "doorways": [],
        },
        "clarificationQuestions": (analysis or {}).get("clarification_questions", []),
        "spatialGraph": (analysis or {}).get("spatial_graph", {}),
    }

    scene_json_path = venue_dir / "scene.json"
    scene_json_path.write_text(json.dumps(scene_json, indent=2), encoding="utf-8")

    return CalibrationReport(
        floor_normal_before=[round(float(x), 4) for x in normal],
        floor_inlier_ratio=round(inlier_ratio, 4),
        scale_factor=round(scale_factor, 6),
        measured_raw_distance=round(raw_dist, 6),
        target_real_meters=real_distance_meters,
        splat_count=len(xyz_final),
        floor_y_after=0.0,
        bounds=bounds,
        ksplat_path=str(ksplat_out if ksplat_out.exists() else splat_out),
        scene_json_path=str(scene_json_path),
    )
