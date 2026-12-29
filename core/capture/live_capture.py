"""live_capture.py — التصوير الحي للشاشة وجولات الـ Walkroom لأي مشروع (Wave 2 المخرج 2.3).
========================================================================================
تعميم `remotion-engine/record_platform_walkthrough.py` ليخدم **أي** `ProjectSource`
له `live_url` — بقواعد ملزمة:

- **Rule 28 (لا تكرار):** تحقق وصفة الجولة (`goto/click/scroll/wait`) والمنفّذ
  العام `run_walkthrough(recipe, driver, out_dir)` مستعاران حصراً من
  `record_platform_walkthrough.py` — والحارس الكانوني لمسارات اللقطات من
  `capture_screens.validate_capture_path` عبر `core/harvester/sources.py`.
- **منع SSRF من التصميم:** كل مسار يبدأ بـ `/` ويُحل حصراً على أصل
  `ProjectSource.live_url` المسجّل — لا مضيف قادم من الوصفة أو الواجهة أبداً.
- **Rule 27 (فشل صريح):** غياب playwright أو تعذر الوصول للتطبيق أو غياب عنصر
  إلزامي ← فشل برسالة عربية واضحة — لا لقطات فارغة ولا مانيفست كاذب.
- **الخروج:** `outputs/<brand>/captures/<source_id>/<timestamp>/` — تُخدَم فوراً
  عبر `/api/outputs/...` وتُستورد بضغطة زر إلى مكتبة الأصول (AssetRail).
- **فيديو الشاشة (اختياري):** `record_video=true` يسجّل عبر Playwright
  (`record_video_dir`) ثم يحوّل webm → `h264 yuv420p` عبر ffmpeg (إن توفر —
  وإلا يبقى webm برسالة صادقة).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"

# المقاسات المحاذية لمقاسات الفيديو الإلزامية (دستور المادة 8) — مختلفة عن
# VIEWPORTS القانونية للتسجيل داخل capture_screens (390×844 / 1440×900):
CAPTURE_VIEWPORTS = {
    "desktop": {"width": 1920, "height": 1080, "scale": 1.0},  # 16:9
    "mobile": {"width": 1080, "height": 1920, "scale": 1.0},   # 9:16
}
GOTO_TIMEOUT_MS = 30_000
SCREENSHOT_TIMEOUT_MS = 15_000
DEFAULT_GOTO_WAIT_MS = 1500


class LiveCaptureError(RuntimeError):
    """فشل صريح برسالة عربية واضحة (Rule 27) — بلا لقطات فارغة."""


def _canonical_guard_modules():
    """استيراد كانوني رشيق من remotion-engine (Rule 28) — استيراد مؤجل عند التشغيل."""
    remotion_dir = str(ROOT / "remotion-engine")
    if remotion_dir not in sys.path:
        sys.path.insert(0, remotion_dir)
    try:
        from record_platform_walkthrough import (  # noqa: PLC0415
            PlaywrightWalkthroughDriver, WalkthroughError, run_walkthrough, validate_recipe,
        )
        return validate_recipe, run_walkthrough, PlaywrightWalkthroughDriver, WalkthroughError
    except ImportError as exc:
        raise LiveCaptureError(
            "تعذر استيراد مُسجّل الجولات الكانوني "
            f"remotion-engine/record_platform_walkthrough.py: {exc}") from exc


def validate_viewport(name: str) -> Dict[str, Any]:
    vp = CAPTURE_VIEWPORTS.get(str(name or "").strip().lower())
    if not vp:
        raise LiveCaptureError(
            f"viewport غير معروف «{name}» — المسموح: {sorted(CAPTURE_VIEWPORTS)}")
    return dict(vp)


def resolve_origin(source: Dict[str, Any]) -> str:
    """أصل المصدر الحصري (scheme://host:port) — أساس حماية SSRF."""
    live = str(source.get("live_url") or "").strip().rstrip("/")
    if not live:
        raise LiveCaptureError(
            f"المصدر «{source.get('id')}» بلا live_url — التصوير الحي يحتاج رابطاً حياً")
    return live


def capture_dir(source: Dict[str, Any], ts: Optional[str] = None) -> Path:
    brand = str(source.get("brand_id") or "general")
    sid = str(source.get("id") or "source")
    stamp = ts or datetime.now().strftime("%Y%m%d_%H%M%S")
    return OUTPUTS_DIR / brand / "captures" / sid / stamp


def public_rel_url(pdir: Path, filename: str) -> str:
    """مسار الـ URL العام للملف الملتقط (يُخدَم عبر mount المخرجات القانوني)."""
    rel = pdir.relative_to(OUTPUTS_DIR)
    return "/api/outputs/" + "/".join(rel.parts) + "/" + filename


def _require_playwright():
    try:
        import playwright.sync_api  # noqa: F401 — تحقق تثبيت فقط
    except ImportError as exc:
        raise LiveCaptureError(
            "حزمة playwright غير مثبتة — التصوير الحي مرفوض بصدق. "
            "التثبيت: pip install playwright && playwright install chromium") from exc


def _find_local_chrome_executable() -> Optional[str]:
    """اكتشاف متصفح Chromium المحلي (الموجود في node_modules/.remotion أو النظام) لتفادي إعادة التحميل."""
    env_exe = os.environ.get("CONTENTSTUDIO_CHROME_PATH")
    if env_exe and Path(env_exe).is_file():
        return env_exe
    remotion_chrome_base = ROOT / "node_modules" / ".remotion" / "chrome-headless-shell"
    if remotion_chrome_base.is_dir():
        for ver_dir in sorted(remotion_chrome_base.iterdir(), reverse=True):
            candidate = ver_dir / "linux64" / "chrome-headless-shell-linux64" / "chrome-headless-shell"
            if candidate.is_file():
                return str(candidate)
    for bin_name in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(bin_name)
        if found:
            return found
    return None


def session_path_for(source_id: str) -> Path:
    """مسار جلسة المتصفح المحلية المستبعدة من Git (`storage_state`) لمصدر مسجّل."""
    safe = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in str(source_id or "")).strip("_")
    return ROOT / "config" / "capture_sessions" / f"{safe}.local.json"


class LiveCaptureDriver:
    """سائق Playwright بعقد سائق `record_platform_walkthrough` حرفياً
    (goto/screenshot/element_center/click/scroll/wait/close/viewport) — لكن بمقاسات
    محاذاة الفيديو (1920×1080 / 1080×1920) ودعم تسجيل فيديو الشاشة اختياري."""

    def __init__(self, base_url: str, viewport_name: str,
                 record_video_dir: Optional[Path] = None, headless: bool = True,
                 source_id: str = ""):
        _require_playwright()
        from playwright.sync_api import sync_playwright  # noqa: PLC0415
        vp = validate_viewport(viewport_name)
        self._base = str(base_url or "").rstrip("/")
        if not self._base:
            raise LiveCaptureError(
                "رابط أساس فارغ — التصوير الحي يحتاج live_url مسجّلاً في المصدر")
        self.viewport = {"width": vp["width"], "height": vp["height"]}
        self._record_video_dir = record_video_dir
        self._pw = sync_playwright().start()
        launch_kwargs: Dict[str, Any] = {"headless": headless}
        local_chrome = _find_local_chrome_executable()
        if local_chrome:
            launch_kwargs["executable_path"] = local_chrome
        self._browser = self._pw.chromium.launch(**launch_kwargs)
        ctx_kwargs: Dict[str, Any] = {
            "viewport": self.viewport,
            "device_scale_factor": vp["scale"],
        }
        if source_id:
            sess = session_path_for(source_id)
            if sess.is_file():
                ctx_kwargs["storage_state"] = str(sess)
        if record_video_dir is not None:
            record_video_dir.mkdir(parents=True, exist_ok=True)
            ctx_kwargs["record_video_dir"] = str(record_video_dir)
            ctx_kwargs["record_video_size"] = {"width": vp["width"], "height": vp["height"]}
        self._context = self._browser.new_context(**ctx_kwargs)
        self._page = self._context.new_page()

    @property
    def page(self):
        """الصفحة الحية — للمسجّل الإطاري (Wave 9C) ومسجل حركة المحاكي."""
        return self._page

    def goto(self, path: str, wait_ms: int = DEFAULT_GOTO_WAIT_MS) -> None:
        try:
            # domcontentloaded بدل networkidle — لأن المواقع الحية (SSE/Polling مثل invist.m2y.net) لا تهدأ أبداً
            self._page.goto(f"{self._base}{path}", wait_until="domcontentloaded",
                            timeout=GOTO_TIMEOUT_MS)
            self._page.wait_for_timeout(max(int(wait_ms), 2500))
            # إغلاق نوافذ الترحيب الأولى تلقائياً إن ظهرت دون التأثير على الصفحة
            for label in ("تخطي", "ابدأ"):
                try:
                    btn = self._page.locator(f'button:has-text("{label}")').first
                    if btn.is_visible(timeout=400):
                        btn.click(timeout=1000)
                        self._page.wait_for_timeout(1200)
                        break
                except Exception:  # noqa: BLE001
                    pass
        except Exception as exc:  # noqa: BLE001
            raise LiveCaptureError(
                f"تعذر فتح «{self._base}{path}» — التطبيق الحي غير متاح؟ ({exc})") from exc

    def screenshot(self, path) -> None:
        try:
            self._page.screenshot(path=str(path), full_page=False,
                                  timeout=SCREENSHOT_TIMEOUT_MS)
        except Exception as exc:  # noqa: BLE001
            raise LiveCaptureError(f"فشل التقاط اللقطة «{Path(path).name}»: {exc}") from exc

    def element_center(self, selector: str):
        loc = self._page.locator(selector).first
        try:
            loc.scroll_into_view_if_needed(timeout=5_000)
            self._page.wait_for_timeout(300)
        except Exception:
            pass
        box = loc.bounding_box(timeout=5_000)
        if not box:
            raise MissingElementError(f"العنصر «{selector}» غير موجود في الصفحة")
        return int(box["x"] + box["width"] / 2), int(box["y"] + box["height"] / 2)

    def click(self, x: int, y: int) -> None:
        self._page.mouse.click(int(x), int(y))

    def scroll(self, delta_y: int, duration_ms: int = 2000) -> None:
        steps = max(2, int(duration_ms / 50))
        for _ in range(steps):
            self._page.mouse.wheel(0, max(1, int(delta_y / steps)))
            self._page.wait_for_timeout(int(duration_ms / steps))

    def wait(self, ms: int) -> None:
        self._page.wait_for_timeout(int(ms))

    def close(self) -> Optional[Path]:
        """إغلاق — يعيد مسار فيديو webm إن كان التسجيل مفعّلاً (بعد الإطلاق النهائي)."""
        video_path: Optional[Path] = None
        try:
            if self._record_video_dir is not None:
                raw = self._page.video.path() if self._page.video else None
            self._context.close()
            if self._record_video_dir is not None and raw:
                video_path = Path(raw)
        except Exception:  # noqa: BLE001 — الإغلاق لا يهدم ما التُقط قبله
            pass
        try:
            self._browser.close()
            self._pw.stop()
        except Exception:
            pass
        return video_path


class MissingElementError(LiveCaptureError):
    """العنصر المطلوب غير موجود في الصفحة (selector خاطئ أو لم يُرسم بعد)."""


def webm_to_mp4(src: Path, dst: Path) -> Optional[Path]:
    """تحويل webm → h264 yuv420p عبر ffmpeg — None بصدق إن غاب ffmpeg."""
    if not shutil.which("ffmpeg"):
        return None
    dst.parent.mkdir(parents=True, exist_ok=True)
    p = subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-c:v", "libx264", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", "-c:a", "aac", str(dst)],
        capture_output=True, text=True, timeout=600)
    if p.returncode == 0 and dst.exists():
        return dst
    return None


# ── الوضع 1: لقطات سريعة لمسارات محددة ─────────────────────────────────────

def run_screenshots(source: Dict[str, Any], routes: List[str], viewport_name: str,
                    pdir: Path, log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """يلتقط كل مسار من `capture_routes` بمقاس desktop/mobile — PNG حقيقية فقط."""
    from core.harvester.sources import resolve_route_url  # noqa: PLC0415

    def _log(m: str) -> None:
        if log:
            log(m)

    if not routes:
        raise LiveCaptureError("لا مسارات للتصوير — أضف capture_routes للمصدر أولاً")
    vp = validate_viewport(viewport_name)
    origin = resolve_origin(source)
    pdir.mkdir(parents=True, exist_ok=True)
    # تحقق SSRF لكل المسارات أولاً — قبل إطلاق أي متصفح (فشل صريح مبكر)
    resolved: List[tuple[str, str]] = []
    for route in routes:
        resolved.append((route, resolve_route_url(source, route)))
    driver = LiveCaptureDriver(origin, viewport_name, source_id=str(source.get("id") or ""))
    files: List[Dict[str, Any]] = []
    try:
        for i, (route, url) in enumerate(resolved):
            _log(f"فتح «{route}» ({vp['width']}×{vp['height']})…")
            safe = "".join(c if c.isalnum() else "_" for c in route) or "root"
            fname = f"shot_{i:02d}_{safe.strip('_')[:40]}.png"
            driver.goto(route if route.startswith("/") else "/", DEFAULT_GOTO_WAIT_MS)
            driver.screenshot(pdir / fname)
            files.append({"route": route, "resolved_url": url, "file": fname,
                          "url": public_rel_url(pdir, fname),
                          "width": vp["width"], "height": vp["height"]})
            _log(f"التُقطت {fname}")
    finally:
        driver.close()
    manifest = {
        "source_id": source.get("id"), "brand_id": source.get("brand_id"),
        "mode": "screenshots", "viewport": vp, "base_origin": origin,
        "captured_at": datetime.now().isoformat(), "files": files,
    }
    (pdir / "screenshots_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"mode": "screenshots", "dir": str(pdir), "files": files, "manifest": manifest}


# ── الوضع 2: جولة Screen-Studio (+ فيديو شاشة اختياري) ─────────────────────

def run_walkthrough_capture(source: Dict[str, Any], steps: List[Dict[str, Any]],
                            viewport_name: str, pdir: Path,
                            record_video: bool = False,
                            log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """جولة حية عبر المنفّذ الكانوني `run_walkthrough` — إطارات PNG عالية الدقة +
    `walkthrough_manifest.json` (إحداثيات النقر للـ Zoom-Follows-the-Click)
    + فيديو شاشة MP4 اختياري."""
    validate_recipe, canonical_run, _driver_cls, _wt_err = _canonical_guard_modules()
    origin = resolve_origin(source)
    vp = validate_viewport(viewport_name)
    pdir.mkdir(parents=True, exist_ok=True)
    recipe = {"recipe_id": f"{source.get('id', 'source')}_{datetime.now().strftime('%H%M%S')}",
              "viewport": viewport_name, "steps": steps}
    validate_recipe(recipe)  # فشل صريح قبل أي تشغيل (Rule 27)

    video_dir = pdir / "recording_tmp" if record_video else None
    driver = LiveCaptureDriver(origin, viewport_name, record_video_dir=video_dir,
                               source_id=str(source.get("id") or ""))
    manifest: Dict[str, Any]
    webm: Optional[Path] = None
    try:
        if log:
            log(f"بدء تسجيل الجولة ({len(steps)} خطوات، "
                f"{'فيديو شاشة مفعّل' if record_video else 'إطارات PNG فقط'})…")
        manifest = canonical_run(recipe, driver, pdir)
    finally:
        webm = driver.close()  # يفعل إطلاق الفيديو إن كان التسجيل مفعّلاً — إغلاق واحد دائماً

    result: Dict[str, Any] = {
        "mode": "walkthrough", "dir": str(pdir), "manifest": manifest,
        "record_video": bool(record_video),
    }
    if record_video:
        if webm and Path(webm).exists():
            mp4 = webm_to_mp4(Path(webm), pdir / "walkthrough.mp4")
            if mp4:
                result["video"] = {"file": mp4.name, "url": public_rel_url(pdir, mp4.name),
                                   "codec": "h264 yuv420p"}
                if log:
                    log(f"الفيديو جاهز: {mp4.name} (h264 yuv420p)")
            else:
                result["video"] = {"file": Path(webm).name, "url": None,
                                   "note_ar": "ffmpeg غير مثبت — بقي التسجيل webm بصدق (حوّله لاحقاً)"}
                if log:
                    log("ffmpeg غير مثبت — الفيديو بقي webm")
            shutil.rmtree(video_dir or (pdir / "recording_tmp"), ignore_errors=True)
        else:
            result["video"] = {"file": None, "url": None,
                               "note_ar": "لم يُنتج Playwright ملف فيديو — أعد المحاولة"}
    if log:
        log(f"اكتملت الجولة: {len(manifest['steps'])} خطوات داخل {pdir.name}")
    return result


def run_capture(source: Dict[str, Any], request: Dict[str, Any],
                log: Optional[Callable[[str], None]] = None) -> Dict[str, Any]:
    """الواجهة الموحدة للموجّه: وضع لقطات أو جولة — يعيد الملفات بروابطها العامة."""
    mode = str(request.get("mode") or "screenshots").strip()
    pdir = capture_dir(source)
    if mode == "screenshots":
        routes = [str(r) for r in (request.get("routes") or source.get("capture_routes") or [])]
        return run_screenshots(source, routes, str(request.get("viewport") or "desktop"),
                               pdir, log=log)
    if mode == "walkthrough":
        steps = request.get("steps")
        if not isinstance(steps, list) or not steps:
            raise LiveCaptureError(
                "جولة بلا خطوات — أضف steps بأسلوب goto/click/scroll/wait (Rule 27)")
        return run_walkthrough_capture(source, steps, str(request.get("viewport") or "desktop"),
                                       pdir, record_video=bool(request.get("record_video")),
                                       log=log)
    raise LiveCaptureError(f"وضع غير معروف «{mode}» — المسموح: screenshots | walkthrough")
