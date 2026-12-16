"""AirVis Studio automation bridge via airvis-spatial-mcp.exe JSON-RPC."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Callable

AIRVIS_MCP_CANDIDATES = [
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WindowsApps\airvis-spatial-mcp.exe"),
    shutil.which("airvis-spatial-mcp") or "",
    shutil.which("airvis-spatial-mcp.exe") or "",
]
AIRVIS_APP_AUMID = r"shell:AppsFolder\RocklandTechnologies.AirVisStudio_91zmnjgtp47pj!App"


def get_airvis_mcp_path() -> str | None:
    for c in AIRVIS_MCP_CANDIDATES:
        if c and Path(c).exists():
            return str(Path(c))
    return None


class AirVisMcpClient:
    """Lightweight synchronous JSON-RPC client for airvis-spatial-mcp.exe."""

    def __init__(self, mcp_exe: str):
        self.mcp_exe = mcp_exe
        self._proc: subprocess.Popen[str] | None = None
        self._req_id = 0

    def __enter__(self) -> "AirVisMcpClient":
        self._proc = subprocess.Popen(
            [self.mcp_exe],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        self._call(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "nammaspace-studio", "version": "1.0"},
            },
        )
        self._notify("notifications/initialized", {})
        return self

    def __exit__(self, *args: Any) -> None:
        if self._proc:
            try:
                self._proc.terminate()
                self._proc.wait(timeout=3)
            except Exception:
                self._proc.kill()

    def _notify(self, method: str, params: dict[str, Any]) -> None:
        assert self._proc and self._proc.stdin
        self._proc.stdin.write(json.dumps({"jsonrpc": "2.0", "method": method, "params": params}) + "\n")
        self._proc.stdin.flush()

    def _call(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        assert self._proc and self._proc.stdin and self._proc.stdout
        self._req_id += 1
        rid = self._req_id
        self._proc.stdin.write(json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": params}) + "\n")
        self._proc.stdin.flush()
        while True:
            line = self._proc.stdout.readline()
            if not line:
                err = self._proc.stderr.read() if self._proc.stderr else ""
                raise RuntimeError(f"AirVis MCP closed unexpectedly: {err}")
            msg = json.loads(line)
            if msg.get("id") == rid:
                if "error" in msg:
                    raise RuntimeError(f"AirVis MCP error: {msg['error']}")
                return msg.get("result", {})

    def call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        res = self._call("tools/call", {"name": name, "arguments": arguments})
        if res.get("isError"):
            raise RuntimeError(f"AirVis tool '{name}' error: {res.get('content')}")
        sc = res.get("structuredContent")
        if isinstance(sc, dict) and "data" in sc:
            return sc["data"]
        text_items = [c.get("text", "") for c in res.get("content", []) if c.get("type") == "text"]
        if text_items:
            parsed = json.loads(text_items[0])
            return parsed.get("data", parsed)
        return res


def ensure_airvis_host(client: AirVisMcpClient, log_cb: Callable[[str], None] | None = None) -> str:
    """Return active AirVis Studio hostId, launching the Windows app if needed."""
    caps = client.call_tool("studio_capabilities", {})
    hosts = caps.get("hosts", [])
    if not hosts:
        if log_cb:
            log_cb("[AirVis] Launching AirVis Studio...")
        subprocess.Popen(["explorer.exe", AIRVIS_APP_AUMID])
        for _ in range(25):
            time.sleep(1.5)
            caps = client.call_tool("studio_capabilities", {})
            hosts = caps.get("hosts", [])
            if hosts:
                break
    if not hosts:
        raise RuntimeError("Could not connect to AirVis Studio host.")
    return hosts[0]["hostId"]


def _extract_job_id(payload: dict[str, Any]) -> str:
    if "jobId" in payload:
        return str(payload["jobId"])
    job = payload.get("job") or {}
    if "jobId" in job:
        return str(job["jobId"])
    if "id" in job:
        return str(job["id"])
    raise RuntimeError(f"AirVis response missing jobId: {payload}")


def _find_output_file(result_data: dict[str, Any], extensions: tuple[str, ...]) -> Path | None:
    candidates: list[str] = []

    def walk(obj: Any) -> None:
        if isinstance(obj, str):
            low = obj.lower()
            if any(low.endswith(ext) for ext in extensions) and Path(obj).exists():
                candidates.append(obj)
        elif isinstance(obj, dict):
            for v in obj.values():
                walk(v)
        elif isinstance(obj, list):
            for v in obj:
                walk(v)

    walk(result_data)
    for ext in extensions:
        for c in candidates:
            if c.lower().endswith(ext):
                return Path(c)
    return None


def _has_airvis_moge2_model() -> bool:
    """Check whether AirVis Studio has the optional MoGe-2 Base depth/normal model cached."""
    local_app = os.environ.get("LOCALAPPDATA", "")
    if not local_app:
        return False
    pkgs = Path(local_app) / "Packages"
    if not pkgs.exists():
        return False
    for pkg in pkgs.glob("RocklandTechnologies.AirVisStudio_*"):
        models_dir = pkg / "LocalCache" / "Local" / "AirVisStudio" / "models"
        if models_dir.exists() and any("moge" in p.name.lower() for p in models_dir.iterdir()):
            return True
    return False


def run_airvis_training(
    frames_dir: Path,
    sparse_model_dir: Path | None,
    workspace_root: Path,
    workspace_name: str,
    export_ply: Path,
    max_num_splats: int = 3000,
    train_steps_limit: int | None = None,
    log_cb: Callable[[str], None] | None = None,
) -> Path:
    """
    Run 3D Gaussian Splatting training inside AirVis Studio (using our constrained
    COLMAP sparse model + frames) and export a standard .ply splat file.
    """
    mcp_exe = get_airvis_mcp_path()
    if not mcp_exe:
        raise RuntimeError("airvis-spatial-mcp.exe not found on this system.")

    frames_dir = frames_dir.resolve()
    workspace_root = workspace_root.resolve()
    export_ply = export_ply.resolve()
    if sparse_model_dir is not None:
        sparse_model_dir = sparse_model_dir.resolve()

    workspace_root.mkdir(parents=True, exist_ok=True)
    export_ply.parent.mkdir(parents=True, exist_ok=True)

    # Enable Super User + photometricCompensation; enable depth/normal guidance
    # when MoGe-2 Base is installed in AirVis Studio.
    eff_steps_k = int(train_steps_limit) if (train_steps_limit and train_steps_limit > 0) else 100
    has_moge2 = _has_airvis_moge2_model()
    if not has_moge2 and log_cb:
        log_cb(
            "[AirVis] MoGe-2 Base model not found in AirVis Studio; running with "
            "photometricCompensation=True & geometryGuidance=False (download MoGe-2 Base in Studio to enable depth/normal loss)."
        )
    settings: dict[str, Any] = {
        "superUser": True,
        "collision": "none",
        "autoMaxSplats": False,
        "maxSplatsMillions": max(0.1, round(max_num_splats / 1000.0, 2)),
        "autoTrainingSteps": False,
        "trainingSteps": eff_steps_k * 1000,
        "trainingPreset": "conservative",
        "splatResolution": "max",
        "shDegree": 3,
        "geometryGuidance": has_moge2,
        "photometricCompensation": True,
        "blackPointBoost": False,
    }
    if sparse_model_dir is None or not sparse_model_dir.exists():
        settings["preset"] = "quality"

    unique_ws_name = f"{workspace_name}_{uuid.uuid4().hex[:5]}"

    with AirVisMcpClient(mcp_exe) as client:
        host_id = ensure_airvis_host(client, log_cb=log_cb)
        if log_cb:
            log_cb(f"[AirVis] Connected to AirVis Studio host {host_id}")

        # Pick dedicated discrete GPU if available (e.g. NVIDIA RTX 4050)
        try:
            caps = client.call_tool("studio_capabilities", {})
            for h in caps.get("hosts", []):
                if h.get("hostId") == host_id:
                    opts = (h.get("snapshot") or {}).get("options") or []
                    gpu_opt = next((o for o in opts if o.get("key") == "splatGpu"), None)
                    for ch in (gpu_opt or {}).get("choices") or []:
                        if "nvidia" in str(ch).lower() or "rtx" in str(ch).lower():
                            settings["splatGpu"] = ch
                            break
        except Exception:
            pass

        try:
            client.call_tool("workspace_configure", {"hostId": host_id, "settings": settings})
            if log_cb:
                log_cb(
                    f"[AirVis] Configured depth/normal regularization (geometryGuidance=True, "
                    f"photometricCompensation=True, steps={eff_steps_k}k, gpu={settings.get('splatGpu', 'auto')})"
                )
        except Exception as cfg_exc:
            if log_cb:
                log_cb(f"[AirVis] workspace_configure note: {cfg_exc}")

        args: dict[str, Any] = {
            "requestId": uuid.uuid4().hex,
            "hostId": host_id,
            "workspaceRoot": str(workspace_root),
            "workspaceName": unique_ws_name,
            "settings": settings,
        }
        if sparse_model_dir is not None and sparse_model_dir.exists():
            args["sfmModelPath"] = str(sparse_model_dir)
            args["sfmImageFolder"] = str(frames_dir)
            if log_cb:
                log_cb(f"[AirVis] Starting constrained SfM splat training from {sparse_model_dir}...")
        else:
            args["inputPaths"] = [str(frames_dir)]
            if log_cb:
                log_cb(f"[AirVis] Starting full AirVis reconstruction from {frames_dir}...")

        start_res = client.call_tool("conversion_start", args)
        job_id = _extract_job_id(start_res)
        if log_cb:
            log_cb(f"[AirVis] Training job started (jobId={job_id})")

        last_stage = ""
        while True:
            time.sleep(3.0)
            st = client.call_tool("conversion_status", {"jobId": job_id, "hostId": host_id})
            job = st.get("job") or st
            snap = job.get("snapshot") or st.get("snapshot") or {}
            state = str(job.get("state") or job.get("status") or "").lower()
            stage_label = snap.get("stage") or job.get("stageLabel") or job.get("stage") or ""
            stage_detail = snap.get("stageDetail") or job.get("stageDetail") or ""
            prog = snap.get("progress") if snap.get("progress") is not None else job.get("progress")
            prog_txt = f" ({float(prog) * 100:.1f}%)" if isinstance(prog, (int, float)) else ""
            msg_line = f"[AirVis] {state}: {stage_label} {stage_detail}{prog_txt}".strip()
            if msg_line != last_stage and log_cb:
                log_cb(msg_line)
                last_stage = msg_line

            # Handle any pending non-destructive Studio prompt cleanly
            decision = st.get("decision") or job.get("decision") or job.get("pendingDecision")
            if isinstance(decision, dict) and decision.get("decisionId"):
                choices = decision.get("choices") or []
                if choices:
                    choice_id = choices[0].get("id") or choices[0].get("choice") or str(choices[0])
                    if log_cb:
                        log_cb(f"[AirVis] Answering Studio decision {decision['decisionId']} -> {choice_id}")
                    client.call_tool(
                        "conversion_respond",
                        {
                            "jobId": job_id,
                            "decisionId": decision["decisionId"],
                            "choice": choice_id,
                            "hostId": host_id,
                        },
                    )

            if state in {"completed", "succeeded", "done", "finished"}:
                break
            if state in {"failed", "error", "cancelled", "canceled"}:
                err_msg = job.get("error") or st.get("error") or state
                # AirVis Studio sometimes saves model.ply cleanly at 100% and only fails on FP16 model.rad packaging
                fallback_plys = sorted(
                    workspace_root.glob(f"{unique_ws_name}*/**/model.ply"),
                    key=lambda p: p.stat().st_mtime,
                    reverse=True,
                )
                if fallback_plys and fallback_plys[0].stat().st_size > 1_000_000:
                    if log_cb:
                        log_cb(f"[AirVis] Post-training packaging note ({err_msg}) — recovered saved {fallback_plys[0].name}!")
                    shutil.copy2(fallback_plys[0], export_ply)
                    return export_ply
                raise RuntimeError(f"AirVis training failed: {err_msg}")

        res_data = client.call_tool("conversion_result", {"jobId": job_id, "hostId": host_id})
        if log_cb:
            log_cb(f"[AirVis] Conversion result received.")

        ply_file = _find_output_file(res_data, (".ply",))
        if ply_file:
            if ply_file.resolve() != export_ply.resolve():
                shutil.copy2(ply_file, export_ply)
            return export_ply

        # Convert AirVis output (.rad / .spz / .ksplat / .splat) to .ply via file_convert
        any_splat = _find_output_file(res_data, (".rad", ".spz", ".ksplat", ".splat", ".sog"))
        if not any_splat:
            # Also search workspace folder on disk
            ws_dir = workspace_root / workspace_name
            for ext in ("*.ply", "*.rad", "*.ksplat", "*.spz", "*.splat"):
                found = list(ws_dir.rglob(ext))
                if found:
                    any_splat = found[0]
                    break
        if not any_splat:
            raise RuntimeError(f"No splat output found in AirVis result: {res_data}")

        if any_splat.suffix.lower() == ".ply":
            shutil.copy2(any_splat, export_ply)
            return export_ply

        if log_cb:
            log_cb(f"[AirVis] Converting {any_splat.name} -> {export_ply.name} via file_convert...")
        conv_start = client.call_tool(
            "file_convert",
            {
                "requestId": uuid.uuid4().hex,
                "hostId": host_id,
                "path": str(any_splat),
                "outputPath": str(export_ply),
                "format": "ply",
                "retainedPercent": 100,
            },
        )
        conv_job_id = _extract_job_id(conv_start)
        while True:
            time.sleep(1.5)
            cst = client.call_tool("conversion_status", {"jobId": conv_job_id, "hostId": host_id})
            cjob = cst.get("job") or cst
            cstate = str(cjob.get("state") or cjob.get("status") or "").lower()
            if cstate in {"completed", "succeeded", "done", "finished"}:
                break
            if cstate in {"failed", "error", "cancelled", "canceled"}:
                raise RuntimeError(f"AirVis file_convert failed: {cjob.get('error') or cstate}")

        if not export_ply.exists():
            conv_res = client.call_tool("conversion_result", {"jobId": conv_job_id, "hostId": host_id})
            conv_ply = _find_output_file(conv_res, (".ply",))
            if conv_ply:
                shutil.copy2(conv_ply, export_ply)
        if not export_ply.exists():
            raise RuntimeError(f"Expected converted PLY not found at {export_ply}")
        return export_ply
