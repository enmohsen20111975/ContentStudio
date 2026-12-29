"""walkthrough_recorder.py — مسجّل الشاشة التفاعلي مع `events.json` (Wave 9A — 3).
================================================================================
ينفّذ `ShotList.json` فعلياً على `live_url` عبر Playwright مع تسجيل فيديو حقيقي
و`events.json` لكل خطوة ({shot_id, t_ms, action, selector, ok, bbox, note_ar}).

- **Rule 28 (لا تكرار):** كل البنية المستقرة مستعارة حصراً من
  `core/capture/live_capture.py` — الاكتشاف المحلي للمتصفح
  (`_find_local_chrome_executable`) وحماية جلسة `storage_state` وحارس SSRF
  (`resolve_origin`) والـ viewport والتحويل webm→mp4 (`webm_to_mp4`) — نسخة
  واحدة فقط. هذا الملف يضيف حصراً: `element_bbox/hover/fill` + التوقيت الحي.
- **Wave 9C — بلا ffmpeg من Playwright:** غياب `ms-playwright/ffmpeg-*`
  لا يقتل التسجيل بعد اليوم — يتحول تلقائياً إلى التقاط إطارات PNG سريعة عبر
  `FrameGrabber` (من live_motion_recorder — نسخة واحدة) وتجميعها بـ ffmpeg
  النظام حصراً (h264 yuv420p) — ممنوع تحميل ffmpeg من Playwright إطلاقاً.
- **منع SSRF من التصميم:** الأصل حصراً من `ProjectSource.live_url` المسجّل —
  كل مسار goto يُحل على هذا الأصل، لا مضيف من الـ ShotList إطلاقاً.
- **Rule 27 (فشل صريح):** عنصر غائب في DOM الحي ← `ok: false` مع سبب عربي واضح
  داخل events.json — لا نجاح كاذب ولا نقرة مختلقة ولا فيديو فارغ يدّعي سلامة.
- **الخروج:** `outputs/<brand>/walkthroughs/<source_id>/<timestamp>/` — فيديو
  `walkthrough.mp4` (h264 yuv420p إن توفر ffmpeg وإلا webm بصراحة) + `events.json`
  + نسخة `shotlist.json` المُنفَّذة فعلاً.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from core.capture.live_capture import (
    LiveCaptureDriver, LiveCaptureError, MissingElementError,
    capture_dir, public_rel_url, resolve_origin, validate_viewport, webm_to_mp4,
)
from core.capture.live_motion_recorder import (FrameGrabber,
                                               frames_to_mp4,
                                               playwright_ffmpeg_available)
from core.director.shotlist_planner import validate_shotlist
from core.harvester.sources import resolve_route_url

MAX_SHOTS_RECORDED = 8
MEDIA_WAIT_MS = 4000  # انتظار ذكي لأول svg/canvas/table بعد كل goto (أفضل جهد بلا ادعاء)


class WalkthroughDriver(LiveCaptureDriver):
    """سائق الجولة — يوسّع LiveCaptureDriver بإحداثيات العناصر والتحويم والتعبئة.
    لا يكرر أي منطق إطلاق/جلسة/تسجيل من الأصل (Rule 28)."""

    def element_bbox(self, selector: str) -> Dict[str, int]:
        loc = self._page.locator(selector).first
        try:
            loc.scroll_into_view_if_needed(timeout=5_000)
            self._page.wait_for_timeout(300)
        except Exception:  # noqa: BLE001 — العنصر خارج الشاشة يحاول التمرير بلا فشل قاتل
            pass
        box = loc.bounding_box(timeout=5_000)
        if not box:
            raise MissingElementError(f"العنصر «{selector}» غير موجود في الصفحة الحية")
        return {"x": int(box["x"]), "y": int(box["y"]),
                "w": int(box["width"]), "h": int(box["height"])}

    def hover(self, selector: str) -> None:
        self._page.locator(selector).first.hover(timeout=5_000)

    def fill(self, selector: str, text: str) -> None:
        self._page.locator(selector).first.fill(str(text), timeout=5_000)

    def wait_for_media(self) -> None:
        """انتظار أول رسم حي (svg/canvas/table) — أفضل جهد: غيابه ليس فشلاً."""
        try:
            self._page.wait_for_selector("svg, canvas, table", timeout=MEDIA_WAIT_MS)
        except Exception:  # noqa: BLE001 — صفحة نصية صرفة تُسجَّل بصدق كما هي
            pass

    def click_selector(self, selector: str) -> Dict[str, int]:
        """نقر على مركز العنصر — يعيد bbox الحقيقي المستخدم في الحدث."""
        bbox = self.element_bbox(selector)
        self._page.mouse.click(bbox["x"] + bbox["w"] // 2, bbox["y"] + bbox["h"] // 2)
        return bbox


def record_dir(source: Dict[str, Any], ts: Optional[str] = None) -> Path:
    """مجلد الخرج الكانوني للمخرج 3 — منفصل عن لقطات captures القديمة."""
    base = capture_dir(source, ts).parent.parent.parent / "walkthroughs" / \
        str(source.get("id") or "source") / (ts or datetime.now().strftime("%Y%m%d_%H%M%S"))
    return base


def _execute_action(action: Dict[str, Any], driver: WalkthroughDriver,
                    origin: str, source: Dict[str, Any]) -> Dict[str, Any]:
    """ينفّذ فعلاً واحداً ويعيد نتيجة الحدث — الفشل صادق ok:false بلا استثناءات صامتة."""
    act = str(action.get("action") or "")
    ev: Dict[str, Any] = {"action": act, "selector": str(action.get("selector") or ""),
                          "ok": False, "bbox": None, "note_ar": ""}
    try:
        if act == "goto":
            path = str(action.get("path") or "/")
            resolve_route_url(source, path)  # حارس SSRF الكانوني — مسار غير آمن يرفض صراحة
            driver.goto(path, int(action.get("wait_ms") or 3000))
            driver.wait_for_media()
            ev.update(ok=True, note_ar=f"فُتحت الشاشة «{path}» فعلياً")
        elif act == "click":
            bbox = driver.click_selector(str(action.get("selector") or ""))
            driver.wait(600)
            ev.update(ok=True, bbox=bbox, note_ar="نُقر العنصر فعلياً داخل الصفحة")
        elif act == "hover":
            bbox = driver.element_bbox(str(action.get("selector") or ""))
            driver.hover(str(action.get("selector") or ""))
            ev.update(ok=True, bbox=bbox, note_ar="تحويم فعلي على العنصر")
        elif act == "fill":
            bbox = driver.element_bbox(str(action.get("selector") or ""))
            driver.fill(str(action.get("selector") or ""), str(action.get("value") or ""))
            ev.update(ok=True, bbox=bbox, note_ar="عُبّئ الحقل فعلياً")
        elif act == "scroll":
            driver.scroll(int(action.get("delta_y") or 480),
                          int(float(action.get("duration_sec") or 2.5) * 1000))
            ev.update(ok=True, note_ar=f"تمرير فعلي بمقدار {action.get('delta_y')} بكسل")
        elif act == "wait":
            driver.wait(int(float(action.get("duration_sec") or 1.5) * 1000))
            ev.update(ok=True, note_ar="انتظار ثابت للرسم")
        else:
            ev.update(note_ar=f"فعل غير معروف «{act}» — أُسقِط بصدق")
    except MissingElementError as exc:
        ev.update(note_ar=f"العنصر غير متاح في DOM الحي: {exc}")
    except (LiveCaptureError, ValueError) as exc:
        ev.update(note_ar=str(exc))
    except Exception as exc:  # noqa: BLE001 — أي فشل آخر موثّق بصدق لا يوقف الجولة
        ev.update(note_ar=f"فشل التنفيذ ({type(exc).__name__}): {str(exc)[:140]}")
    return ev


def execute_shotlist(source: Dict[str, Any], shotlist: Dict[str, Any],
                     viewport_name: str, out_dir: Path,
                     log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """الواجهة الوحيدة للمخرج 3 — تسجيل حقيقي + events.json + فيديو محوَّل بصدق."""
    def _log(m: str) -> None:
        if log:
            log(str(m)[:220])

    origin = resolve_origin(source)
    vp = validate_viewport(viewport_name)
    shots = [s for s in (shotlist.get("shots") or [])][:MAX_SHOTS_RECORDED]
    if not shots:
        raise LiveCaptureError("ShotList بلا لقطات — لا يوجد ما يُسجَّل (Rule 27)")
    # تحقق نهائي من الـ selectors على الـ Blueprint المرجعي إن كان مرفقاً
    if shotlist.get("blueprint"):
        filtered = validate_shotlist(shotlist, shotlist["blueprint"])
        shots = filtered["shots"] or shots

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "shotlist.json").write_text(
        json.dumps(shotlist, ensure_ascii=False, indent=2), encoding="utf-8")
    # Wave 9C — ffmpeg الخاص بـ Playwright مفقود؟ → تسجيل إطاري بلا record_video_dir
    pw_video = playwright_ffmpeg_available()
    video_tmp = out_dir / "recording_tmp" if pw_video else None
    frames_dir = out_dir / "frames"
    driver = WalkthroughDriver(origin, viewport_name, record_video_dir=video_tmp,
                               source_id=str(source.get("id") or ""))
    grab = None if pw_video else FrameGrabber(driver, frames_dir)
    if grab:
        _log("ffmpeg الخاص بـ Playwright غائب — التسجيل إطاري (PNG سريعة + ffmpeg النظام)")
    events: List[Dict[str, Any]] = []
    t0 = time.monotonic()
    try:
        _log(f"بدء التسجيل الحي من «{origin}» ({len(shots)} لقطات، {vp['width']}×{vp['height']})…")
        for shot in shots:
            shot_started = False
            start_ms = int((time.monotonic() - t0) * 1000)
            for action in shot.get("actions") or []:
                ev = _execute_action(action, driver, origin, source)
                ev.update(shot_id=str(shot.get("id") or ""),
                          t_ms=int((time.monotonic() - t0) * 1000))
                if not shot_started:
                    ev["shot_t_start_ms"] = start_ms
                    shot_started = True
                events.append(ev)
                if grab:
                    grab.snap(120)   # إطار بعد كل فعل — حركة حقيقية موثّقة زمنياً
                _log(f"{shot.get('id')} ← {ev['action']} "
                     f"({'✓' if ev['ok'] else '✗ ' + ev['note_ar'][:80]})")
            events.append({"shot_id": str(shot.get("id") or ""), "action": "shot_end",
                           "selector": "", "ok": True, "bbox": None,
                           "t_ms": int((time.monotonic() - t0) * 1000),
                           "note_ar": "نهاية اللقطة — تقسيم المقاطع يعتمد على هذا الحدث"})
    finally:
        webm = driver.close()  # إطلاق الفيديو دائماً — إغلاق واحد بلا تسريب متصفح
    shutil.rmtree(video_tmp, ignore_errors=True) if video_tmp else None

    video_info: Dict[str, Any] = {"file": None, "url": None, "codec": None}
    if pw_video and webm and Path(webm).exists():
        mp4 = webm_to_mp4(Path(webm), out_dir / "walkthrough.mp4")
        if mp4:
            video_info = {"file": mp4.name, "url": public_rel_url(out_dir, mp4.name),
                          "codec": "h264 yuv420p"}
        else:
            webm_name = "walkthrough.webm"
            shutil.move(str(webm), out_dir / webm_name)
            video_info = {"file": webm_name, "url": public_rel_url(out_dir, webm_name),
                          "codec": "webm (ffmpeg غير متاح — تحويل صادق مؤجل)"}
    elif grab is not None:
        mp4 = frames_to_mp4(frames_dir, out_dir / "walkthrough.mp4", fps=15)
        if mp4:
            video_info = {"file": mp4.name, "url": public_rel_url(out_dir, mp4.name),
                          "codec": "h264 yuv420p (تسجيل إطاري — بلا ffmpeg من Playwright)"}
        else:
            video_info = {"file": None, "url": None, "codec": None,
                          "note_ar": f"{grab.count} إطار PNG محفوظة في frames/ — "
                                     "ffmpeg النظام غائب فلا فيديو (بصدق)"}
    else:
        video_info["note_ar"] = "لم يُنتج Playwright ملف فيديو — الأحداث محفوظة بصدق بلا فيديو"

    ok_events = [e for e in events if e.get("action") != "shot_end"]
    payload = {
        "source_id": source.get("id"), "brand_id": source.get("brand_id"),
        "shotlist_id": shotlist.get("shotlist_id"), "screen_id": shotlist.get("screen_id"),
        "recorded_at": datetime.now().isoformat(), "viewport": vp,
        "base_origin": origin,
        "timing_note_ar": "t_ms مقاسة من بداية سياق التسجيل — تقريب صادق لمزامنة الفيديو",
        "video": video_info,
        "events_count": len(ok_events),
        "ok_count": sum(1 for e in ok_events if e["ok"]),
        "failed_count": sum(1 for e in ok_events if not e["ok"]),
        "events": events,
    }
    (out_dir / "events.json").write_text(
        json.dumps(payload | ({"frames": grab.count} if grab is not None else {}),
                   ensure_ascii=False, indent=2), encoding="utf-8")
    _log(f"اكتمل التسجيل: {payload['ok_count']} نجاح / {payload['failed_count']} فشل صادق — "
         f"{video_info.get('file') or 'بلا فيديو'}")
    return payload


def cut_shot_clips(video_path: Path, events: List[Dict[str, Any]],
                   clips_dir: Path) -> Dict[str, str]:
    """تقطيع مقطع لكل لقطة من الفيديو الكامل — ffmpeg فقط عند توفره (بصدق)."""
    if not shutil.which("ffmpeg") or not video_path.is_file():
        return {}
    clips_dir.mkdir(parents=True, exist_ok=True)
    shots: List[Dict[str, Any]] = []
    for ev in events:
        sid = str(ev.get("shot_id") or "")
        if not sid or sid in {s["id"] for s in shots}:
            continue
        shots.append({"id": sid,
                      "start": (ev.get("shot_t_start_ms") or ev.get("t_ms") or 0) / 1000.0,
                      "end": ev.get("t_ms", 0) / 1000.0})
    clips: Dict[str, str] = {}
    for i, s in enumerate(shots):
        end = shots[i + 1]["start"] if i + 1 < len(shots) else s["end"] + 1.0
        dur = max(0.8, round(end - s["start"], 2))
        out = clips_dir / f"{i + 1:02d}_{s['id']}.mp4"
        p = subprocess.run(
            ["ffmpeg", "-y", "-ss", f"{s['start']:.2f}", "-i", str(video_path),
             "-t", f"{dur:.2f}", "-c", "copy", "-avoid_negative_ts", "make_zero", str(out)],
            capture_output=True, text=True, timeout=300)
        if p.returncode == 0 and out.exists() and out.stat().st_size > 0:
            clips[s["id"]] = str(out)
    return clips
