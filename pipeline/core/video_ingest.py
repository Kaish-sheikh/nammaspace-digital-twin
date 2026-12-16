"""Video frame extraction, sharpness filtering, and manifest generation."""

from __future__ import annotations

import json
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable

import cv2

from .config import get_ffmpeg_bin


@dataclass
class FrameEntry:
    index: int
    filename: str
    path: str
    timestamp_sec: float
    sharpness: float
    source_video: str


def compute_sharpness(image_path: Path) -> float:
    """Compute Laplacian variance sharpness score on a downscaled grayscale frame."""
    img = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return 0.0
    h, w = img.shape[:2]
    if max(h, w) > 960:
        scale = 960.0 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return float(cv2.Laplacian(img, cv2.CV_64F).var())


def _probe_video_duration(video_path: Path) -> float:
    """Return video duration in seconds via OpenCV metadata (fast, no decoding)."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return 0.0
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    count = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0
    cap.release()
    return float(count / fps) if fps > 0 else 0.0


def extract_frames_from_videos(
    video_paths: Iterable[Path],
    output_dir: Path,
    fps: float = 2.0,
    min_sharpness: float = 18.0,
    max_edge: int = 1920,
    max_total_frames: int = 750,
) -> list[FrameEntry]:
    """Extract sharp keyframes from one or more videos or image directories."""
    frames_dir = output_dir / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    for old_frame in frames_dir.glob("*"):
        if old_frame.is_file():
            old_frame.unlink()

    src_list = [Path(s) for s in video_paths]
    total_video_sec = sum(_probe_video_duration(p) for p in src_list if p.exists() and p.is_file())
    effective_fps = fps
    if total_video_sec > 0 and max_total_frames > 0:
        capped_fps = max_total_frames / total_video_sec
        if capped_fps < effective_fps:
            effective_fps = max(0.08, round(capped_fps, 4))

    ffmpeg = get_ffmpeg_bin()
    raw_candidates: list[tuple[Path, float, str]] = []
    global_idx = 0

    for src_path in src_list:
        if not src_path.exists():
            raise FileNotFoundError(f"Input source not found: {src_path}")

        if src_path.is_dir():
            imgs = sorted(
                p for p in src_path.iterdir()
                if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
            )
            if max_total_frames > 0 and len(imgs) > max_total_frames:
                # Uniformly subsample large image folders to stay within frame budget
                indices = [
                    int(round(i * (len(imgs) - 1) / (max_total_frames - 1)))
                    for i in range(max_total_frames)
                ]
                imgs = [imgs[i] for i in indices]

            # Preserve multi-capture boundaries (e.g. set1_frame-... vs set2_frame-...)
            prefixes = {p.name.split("_", 1)[0] for p in imgs if "_" in p.name}
            has_multi_prefix = len(prefixes) > 1

            for idx, img_path in enumerate(imgs):
                target = frames_dir / f"frame_{global_idx:05d}{img_path.suffix.lower()}"
                if target.resolve() != img_path.resolve():
                    img = cv2.imread(str(img_path))
                    if img is None:
                        continue
                    h, w = img.shape[:2]
                    if max_edge > 0 and max(h, w) > max_edge:
                        scale = max_edge / max(h, w)
                        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
                    cv2.imwrite(str(target), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
                src_label = (
                    f"{src_path.name}/{img_path.name.split('_', 1)[0]}"
                    if has_multi_prefix and "_" in img_path.name
                    else src_path.name
                )
                raw_candidates.append((target, idx / max(fps, 0.1), src_label))
                global_idx += 1
            continue

        temp_dir = output_dir / "_tmp_extract" / src_path.stem
        temp_dir.mkdir(parents=True, exist_ok=True)
        for old in temp_dir.glob("*.jpg"):
            old.unlink()

        if ffmpeg:
            vf_parts = [f"fps={effective_fps}"]
            if max_edge > 0:
                vf_parts.append(f"scale='if(gt(iw,ih),min({max_edge},iw),-2)':'if(gt(iw,ih),-2,min({max_edge},ih))'")
            cmd = [
                ffmpeg,
                "-y",
                "-hwaccel",
                "auto",
                "-i",
                str(src_path),
                "-vf",
                ",".join(vf_parts),
                "-q:v",
                "2",
                str(temp_dir / "raw_%05d.jpg"),
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            extracted = sorted(temp_dir.glob("raw_*.jpg"))
            for i, p in enumerate(extracted):
                target = frames_dir / f"frame_{global_idx:05d}.jpg"
                p.replace(target)
                raw_candidates.append((target, i / max(effective_fps, 0.05), src_path.name))
                global_idx += 1
        else:
            cap = cv2.VideoCapture(str(src_path))
            src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
            step = max(1, int(round(src_fps / max(effective_fps, 0.05))))
            frame_no = 0
            while True:
                ok, frame = cap.read()
                if not ok:
                    break
                if frame_no % step == 0:
                    h, w = frame.shape[:2]
                    if max_edge > 0 and max(h, w) > max_edge:
                        scale = max_edge / max(h, w)
                        frame = cv2.resize(frame, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
                    target = frames_dir / f"frame_{global_idx:05d}.jpg"
                    cv2.imwrite(str(target), frame, [cv2.IMWRITE_JPEG_QUALITY, 95])
                    raw_candidates.append((target, frame_no / src_fps, src_path.name))
                    global_idx += 1
                frame_no += 1
            cap.release()

    kept: list[FrameEntry] = []
    # Keep at least every 3rd frame even if slightly soft to preserve SfM continuity
    for idx, (fpath, ts, src_name) in enumerate(raw_candidates):
        sharp = compute_sharpness(fpath)
        if sharp < min_sharpness and (idx % 3 != 0) and len(raw_candidates) > 6:
            fpath.unlink(missing_ok=True)
            continue
        kept.append(
            FrameEntry(
                index=len(kept),
                filename=fpath.name,
                path=str(fpath),
                timestamp_sec=round(ts, 3),
                sharpness=round(sharp, 2),
                source_video=src_name,
            )
        )

    manifest_path = output_dir / "frames_manifest.json"
    manifest_path.write_text(
        json.dumps([asdict(f) for f in kept], indent=2),
        encoding="utf-8",
    )
    return kept
