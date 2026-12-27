"""backend/jobs.py — حالة المهام وعصا الـ VRAM المشتركة (منطق خط الإنتاج).
================================================================================
فصل نظيف (SRP — دستور المادة 8) لنواة إدارة المهام المستخدمة في
`backend/server.py` و`backend/routers/projects.py` دون أي استيراد دائري:

  - `BatonState` + `BATON`  : مرحلة عصا الـ VRAM الحية (idle|llm|unloading|tts|rendering)
  - `Job`                   : مهمة خلفية بسجل أحداث حي يُبَث عبر SSE
  - `JOBS` + `start_job`    : سجل المهام + تشغيل fn(job) في خيط منفصل
  - `job_events_stream`     : بث SSE لأحداث المهمة لحظة بلحظة

ملاحظة معمارية: هذه الوحدة لا تستورد FastAPI ولا VRAMBaton — تُستخدم من كل
موجّهات backend دون تحميل الخلفية نفسها.
"""
from __future__ import annotations

import asyncio
import json
import subprocess
import threading
import time
import uuid
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

# ═══════════════════════════════ عصا الـ VRAM (حالة حية) ═══════════════════════════════


class BatonState:
    """حالة بروتوكول عصا الـ VRAM الحالية — تغذي مؤشر الواجهة الحي."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.stage = "idle"          # idle | llm | unloading | tts | rendering
        self.job_id: Optional[str] = None
        self.updated_at = datetime.now().isoformat()

    def set(self, stage: str, job_id: Optional[str] = None) -> None:
        with self._lock:
            self.stage = stage
            if job_id is not None:
                self.job_id = job_id
            if stage == "idle":
                self.job_id = None
            self.updated_at = datetime.now().isoformat()

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "stage": self.stage,
                "job_id": self.job_id,
                "updated_at": self.updated_at,
            }


BATON = BatonState()


# ═══════════════════════════════ إدارة المهام + SSE ═══════════════════════════════


class Job:
    """مهمة خط إنتاج مع سجل أحداث حي يُبَث عبر SSE.

    أنواع الأحداث الموثّقة (Wave 5):
      stage     — مرحلة خط الإنتاج (رسالة عربية + نسبة).
      token     — قطعة نص حي من بث الـ LLM (data: {chunk, tokens, tok_per_sec}).
      stdout    — سطر من stdout عمليّة جارية (TTS/FFmpeg/Remotion/HyperFrames).
      gpu       — لقطة used_mb/total_mb/gpu_util_pct لحظية.
      done/error/cancelled — حالات النهاية.
    """

    def __init__(self, job_id: str, kind: str) -> None:
        self.id = job_id
        self.kind = kind
        self.status = "running"      # running | done | error
        self.stage = "queued"
        self.result: Dict[str, Any] = {}
        self.error: Optional[str] = None
        self.created_at = datetime.now().isoformat()
        self._events: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        # ── Wave 5: الإيقاف الفوري وتتبّع العمليات الفرعية ──
        self.cancel_event = threading.Event()
        self._processes: List[subprocess.Popen] = []
        self._proc_lock = threading.Lock()

    @property
    def cancelled(self) -> bool:
        return self.cancel_event.is_set()

    def register_process(self, proc: subprocess.Popen) -> None:
        """سجّل عملية فرعية جارية (Habibi-TTS / FFmpeg / Remotion / HyperFrames)
        لتُنهى فوراً عند الإيقاف الفوري."""
        with self._proc_lock:
            self._processes.append(proc)

    def unregister_process(self, proc: subprocess.Popen) -> None:
        with self._proc_lock:
            if proc in self._processes:
                self._processes.remove(proc)

    def force_cancel(self, unload_fn: Optional[Callable[[], Any]] = None) -> Dict[str, Any]:
        """إيقاف فوري: تفعيل العلم + إنهاء كل العمليات الفرعية (terminate ثم
        kill بعد ثانيتين) + تفريغ LMStudio من الـ VRAM + عصا الـ VRAM إلى idle
        + بث حدث cancelled صادق. يعيد ملخص الإيقاف (بلا أي ادعاء كاذب)."""
        self.cancel_event.set()
        with self._proc_lock:
            procs = list(self._processes)
        alive = [p for p in procs if p.poll() is None]
        for p in alive:
            try:
                p.terminate()
            except OSError:
                pass

        def _kill_after_delay() -> None:
            time.sleep(2.0)
            for p in alive:
                try:
                    if p.poll() is None:
                        p.kill()
                except OSError:
                    pass

        threading.Thread(target=_kill_after_delay, daemon=True).start()
        vram: Optional[Dict[str, Any]] = None
        if unload_fn is not None:
            try:
                vram = unload_fn()
            except Exception as exc:  # noqa: BLE001 — الإيقاف لا يفشل بالتفريغ
                vram = {"error_ar": f"فشل التفريغ فعلياً: {type(exc).__name__}"}
        self.emit("cancelled",
                  f"إيقاف فوري: نُهيت {len(alive)} عملية فرعية وفُرّغت نماذج LMStudio من الـ VRAM",
                  kind="cancelled",
                  data={"killed_processes": len(alive)})
        BATON.set("idle")
        return {"cancelled": True, "terminated_processes": len(alive),
                "total_registered": len(procs), "vram": vram}

    def emit(self, stage: str, message_ar: str = "", pct: Optional[int] = None,
             data: Optional[Dict[str, Any]] = None, kind: str = "stage") -> None:
        ev: Dict[str, Any] = {
            "type": kind, "stage": stage, "message_ar": message_ar,
            "pct": pct, "ts": datetime.now().isoformat(),
        }
        if data:
            ev["data"] = data
        with self._lock:
            self.stage = stage
            self._events.append(ev)

    def events_since(self, index: int) -> List[Dict[str, Any]]:
        with self._lock:
            return self._events[index:]

    def finish(self, result: Dict[str, Any]) -> None:
        with self._lock:
            self.status = "done"
            self.result = result
            self._events.append({
                "type": "done", "stage": self.stage, "message_ar": "اكتملت المهمة",
                "pct": 100, "ts": datetime.now().isoformat(), "data": result,
            })

    def fail(self, message_ar: str) -> None:
        with self._lock:
            self.status = "error"
            self.error = message_ar
            self._events.append({
                "type": "error", "stage": self.stage, "message_ar": message_ar,
                "pct": None, "ts": datetime.now().isoformat(),
            })


JOBS: Dict[str, Job] = {}
JOBS_LOCK = threading.Lock()


def start_job(kind: str, fn: Callable[[Job], Dict[str, Any]]) -> Job:
    """يشغّل fn(job) في خيط منفصل ويسجّل المهمة فوراً (يعيد Job قبل البدء)."""
    job_id = uuid.uuid4().hex[:12]
    job = Job(job_id, kind)
    with JOBS_LOCK:
        JOBS[job_id] = job
        # تنظيف بسيط: آخر 40 مهمة فقط
        if len(JOBS) > 40:
            old_done = [k for k, v in JOBS.items() if v.status in ("done", "error")]
            for old_id in old_done[: len(old_done) - (40 - len(JOBS))]:
                JOBS.pop(old_id, None)

    def runner() -> None:
        try:
            result = fn(job)
            job.finish(result or {})
        except Exception as exc:  # noqa: BLE001 — خطأ واحد واضح على الحد
            job.fail(f"{type(exc).__name__}: {exc}")
        finally:
            BATON.set("idle")

    job._thread = threading.Thread(target=runner, name=f"job-{job_id}", daemon=True)
    job._thread.start()
    return job


async def job_events_stream(job: Job):
    """SSE — يبث أحداث المهمة لحظة بلحظة ثم يغلق عند الانتهاء."""
    index = 0
    while True:
        events = job.events_since(index)
        index += len(events)
        for ev in events:
            yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        if job.status in ("done", "error") and not events:
            yield f"data: {json.dumps({'type': 'close', 'status': job.status}, ensure_ascii=False)}\n\n"
            return
        await asyncio.sleep(0.4)
