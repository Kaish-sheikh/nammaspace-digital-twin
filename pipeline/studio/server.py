"""FastAPI server for the NammaSpace Round 3 Pipeline Studio UI."""

from __future__ import annotations

import json
import re
import threading
import uuid
from dataclasses import asdict
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ..core.airvis_bridge import get_airvis_mcp_path, run_airvis_training
from ..core.apriltag_scale import estimate_metric_scale_from_apriltags
from ..core.brush_bridge import get_brush_cli_path, run_brush_training
from ..core.config import (
    WORKSPACE_DIR,
    get_colmap_backend,
    get_colmap_bin,
    get_ffmpeg_bin,
    get_postshot_cli_path,
)
from ..core.local_vlm import detect_local_vlm_backend, inject_clarification_answer
from ..core.constrained_sfm import (
    build_constrained_match_list,
    export_isolated_room_batches,
    prepare_postshot_import_bundle,
    run_constrained_colmap,
)
from ..core.metric_calibrator import (
    VIEWER_VENUES_DIR,
    calibrate_and_export_venue,
    fit_floor_plane_ransac,
    load_gaussian_ply,
    load_sparse_points3d_txt,
)
from ..core.postshot_bridge import (
    PostshotLicenseError,
    get_postshot_gui_path,
    run_postshot_training,
)
from ..core.room_analyzer import segment_and_detect_doubts
from ..core.video_ingest import FrameEntry, extract_frames_from_videos

app = FastAPI(title="NammaSpace Round 3 Pipeline Studio")

STATIC_DIR = Path(__file__).resolve().parent / "static"
WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

JOBS: dict[str, dict[str, Any]] = {}


def _slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip().lower()).strip("_")
    return s or f"venue_{uuid.uuid4().hex[:6]}"


def _proj_dir(project_id: str) -> Path:
    d = WORKSPACE_DIR / project_id
    if not d.exists():
        raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found")
    return d


def _load_meta(pdir: Path) -> dict[str, Any]:
    return json.loads((pdir / "project.json").read_text(encoding="utf-8"))


def _save_meta(pdir: Path, meta: dict[str, Any]) -> None:
    (pdir / "project.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


class LocalProjectRequest(BaseModel):
    name: str
    video_paths: list[str]
    blueprint_path: str | None = None
    fps: float = 2.0


class DoubtDecisionRequest(BaseModel):
    status: str  # "different_room" | "same_room"
    label_a: str | None = None
    label_b: str | None = None


class ClarifyAnswerRequest(BaseModel):
    choice_id: str | None = None
    numeric_value: float | None = None
    unit: str | None = "cm"
    notes: str = ""
    label_a: str | None = None
    label_b: str | None = None


class ReconstructRequest(BaseModel):
    trainer_backend: str = "brush"   # "brush" | "airvis" | "postshot"
    mapper_mode: str = "glomap"      # "glomap" | "incremental"
    profile: str = "Splat3"
    max_num_splats: int = 3000
    train_steps_limit: int | None = 100
    use_colmap: bool = True


class CalibrateRequest(BaseModel):
    p1: list[float]
    p2: list[float]
    real_distance_meters: float
    ply_path: str | None = None
    convert_to_ksplat: bool = True


class SceneLayoutUpdateRequest(BaseModel):
    walkableBounds: dict[str, float] | None = None
    obstacles: list[dict[str, Any]] | None = None


class AprilTagScaleRequest(BaseModel):
    tag_size_meters: float = 0.20


@app.get("/", response_class=HTMLResponse)
def index() -> HTMLResponse:
    return HTMLResponse((STATIC_DIR / "index.html").read_text(encoding="utf-8"))


@app.get("/api/system/status")
def system_status() -> dict[str, Any]:
    local_vlm = detect_local_vlm_backend()
    return {
        "colmap_bin": get_colmap_bin(),
        "colmap_backend": get_colmap_backend(),
        "postshot_cli": get_postshot_cli_path(),
        "airvis_mcp": get_airvis_mcp_path(),
        "brush_cli": get_brush_cli_path(),
        "ffmpeg_bin": get_ffmpeg_bin(),
        "local_vlm": local_vlm,
        "offline_ready": True,
    }


@app.get("/api/projects")
def list_projects() -> list[dict[str, Any]]:
    projects: list[dict[str, Any]] = []
    for d in sorted(WORKSPACE_DIR.iterdir()):
        meta_file = d / "project.json"
        if d.is_dir() and meta_file.exists():
            projects.append(_load_meta(d))
    return projects


@app.post("/api/projects/local")
def create_local_project(req: LocalProjectRequest) -> dict[str, Any]:
    slug = _slugify(req.name)
    pdir = WORKSPACE_DIR / slug
    pdir.mkdir(parents=True, exist_ok=True)
    clean_videos = [p.strip().strip('"').strip("'") for p in req.video_paths if p.strip()]
    clean_bp = req.blueprint_path.strip().strip('"').strip("'") if req.blueprint_path else None
    meta = {
        "id": slug,
        "name": req.name,
        "video_paths": clean_videos,
        "blueprint_path": clean_bp,
        "fps": req.fps,
        "stage": "created",
    }
    _save_meta(pdir, meta)
    return meta


@app.post("/api/projects/upload")
async def create_uploaded_project(
    name: str = Form(...),
    fps: float = Form(2.0),
    videos: list[UploadFile] = File(...),
    blueprint: UploadFile | None = File(None),
) -> dict[str, Any]:
    slug = _slugify(name)
    pdir = WORKSPACE_DIR / slug
    uploads = pdir / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)

    saved_videos: list[str] = []
    for vid in videos:
        target = uploads / Path(vid.filename or "capture.mp4").name
        target.write_bytes(await vid.read())
        saved_videos.append(str(target))

    bp_path: str | None = None
    if blueprint and blueprint.filename:
        bp_target = uploads / Path(blueprint.filename).name
        bp_target.write_bytes(await blueprint.read())
        bp_path = str(bp_target)

    meta = {
        "id": slug,
        "name": name,
        "video_paths": saved_videos,
        "blueprint_path": bp_path,
        "fps": fps,
        "stage": "created",
    }
    _save_meta(pdir, meta)
    return meta


@app.get("/api/projects/{project_id}")
def get_project(project_id: str) -> dict[str, Any]:
    pdir = _proj_dir(project_id)
    meta = _load_meta(pdir)
    analysis_path = pdir / "analysis.json"
    if analysis_path.exists():
        meta["analysis"] = json.loads(analysis_path.read_text(encoding="utf-8"))
    constraints_path = pdir / "sfm" / "postshot_constraints_manifest.json"
    if constraints_path.exists():
        meta["constraints"] = json.loads(constraints_path.read_text(encoding="utf-8"))
    return meta


@app.get("/api/projects/{project_id}/frames/{filename}")
def get_frame(project_id: str, filename: str) -> FileResponse:
    pdir = _proj_dir(project_id)
    fpath = pdir / "frames" / Path(filename).name
    if not fpath.exists():
        raise HTTPException(status_code=404, detail="Frame not found")
    return FileResponse(fpath)


@app.post("/api/projects/{project_id}/analyze")
def analyze_project(
    project_id: str,
    transition_drop_threshold: float = 0.66,
    doubt_similarity_threshold: float = 0.84,
    reuse_frames: bool = True,
) -> dict[str, Any]:
    pdir = _proj_dir(project_id)
    meta = _load_meta(pdir)
    sources = [Path(p) for p in meta.get("video_paths", [])]
    if not sources:
        raise HTTPException(status_code=400, detail="No video/image sources attached to project")

    manifest_path = pdir / "frames_manifest.json"
    frames: list[FrameEntry] = []
    if reuse_frames and manifest_path.exists():
        raw_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if raw_manifest and all(Path(item["path"]).exists() for item in raw_manifest):
            frames = [FrameEntry(**item) for item in raw_manifest]

    if not frames:
        frames = extract_frames_from_videos(
            sources, pdir, fps=float(meta.get("fps", 1.5))
        )
    bp = Path(meta["blueprint_path"]) if meta.get("blueprint_path") else None
    analysis = segment_and_detect_doubts(
        frames,
        pdir,
        blueprint_path=bp,
        transition_drop_threshold=transition_drop_threshold,
        doubt_similarity_threshold=doubt_similarity_threshold,
    )
    match_stats = build_constrained_match_list(analysis, pdir)
    meta["stage"] = "analyzed"
    _save_meta(pdir, meta)
    return {"analysis": analysis, "constraints": asdict(match_stats)}


@app.post("/api/projects/{project_id}/doubts/{doubt_id}")
def resolve_doubt(project_id: str, doubt_id: str, req: DoubtDecisionRequest) -> dict[str, Any]:
    if req.status not in ("different_room", "same_room"):
        raise HTTPException(status_code=400, detail="status must be 'different_room' or 'same_room'")
    pdir = _proj_dir(project_id)
    analysis_path = pdir / "analysis.json"
    if not analysis_path.exists():
        raise HTTPException(status_code=400, detail="Project has not been analyzed yet")
    analysis = json.loads(analysis_path.read_text(encoding="utf-8"))

    found = None
    for d in analysis.get("doubts", []):
        if d["doubt_id"] == doubt_id:
            d["status"] = req.status
            if req.label_a:
                d["label_a"] = req.label_a
            if req.label_b:
                d["label_b"] = req.label_b
            found = d
            break
    if not found:
        raise HTTPException(status_code=404, detail=f"Doubt '{doubt_id}' not found")

    # Sync updated labels back to segments if supplied
    for seg in analysis.get("segments", []):
        if req.label_a and seg["segment_id"] == found["segment_a"]:
            seg["label"] = req.label_a
        if req.label_b and seg["segment_id"] == found["segment_b"]:
            seg["label"] = req.label_b

    analysis_path.write_text(json.dumps(analysis, indent=2), encoding="utf-8")
    match_stats = build_constrained_match_list(analysis, pdir)
    return {"doubt": found, "constraints": asdict(match_stats)}


@app.post("/api/projects/{project_id}/clarify/{question_id}")
def submit_clarification(project_id: str, question_id: str, req: ClarifyAnswerRequest) -> dict[str, Any]:
    """Ingest a structured Human-in-the-Loop clarification answer into spatial_graph & COLMAP constraints."""
    pdir = _proj_dir(project_id)
    analysis_path = pdir / "analysis.json"
    if not analysis_path.exists():
        raise HTTPException(status_code=400, detail="Project has not been analyzed yet")
    analysis = json.loads(analysis_path.read_text(encoding="utf-8"))
    try:
        updated_q = inject_clarification_answer(analysis, question_id, req.model_dump())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    analysis_path.write_text(json.dumps(analysis, indent=2), encoding="utf-8")
    match_stats = build_constrained_match_list(analysis, pdir)
    return {
        "question": updated_q,
        "spatial_graph": analysis.get("spatial_graph", {}),
        "constraints": asdict(match_stats),
    }


@app.post("/api/projects/{project_id}/reconstruct")
def start_reconstruction(project_id: str, req: ReconstructRequest) -> dict[str, Any]:
    pdir = _proj_dir(project_id)
    analysis_path = pdir / "analysis.json"
    if not analysis_path.exists():
        raise HTTPException(status_code=400, detail="Run /analyze before /reconstruct")
    analysis = json.loads(analysis_path.read_text(encoding="utf-8"))
    match_stats = build_constrained_match_list(analysis, pdir)
    export_isolated_room_batches(analysis, pdir / "frames", pdir)

    job_id = uuid.uuid4().hex[:10]
    JOBS[job_id] = {"job_id": job_id, "project_id": project_id, "status": "running", "logs": [], "error": None}

    def log(msg: str) -> None:
        JOBS[job_id]["logs"].append(msg)

    def worker() -> None:
        try:
            sparse_dir: Path | None = None
            if req.use_colmap and get_colmap_backend():
                log(f"[Pipeline] Running Anti-Merge Constrained SfM ({req.mapper_mode.upper()})...")
                sparse_dir = run_constrained_colmap(
                    pdir / "frames",
                    pdir / "sfm",
                    Path(match_stats.match_list_path),
                    mapper_mode=req.mapper_mode,
                    log_cb=log,
                )
                log(f"[Pipeline] Constrained sparse model ready: {sparse_dir}")
            else:
                log("[Pipeline] COLMAP skipped/unavailable; using Postshot direct pose estimation.")

            if sparse_dir is not None:
                bundle_dir = prepare_postshot_import_bundle(
                    pdir / "frames", sparse_dir, pdir / "postshot_import_bundle"
                )
                meta = _load_meta(pdir)
                meta["bundle_dir"] = str(bundle_dir)
                _save_meta(pdir, meta)
                log(f"[Pipeline] Prepared Postshot GUI import bundle: {bundle_dir}")

            out_psht = pdir / "postshot" / f"{project_id}.psht"
            out_ply = pdir / "postshot" / f"{project_id}_raw.ply"

            if req.trainer_backend == "brush":
                log("[Pipeline] Starting open-source Brush headless 3DGS training...")
                run_brush_training(
                    bundle_dir=pdir / "postshot_import_bundle",
                    export_ply=out_ply,
                    max_num_splats=req.max_num_splats,
                    train_steps_limit=req.train_steps_limit,
                    log_cb=log,
                )
                meta = _load_meta(pdir)
                meta["stage"] = "reconstructed"
                meta["raw_ply_path"] = str(out_ply)
                _save_meta(pdir, meta)
                JOBS[job_id]["status"] = "completed"
                JOBS[job_id]["raw_ply_path"] = str(out_ply)
            elif req.trainer_backend == "airvis":
                log("[Pipeline] Starting AirVis Studio 3DGS training...")
                run_airvis_training(
                    frames_dir=pdir / "frames",
                    sparse_model_dir=sparse_dir,
                    workspace_root=pdir / "airvis_ws",
                    workspace_name=project_id,
                    export_ply=out_ply,
                    max_num_splats=req.max_num_splats,
                    train_steps_limit=req.train_steps_limit,
                    log_cb=log,
                )
                meta = _load_meta(pdir)
                meta["stage"] = "reconstructed"
                meta["raw_ply_path"] = str(out_ply)
                _save_meta(pdir, meta)
                JOBS[job_id]["status"] = "completed"
                JOBS[job_id]["raw_ply_path"] = str(out_ply)
            else:
                log("[Pipeline] Starting Jawset Postshot CLI training...")
                try:
                    run_postshot_training(
                        frames_dir=pdir / "frames",
                        sparse_model_dir=sparse_dir,
                        output_psht=out_psht,
                        export_ply=out_ply,
                        profile=req.profile,
                        max_num_splats=req.max_num_splats,
                        train_steps_limit=req.train_steps_limit,
                        log_cb=log,
                    )
                    meta = _load_meta(pdir)
                    meta["stage"] = "reconstructed"
                    meta["raw_ply_path"] = str(out_ply)
                    meta["psht_path"] = str(out_psht)
                    _save_meta(pdir, meta)
                    JOBS[job_id]["status"] = "completed"
                    JOBS[job_id]["raw_ply_path"] = str(out_ply)
                except PostshotLicenseError as lic_err:
                    log(f"[INFO] {lic_err}")
                    log(
                        "[NEXT] Drag 'postshot_import_bundle/images' and 'postshot_import_bundle/sparse/0' "
                        "into Postshot GUI (postshot.exe), train, export .ply, and paste its path in Step 4."
                    )
                    JOBS[job_id]["status"] = "awaiting_gui_export"
                    JOBS[job_id]["bundle_dir"] = str(pdir / "postshot_import_bundle")
        except Exception as exc:
            JOBS[job_id]["status"] = "failed"
            JOBS[job_id]["error"] = str(exc)
            log(f"[ERROR] {exc}")

    threading.Thread(target=worker, daemon=True).start()
    return {"job_id": job_id, "constraints": asdict(match_stats)}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict[str, Any]:
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Job not found")
    return JOBS[job_id]


@app.post("/api/projects/{project_id}/launch-postshot-gui")
def launch_postshot_gui(project_id: str) -> dict[str, Any]:
    import os
    import subprocess

    pdir = _proj_dir(project_id)
    bundle_dir = pdir / "postshot_import_bundle"
    if not bundle_dir.exists():
        raise HTTPException(status_code=400, detail="Run constrained reconstruction first to build postshot_import_bundle.")
    gui = get_postshot_gui_path()
    if gui and Path(gui).exists():
        subprocess.Popen([gui])
    if hasattr(os, "startfile"):
        os.startfile(str(bundle_dir))
    return {"launched": bool(gui), "bundle_dir": str(bundle_dir), "postshot_gui": gui}


def _render_ortho_png(
    pts: np.ndarray,
    colors: np.ndarray | None,
    heights: np.ndarray,
    w_px: int = 780,
    h_px: int = 540,
    pad_px: int = 24,
) -> tuple[str, dict[str, float]]:
    """Render a top-down RGB orthographic PNG sorted bottom-to-top and return (data_url, bounds)."""
    import base64
    import io
    from PIL import Image

    min_x, max_x = float(np.min(pts[:, 0])), float(np.max(pts[:, 0]))
    min_z, max_z = float(np.min(pts[:, 2])), float(np.max(pts[:, 2]))
    span_x = max(max_x - min_x, 0.05)
    span_z = max(max_z - min_z, 0.05)
    scale = min((w_px - pad_px * 2) / span_x, (h_px - pad_px * 2) / span_z)
    off_x = (w_px - span_x * scale) * 0.5
    off_y = (h_px - span_z * scale) * 0.5

    img_buf = np.full((h_px, w_px, 3), 10, dtype=np.uint8)
    order = np.argsort(heights)
    p_ord = pts[order]
    c_ord = colors[order] if colors is not None else np.full((len(pts), 3), [96, 165, 250], dtype=np.uint8)
    px = np.clip((off_x + (p_ord[:, 0] - min_x) * scale).astype(int), 0, w_px - 1)
    py = np.clip((off_y + (p_ord[:, 2] - min_z) * scale).astype(int), 0, h_px - 1)
    for dx, dy in ((0, 0), (1, 0), (0, 1)):
        img_buf[np.clip(py + dy, 0, h_px - 1), np.clip(px + dx, 0, w_px - 1)] = c_ord

    bio = io.BytesIO()
    Image.fromarray(img_buf).save(bio, format="PNG")
    img_b64 = "data:image/png;base64," + base64.b64encode(bio.getvalue()).decode("ascii")
    bounds = {"minX": min_x, "maxX": max_x, "minZ": min_z, "maxZ": max_z, "w": w_px, "h": h_px, "pad": pad_px}
    return img_b64, bounds


@app.get("/api/projects/{project_id}/point-preview")
def get_point_preview(project_id: str, ply_path: str | None = None, max_points: int = 8000) -> dict[str, Any]:
    """Return a high-res ceiling-stripped orthographic PNG + 3D snap points for 2-point ruler picking."""
    pdir = _proj_dir(project_id)
    meta = _load_meta(pdir)

    pts = np.zeros((0, 3), dtype=np.float64)
    colors: np.ndarray | None = None
    clean_ply = (ply_path or meta.get("raw_ply_path") or "").strip().strip('"').strip("'")
    ply_candidate = Path(clean_ply) if clean_ply else None
    if ply_candidate and ply_candidate.is_dir():
        found = sorted(ply_candidate.rglob("*.ply"), key=lambda p: p.stat().st_mtime, reverse=True)
        ply_candidate = found[0] if found else None

    if ply_candidate and ply_candidate.is_file():
        data = load_gaussian_ply(ply_candidate)
        xyz = data["xyz"]
        rgba = data["rgba"]
        scales = data["scales"]
        solid = (rgba[:, 3] >= 35) & (np.max(scales, axis=1) <= 0.25)
        if np.sum(solid) >= 100:
            xyz = xyz[solid]
            colors = rgba[solid, :3]
        else:
            colors = rgba[:, :3]
        pts = xyz
    else:
        sparse_bin = pdir / "sfm" / "sparse" / "0"
        pts_txt = pdir / "sfm" / "sparse_txt" / "points3D.txt"
        if sparse_bin.exists():
            try:
                import pycolmap

                rec = pycolmap.Reconstruction(str(sparse_bin))
                if rec.num_points3D() > 0:
                    p_list = list(rec.points3D.values())
                    pts = np.array([pt.xyz for pt in p_list], dtype=np.float64)
                    colors = np.array([pt.color for pt in p_list], dtype=np.uint8)
            except Exception:
                pass
        if len(pts) == 0 and pts_txt.exists():
            pts = load_sparse_points3d_txt(pts_txt)

    if len(pts) == 0:
        return {"points": [], "colors": [], "count": 0, "image_data_url": None, "bounds": None}

    # Crop far outlier floaters (P2..P98) so the apartment fills the ruler canvas
    if len(pts) >= 50:
        lo, hi = np.percentile(pts, [2, 98], axis=0)
        in_core = np.all((pts >= lo) & (pts <= hi), axis=1)
        if np.sum(in_core) >= 20:
            pts = pts[in_core]
            if colors is not None:
                colors = colors[in_core]

    # Strip ceiling/upper clutter using floor-plane height so rooms, beds, doors, and walls are crystal clear
    heights = np.zeros(len(pts), dtype=np.float64)
    if len(pts) >= 200:
        sample_step = max(1, len(pts) // 12000)
        normal, d_raw, _ = fit_floor_plane_ransac(pts[::sample_step], iterations=600)
        heights = pts @ normal + d_raw
        h_max = float(np.percentile(heights, 92))
        if h_max > 0.4:
            slice_mask = (heights >= -0.25) & (heights <= 0.68 * h_max)
            if np.sum(slice_mask) >= 100:
                pts = pts[slice_mask]
                heights = heights[slice_mask]
                if colors is not None:
                    colors = colors[slice_mask]

    img_b64, bounds = _render_ortho_png(pts, colors, heights)
    step = max(1, len(pts) // max_points)
    sub = pts[::step][:max_points]
    sub_col = colors[::step][:max_points].tolist() if colors is not None else []
    return {
        "points": np.round(sub, 4).tolist(),
        "colors": sub_col,
        "count": len(sub),
        "image_data_url": img_b64,
        "bounds": bounds,
    }


@app.get("/api/projects/{project_id}/scene-layout")
def get_scene_layout(project_id: str) -> dict[str, Any]:
    """Return calibrated 1:1 metric scene.json layout (bounds, obstacles) + Y=0 top-down ortho map."""
    _proj_dir(project_id)
    venue_dir = VIEWER_VENUES_DIR / project_id
    scene_file = venue_dir / "scene.json"
    if not scene_file.exists():
        raise HTTPException(status_code=404, detail="Calibrate project first to generate scene.json.")
    scene = json.loads(scene_file.read_text(encoding="utf-8"))

    img_b64 = None
    bounds = None
    splat_file = venue_dir / "model.splat"
    if splat_file.exists():
        dt = np.dtype([("pos", "<f4", 3), ("scale", "<f4", 3), ("rgba", "u1", 4), ("rot", "u1", 4)])
        arr = np.fromfile(str(splat_file), dtype=dt)
        pts = arr["pos"].astype(np.float64)
        cols = arr["rgba"][:, :3]
        keep = (pts[:, 1] >= -0.25) & (pts[:, 1] <= 1.85)
        if np.sum(keep) >= 50:
            pts = pts[keep]
            cols = cols[keep]
        if len(pts) > 0:
            img_b64, bounds = _render_ortho_png(pts, cols, pts[:, 1])

    return {
        "walkableBounds": scene.get("walkableBounds"),
        "obstacles": scene.get("obstacles", []),
        "pois": scene.get("pois", []),
        "image_data_url": img_b64,
        "bounds": bounds,
    }


@app.post("/api/projects/{project_id}/scene-layout")
def update_scene_layout(project_id: str, req: SceneLayoutUpdateRequest) -> dict[str, Any]:
    """Persist manually drawn walkable bounds and wall/obstacle collision boxes to scene.json."""
    _proj_dir(project_id)
    scene_file = VIEWER_VENUES_DIR / project_id / "scene.json"
    if not scene_file.exists():
        raise HTTPException(status_code=404, detail="Calibrate project first to generate scene.json.")
    scene = json.loads(scene_file.read_text(encoding="utf-8"))

    if req.walkableBounds is not None:
        wb = {k: round(float(req.walkableBounds[k]), 2) for k in ("minX", "maxX", "minZ", "maxZ")}
        scene["walkableBounds"] = wb
        rb = scene.get("roomBoundary") or {"id": f"{project_id}_shell", "name": f"{project_id} Perimeter", "doorways": []}
        rb.update(wb)
        scene["roomBoundary"] = rb
        fp = scene.get("floorplan") or {}
        fp["bounds"] = wb
        scene["floorplan"] = fp

    if req.obstacles is not None:
        clean_obs: list[dict[str, Any]] = []
        for idx, ob in enumerate(req.obstacles):
            min_x = round(min(float(ob["minX"]), float(ob["maxX"])), 2)
            max_x = round(max(float(ob["minX"]), float(ob["maxX"])), 2)
            min_z = round(min(float(ob["minZ"]), float(ob["maxZ"])), 2)
            max_z = round(max(float(ob["minZ"]), float(ob["maxZ"])), 2)
            clean_obs.append({
                "id": str(ob.get("id") or f"manual_wall_{idx + 1}"),
                "name": str(ob.get("name") or f"Manual Wall {idx + 1}"),
                "minX": min_x,
                "maxX": max_x,
                "minZ": min_z,
                "maxZ": max_z,
                "type": str(ob.get("type") or "wall"),
            })
        scene["obstacles"] = clean_obs
        fp = scene.get("floorplan") or {}
        fp["furniture"] = clean_obs
        scene["floorplan"] = fp

    scene_file.write_text(json.dumps(scene, indent=2), encoding="utf-8")
    return {
        "saved": True,
        "walkableBounds": scene.get("walkableBounds"),
        "obstacle_count": len(scene.get("obstacles", [])),
    }


@app.post("/api/projects/{project_id}/apriltag-scale")
def auto_scale_from_apriltags_endpoint(project_id: str, req: AprilTagScaleRequest) -> dict[str, Any]:
    """Detect printed tag36h11 markers in frames, triangulate via sparse/0, and return 1:1 scale inputs."""
    pdir = _proj_dir(project_id)
    sparse_dir = pdir / "sfm" / "sparse" / "0"
    frames_dir = pdir / "frames"
    try:
        return estimate_metric_scale_from_apriltags(
            sparse_model_dir=sparse_dir,
            frames_dir=frames_dir,
            tag_size_meters=req.tag_size_meters,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/projects/{project_id}/calibrate")
def calibrate_project(project_id: str, req: CalibrateRequest) -> dict[str, Any]:
    pdir = _proj_dir(project_id)
    meta = _load_meta(pdir)
    raw_ply_input = (req.ply_path or meta.get("raw_ply_path") or "").strip().strip('"').strip("'")
    ply_file = Path(raw_ply_input)
    if not ply_file.exists():
        raise HTTPException(status_code=400, detail="Raw PLY file not found. Provide ply_path or run reconstruct first.")

    analysis_path = pdir / "analysis.json"
    analysis = json.loads(analysis_path.read_text(encoding="utf-8")) if analysis_path.exists() else None

    sparse_dir = pdir / "sfm" / "sparse" / "0"
    report = calibrate_and_export_venue(
        ply_path=ply_file,
        slug=project_id,
        venue_name=meta.get("name", project_id),
        p1=(req.p1[0], req.p1[1], req.p1[2]),
        p2=(req.p2[0], req.p2[1], req.p2[2]),
        real_distance_meters=req.real_distance_meters,
        analysis=analysis,
        convert_to_ksplat=req.convert_to_ksplat,
        sparse_model_dir=sparse_dir if sparse_dir.exists() else None,
    )
    meta["stage"] = "calibrated"
    meta["viewer_url"] = f"http://localhost:5173/?venue={project_id}"
    meta["calibration"] = asdict(report)
    _save_meta(pdir, meta)
    return asdict(report)
