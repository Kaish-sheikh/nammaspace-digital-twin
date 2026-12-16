"""Constrained COLMAP Structure-from-Motion builder that prevents cross-room merging."""

from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from .config import get_colmap_backend, get_colmap_bin


@dataclass
class MatchGraphStats:
    total_frames: int
    total_segments: int
    allowed_pairs: int
    blocked_segment_pairs: list[tuple[str, str]]
    approved_loop_pairs: list[tuple[str, str]]
    match_list_path: str


def build_constrained_match_list(
    analysis: dict[str, Any],
    output_dir: Path,
    intra_window: int = 20,
    doorway_bridge_window: int = 14,
) -> MatchGraphStats:
    """
    Generate an explicit COLMAP match_list.txt that:
    - Allows dense intra-room matches
    - Allows short doorway transition bridges between temporally adjacent segments
    - Allows user-approved loop closures (`status == "same_room"`)
    - Strictly BLOCKS feature matching between segments marked `different_room`
      (or pending doubts whose conservative recommendation is `different_room`).
    """
    segments = analysis.get("segments", [])
    doubts = analysis.get("doubts", [])

    blocked_pairs: set[tuple[str, str]] = set()
    approved_loops: set[tuple[str, str]] = set()

    for d in doubts:
        pair = tuple(sorted((d["segment_a"], d["segment_b"])))
        status = d.get("status", "pending")
        rec = d.get("recommended_action", "different_room")
        if status == "same_room":
            approved_loops.add(pair)
        elif status == "different_room" or (status == "pending" and rec == "different_room"):
            blocked_pairs.add(pair)

    allowed_pairs: list[tuple[str, str]] = []
    seen_pairs: set[tuple[str, str]] = set()

    def add_pair(f1: str, f2: str) -> None:
        if f1 == f2:
            return
        key = (f1, f2) if f1 < f2 else (f2, f1)
        if key not in seen_pairs:
            seen_pairs.add(key)
            allowed_pairs.append(key)

    # 1. Intra-room matches (dense within window, or all-pairs for compact rooms)
    for seg in segments:
        fnames: list[str] = seg.get("frame_filenames", [])
        m = len(fnames)
        for i in range(m):
            j_end = m if m <= 25 else min(m, i + intra_window + 1)
            for j in range(i + 1, j_end):
                add_pair(fnames[i], fnames[j])

    # 2. Adjacent doorway transitions (only if NOT blocked by a doubt)
    for idx in range(len(segments) - 1):
        seg_a = segments[idx]
        seg_b = segments[idx + 1]
        pair_key = tuple(sorted((seg_a["segment_id"], seg_b["segment_id"])))
        if pair_key in blocked_pairs:
            continue
        tail_a = seg_a.get("frame_filenames", [])[-doorway_bridge_window:]
        head_b = seg_b.get("frame_filenames", [])[:doorway_bridge_window]
        for fa in tail_a:
            for fb in head_b:
                add_pair(fa, fb)

    # 3. Explicitly approved loop closures (`same_room`) AND unblocked cross-pass stitches
    # Any pair in `blocked_pairs` is strictly excluded so distinct similar rooms never merge.
    seg_by_id = {s["segment_id"]: s for s in segments}
    stitch_pairs: set[tuple[str, str]] = set(approved_loops)

    for i in range(len(segments)):
        for j in range(i + 1, len(segments)):
            pair_key = tuple(sorted((segments[i]["segment_id"], segments[j]["segment_id"])))
            if pair_key in blocked_pairs:
                continue
            za = segments[i].get("blueprint_zone")
            zb = segments[j].get("blueprint_zone")
            same_zone = bool(za and zb and za == zb)
            # Connect unblocked same-zone segments densely, and sparse-bridge unblocked multi-pass segments
            if same_zone or (j - i >= 2):
                stitch_pairs.add(pair_key)

    for seg_id_a, seg_id_b in sorted(stitch_pairs):
        seg_a = seg_by_id.get(seg_id_a)
        seg_b = seg_by_id.get(seg_id_b)
        if not seg_a or not seg_b:
            continue
        fa_list = seg_a.get("frame_filenames", [])
        fb_list = seg_b.get("frame_filenames", [])
        za = seg_a.get("blueprint_zone")
        zb = seg_b.get("blueprint_zone")
        anchor_budget = 10 if (za and zb and za == zb) or (seg_id_a, seg_id_b) in approved_loops else 4
        step_a = max(1, len(fa_list) // anchor_budget)
        step_b = max(1, len(fb_list) // anchor_budget)
        for fa in fa_list[::step_a]:
            for fb in fb_list[::step_b]:
                add_pair(fa, fb)

    # 4. Visual top-K loop closure (using OpenCLIP embeddings if saved) respecting blocked_pairs
    emb_path = output_dir / "analysis_embeddings.npy"
    if emb_path.exists():
        import numpy as np

        ordered_frames: list[tuple[str, str]] = []
        for s in segments:
            sid = s["segment_id"]
            for fn in s.get("frame_filenames", []):
                ordered_frames.append((fn, sid))
        embs = np.load(emb_path)
        if len(ordered_frames) == len(embs) and len(embs) > 2:
            sims = embs @ embs.T
            np.fill_diagonal(sims, -1.0)
            top_k = min(18, len(ordered_frames) - 1)
            for i, (fa, sid_a) in enumerate(ordered_frames):
                # Pick top-K visually closest non-blocked frames to close loops tightly
                top_idx = np.argpartition(sims[i], -top_k)[-top_k:]
                for j in top_idx:
                    if sims[i, j] < 0.72:
                        continue
                    fb, sid_b = ordered_frames[int(j)]
                    pair_key = tuple(sorted((sid_a, sid_b)))
                    if pair_key in blocked_pairs:
                        continue
                    add_pair(fa, fb)

    sfm_dir = output_dir / "sfm"
    sfm_dir.mkdir(parents=True, exist_ok=True)
    match_list_path = sfm_dir / "custom_match_list.txt"
    match_list_path.write_text(
        "\n".join(f"{a} {b}" for a, b in allowed_pairs) + ("\n" if allowed_pairs else ""),
        encoding="utf-8",
    )

    constraints_manifest = {
        "total_frames": analysis.get("frame_count", 0),
        "total_segments": len(segments),
        "allowed_pairs_count": len(allowed_pairs),
        "blocked_segment_pairs": [list(p) for p in sorted(blocked_pairs)],
        "approved_loop_pairs": [list(p) for p in sorted(approved_loops)],
        "match_list_path": str(match_list_path),
    }
    (sfm_dir / "postshot_constraints_manifest.json").write_text(
        json.dumps(constraints_manifest, indent=2), encoding="utf-8"
    )

    return MatchGraphStats(
        total_frames=analysis.get("frame_count", 0),
        total_segments=len(segments),
        allowed_pairs=len(allowed_pairs),
        blocked_segment_pairs=sorted(blocked_pairs),
        approved_loop_pairs=sorted(approved_loops),
        match_list_path=str(match_list_path),
    )


def export_isolated_room_batches(analysis: dict[str, Any], frames_dir: Path, output_dir: Path) -> list[Path]:
    """Export per-room frame folders so Postshot can also train isolated rooms if needed."""
    batches_dir = output_dir / "room_batches"
    if batches_dir.exists():
        shutil.rmtree(batches_dir)
    batches_dir.mkdir(parents=True, exist_ok=True)

    created: list[Path] = []
    for seg in analysis.get("segments", []):
        seg_dir = batches_dir / seg["segment_id"]
        seg_dir.mkdir(parents=True, exist_ok=True)
        for fname in seg.get("frame_filenames", []):
            src = frames_dir / fname
            if src.exists():
                shutil.copy2(src, seg_dir / fname)
        created.append(seg_dir)
    return created


def prepare_postshot_import_bundle(
    frames_dir: Path,
    sparse_model_dir: Path,
    bundle_dir: Path,
) -> Path:
    """
    Create a standard COLMAP dataset folder (<bundle>/images + <bundle>/sparse/0/*.bin)
    that can be dragged straight into Jawset Postshot GUI (or any 3DGS studio).
    """
    if bundle_dir.exists():
        shutil.rmtree(bundle_dir)
    img_out = bundle_dir / "images"
    sparse_out = bundle_dir / "sparse" / "0"
    img_out.mkdir(parents=True, exist_ok=True)
    sparse_out.mkdir(parents=True, exist_ok=True)

    for p in frames_dir.iterdir():
        if p.is_file():
            shutil.copy2(p, img_out / p.name)
    # Copy only classic COLMAP 3.x sparse files (cameras, images, points3D) for Postshot compatibility
    allowed_sparse = {"cameras.bin", "images.bin", "points3D.bin", "cameras.txt", "images.txt", "points3D.txt"}
    for bin_file in sparse_model_dir.iterdir():
        if bin_file.is_file() and bin_file.name in allowed_sparse:
            shutil.copy2(bin_file, sparse_out / bin_file.name)
    return bundle_dir


def _run_constrained_pycolmap(
    frames_dir: Path,
    db_path: Path,
    sparse_dir: Path,
    txt_dir: Path,
    match_list_path: Path,
    use_gpu: bool = True,
    mapper_mode: str = "glomap",
    log_cb: Callable[[str], None] | None = None,
) -> Path:
    """In-process COLMAP execution using pycolmap with strict pair-list matching."""
    import pycolmap

    device = pycolmap.Device.auto if use_gpu else pycolmap.Device.cpu
    reader_opts = pycolmap.ImageReaderOptions()
    reader_opts.camera_model = "SIMPLE_RADIAL"

    # Cap thread count on CPU to prevent pycolmap from spawning 20+ SIFT workers and exhausting RAM
    extract_opts = pycolmap.FeatureExtractionOptions()
    extract_opts.num_threads = 4
    extract_opts.max_image_size = 1600

    match_opts = pycolmap.FeatureMatchingOptions()
    match_opts.num_threads = 4

    if log_cb:
        log_cb(f"[pycolmap {pycolmap.__version__}] Extracting SIFT features (SINGLE camera SIMPLE_RADIAL, threads=4)...")
    pycolmap.extract_features(
        database_path=str(db_path),
        image_path=str(frames_dir),
        camera_mode=pycolmap.CameraMode.SINGLE,
        reader_options=reader_opts,
        extraction_options=extract_opts,
        device=device,
    )

    if log_cb:
        log_cb("[pycolmap] Running anti-merge constrained pair matching (match_image_pairs)...")
    pairing_opts = pycolmap.ImportedPairingOptions()
    pairing_opts.match_list_path = str(match_list_path)
    pycolmap.match_image_pairs(
        database_path=str(db_path),
        matching_options=match_opts,
        pairing_options=pairing_opts,
        device=device,
    )

    reconstructions = None
    if mapper_mode == "glomap" and hasattr(pycolmap, "global_mapping"):
        if log_cb:
            log_cb("[pycolmap] Running global SfM (GLOMAP) on anti-merge constrained pairs...")
        try:
            reconstructions = pycolmap.global_mapping(
                database_path=str(db_path),
                image_path=str(frames_dir),
                output_path=str(sparse_dir),
            )
        except Exception as exc:
            if log_cb:
                log_cb(f"[pycolmap] GLOMAP failed ({exc}); falling back to incremental_mapping...")
            reconstructions = None

    if not reconstructions:
        if log_cb:
            log_cb("[pycolmap] Running incremental sparse mapping...")
        reconstructions = pycolmap.incremental_mapping(
            database_path=str(db_path),
            image_path=str(frames_dir),
            output_path=str(sparse_dir),
        )
    if not reconstructions:
        raise RuntimeError("pycolmap incremental_mapping did not produce a sparse reconstruction.")

    best_idx = max(reconstructions.keys(), key=lambda k: reconstructions[k].num_reg_images())
    best_rec = reconstructions[best_idx]
    model_0 = sparse_dir / str(best_idx)
    model_0.mkdir(parents=True, exist_ok=True)
    best_rec.write_binary(str(model_0))
    txt_dir.mkdir(parents=True, exist_ok=True)
    best_rec.write_text(str(txt_dir))
    if log_cb:
        log_cb(
            f"[pycolmap] Registered {best_rec.num_reg_images()} images, "
            f"{best_rec.num_points3D()} 3D points -> {model_0}"
        )
    return model_0


def run_constrained_colmap(
    frames_dir: Path,
    sfm_dir: Path,
    match_list_path: Path,
    use_gpu: bool = True,
    mapper_mode: str = "glomap",
    log_cb: Callable[[str], None] | None = None,
) -> Path:
    """Run COLMAP feature extraction, constrained pair matching, and sparse mapping."""
    backend = get_colmap_backend()
    if not backend:
        raise RuntimeError(
            "Neither COLMAP binary nor pycolmap was found. Install pycolmap or set COLMAP_BIN in pipeline/.env."
        )

    db_path = sfm_dir / "database.db"
    sparse_dir = sfm_dir / "sparse"
    txt_dir = sfm_dir / "sparse_txt"
    if db_path.exists():
        db_path.unlink()
    if sparse_dir.exists():
        shutil.rmtree(sparse_dir)
    sparse_dir.mkdir(parents=True, exist_ok=True)

    colmap_bin = get_colmap_bin()
    if not colmap_bin:
        return _run_constrained_pycolmap(
            frames_dir=frames_dir,
            db_path=db_path,
            sparse_dir=sparse_dir,
            txt_dir=txt_dir,
            match_list_path=match_list_path,
            use_gpu=use_gpu,
            mapper_mode=mapper_mode,
            log_cb=log_cb,
        )

    gpu_flag = "1" if use_gpu else "0"
    commands = [
        (
            "Feature Extraction",
            [
                colmap_bin,
                "feature_extractor",
                "--database_path", str(db_path),
                "--image_path", str(frames_dir),
                "--ImageReader.camera_model", "SIMPLE_RADIAL",
                "--ImageReader.single_camera", "1",
                "--FeatureExtraction.use_gpu", gpu_flag,
            ],
        ),
        (
            "Constrained Anti-Merge Matching",
            [
                colmap_bin,
                "matches_importer",
                "--database_path", str(db_path),
                "--match_list_path", str(match_list_path),
                "--match_type", "pairs",
                "--FeatureMatching.use_gpu", gpu_flag,
            ],
        ),
        (
            "Sparse Mapper",
            [
                colmap_bin,
                "mapper",
                "--database_path", str(db_path),
                "--image_path", str(frames_dir),
                "--output_path", str(sparse_dir),
            ],
        ),
    ]

    for stage_name, cmd in commands:
        if log_cb:
            log_cb(f"[COLMAP] Starting {stage_name}...")
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        assert proc.stdout is not None
        for line in proc.stdout:
            clean = line.rstrip()
            if clean and log_cb:
                log_cb(f"[COLMAP] {clean}")
        code = proc.wait()
        if code != 0:
            raise RuntimeError(f"COLMAP {stage_name} failed with exit code {code}")

    model_0 = sparse_dir / "0"
    if not model_0.exists():
        # Pick largest sub-model if mapper created numbered models
        candidates = sorted(p for p in sparse_dir.iterdir() if p.is_dir())
        if not candidates:
            raise RuntimeError("COLMAP mapper did not produce a sparse reconstruction.")
        model_0 = candidates[0]

    # Also export TXT format for downstream metric calibration / Postshot inspection
    txt_dir = sfm_dir / "sparse_txt"
    txt_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            colmap_bin,
            "model_converter",
            "--input_path", str(model_0),
            "--output_path", str(txt_dir),
            "--output_type", "TXT",
        ],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return model_0
