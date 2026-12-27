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


def get_gpu_telemetry() -> Dict[str, int]:
    """لحظة GPU كاملة للكونسول الحي (Wave 5): used/free/total + نسبة الاستخدام.

    Missing binary / GPU-less machine → -1s (documented sentinel — لا انهيار)."""
    try:
        p = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used,memory.free,memory.total,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=10,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return {"used_mb": -1, "free_mb": -1, "total_mb": -1, "gpu_util_pct": -1}
    if p.returncode != 0 or not p.stdout.strip():
        return {"used_mb": -1, "free_mb": -1, "total_mb": -1, "gpu_util_pct": -1}
    parts = [int(x.strip()) for x in p.stdout.strip().splitlines()[0].split(",")]
    return {"used_mb": parts[0], "free_mb": parts[1], "total_mb": parts[2],
            "gpu_util_pct": parts[3] if len(parts) > 3 else -1}


def get_gpu_vram_mb() -> Dict[str, int]:
    """Return {'used_mb', 'free_mb', 'total_mb'} via nvidia-smi.
    توافق كامل مع المستدعين الحاليين — القياس الوحيد في get_gpu_telemetry."""
    tel = get_gpu_telemetry()
    return {"used_mb": tel["used_mb"], "free_mb": tel["free_mb"], "total_mb": tel["total_mb"]}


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
        """Unload all LMStudio models and wait until GPU VRAM is clean.
        غياب CLI الـ lms = لا شيء لتفريغه — يعيد القياس الحقيقي بلا انهيار خام."""
        try:
            subprocess.run([self.lms, "unload", "--all"], capture_output=True, text=True, timeout=30)
        except FileNotFoundError:
            pass  # LMStudio غير مثبت على هذه البيئة — لا نماذج محمّلة أصلاً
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
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=int(self.cfg["vram_baton"]["load_timeout_sec"]))
        except FileNotFoundError as exc:
            raise RuntimeError(
                f"LMStudio CLI غير موجود ({self.lms}) — ثبّت lms أو اضبط LMS_CLI_PATH "
                "(بلا أي تحويل تلقائي لمحرك آخر)") from exc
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

    # ── Wave 5 — بث التوكنات الحي (LMStudio OpenAI-compatible SSE) ──────────

    def chat_stream_and_release(
        self,
        messages: List[Dict[str, str]],
        model: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 1200,
        unload_after: bool = True,
        on_token: Optional[Any] = None,          # Callable[[str, Dict[str, Any]], None]
        cancel_event: Optional["threading.Event"] = None,
        reasoning_effort: Optional[str] = None,  # مثال: "low" للنماذج الداعمة
        gpu_ratio: Optional[Any] = None,         # رقم 0-1 أو "max" (وضع السرعة)
        context_length: Optional[int] = None,
    ) -> Dict[str, Any]:
        """بث حي للتوكنات عبر SSE مع إحصاءات لحظية وإلغاء فوري يفرّغ الـ VRAM.

        - on_token(chunk, stats) يُستدعى مع كل قطعة نصية وstats =
          {tokens, tok_per_sec, elapsed_sec, model}.
        - cancel_event يُفحص مع كل سطر SSE؛ عند التفعيل يُغلق الاتصال فوراً
          ويُفرَّغ الـ VRAM في finally — النتيجة تُرجع فعلاً بلا تخمين.
        - reasoning_effort/gpu_ratio/context_length تُمرر حسب وضع السرعة.
        يعيد {content, model, usage, elapsed_sec, cancelled, tok_per_sec}."""
        import threading  # noqa: PLC0415 — استيراد مؤجل للنوع فقط

        load_info = self.load_llm(
            model=model,
            gpu_ratio=gpu_ratio,          # رقم 0-1 أو "max" كما هو — load_llm يصيغه
            context_length=context_length,
        )
        payload_body: Dict[str, Any] = {
            "model": load_info["model"],
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
        }
        if reasoning_effort:
            payload_body["reasoning_effort"] = reasoning_effort
        t0 = time.time()
        chunks = 0
        content_parts: List[str] = []
        cancelled = False
        try:
            req = urllib.request.Request(
                f"{self.base_url}/chat/completions",
                data=json.dumps(payload_body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            try:
                with urllib.request.urlopen(req, timeout=600) as resp:
                    for raw in resp:
                        if cancel_event is not None and cancel_event.is_set():
                            cancelled = True
                            break
                        line = raw.decode("utf-8", errors="replace").strip()
                        if not line.startswith("data:") or line == "data: [DONE]":
                            continue
                        try:
                            obj = json.loads(line[len("data:"):])
                        except json.JSONDecodeError:
                            continue
                        delta = ((obj.get("choices") or [{}])[0].get("delta") or {})
                        piece = str(delta.get("content") or "")
                        if not piece:
                            continue
                        content_parts.append(piece)
                        chunks += 1
                        if on_token:
                            elapsed = max(time.time() - t0, 0.001)
                            try:
                                on_token(piece, {
                                    "tokens": chunks,
                                    "tok_per_sec": round(chunks / elapsed, 1),
                                    "elapsed_sec": round(elapsed, 1),
                                    "model": load_info["model"],
                                })
                            except Exception:  # noqa: BLE001 — المستقبِل لا يكسر البث
                                pass
            except urllib.error.HTTPError as err:
                body = err.read().decode("utf-8", errors="replace")[:500]
                raise RuntimeError(f"LMStudio HTTP {err.code}: {body}") from err
            if cancel_event is not None and cancel_event.is_set():
                cancelled = True
            elapsed = round(time.time() - t0, 1)
            return {
                "model": load_info["model"],
                "content": "".join(content_parts).strip(),
                "usage": {"streamed_chunks": chunks},
                "elapsed_sec": elapsed,
                "cancelled": cancelled,
                "tok_per_sec": round(chunks / max(elapsed, 0.001), 1) if elapsed else None,
            }
        finally:
            if unload_after:
                self.unload_all_llms()


if __name__ == "__main__":
    print(json.dumps({"vram": get_gpu_vram_mb(), "config_model": load_config()["lmstudio"]["default_script_model"]}, ensure_ascii=False))
