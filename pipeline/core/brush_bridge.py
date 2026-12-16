"""Open-source Brush (ArthurBrussee/brush) headless CLI trainer bridge for constrained COLMAP bundles."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path
from typing import Callable


def get_brush_cli_path() -> str | None:
    """Locate brush_app.exe from env, repo tools, local drive, or PATH."""
    env_path = os.environ.get("BRUSH_CLI_PATH", "").strip().strip('"').strip("'")
    if env_path and Path(env_path).exists():
        return env_path

    candidates = [
        Path(__file__).resolve().parents[1] / "tools" / "brush" / "brush_app.exe",
        Path(r"D:\brush_app.exe"),
        Path(r"D:\namma_rebuild\tools\brush\brush_app.exe"),
    ]
    for cand in candidates:
        if cand.exists():
            return str(cand)

    which = shutil.which("brush_app") or shutil.which("brush")
    return which


def build_brush_command(
    cli: str,
    bundle_dir: Path,
    export_ply: Path,
    max_num_splats: int = 3000,
    train_steps_limit: int | None = None,
) -> list[str]:
    """Build headless Brush CLI training command for a COLMAP bundle (images + sparse/0)."""
    eff_steps_k = int(train_steps_limit) if (train_steps_limit and train_steps_limit > 0) else 30
    total_steps = eff_steps_k * 1000
    max_splats_raw = max(100_000, int(max_num_splats) * 1000)

    return [
        cli,
        str(bundle_dir),
        "--total-steps", str(total_steps),
        "--max-splats", str(max_splats_raw),
        "--sh-degree", "3",
        "--max-resolution", "1920",
        "--ssim-weight", "0.2",
        "--opac-loss-weight", "1e-9",
        "--scale-loss-weight", "1e-8",
        "--refine-every", "200",
        "--growth-stop-iter", str(max(5000, total_steps // 2)),
        "--export-every", str(total_steps),
        "--export-path", str(export_ply.parent),
        "--export-name", export_ply.name,
    ]


def run_brush_training(
    bundle_dir: Path,
    export_ply: Path,
    max_num_splats: int = 3000,
    train_steps_limit: int | None = None,
    log_cb: Callable[[str], None] | None = None,
) -> Path:
    """
    Train 3D Gaussian Splats headlessly via Brush (`brush_app.exe`) on a pre-constrained
    COLMAP bundle (`images/` + `sparse/0/`) and export the resulting `.ply` file.
    """
    cli = get_brush_cli_path()
    if not cli:
        raise RuntimeError(
            "Brush CLI (brush_app.exe) not found. Place it in pipeline/tools/brush/ or set BRUSH_CLI_PATH."
        )
    if not (bundle_dir / "images").exists() or not (bundle_dir / "sparse").exists():
        raise RuntimeError(f"Invalid COLMAP bundle for Brush: {bundle_dir}")

    export_ply.parent.mkdir(parents=True, exist_ok=True)
    if export_ply.exists():
        export_ply.unlink()

    cmd = build_brush_command(
        cli=cli,
        bundle_dir=bundle_dir,
        export_ply=export_ply,
        max_num_splats=max_num_splats,
        train_steps_limit=train_steps_limit,
    )

    if log_cb:
        log_cb(f"[Brush] Launching headless WebGPU/Vulkan trainer: {' '.join(cmd)}")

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
            log_cb(f"[Brush] {clean}")

    code = proc.wait()
    if code != 0:
        raise RuntimeError(f"Brush training failed with exit code {code}")
    if not export_ply.exists():
        raise RuntimeError(f"Brush finished cleanly but expected PLY was not written to {export_ply}")
    return export_ply
