"""Jawset Postshot CLI automation bridge for constrained COLMAP & segmented room training."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Callable

from .config import get_postshot_cli_path


class PostshotLicenseError(RuntimeError):
    """Raised when postshot-cli.exe requires a paid Postshot Studio license."""


def get_postshot_gui_path() -> str | None:
    cli = get_postshot_cli_path()
    if cli:
        gui = Path(cli).parent / "postshot.exe"
        if gui.exists():
            return str(gui)
    fallback = Path(r"C:\Program Files\Jawset Postshot\bin\postshot.exe")
    return str(fallback) if fallback.exists() else None


def run_postshot_training(
    frames_dir: Path,
    sparse_model_dir: Path | None,
    output_psht: Path,
    export_ply: Path,
    profile: str = "Splat3",
    max_num_splats: int = 3000,
    train_steps_limit: int | None = None,
    gpu_index: int = 0,
    log_cb: Callable[[str], None] | None = None,
) -> Path:
    """
    Launch postshot-cli.exe with pre-constrained COLMAP camera poses & sparse point cloud
    (preserving world orientation via --no-recenter-points) and export a .ply Gaussian splat file.
    """
    cli = get_postshot_cli_path()
    if not cli:
        raise RuntimeError(
            "Jawset Postshot CLI not found. Set POSTSHOT_CLI_PATH in pipeline/.env."
        )

    output_psht.parent.mkdir(parents=True, exist_ok=True)
    export_ply.parent.mkdir(parents=True, exist_ok=True)

    cmd: list[str] = [cli, "train", "--gpu", str(gpu_index), "-p", profile]

    if sparse_model_dir is not None and sparse_model_dir.exists():
        # Import images + pre-constrained COLMAP sparse cameras/points without recentering
        cmd.extend(["--import", str(frames_dir), "--import", str(sparse_model_dir), "--no-recenter-points"])
    else:
        cmd.extend(["--import", str(frames_dir), "--pose-quality", "4"])

    if profile != "Splat ADC":
        cmd.extend(["--max-num-splats", str(max_num_splats)])
    if train_steps_limit and train_steps_limit > 0:
        cmd.extend(["-s", str(train_steps_limit)])

    cmd.extend([
        "--anti-aliasing", "true",
        "-o", str(output_psht),
        "--export-splat", str(export_ply),
    ])

    if log_cb:
        log_cb(f"[Postshot] Launching: {' '.join(cmd)}")

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert proc.stdout is not None
    license_blocked = False
    for line in proc.stdout:
        clean = line.rstrip()
        if clean:
            if "Postshot Studio license required" in clean:
                license_blocked = True
            if log_cb:
                log_cb(f"[Postshot] {clean}")
    code = proc.wait()
    if license_blocked:
        raise PostshotLicenseError(
            "postshot-cli.exe requires a Postshot Studio license; use the exported postshot_import_bundle in Postshot GUI (postshot.exe)."
        )
    if code != 0:
        raise RuntimeError(f"Postshot CLI failed with exit code {code}")
    if not export_ply.exists():
        raise RuntimeError(f"Postshot completed but expected PLY not found at {export_ply}")
    return export_ply
