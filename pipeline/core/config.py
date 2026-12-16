"""Central configuration & environment loader for the NammaSpace Round 3 pipeline."""

from __future__ import annotations

import os
import shutil
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = PIPELINE_DIR.parent
WORKSPACE_DIR = PIPELINE_DIR / "workspace"
VIEWER_DIR = REPO_ROOT / "viewer"
VIEWER_PUBLIC_DIR = VIEWER_DIR / "public"
VIEWER_VENUES_DIR = VIEWER_PUBLIC_DIR / "venues"


def _load_dotenv(env_path: Path) -> None:
    """Load KEY=VALUE lines from .env without overriding explicit environment variables."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(PIPELINE_DIR / ".env")
_load_dotenv(REPO_ROOT / ".env")


def get_gemini_api_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def get_ollama_url() -> str:
    return os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").strip().rstrip("/")


def get_ollama_model() -> str:
    return os.environ.get("OLLAMA_VLM_MODEL", "qwen2.5vl:3b").strip()


def get_lmstudio_url() -> str:
    return os.environ.get("LMSTUDIO_BASE_URL", "http://127.0.0.1:1234").strip().rstrip("/")


def get_postshot_cli_path() -> str | None:
    configured = os.environ.get("POSTSHOT_CLI_PATH", "").strip()
    candidates = [
        configured,
        r"C:\Program Files\Jawset Postshot\bin\postshot-cli.exe",
        shutil.which("postshot-cli"),
        shutil.which("postshot-cli.exe"),
    ]
    for c in candidates:
        if c and Path(c).exists():
            return str(Path(c))
    return None


def get_colmap_bin() -> str | None:
    configured = os.environ.get("COLMAP_BIN", "").strip()
    local_app = os.environ.get("LOCALAPPDATA", "")
    candidates = [
        configured,
        str(Path(local_app) / "Programs" / "colmap" / "COLMAP.bat") if local_app else "",
        str(Path(local_app) / "Programs" / "colmap" / "bin" / "colmap.exe") if local_app else "",
        shutil.which("colmap"),
        shutil.which("colmap.exe"),
        shutil.which("COLMAP.bat"),
    ]
    for c in candidates:
        if c and Path(c).exists():
            return str(Path(c))
    return None


def get_colmap_backend() -> str | None:
    """Return active COLMAP backend ('cli' or 'pycolmap:<version>'), or None."""
    if get_colmap_bin():
        return "cli"
    try:
        import pycolmap

        return f"pycolmap:{getattr(pycolmap, '__version__', 'installed')}"
    except ImportError:
        return None


def get_ffmpeg_bin() -> str | None:
    return shutil.which("ffmpeg") or shutil.which("ffmpeg.exe")
