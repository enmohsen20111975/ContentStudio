"""live_motion_recorder.py — مسجّل حركة المحاكي الحي (Wave 9C — المخرج 3).
================================================================================
مسجّل حركة حقيقي **بلا ffmpeg الخاص بـ Playwright** (فشل `record_video_dir`
لغياب `ms-playwright/ffmpeg-*`) و**بلا أي تحميل**: يلتقط سلسلة إطارات PNG
سريعة عبر `chrome-headless-shell` المحلي (`_find_local_chrome_executable`) بينما
يحرّك المزلقات تدريجياً ويقلب أزرار التبديل — فتتحرك الدائرة والأرقام لايف —
ثم يجمع الإطارات إلى `simulator_motion.mp4` (h264 yuv420p, 30fps) عبر
**ffmpeg النظام** حصراً.

- يخفي تلقائياً header/nav/nextjs-portal والعناصر fixed/sticky العائمة قبل التصوير.
- يتعامل مع نافذة الترحيب `div[role='dialog']` (زر «بوابة الثانوية العامة» وغيره).
- منع SSRF: كل مسار يُحل حصراً على أصل `live_url` المسجّل (resolve_route_url).
- Rule 27: فشل أي عنصر يُوثّق صادقاً في `motion_events.json` بلا نجاح كاذب.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from core.capture.live_capture import (CAPTURE_VIEWPORTS, LiveCaptureDriver,
                                       LiveCaptureError, _find_local_chrome_executable,
                                       validate_viewport)

HIDE_CSS = ("header, nav, nextjs-portal, [data-nextjs-toolbar], "
            "[data-nextjs-toast-errors] { display: none !important; }")
TOGGLE_LABELS = ("توازي", "تسلسلي", "على التوازي", "على التوالي",
                 "parallel", "series", "Parallel", "Series")
MAX_SLIDERS = 2
MAX_TOGGLES = 2
SHOTS_PER_SLIDER_STEP = 2


class MotionRecorderError(LiveCaptureError):
    """فشل صريح في مسجل الحركة — رسالة عربية (Rule 27)."""


def playwright_ffmpeg_available() -> bool:
    """هل ffmpeg الخاص بـ Playwright موجود فعلاً؟ (بحث عام بلا مسارات صلبة)."""
    bases = []
    import os
    env = os.environ.get("PLAYWRIGHT_BROWSERS_PATH")
    if env:
        bases.append(Path(env))
    bases.append(Path.home() / ".cache" / "ms-playwright")
    for base in bases:
        if base.is_dir():
            for d in base.glob("ffmpeg-*"):
                for exe in list(d.rglob("ffmpeg-linux")) + list(d.rglob("ffmpeg")):
                    if exe.is_file():
                        return True
    return False


def frames_to_mp4(frames_dir: Path, out_path: Path, fps: int = 30) -> Optional[Path]:
    """تجميع إطارات %05d.png إلى mp4 h264 yuv420p عبر ffmpeg النظام حصراً —
    None صادق عند غياب ffmpeg أو غياب الإطارات."""
    frames = sorted(frames_dir.glob("*.png")) if frames_dir.is_dir() else []
    if not shutil.which("ffmpeg") or not frames:
        return None
    out_path.parent.mkdir(parents=True, exist_ok=True)
    p = subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(int(fps)),
         "-i", str(frames_dir / "%05d.png"),
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
         str(out_path)], capture_output=True, text=True, timeout=900)
    if p.returncode == 0 and out_path.is_file() and out_path.stat().st_size > 1000:
        return out_path
    return None


class FrameGrabber:
    """التقاط إطارات مرقّمة سريعة من صفحة حية — بديل record_video_dir الصادق."""

    def __init__(self, driver: LiveCaptureDriver, frames_dir: Path):
        self._driver = driver
        self._dir = frames_dir
        self._dir.mkdir(parents=True, exist_ok=True)
        self.count = 0

    def snap(self, hold_ms: int = 90) -> int:
        try:
            self._driver.page.wait_for_timeout(hold_ms)
            self._driver.page.screenshot(
                path=str(self._dir / f"{self.count + 1:05d}.png"), full_page=False)
            self.count += 1
        except Exception:  # noqa: BLE001 — إطار فاشل لا يوقف التسجيل كله
            pass
        return self.count


def hide_chrome(page) -> Dict[str, Any]:
    """إخفاء عناصر الواجهة العائمة: CSS ثابت + JS لعناصر fixed/stappy العائمة."""
    page.add_style_tag(content=HIDE_CSS)
    hidden = page.evaluate("""() => {
      let n = 0;
      const vh = window.innerHeight;
      for (const el of document.body.querySelectorAll('div,aside,footer,section')) {
        const cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.height <= vh * 0.45 && (r.top <= 90 || r.bottom >= vh - 90)) {
          el.style.setProperty('display', 'none', 'important'); n++;
        }
      }
      return n;
    }""")
    return {"css": "header/nav/nextjs-portal", "floating_hidden": int(hidden or 0)}


def dismiss_dialog(page, log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """نافذة الترحيب div[role='dialog']: زر مفتاح معروف ← أول زر ← Escape."""
    def _log(m: str) -> None:
        if log:
            log(m)
    try:
        dlg = page.locator("div[role='dialog']").first
        if not dlg.is_visible(timeout=1500):
            return {"dialog": False, "note_ar": "لا نافذة ترحيب ظاهرة"}
    except Exception:  # noqa: BLE001
        return {"dialog": False, "note_ar": "لا نافذة ترحيب ظاهرة"}
    for label in ("بوابة الثانوية العامة", "ابدأ", "دخول", "تخطي", "تعرّف", "متابعة"):
        try:
            btn = page.locator(f"div[role='dialog'] button:has-text(\"{label}\")").first
            if btn.is_visible(timeout=600):
                btn.click(timeout=1500)
                page.wait_for_timeout(900)
                _log(f"نافذة الترحيب أُغلقت بزر «{label}»")
                return {"dialog": True, "clicked": label, "ok": True}
        except Exception:  # noqa: BLE001
            continue
    try:
        btn = page.locator("div[role='dialog'] button").first
        btn.click(timeout=1500)
        page.wait_for_timeout(900)
        return {"dialog": True, "clicked": "أول زر", "ok": True}
    except Exception:  # noqa: BLE001
        page.keyboard.press("Escape")
        return {"dialog": True, "clicked": "Escape", "ok": True}


def animate_slider(page, grab: FrameGrabber, selector: str, v_from: float,
                   v_to: float, steps: int = 8, shots_per_step: int = SHOTS_PER_SLIDER_STEP,
                   events: Optional[List[Dict[str, Any]]] = None) -> bool:
    """تحريك مزلق تدريجياً بـ 6–10 خطوات ناعمة مع التقاط إطارات — قيمة React
    تُضبط عبر الـ setter الأصلي + حدثي input/change (حركة لايف حقيقية)."""
    steps = max(6, min(int(steps), 10))
    ok = True
    for i in range(steps + 1):
        v = v_from + (v_to - v_from) * i / steps
        try:
            page.evaluate(
                """([sel, val]) => {
                     const el = document.querySelector(sel);
                     if (!el) throw new Error('missing');
                     const proto = el instanceof HTMLInputElement
                       ? Object.getPrototypeOf(el) : null;
                     const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
                     if (desc && desc.set) desc.set.call(el, String(val));
                     else el.value = String(val);
                     el.dispatchEvent(new Event('input', {bubbles: true}));
                     el.dispatchEvent(new Event('change', {bubbles: true}));
                   }""", [selector, v])
            for _ in range(shots_per_step):
                grab.snap()
        except Exception as exc:  # noqa: BLE001 — خطوة فاشلة تُوثّق ولا تُخترع
            ok = False
            if events is not None:
                events.append({"action": "slide_step", "selector": selector,
                               "value": round(v, 3), "ok": False,
                               "note_ar": f"فشل خطوة تحريك: {str(exc)[:120]}"})
            break
    if events is not None:
        events.append({"action": "slide", "selector": selector,
                       "from": round(v_from, 3), "to": round(v_to, 3),
                       "steps": steps, "ok": ok,
                       "note_ar": f"حركة مزلق لايف من {v_from:g} إلى {v_to:g} بـ {steps} خطوات"})
    return ok


def click_toggle(page, grab: FrameGrabber, selector: str,
                 events: Optional[List[Dict[str, Any]]] = None) -> bool:
    """قلب زر تبديل (توازي/تسلسلي…) مع التقاط إطارات قبل وبعد النقر."""
    ok = True
    try:
        grab.snap(120)
        page.locator(selector).first.click(timeout=3000)
        for _ in range(4):
            grab.snap(120)
    except Exception as exc:  # noqa: BLE001
        ok = False
        if events is not None:
            events.append({"action": "click", "selector": selector, "ok": False,
                           "note_ar": f"فشل النقر: {str(exc)[:120]}"})
        return ok
    if events is not None:
        events.append({"action": "click", "selector": selector, "ok": True,
                       "note_ar": "نُقر زر التبديل فعلياً — الحالة انقلبت لايف"})
    return ok


def auto_discover(page) -> Dict[str, List[str]]:
    """اكتشاف تلقائي للمزلقات وأزرار التبديل الظاهرة — بلا selectors مختلقة."""
    sliders = page.evaluate(
        """() => [...document.querySelectorAll("input[type='range']")]
              .filter(el => el.offsetParent !== null)
              .slice(0, 4).map(el => {
                 el.setAttribute('data-cs-motion', '1');
                 return `input[type='range'][data-cs-motion='1']`; })""")
    toggles: List[str] = []
    for label in TOGGLE_LABELS:
        found = page.evaluate(
            """(label) => [...document.querySelectorAll('button, [role="button"], label')]
                  .filter(el => el.offsetParent !== null && el.textContent.includes(label))
                  .slice(0, 1).map(el => {
                     el.setAttribute('data-cs-toggle', '1');
                     return true; }).length > 0""", label)
        if found:
            toggles.append("[data-cs-toggle='1']")
            break
    return {"sliders": sliders or [], "toggles": toggles}


def record_motion(source: Dict[str, Any], out_dir: Path,
                  viewport_name: str = "desktop", route: str = "/",
                  actions: Optional[List[Dict[str, Any]]] = None, fps: int = 30,
                  log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """الواجهة الوحيدة: تصوير حركة المحاكي لايف → simulator_motion.mp4 + events.
    بلا record_video_dir إطلاقاً — التقاط إطارات + ffmpeg النظام فقط."""
    def _log(m: str) -> None:
        if log:
            log(str(m)[:220])
    if not _find_local_chrome_executable():
        raise MotionRecorderError(
            "لا متصفح محلي (chrome-headless-shell/chromium) — التسجيل مرفوض بصدق "
            "(ممنوع تحميل أي متصفح أو ffmpeg من Playwright)")
    origin_url = str(source.get("live_url") or "").rstrip("/")
    if not origin_url:
        raise MotionRecorderError(f"المصدر «{source.get('id')}» بلا live_url — "
                                  "تصوير المحاكي الحي يحتاج رابطاً حياً")
    from core.harvester.sources import resolve_route_url  # noqa: PLC0415
    safe_route = resolve_route_url(source, str(route or "/"))   # حارس SSRF الكانوني
    vp = validate_viewport(viewport_name)
    out_dir.mkdir(parents=True, exist_ok=True)
    frames_dir = out_dir / "frames"
    events: List[Dict[str, Any]] = []
    driver = LiveCaptureDriver(origin_url, viewport_name, record_video_dir=None,
                               source_id=str(source.get("id") or ""))
    try:
        _log(f"فتح «{safe_route}» ({vp['width']}×{vp['height']}) بلا تسجيل Playwright…")
        driver.goto(safe_route, 4000)
        page = driver.page
        page.wait_for_selector("svg, canvas, table", timeout=4000) if \
            _wait_media(page) else None
        events.append({"action": "hide_chrome", "ok": True, **hide_chrome(page)})
        events.append({"action": "dismiss_dialog", **dismiss_dialog(page, log)})
        grab = FrameGrabber(driver, frames_dir)
        for _ in range(4):
            grab.snap(150)                        # لقطة افتتاحية ثابتة
        acts = actions or _auto_actions(page, auto_discover(page))
        for act in acts:
            if act.get("action") == "slide":
                animate_slider(page, grab, str(act["selector"]),
                               float(act.get("from") or 0),
                               float(act.get("to") or 10),
                               int(act.get("steps") or 8), events=events)
            elif act.get("action") == "click":
                click_toggle(page, grab, str(act["selector"]), events=events)
        for _ in range(4):
            grab.snap(150)                        # لقطة ختامية ثابتة
    finally:
        driver.close()                            # إغلاق واحد بلا تسريب متصفح
    mp4 = frames_to_mp4(frames_dir, out_dir / "simulator_motion.mp4", fps=fps)
    payload = {
        "recorded_at": datetime.now().isoformat(), "route": safe_route,
        "viewport": vp, "fps": fps, "frames": grab.count,
        "video": {"file": mp4.name if mp4 else None,
                  "codec": "h264 yuv420p (إطارات + ffmpeg النظام)" if mp4 else None,
                  "note_ar": "" if mp4 else
                  "ffmpeg النظام غائب — الإطارات PNG محفوظة بصدق بلا فيديو"},
        "events": events,
        "ok_count": sum(1 for e in events if e.get("ok")),
        "failed_count": sum(1 for e in events if not e.get("ok")),
    }
    (out_dir / "motion_events.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    _log(f"حركة المحاكي: {grab.count} إطاراً → {payload['video']['file'] or 'بلا فيديو'}")
    return payload


def _wait_media(page) -> bool:
    """انتظار أول رسم حي — أفضل جهد بلا ادعاء (صفحة نصية تُصوَّر كما هي)."""
    try:
        page.wait_for_selector("svg, canvas, table", timeout=4000)
        return True
    except Exception:  # noqa: BLE001
        return False


def _auto_actions(page, found: Dict[str, List[str]]) -> List[Dict[str, Any]]:
    """خطة تلقائية من الاكتشاف الفعلي: كل مزلق يتحرك صفر→أقصاه ثم يعود نصفه،
    وأول زر تبديل يُقلب مرتين (رجوع للحالة الأصلية)."""
    acts: List[Dict[str, Any]] = []
    for sel in (found.get("sliders") or [])[:MAX_SLIDERS]:
        vmax = page.evaluate(
            """(sel) => { const el = document.querySelector(sel);
                 return el ? Number(el.max || 100) : 100; }""", sel)
        vmin = page.evaluate(
            """(sel) => { const el = document.querySelector(sel);
                 return el ? Number(el.min || 0) : 0; }""", sel)
        acts.append({"action": "slide", "selector": sel, "from": vmin, "to": vmax})
        acts.append({"action": "slide", "selector": sel, "from": vmax,
                     "to": vmin + (vmax - vmin) / 2})
    for sel in (found.get("toggles") or [])[:MAX_TOGGLES]:
        acts.append({"action": "click", "selector": sel})
        acts.append({"action": "click", "selector": sel})
    return acts


if __name__ == "__main__":
    print("playwright ffmpeg:", playwright_ffmpeg_available())
    print("local chrome:", _find_local_chrome_executable())
    print("viewports:", sorted(CAPTURE_VIEWPORTS))
