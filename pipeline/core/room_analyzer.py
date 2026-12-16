"""AI Room Segmentation, Blueprint Parsing & Perceptual Aliasing Doubt Detector."""

from __future__ import annotations

import json
import uuid
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

from .config import get_gemini_api_key
from .apriltag_scale import detect_apriltags_in_frames
from .local_vlm import (
    build_clarification_questions,
    detect_local_vlm_backend,
    query_local_vlm_json,
)
from .video_ingest import FrameEntry


@dataclass
class RoomSegment:
    segment_id: str
    label: str
    start_frame_idx: int
    end_frame_idx: int
    representative_frame: str
    representative_frame_idx: int
    frame_filenames: list[str]
    blueprint_zone: str | None = None


@dataclass
class SimilarityDoubt:
    doubt_id: str
    segment_a: str
    segment_b: str
    label_a: str
    label_b: str
    frame_a: str
    frame_b: str
    similarity_score: float
    recommended_action: str
    reason: str
    status: str = "pending"  # "pending" | "different_room" | "same_room"


@dataclass
class BlueprintSummary:
    has_blueprint: bool
    detected_rooms: list[dict[str, Any]]
    raw_notes: str = ""


class VisualEmbedder:
    """Computes normalized visual embeddings using OpenCLIP on GPU/CPU with deterministic CV fallback."""

    def __init__(self, force_cv_fallback: bool = False):
        self.backend = "cv_color_orb"
        self._model = None
        self._preprocess = None
        self._device = "cpu"
        if not force_cv_fallback:
            try:
                import open_clip
                import torch

                self._device = "cuda" if torch.cuda.is_available() else "cpu"
                model, _, preprocess = open_clip.create_model_and_transforms(
                    "ViT-B-32", pretrained="laion2b_s34b_b79k", device=self._device
                )
                model.eval()
                self._model = model
                self._preprocess = preprocess
                self.backend = f"openclip_vit_b32_{self._device}"
            except Exception:
                self._model = None
                self.backend = "cv_color_orb"

    def embed_frames(self, frame_paths: list[Path]) -> np.ndarray:
        if not frame_paths:
            return np.zeros((0, 128), dtype=np.float32)

        if self._model is not None and self._preprocess is not None:
            import torch

            feats: list[np.ndarray] = []
            batch_imgs = []
            for p in frame_paths:
                img = Image.open(p).convert("RGB")
                batch_imgs.append(self._preprocess(img))
                if len(batch_imgs) >= 16:
                    feats.append(self._encode_clip_batch(batch_imgs, torch))
                    batch_imgs.clear()
            if batch_imgs:
                feats.append(self._encode_clip_batch(batch_imgs, torch))
            mat = np.vstack(feats).astype(np.float32)
            norms = np.linalg.norm(mat, axis=1, keepdims=True) + 1e-8
            return mat / norms

        return np.vstack([self._embed_cv(p) for p in frame_paths]).astype(np.float32)

    def classify_frames(self, frame_paths: list[Path], candidate_labels: list[str], embeddings: np.ndarray) -> list[str]:
        """Zero-shot classify each frame against blueprint room labels using OpenCLIP."""
        if not candidate_labels or self._model is None or len(embeddings) == 0:
            return []
        try:
            import open_clip
            import torch

            tokenizer = open_clip.get_tokenizer("ViT-B-32")
            prompts = [f"an indoor smartphone photo inside a {lbl.lower()}" for lbl in candidate_labels]
            tokens = tokenizer(prompts).to(self._device)
            with torch.no_grad():
                text_feats = self._model.encode_text(tokens)
                text_feats = text_feats / (text_feats.norm(dim=-1, keepdim=True) + 1e-8)
                t_np = text_feats.detach().cpu().numpy()
            sims = embeddings @ t_np.T
            best_idx = np.argmax(sims, axis=1)
            return [candidate_labels[int(k)] for k in best_idx]
        except Exception:
            return []

    def _encode_clip_batch(self, tensors: list[Any], torch_mod: Any) -> np.ndarray:
        with torch_mod.no_grad():
            batch = torch_mod.stack(tensors).to(self._device)
            emb = self._model.encode_image(batch)
            emb = emb / (emb.norm(dim=-1, keepdim=True) + 1e-8)
            return emb.detach().cpu().numpy()

    @staticmethod
    def _embed_cv(path: Path) -> np.ndarray:
        """Fast 2x2 spatial HSV + edge-orientation descriptor (works 100% offline without weights)."""
        img = cv2.imread(str(path))
        if img is None:
            return np.zeros(144, dtype=np.float32)
        img = cv2.resize(img, (256, 144), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        mag = np.sqrt(gx * gx + gy * gy)

        parts: list[np.ndarray] = []
        h, w = img.shape[:2]
        for r in range(2):
            for c in range(2):
                y0, y1 = r * (h // 2), (r + 1) * (h // 2)
                x0, x1 = c * (w // 2), (c + 1) * (w // 2)
                hist = cv2.calcHist([hsv[y0:y1, x0:x1]], [0, 1], None, [8, 4], [0, 180, 0, 256]).flatten()
                hist = hist / (np.linalg.norm(hist) + 1e-8)
                edge_mean = np.array([float(np.mean(mag[y0:y1, x0:x1])) / 255.0], dtype=np.float32)
                parts.append(hist.astype(np.float32))
                parts.append(edge_mean)

        # Global grayscale thumbnail vector for structural layout matching
        thumb = cv2.resize(gray, (8, 2), interpolation=cv2.INTER_AREA).flatten().astype(np.float32) / 255.0
        thumb = thumb - np.mean(thumb)
        thumb = thumb / (np.linalg.norm(thumb) + 1e-8)
        parts.append(thumb)

        vec = np.concatenate(parts)
        return vec / (np.linalg.norm(vec) + 1e-8)


def analyze_blueprint_image(
    blueprint_path: Path | None,
    offline_only: bool = True,
) -> BlueprintSummary:
    """Analyze an optional 2D floorplan/sketch using OpenCV contours + local VLM (100% offline by default)."""
    if blueprint_path is None or not blueprint_path.exists():
        return BlueprintSummary(has_blueprint=False, detected_rooms=[], raw_notes="")

    img = cv2.imread(str(blueprint_path))
    detected_rooms: list[dict[str, Any]] = []
    if img is not None:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        h, w = gray.shape[:2]
        inv = cv2.adaptiveThreshold(
            gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 25, 10
        )
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
        closed = cv2.morphologyEx(inv, cv2.MORPH_CLOSE, kernel)
        rooms_mask = cv2.bitwise_not(closed)
        contours, _ = cv2.findContours(rooms_mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        min_area = 0.01 * (h * w)
        idx = 1
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < min_area or area > 0.70 * (h * w):
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            # Ignore image-border strips (e.g., desk/table edge beneath paper sketch)
            if x <= 3 or y <= 3 or (x + bw) >= (w - 3) or (y + bh) >= (h - 3):
                continue
            detected_rooms.append(
                {
                    "zone_id": f"BP_Room_{idx:02d}",
                    "bbox_norm": [round(x / w, 3), round(y / h, 3), round(bw / w, 3), round(bh / h, 3)],
                    "area_ratio": round(area / (h * w), 4),
                }
            )
            idx += 1

    raw_notes = ""
    local_backend = detect_local_vlm_backend()
    if local_backend.get("provider") in ("ollama", "lmstudio"):
        prompt = (
            "Analyze this 2D indoor floorplan or hand-drawn sketch. "
            "List every labeled room/zone and note any rooms with similar shapes that risk merging in SfM. "
            'Return ONLY JSON: {"summary": "<summary>", "rooms": [{"zone_id": "R1", "name": "<name>", "similar_to": []}]}'
        )
        local_res = query_local_vlm_json(prompt, [blueprint_path], backend_info=local_backend)
        if local_res:
            raw_notes = local_res.get("summary", "")
            if local_res.get("rooms"):
                detected_rooms = local_res["rooms"]

    if not raw_notes and not offline_only:
        api_key = get_gemini_api_key()
        if api_key:
            gemini_result = _gemini_parse_blueprint(blueprint_path, api_key)
            if gemini_result:
                raw_notes = gemini_result.get("summary", "")
                if gemini_result.get("rooms"):
                    detected_rooms = gemini_result["rooms"]

    return BlueprintSummary(
        has_blueprint=True,
        detected_rooms=detected_rooms,
        raw_notes=raw_notes or f"Detected {len(detected_rooms)} enclosed room regions from 2D blueprint (offline CV).",
    )


def _gemini_parse_blueprint(blueprint_path: Path, api_key: str) -> dict[str, Any] | None:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    img_bytes = blueprint_path.read_bytes()
    mime = "image/png" if blueprint_path.suffix.lower() == ".png" else "image/jpeg"
    prompt = (
        "Analyze this 2D indoor floorplan or hand-drawn sketch (note: it may be rotated 90 degrees). "
        "List every labeled room/zone (e.g., Room 1, Room 2, Kitchen, Living/Couch, Basin, Main Entrance) "
        "and note any rooms that share similar layout/shape and risk being merged by 3D SfM. "
        "Return ONLY valid JSON with keys: "
        '{"summary": "<short architectural summary>", "rooms": [{"zone_id": "R1", "name": "<room name>", '
        '"similar_to": ["<any visually/structurally similar room names>"]}]}'
    )
    for model_name in ("gemini-3.5-flash", "gemini-3.5-flash-lite"):
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=img_bytes, mime_type=mime),
                    prompt,
                ],
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            return json.loads(resp.text)
        except Exception as exc:
            print(f"[Gemini Blueprint Warning] {model_name}: {exc}")
    return None


def _gemini_explain_doubt(
    frame_a: Path,
    frame_b: Path,
    seg_a_label: str,
    seg_b_label: str,
    sim_score: float,
    blueprint: BlueprintSummary,
    api_key: str,
) -> tuple[str, str, bool]:
    """
    Ask Gemini Vision to inspect two suspiciously similar non-adjacent room keyframes.
    Returns (recommended_action, doubt_question, quota_exhausted).
    """
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=15000))
    bp_context = blueprint.raw_notes if blueprint.has_blueprint else "No 2D floorplan provided."
    prompt = (
        f"You are guarding a 3D Gaussian Splatting SfM pipeline against merging two separate rooms.\n"
        f"Image 1 is from {seg_a_label}. Image 2 is from {seg_b_label}.\n"
        f"Visual embedding similarity is {sim_score:.2f}. Blueprint context: {bp_context}\n"
        "Inspect both images carefully for subtle differences (furniture, signage, window view, door side, items) "
        "or identical layout risks. Return ONLY valid JSON:\n"
        '{"recommended_action": "different_room" | "same_room", '
        '"label_a": "<short room label>", "label_b": "<short room label>", '
        '"doubt_question": "<1-2 sentence specific question/doubt for the operator>"}'
    )
    for model_name in ("gemini-3.5-flash", "gemini-3.5-flash-lite"):
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=frame_a.read_bytes(), mime_type="image/jpeg"),
                    types.Part.from_bytes(data=frame_b.read_bytes(), mime_type="image/jpeg"),
                    prompt,
                ],
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            data = json.loads(resp.text)
            rec = data.get("recommended_action", "different_room")
            if rec not in ("different_room", "same_room"):
                rec = "different_room"
            return rec, data.get("doubt_question", ""), False
        except Exception as exc:
            msg = str(exc)
            print(f"[Gemini Doubt Warning] {model_name}: {msg[:220]}")
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                return "different_room", "", True
    return "different_room", "", False


def segment_and_detect_doubts(
    frames: list[FrameEntry],
    output_dir: Path,
    blueprint_path: Path | None = None,
    transition_drop_threshold: float = 0.66,
    doubt_similarity_threshold: float = 0.84,
    min_segment_frames: int = 4,
    max_doubts: int = 8,
    max_gemini_doubt_calls: int = 3,
    force_cv_fallback: bool = False,
    offline_only: bool = True,
) -> dict[str, Any]:
    """
    Partition captured video frames into room/corridor segments, detect visually similar
    non-adjacent segments (perceptual aliasing risk), and emit interactive Doubt tickets.
    """
    if not frames:
        raise ValueError("No frames available for room analysis.")

    embedder = VisualEmbedder(force_cv_fallback=force_cv_fallback)
    frame_paths = [Path(f.path) for f in frames]
    embeddings = embedder.embed_frames(frame_paths)

    # 1. Detect temporal scene boundaries (doorways / corridor transitions)
    n = len(frames)
    adj_sims = np.ones(max(0, n - 1), dtype=np.float32)
    for i in range(n - 1):
        adj_sims[i] = float(np.dot(embeddings[i], embeddings[i + 1]))

    # Adaptive boundary threshold: catch sharp drops relative to local median or explicit threshold
    boundary_indices = [0]
    for i in range(n - 1):
        is_video_switch = frames[i].source_video != frames[i + 1].source_video
        is_visual_cut = adj_sims[i] < transition_drop_threshold
        if (is_video_switch or is_visual_cut) and (i + 1 - boundary_indices[-1] >= min_segment_frames):
            boundary_indices.append(i + 1)

    if n - boundary_indices[-1] < max(2, min_segment_frames // 2) and len(boundary_indices) > 1:
        boundary_indices.pop()

    segments: list[RoomSegment] = []
    seg_centroids: list[np.ndarray] = []

    for s_idx, start in enumerate(boundary_indices):
        end = (boundary_indices[s_idx + 1] - 1) if (s_idx + 1 < len(boundary_indices)) else (n - 1)
        seg_embs = embeddings[start : end + 1]
        centroid = np.mean(seg_embs, axis=0)
        centroid = centroid / (np.linalg.norm(centroid) + 1e-8)
        seg_centroids.append(centroid)

        # Pick frame closest to centroid as representative keyframe
        sims_to_c = seg_embs @ centroid
        rel_best = int(np.argmax(sims_to_c))
        rep_idx = start + rel_best

        seg_id = f"seg_{s_idx + 1:02d}"
        segments.append(
            RoomSegment(
                segment_id=seg_id,
                label=f"Room / Zone {s_idx + 1}",
                start_frame_idx=start,
                end_frame_idx=end,
                representative_frame=frames[rep_idx].filename,
                representative_frame_idx=rep_idx,
                frame_filenames=[frames[k].filename for k in range(start, end + 1)],
            )
        )

    blueprint = analyze_blueprint_image(blueprint_path, offline_only=offline_only)
    default_indoor_labels = [
        "Bedroom",
        "Kitchen",
        "Living Room",
        "Hallway / Corridor",
        "Washbasin / Bathroom",
        "Main Entrance Doorway",
    ]
    named_bp_zones = [
        z["name"]
        for z in (blueprint.detected_rooms or [])
        if z.get("name") and not str(z["name"]).startswith("BP_Room_")
    ]
    zone_names = named_bp_zones if named_bp_zones else default_indoor_labels
    rep_indices = [s.representative_frame_idx for s in segments]
    rep_embs = embeddings[rep_indices]
    rep_paths = [frame_paths[idx] for idx in rep_indices]
    predicted = embedder.classify_frames(rep_paths, zone_names, rep_embs)
    if predicted and len(predicted) == len(segments):
        for seg, zone_name in zip(segments, predicted):
            seg.blueprint_zone = zone_name
            seg.label = f"{zone_name} ({seg.segment_id})"
    else:
        for seg in segments:
            src_short = Path(frames[seg.start_frame_idx].source_video).stem
            seg.label = f"Zone {seg.segment_id} ({src_short})"

    # 2. Compute non-adjacent segment similarity & raise top-K doubts (with Gemini circuit-breaker)
    # Use mean-centered similarity when OpenCLIP is active so generic indoor similarity (~0.85) doesn't flood doubts
    centered = embeddings - np.mean(embeddings, axis=0, keepdims=True)
    centered_norms = np.linalg.norm(centered, axis=1, keepdims=True) + 1e-8
    centered = centered / centered_norms

    similar_pairs_from_bp: set[tuple[str, str]] = set()
    for r in blueprint.detected_rooms:
        r_name = (r.get("name") or "").strip().lower()
        for other in r.get("similar_to") or []:
            o_name = str(other).strip().lower()
            if r_name and o_name and r_name != o_name:
                similar_pairs_from_bp.add(tuple(sorted((r_name, o_name))))

    local_vlm_backend = detect_local_vlm_backend()
    api_key = "" if offline_only else get_gemini_api_key()
    candidates: list[tuple[float, int, int, bool]] = []
    num_segs = len(segments)

    for i in range(num_segs):
        for j in range(i + 1, num_segs):
            separated_by_corridor = (j - i) >= 2
            different_video = (
                frames[segments[i].start_frame_idx].source_video
                != frames[segments[j].start_frame_idx].source_video
            )
            if not (separated_by_corridor or different_video):
                continue

            centroid_sim = float(np.dot(seg_centroids[i], seg_centroids[j]))
            block_i = embeddings[segments[i].start_frame_idx : segments[i].end_frame_idx + 1]
            block_j = embeddings[segments[j].start_frame_idx : segments[j].end_frame_idx + 1]
            max_pair_sim = float(np.max(block_i @ block_j.T))
            raw_score = round(0.55 * centroid_sim + 0.45 * max_pair_sim, 4)

            # Contrastive centered score suppresses generic room bias
            c_i = np.mean(centered[segments[i].start_frame_idx : segments[i].end_frame_idx + 1], axis=0)
            c_j = np.mean(centered[segments[j].start_frame_idx : segments[j].end_frame_idx + 1], axis=0)
            c_sim = float(np.dot(c_i / (np.linalg.norm(c_i) + 1e-8), c_j / (np.linalg.norm(c_j) + 1e-8)))

            z_a = (segments[i].blueprint_zone or "").strip().lower()
            z_b = (segments[j].blueprint_zone or "").strip().lower()
            bp_alias_risk = bool(z_a and z_b and tuple(sorted((z_a, z_b))) in similar_pairs_from_bp)

            # For OpenCLIP embeddings, require either blueprint alias risk OR high contrastive similarity
            is_clip = embedder.backend.startswith("openclip")
            passes = (
                (raw_score >= doubt_similarity_threshold and (not is_clip or c_sim >= 0.45 or bp_alias_risk))
                or (bp_alias_risk and raw_score >= max(0.76, doubt_similarity_threshold - 0.08))
            )
            if passes:
                rank_score = raw_score + (0.05 if bp_alias_risk else 0.0)
                candidates.append((rank_score, i, j, bp_alias_risk))

    candidates.sort(key=lambda item: item[0], reverse=True)
    doubts: list[SimilarityDoubt] = []
    gemini_enabled = bool(api_key)
    gemini_calls = 0

    for rank_score, i, j, bp_alias_risk in candidates[:max_doubts]:
        score = round(min(0.999, rank_score - (0.05 if bp_alias_risk else 0.0)), 4)
        rep_a = Path(frames[segments[i].representative_frame_idx].path)
        rep_b = Path(frames[segments[j].representative_frame_idx].path)

        alias_note = " Blueprint flags these zones as structurally similar." if bp_alias_risk else ""
        default_reason = (
            f"{segments[i].label} ({frames[segments[i].start_frame_idx].source_video}, frames {segments[i].start_frame_idx}–{segments[i].end_frame_idx}) "
            f"and {segments[j].label} ({frames[segments[j].start_frame_idx].source_video}, frames {segments[j].start_frame_idx}–{segments[j].end_frame_idx}) "
            f"have {score * 100:.1f}% visual similarity.{alias_note} "
            f"Confirm if these are two distinct rooms (block merge in SfM/AirVis Studio) or the same room seen from another pass."
        )
        rec_action = "different_room" if bp_alias_risk else "same_room"
        reason = default_reason

        if local_vlm_backend.get("provider") in ("ollama", "lmstudio"):
            local_prompt = (
                f"Compare these 2 indoor frames from {segments[i].label} and {segments[j].label} (similarity {score:.2f}). "
                "Are they two separate rooms that risk merging, or the same room? "
                'Return ONLY JSON: {"recommended_action": "different_room"|"same_room", "doubt_question": "<1 sentence question>"}'
            )
            local_resp = query_local_vlm_json(local_prompt, [rep_a, rep_b], backend_info=local_vlm_backend)
            if local_resp and local_resp.get("doubt_question"):
                rec_action = local_resp.get("recommended_action", rec_action)
                reason = local_resp["doubt_question"]
        elif gemini_enabled and gemini_calls < max_gemini_doubt_calls:
            gemini_calls += 1
            rec, q_text, exhausted = _gemini_explain_doubt(
                rep_a, rep_b, segments[i].label, segments[j].label, score, blueprint, api_key
            )
            if exhausted:
                gemini_enabled = False
            elif q_text:
                rec_action, reason = rec, q_text

        doubts.append(
            SimilarityDoubt(
                doubt_id=f"doubt_{uuid.uuid4().hex[:8]}",
                segment_a=segments[i].segment_id,
                segment_b=segments[j].segment_id,
                label_a=segments[i].label,
                label_b=segments[j].label,
                frame_a=segments[i].representative_frame,
                frame_b=segments[j].representative_frame,
                similarity_score=score,
                recommended_action=rec_action,
                reason=reason,
                status="pending",
            )
        )

    seg_dicts = [asdict(s) for s in segments]
    frames_dir = Path(frames[0].path).parent if frames else (output_dir / "frames")
    tag_dets = detect_apriltags_in_frames(frames_dir, [f.filename for f in frames])
    for s in seg_dicts:
        tag_ids = sorted({
            hit["tag_id"] for fn in s["frame_filenames"] for hit in tag_dets.get(fn, [])
        })
        s["apriltag_ids"] = tag_ids

    # Auto-block disjoint AprilTag rooms (distinct physical tag IDs cannot be the same room)
    auto_blocked: list[list[str]] = []
    for i in range(len(seg_dicts)):
        tags_i = set(seg_dicts[i]["apriltag_ids"])
        if not tags_i:
            continue
        for j in range(i + 1, len(seg_dicts)):
            tags_j = set(seg_dicts[j]["apriltag_ids"])
            if tags_j and tags_i.isdisjoint(tags_j):
                auto_blocked.append([seg_dicts[i]["segment_id"], seg_dicts[j]["segment_id"]])

    doubt_dicts = [asdict(d) for d in doubts]
    for d in doubt_dicts:
        pair = [d["segment_a"], d["segment_b"]]
        if pair in auto_blocked or [pair[1], pair[0]] in auto_blocked:
            d["status"] = "different_room"
            d["recommended_action"] = "different_room"
            d["reason"] = f"Disjoint AprilTags detected — auto-blocked from merging ({d['reason']})"

    clarification_questions = build_clarification_questions(
        seg_dicts, doubt_dicts, output_dir / "frames", local_vlm_backend
    )
    spatial_graph = {
        "nodes": [
            {"id": s["segment_id"], "label": s["label"], "zone": s.get("blueprint_zone"), "frames": len(s["frame_filenames"]), "apriltag_ids": s["apriltag_ids"]}
            for s in seg_dicts
        ],
        "edges": [
            {"from": seg_dicts[k]["segment_id"], "to": seg_dicts[k + 1]["segment_id"], "type": "temporal_doorway"}
            for k in range(len(seg_dicts) - 1)
        ],
        "blocked_pairs": auto_blocked,
        "scale_constraints": [],
    }

    emb_path = output_dir / "analysis_embeddings.npy"
    np.save(emb_path, embeddings.astype(np.float32))

    result = {
        "schema_version": "1.0",
        "embedder_backend": embedder.backend,
        "local_vlm_backend": local_vlm_backend,
        "offline_only": offline_only,
        "frame_count": n,
        "embeddings_path": str(emb_path),
        "adjacent_similarities": [round(float(x), 4) for x in adj_sims],
        "blueprint": asdict(blueprint),
        "segments": seg_dicts,
        "doubts": doubt_dicts,
        "clarification_questions": clarification_questions,
        "spatial_graph": spatial_graph,
    }
    (output_dir / "analysis.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result
