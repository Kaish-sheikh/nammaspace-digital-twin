"""100% Offline Local VLM (Ollama / LM Studio) + CV Structural Ambiguity & Clarification Schema."""

from __future__ import annotations

import base64
import json
import urllib.error
import urllib.request
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .config import get_lmstudio_url, get_ollama_model, get_ollama_url

CLARIFICATION_JSON_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["schema_version", "model_backend", "questions", "spatial_graph"],
    "properties": {
        "schema_version": {"type": "string"},
        "model_backend": {"type": "string"},
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["question_id", "category", "prompt", "input_type", "status"],
                "properties": {
                    "question_id": {"type": "string"},
                    "category": {
                        "type": "string",
                        "enum": [
                            "room_merge_risk",
                            "doorway_connection",
                            "reflective_surface",
                            "blind_spot",
                            "scale_ambiguity",
                            "obstacle_boundary",
                        ],
                    },
                    "segment_a": {"type": "string"},
                    "segment_b": {"type": ["string", "null"]},
                    "frames": {"type": "array", "items": {"type": "string"}},
                    "confidence": {"type": "number"},
                    "prompt": {"type": "string"},
                    "input_type": {"type": "string", "enum": ["choice", "number_with_unit", "text"]},
                    "choices": {"type": "array"},
                    "status": {"type": "string", "enum": ["pending", "resolved"]},
                    "answer": {"type": ["object", "null"]},
                },
            },
        },
        "spatial_graph": {"type": "object"},
    },
}


@dataclass
class ClarificationChoice:
    id: str
    label: str
    effect: str


@dataclass
class ClarificationQuestion:
    question_id: str
    category: str
    prompt: str
    input_type: str = "choice"
    segment_a: str = ""
    segment_b: str | None = None
    frames: list[str] = field(default_factory=list)
    confidence: float = 0.0
    choices: list[ClarificationChoice] = field(default_factory=list)
    unit_options: list[str] = field(default_factory=list)
    status: str = "pending"
    answer: dict[str, Any] | None = None


def detect_local_vlm_backend(timeout_sec: float = 1.2) -> dict[str, Any]:
    """Probe local Ollama or LM Studio servers without any external network calls."""
    ollama_url = get_ollama_url()
    try:
        req = urllib.request.Request(f"{ollama_url}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = [m.get("name", "") for m in data.get("models", [])]
            preferred = get_ollama_model()
            active = preferred if preferred in models else (models[0] if models else preferred)
            return {
                "available": bool(models),
                "provider": "ollama",
                "endpoint": ollama_url,
                "model": active,
                "installed_models": models,
            }
    except Exception:
        pass

    lms_url = get_lmstudio_url()
    try:
        req = urllib.request.Request(f"{lms_url}/v1/models", method="GET")
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = [m.get("id", "") for m in data.get("data", [])]
            return {
                "available": bool(models),
                "provider": "lmstudio",
                "endpoint": lms_url,
                "model": models[0] if models else "local-vlm",
                "installed_models": models,
            }
    except Exception:
        pass

    return {
        "available": True,
        "provider": "offline_openclip_cv",
        "endpoint": "local://in-process",
        "model": "OpenCLIP-ViT-B-32 + OpenCV-Spatial",
        "installed_models": [],
    }


def _encode_image_b64(image_path: Path, max_edge: int = 768) -> str:
    """Resize frame slightly for fast local VRAM VLM inference and return base64 JPEG."""
    img = cv2.imread(str(image_path))
    if img is None:
        return base64.b64encode(image_path.read_bytes()).decode("ascii")
    h, w = img.shape[:2]
    if max(h, w) > max_edge:
        scale = max_edge / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    raw = buf.tobytes() if ok else image_path.read_bytes()
    return base64.b64encode(raw).decode("ascii")


def query_local_vlm_json(
    prompt: str,
    image_paths: list[Path],
    backend_info: dict[str, Any] | None = None,
    timeout_sec: float = 45.0,
) -> dict[str, Any] | None:
    """
    Query a local Ollama or LM Studio VLM and enforce structured JSON parsing.
    Returns None if no local LLM daemon is running (caller uses offline CV fallback).
    """
    info = backend_info or detect_local_vlm_backend()
    provider = info.get("provider")
    if provider not in ("ollama", "lmstudio"):
        return None

    b64_images = [_encode_image_b64(p) for p in image_paths if p.exists()]
    if not b64_images:
        return None

    try:
        if provider == "ollama":
            payload = {
                "model": info["model"],
                "stream": False,
                "format": "json",
                "options": {"temperature": 0.1},
                "messages": [
                    {
                        "role": "user",
                        "content": prompt,
                        "images": b64_images,
                    }
                ],
            }
            req = urllib.request.Request(
                f"{info['endpoint']}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                content = body.get("message", {}).get("content", "{}")
                return json.loads(content)

        # LM Studio OpenAI-compatible multimodal endpoint
        content_parts: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
        for b64 in b64_images:
            content_parts.append(
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}
            )
        payload = {
            "model": info["model"],
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": content_parts}],
        }
        req = urllib.request.Request(
            f"{info['endpoint']}/v1/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            content = body["choices"][0]["message"]["content"]
            return json.loads(content)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, KeyError, IndexError):
        return None


def inspect_frame_visual_hazards(frame_path: Path) -> dict[str, Any]:
    """
    Pure-offline OpenCV detector for reflective glare/mirrors, dark blind spots,
    and doorway occlusion candidates that warrant human clarification.
    """
    img = cv2.imread(str(frame_path))
    if img is None:
        return {"reflective_ratio": 0.0, "dark_ratio": 0.0, "edge_density": 0.0, "hazards": []}

    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # High brightness + low saturation -> specular floor glare, glass door, or mirror
    glare_mask = (hsv[:, :, 1] < 32) & (hsv[:, :, 2] > 242)
    reflective_ratio = float(np.mean(glare_mask))

    # Very dark / underexposed blind spot
    dark_ratio = float(np.mean(gray < 38))
    edges = cv2.Canny(gray, 60, 150)
    edge_density = float(np.mean(edges > 0))

    hazards: list[str] = []
    if reflective_ratio > 0.14:
        hazards.append("reflective_surface")
    if dark_ratio > 0.45 or edge_density < 0.015:
        hazards.append("blind_spot")
    return {
        "reflective_ratio": round(reflective_ratio, 4),
        "dark_ratio": round(dark_ratio, 4),
        "edge_density": round(edge_density, 4),
        "hazards": hazards,
    }


def analyze_segment_with_local_vlm(
    frame_path: Path,
    segment_label: str,
    backend_info: dict[str, Any],
) -> dict[str, Any]:
    """
    Inspect a representative room frame via local Ollama/LM Studio VLM (if active)
    with deterministic OpenCV hazard fallback.
    """
    hazards = inspect_frame_visual_hazards(frame_path)
    prompt = (
        f"You are analyzing an indoor smartphone frame from '{segment_label}' for 3D digital twin reconstruction.\n"
        "Identify room type, visible structural geometry (walls, doors, corridors, stairs), "
        "obstacles/furniture, and any blind spots, mirrors/glass reflections, or scale uncertainty.\n"
        "Return ONLY valid JSON:\n"
        '{"room_type": "<short label>", "structures": ["wall", "door"], "obstacles": ["bed"], '
        '"needs_clarification": true|false, "ambiguity_category": "doorway_connection|reflective_surface|blind_spot|scale_ambiguity|none", '
        '"question": "<short question for operator or empty>"}'
    )
    vlm_json = query_local_vlm_json(prompt, [frame_path], backend_info=backend_info)
    if vlm_json:
        return {"source": backend_info["provider"], "hazards": hazards, **vlm_json}
    return {
        "source": "offline_openclip_cv",
        "room_type": segment_label,
        "structures": ["wall", "floor"],
        "obstacles": [],
        "needs_clarification": bool(hazards["hazards"]),
        "ambiguity_category": hazards["hazards"][0] if hazards["hazards"] else "none",
        "question": (
            "High glare/mirror reflection detected — confirm this is not a false mirrored room."
            if "reflective_surface" in hazards["hazards"]
            else (
                "Low-texture / dark blind spot detected — confirm room boundary continuity."
                if "blind_spot" in hazards["hazards"]
                else ""
            )
        ),
        "hazards": hazards,
    }


def build_clarification_questions(
    segments: list[dict[str, Any]],
    doubts: list[dict[str, Any]],
    frames_dir: Path,
    backend_info: dict[str, Any],
) -> list[dict[str, Any]]:
    """
    Build the unified Human-in-the-Loop Clarification Queue combining:
    - Room-similarity / perceptual aliasing doubts (`room_merge_risk`)
    - Local VLM / OpenCV reflective & blind-spot hazards (`reflective_surface`, `blind_spot`)
    - Metric scale confirmation (`scale_ambiguity`)
    """
    questions: list[dict[str, Any]] = []

    for d in doubts:
        questions.append(
            asdict(
                ClarificationQuestion(
                    question_id=d["doubt_id"],
                    category="room_merge_risk",
                    segment_a=d["segment_a"],
                    segment_b=d["segment_b"],
                    frames=[d["frame_a"], d["frame_b"]],
                    confidence=float(d["similarity_score"]),
                    prompt=d["reason"],
                    input_type="choice",
                    choices=[
                        ClarificationChoice("different_room", "Different Room (Block Merge)", "block_sfm_pair"),
                        ClarificationChoice("same_room", "Same Room (Allow Loop Closure)", "allow_sfm_pair"),
                    ],
                    status="resolved" if d.get("status") in ("different_room", "same_room") else "pending",
                    answer={"choice_id": d["status"]} if d.get("status") in ("different_room", "same_room") else None,
                )
            )
        )

    # Check representative frames of segments for reflective surfaces or blind spots (cap to 3)
    hazard_count = 0
    for seg in segments:
        if hazard_count >= 3:
            break
        rep_path = frames_dir / seg["representative_frame"]
        if not rep_path.exists():
            continue
        info = analyze_segment_with_local_vlm(rep_path, seg["label"], backend_info)
        if info.get("needs_clarification") and info.get("question"):
            cat = info.get("ambiguity_category", "blind_spot")
            if cat not in ("doorway_connection", "reflective_surface", "blind_spot", "obstacle_boundary"):
                cat = "blind_spot"
            questions.append(
                asdict(
                    ClarificationQuestion(
                        question_id=f"clarify_{uuid.uuid4().hex[:8]}",
                        category=cat,
                        segment_a=seg["segment_id"],
                        segment_b=None,
                        frames=[seg["representative_frame"]],
                        confidence=0.8,
                        prompt=f"[{seg['label']}] {info['question']}",
                        input_type="choice",
                        choices=[
                            ClarificationChoice("confirm_connected", "Connected / Valid Geometry", "keep_connected"),
                            ClarificationChoice("mark_reflective_mask", "Reflective / False Depth (Ignore Match)", "block_cross_room"),
                            ClarificationChoice("mark_boundary_wall", "Closed Wall / Dead-End", "add_wall_boundary"),
                        ],
                    )
                )
            )
            hazard_count += 1

    # Always include one metric scale verification question so 1:1 scale is grounded
    if segments:
        questions.append(
            asdict(
                ClarificationQuestion(
                    question_id=f"scale_{uuid.uuid4().hex[:8]}",
                    category="scale_ambiguity",
                    segment_a=segments[0]["segment_id"],
                    segment_b=None,
                    frames=[segments[0]["representative_frame"]],
                    confidence=1.0,
                    prompt="Provide a measured reference dimension in this space (e.g., doorway width ~90 cm or ceiling height ~290 cm) to lock 1:1 metric scale.",
                    input_type="number_with_unit",
                    unit_options=["cm", "m"],
                )
            )
        )

    return questions


def inject_clarification_answer(
    analysis: dict[str, Any],
    question_id: str,
    answer: dict[str, Any],
) -> dict[str, Any]:
    """
    Apply a user's clarification answer directly into the analysis spatial graph & doubts.
    """
    questions = analysis.setdefault("clarification_questions", [])
    target_q = next((q for q in questions if q["question_id"] == question_id), None)
    if not target_q:
        raise KeyError(f"Clarification question '{question_id}' not found")

    target_q["status"] = "resolved"
    target_q["answer"] = {
        **answer,
        "resolved_at": datetime.now(timezone.utc).isoformat(),
    }

    spatial_graph = analysis.setdefault(
        "spatial_graph",
        {"nodes": [], "edges": [], "blocked_pairs": [], "scale_constraints": []},
    )

    cat = target_q["category"]
    choice_id = answer.get("choice_id")

    if cat == "room_merge_risk" and choice_id in ("different_room", "same_room"):
        for d in analysis.get("doubts", []):
            if d["doubt_id"] == question_id:
                d["status"] = choice_id
                if answer.get("label_a"):
                    d["label_a"] = answer["label_a"]
                if answer.get("label_b"):
                    d["label_b"] = answer["label_b"]
        pair = sorted([target_q.get("segment_a", ""), target_q.get("segment_b") or ""])
        if choice_id == "different_room" and pair not in spatial_graph["blocked_pairs"]:
            spatial_graph["blocked_pairs"].append(pair)
        elif choice_id == "same_room":
            spatial_graph["edges"].append({"from": pair[0], "to": pair[1], "type": "loop_closure"})

    elif cat in ("doorway_connection", "reflective_surface", "blind_spot", "obstacle_boundary"):
        spatial_graph["edges"].append({
            "from": target_q.get("segment_a"),
            "to": target_q.get("segment_b") or target_q.get("segment_a"),
            "type": choice_id or "operator_verified",
            "notes": answer.get("notes", ""),
        })

    elif cat == "scale_ambiguity":
        val = float(answer.get("numeric_value", 0) or 0)
        unit = answer.get("unit", "cm")
        meters = val / 100.0 if unit == "cm" else val
        if meters > 0:
            spatial_graph["scale_constraints"].append({
                "segment_id": target_q.get("segment_a"),
                "meters": round(meters, 4),
                "feature": answer.get("notes", "operator_reference"),
            })

    return target_q
