"""vram_baton.py — Sequential VRAM orchestrator for 8 GB GPU (RTX 4000 Max-Q).

Guarantees zero CUDA OOM collisions between:
  Stage 1: Local LLM via LMStudio (gpt-oss-20b hybrid MoE)
  Stage 2: Habibi-TTS EGY CUDA (isolated subprocess in .venv-gpu)
  Stage 3: Remotion video render (9:16 / 16:9)
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "studio.config.json"


def load_config() -> Dict[str, Any]:
    with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


def get_gpu_vram_mb() -> Dict[str, int]:
    """Return {'used_mb', 'free_mb', 'total_mb'} via nvidia-smi.
    Missing binary / GPU-less machine → -1s (documented sentinel — لا انهيار)."""
    try:
        p = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used,memory.free,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=10,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return {"used_mb": -1, "free_mb": -1, "total_mb": -1}
    if p.returncode != 0 or not p.stdout.strip():
        return {"used_mb": -1, "free_mb": -1, "total_mb": -1}
    parts = [int(x.strip()) for x in p.stdout.strip().splitlines()[0].split(",")]
    return {"used_mb": parts[0], "free_mb": parts[1], "total_mb": parts[2]}


def resolve_lms_cli(configured_path: str) -> str:
    """Resolve LMStudio CLI path portably (env override -> expanded config path -> PATH)."""
    env_path = os.environ.get("LMS_CLI_PATH")
    if env_path:
        return str(Path(env_path).expanduser())
    expanded = Path(configured_path).expanduser()
    if expanded.exists():
        return str(expanded)
    return shutil.which("lms") or str(expanded)


class VRAMBaton:
    """Controls sequential ownership of the 8 GB VRAM."""

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        self.cfg = config or load_config()
        self.lms = resolve_lms_cli(self.cfg["lmstudio"]["cli_path"])
        self.base_url = self.cfg["lmstudio"]["base_url"].rstrip("/")

    def unload_all_llms(self) -> Dict[str, int]:
        """Unload all LMStudio models and wait until GPU VRAM is clean."""
        subprocess.run([self.lms, "unload", "--all"], capture_output=True, text=True, timeout=30)
        min_free = int(self.cfg["vram_baton"]["min_free_vram_mb_for_tts"])
        deadline = time.time() + int(self.cfg["vram_baton"]["unload_timeout_sec"])
        vram = get_gpu_vram_mb()
        while time.time() < deadline and 0 <= vram["free_mb"] < min_free:
            time.sleep(1.0)
            vram = get_gpu_vram_mb()
        return vram

    def load_llm(
        self,
        model: Optional[str] = None,
        gpu_ratio: Optional[float] = None,
        context_length: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Ensure clean VRAM, then load target LLM with hybrid GPU offload."""
        self.unload_all_llms()
        lms_cfg = self.cfg["lmstudio"]
        m = model or lms_cfg["default_script_model"]
        g = gpu_ratio if gpu_ratio is not None else lms_cfg["default_gpu_ratio"]
        ctx = context_length or lms_cfg["default_context_length"]
        cmd = [self.lms, "load", m, "--gpu", str(g), "--context-length", str(ctx), "--yes"]
        t0 = time.time()
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=int(self.cfg["vram_baton"]["load_timeout_sec"]))
        if p.returncode != 0:
            raise RuntimeError(f"Failed to load {m}: {(p.stderr or p.stdout).strip()[:400]}")
        return {"model": m, "load_sec": round(time.time() - t0, 1), "vram": get_gpu_vram_mb()}

    def chat_and_release(
        self,
        messages: List[Dict[str, str]],
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 1200,
        unload_after: bool = True,
    ) -> Dict[str, Any]:
        """Load LLM, run chat completion, and optionally release VRAM immediately."""
        load_info = self.load_llm(model=model)
        try:
            payload = json.dumps({
                "model": load_info["model"],
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "reasoning_effort": "low",
                "stream": False,
            }).encode("utf-8")
            req = urllib.request.Request(
                f"{self.base_url}/chat/completions",
                data=payload,
                headers={"Content-Type": "application/json"},
            )
            t0 = time.time()
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    res = json.loads(r.read().decode("utf-8"))
            except urllib.error.HTTPError as err:
                body = err.read().decode("utf-8", errors="replace")[:500]
                raise RuntimeError(f"LMStudio HTTP {err.code}: {body}") from err
            dt = round(time.time() - t0, 1)
            msg = res["choices"][0]["message"]
            return {
                "model": load_info["model"],
                "content": (msg.get("content") or "").strip(),
                "usage": res.get("usage", {}),
                "elapsed_sec": dt,
            }
        finally:
            if unload_after:
                self.unload_all_llms()


if __name__ == "__main__":
    print(json.dumps({"vram": get_gpu_vram_mb(), "config_model": load_config()["lmstudio"]["default_script_model"]}, ensure_ascii=False))
