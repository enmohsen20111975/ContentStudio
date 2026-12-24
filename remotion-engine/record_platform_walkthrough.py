#!/usr/bin/env python3
"""record_platform_walkthrough.py — مسجّل الجولات الحية للمنصة (Wave 5A — نمط Screen-Studio).
==============================================================================================
يفتح المنصة المحلية عبر Playwright (بدون لمس أي ملف داخل src/ إطلاقاً)، وينفّذ وصفة جولة
JSON خطوة بخطوة: goto / click / scroll / wait — ويلتقط لقطات PNG عالية الدقة + يسجّل
إحداثيات النقر الفعلية وزاوية الزوم ومدة كل مقطع في walkthrough_manifest.json
(عقد Wave 5A → Wave 5B: Remotion يبني «Zoom Follows the Click» من هذه الإحداثيات).

قواعد ملزمة:
- Rule 28 (لا تكرار): validate_capture_path وVIEWPORTS مستعارة من capture_screens الكانوني.
- منع SSRF من التصميم: الوصفة لا تملك مضيفاً أبداً — مسارات داخلية تبدأ بـ / فقط؛
  الـ host يأتي حصراً من --base-url أو SCREEN_BASE_URL (الافتراضي http://127.0.0.1:3000).
- Rule 27 (صفر بيانات وهمية): فشل تحميل الصفحة أو غياب عنصر required=true ← خروج صريح
  برسالة عربية واضحة — لا لقطة فارغة ولا مانيفست كاذب ولا نقرة مختلقة.
- قابل للحقن: run_walkthrough(recipe, driver, out_dir) يعمل بلا متصفح في الاختبارات.

الاستخدام:
    python3 record_platform_walkthrough.py --recipe walkthroughs/egx_radar_demo.json
    python3 record_platform_walkthrough.py --recipe ... --out-dir public --viewport desktop
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

STUDIO = Path(__file__).resolve().parent

# Rule 28: الدوال الكانونية من capture_screens — لا نسخة ثانية من حارس SSRF
from capture_screens import VIEWPORTS, validate_capture_path  # noqa: E402

ACTIONS = {"goto", "click", "scroll", "wait"}
DEFAULT_GOTO_WAIT_MS = 1500
DEFAULT_DURATION_SEC = {"click": 2.5, "scroll": 2.0, "wait": 1.5}
GOTO_TIMEOUT_MS = 30_000
SCREENSHOT_TIMEOUT_MS = 15_000
FPS = 30


class WalkthroughError(RuntimeError):
    """فشل صريح (Rule 27) — رسالة عربية واضحة، بلا أي بيانات أو لقطات وهمية."""


class MissingElementError(WalkthroughError):
    """العنصر المطلوب غير موجود في الصفحة (selector خاطئ أو لم يُرسم بعد)."""


# عقد السائق (يُحقن للاختبار أو يُبنى حقيقياً عبر PlaywrightWalkthroughDriver):
#   goto(path, wait_ms) / screenshot(path) / element_center(selector) -> (x, y)
#   click(x, y) / scroll(delta_y, duration_ms) / wait(ms) / close()
#   viewport -> {"width": int, "height": int}


def validate_recipe(recipe: Dict[str, Any]) -> str:
    """تحقق صارم من الوصفة قبل أي تشغيل — أي غموض = فشل صريح (لا تخمين)."""
    rid = str(recipe.get("recipe_id") or "").strip()
    if not rid:
        raise WalkthroughError("الوصفة بلا recipe_id — أضف معرّفاً لملف الوصفة")
    steps = recipe.get("steps")
    if not isinstance(steps, list) or not steps:
        raise WalkthroughError(f"الوصفة «{rid}» بلا خطوات steps — لا يوجد ما يُسجَّل (Rule 27)")
    for i, st in enumerate(steps):
        if not isinstance(st, dict):
            raise WalkthroughError(f"الخطوة {i} في «{rid}»: ليست كائن JSON صالحاً")
        action = str(st.get("action") or "").strip()
        if action not in ACTIONS:
            raise WalkthroughError(f"الخطوة {i} في «{rid}»: action غير معروف «{action}» — المسموح: {sorted(ACTIONS)}")
        if action == "click" and not str(st.get("selector") or "").strip():
            raise WalkthroughError(f"الخطوة {i} في «{rid}»: خطوة click بلا selector — ممنوع تخمين العنصر (Rule 27)")
        if action == "goto":
            err = validate_capture_path(str(st.get("path") or ""))
            if err:
                raise WalkthroughError(f"الخطوة {i} في «{rid}» (goto): {err}")
    if str(steps[0].get("action")) != "goto":
        raise WalkthroughError(
            f"الوصفة «{rid}» يجب أن تبدأ بخطوة goto لفتح الصفحة — ممنوع لقطات على صفحة فارغة (Rule 27)")
    return rid


def resolve_viewport(recipe: Dict[str, Any], cli_viewport: Optional[str] = None) -> Dict[str, Any]:
    """viewport الجولة: CLI يتقدم على الوصفة، والافتراضي mobile — من VIEWPORTS الكانوني."""
    name = str(cli_viewport or recipe.get("viewport") or "mobile").strip().lower()
    if name not in VIEWPORTS:
        raise WalkthroughError(f"viewport غير معروف «{name}» — المسموح: {sorted(VIEWPORTS)}")
    vp = VIEWPORTS[name]
    return {"name": name, "width": int(vp["width"]), "height": int(vp["height"]),
            "scale": vp["deviceScaleFactor"]}


def _step_duration_sec(st: Dict[str, Any], action: str) -> float:
    """مدة مقطع الخطوة في الفيديو النهائي — goto يشتقها من wait_ms والباقي صريحة."""
    if action == "goto":
        return round(max(0, int(st.get("wait_ms", DEFAULT_GOTO_WAIT_MS))) / 1000, 2)
    raw = st.get("duration_sec", DEFAULT_DURATION_SEC[action])
    try:
        return round(max(0.1, float(raw)), 2)
    except (TypeError, ValueError):
        raise WalkthroughError(f"duration_sec غير صالح في خطوة {action}: {raw!r}") from None


def run_walkthrough(recipe: Dict[str, Any], driver: Any, out_dir: Path) -> Dict[str, Any]:
    """ينفّذ الوصفة على السائق المحقون ويكتب المانيفست — اختباري 100% بلا متصفح (Rule 61).
    الصور تحت out_dir/walkthroughs/<recipe_id>/ والمانيفست بجانبها بنفس المجلد."""
    rid = validate_recipe(recipe)
    img_dir = Path(out_dir) / "walkthroughs" / rid
    img_dir.mkdir(parents=True, exist_ok=True)
    recorded: List[Dict[str, Any]] = []

    for i, st in enumerate(recipe["steps"]):
        action = st["action"]
        entry: Dict[str, Any] = {
            "index": i, "action": action,
            "image": f"walkthroughs/{rid}/step_{i:02d}.png",
            "cursor": None, "click_ripple": False, "zoom": st.get("zoom"),
            "duration_sec": _step_duration_sec(st, action),
            "caption_ar": str(st.get("caption_ar") or ""),
        }
        if action == "goto":
            try:
                driver.goto(str(st.get("path")), int(st.get("wait_ms", DEFAULT_GOTO_WAIT_MS)))
            except WalkthroughError:
                raise
            except Exception as exc:
                raise WalkthroughError(
                    f"فشل تحميل الصفحة «{st.get('path')}» في الخطوة {i} من «{rid}»: {exc}") from exc
        elif action == "click":
            selector = str(st.get("selector")).strip()
            try:
                x, y = driver.element_center(selector)
            except MissingElementError as exc:
                if st.get("required"):
                    raise WalkthroughError(
                        f"الخطوة {i} في «{rid}»: العنصر الإلزامي «{selector}» غير موجود في الصفحة — "
                        "أصلح الـ selector أو حدّث الوصفة (لا لقطة فارغة ولا بيانات وهمية — Rule 27)") from exc
                # غير إلزامي: تُسجّل بصدق بلا إحداثيات ولا ripple — لا نقرة مختلقة
            else:
                entry["cursor"] = {"x": int(x), "y": int(y)}
                entry["click_ripple"] = True
                driver.screenshot(img_dir / f"step_{i:02d}.png")           # قبل الضغطة (حالة النقر للزوم)
                driver.click(int(x), int(y))
                driver.screenshot(img_dir / f"step_{i:02d}_after.png")     # بعد الضغطة (حالة النتيجة)
        elif action == "scroll":
            driver.scroll(int(st.get("delta_y", 0)), round(_step_duration_sec(st, action) * 1000))
        else:  # wait
            driver.wait(round(_step_duration_sec(st, action) * 1000))
        if not entry["click_ripple"]:
            # كل الأفعال بلا نقرة ناجحة تُلتقط بعد التنفيذ (حالة الصفحة الفعلية)
            driver.screenshot(img_dir / f"step_{i:02d}.png")
        recorded.append(entry)

    vp = dict(driver.viewport) if hasattr(driver, "viewport") else {}
    manifest = {
        "recipe_id": rid,
        "viewport": {"width": vp.get("width"), "height": vp.get("height")},
        "fps": FPS,
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "steps": recorded,
    }
    (img_dir / "walkthrough_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


class PlaywrightWalkthroughDriver:
    """سائق Playwright حقيقي (sync API) — استيراد playwright مؤجل عند التشغيل الفعلي فقط."""

    def __init__(self, base_url: str, viewport_name: str = "mobile", headless: bool = True):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:
            raise WalkthroughError(
                "حزمة playwright غير مثبتة — شغّل: pip install playwright && playwright install chromium") from exc
        vp = resolve_viewport({}, viewport_name)
        self._base = str(base_url or "").rstrip("/")
        if not self._base:
            raise WalkthroughError("base_url فارغ — مرّر --base-url أو اضبط SCREEN_BASE_URL")
        self.viewport = {"width": vp["width"], "height": vp["height"]}
        self._pw = sync_playwright().start()
        self._browser = self._pw.chromium.launch(headless=headless)
        self._page = self._browser.new_page(viewport=self.viewport,
                                            device_scale_factor=vp["scale"])

    def goto(self, path: str, wait_ms: int = DEFAULT_GOTO_WAIT_MS) -> None:
        self._page.goto(f"{self._base}{path}", wait_until="networkidle", timeout=GOTO_TIMEOUT_MS)
        self._page.wait_for_timeout(int(wait_ms))  # استقرار الرسم قبل الالتقاط

    def screenshot(self, path) -> None:
        try:
            self._page.screenshot(path=str(path), full_page=False, timeout=SCREENSHOT_TIMEOUT_MS)
        except Exception as exc:
            raise WalkthroughError(f"فشل التقاط اللقطة «{Path(path).name}»: {exc}") from exc

    def element_center(self, selector: str) -> Tuple[int, int]:
        loc = self._page.locator(selector).first
        try:
            loc.scroll_into_view_if_needed(timeout=5_000)  # العناصر أسفل الشاشة تدخل الإطار أولاً
            self._page.wait_for_timeout(300)  # استقرار الرسم بعد التمرير
        except Exception:
            pass
        box = loc.bounding_box(timeout=5_000)
        if not box:
            raise MissingElementError(f"العنصر «{selector}» غير موجود في الصفحة")
        try:
            tag = str(loc.evaluate("el => el.tagName.toLowerCase()"))
        except Exception:
            tag = ""
        if tag == "select":
            # القوائم الأصلية تفتح popup على مستوى النظام يمنع التقاط اللقطات — ممنوعة في المسجّل
            raise MissingElementError(
                f"العنصر «{selector}» قائمة أصلية (select) — popup النظام يمنع الالتقاط؛ استبدله بعنصر داخل الصفحة")
        return int(box["x"] + box["width"] / 2), int(box["y"] + box["height"] / 2)

    def click(self, x: int, y: int) -> None:
        self._page.mouse.click(int(x), int(y))

    def scroll(self, delta_y: int, duration_ms: int = 2000) -> None:
        steps = max(2, int(duration_ms / 50))  # تمرير ناعم يوازي مدة المقطع
        for _ in range(steps):
            self._page.mouse.wheel(0, max(1, int(delta_y / steps)))
            self._page.wait_for_timeout(int(duration_ms / steps))

    def wait(self, ms: int) -> None:
        self._page.wait_for_timeout(int(ms))

    def close(self) -> None:
        for closer in (getattr(self, "_browser", None) and self._browser.close,
                       getattr(self, "_pw", None) and self._pw.stop):
            try:
                if closer:
                    closer()
            except Exception:
                pass


def main() -> int:
    parser = argparse.ArgumentParser(
        description="مسجّل الجولات الحية للمنصة (Wave 5A — نمط Screen-Studio عبر Playwright)")
    parser.add_argument("--recipe", required=True, help="ملف وصفة الجولة JSON")
    parser.add_argument("--out-dir", default=str(STUDIO / "public"),
                        help="مجلد الإخراج (الافتراضي remotion-studio/public)")
    parser.add_argument("--base-url", default=os.environ.get("SCREEN_BASE_URL", "http://127.0.0.1:3000"),
                        help="أساس المنصة (المشغّل فقط — لا يُقرأ من ملف الوصفة)")
    parser.add_argument("--viewport", choices=sorted(VIEWPORTS), default=None,
                        help="يتقدم على viewport الوصفة (الافتراضي mobile 390×844 @2x)")
    args = parser.parse_args()

    recipe_path = Path(args.recipe)
    if not recipe_path.exists():
        print(f"✗ ملف الوصفة غير موجود: {args.recipe}", flush=True)
        return 1
    driver = None
    try:
        recipe = json.loads(recipe_path.read_text(encoding="utf-8"))
        rid = validate_recipe(recipe)
        vp = resolve_viewport(recipe, args.viewport)
        driver = PlaywrightWalkthroughDriver(args.base_url, vp["name"])
    except (WalkthroughError, json.JSONDecodeError, OSError, ValueError) as exc:
        print(f"✗ {exc}", flush=True)
        return 1

    print(f"⚙ تسجيل الجولة «{rid}» من {args.base_url} "
          f"({vp['name']} {vp['width']}×{vp['height']} @{vp['scale']}x) ...", flush=True)
    try:
        manifest = run_walkthrough(recipe, driver, Path(args.out_dir))
    except WalkthroughError as exc:
        print(f"✗ فشل التسجيل: {exc}", flush=True)
        return 1
    finally:
        driver.close()

    total_sec = sum(s["duration_sec"] for s in manifest["steps"])
    clicks = sum(1 for s in manifest["steps"] if s["click_ripple"])
    manifest_path = Path(args.out_dir) / "walkthroughs" / rid / "walkthrough_manifest.json"
    print(f"✓ تم — {len(manifest['steps'])} خطوات ({total_sec:.1f} ثانية، {clicks} نقرة بمسار الماوس) "
          f"— المانيفست: {manifest_path}", flush=True)
    print("  جاهز للرندر في Wave 5B: Remotion يبني Zoom-Follows-the-Click من إحداثيات cursor.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
