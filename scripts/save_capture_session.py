#!/usr/bin/env python3
"""scripts/save_capture_session.py — حفظ جلسة تسجيل دخول محلية للتصوير الحي.
================================================================================
تُشغَّل مرة واحدة فقط لكل مصدر (مثل glm_investment أو m2y_education):
  .venv-gpu/bin/python scripts/save_capture_session.py glm_investment

تفتح نافذة متصفح عادية على live_url؛ تسجّل دخول بحساب الأدمن أو الحساب الذي
تختاره وتغلق نوافذ الترحيب ثم تضغط Enter في الطرفية ← تُحفظ الجلسة محلياً في
config/capture_sessions/<source_id>.local.json (مستبعدة من Git) لتستخدمها
كل لقطات الشاشة الحيّة تلقائياً.
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from core.capture.live_capture import session_path_for  # noqa: E402
from core.harvester import sources  # noqa: E402


def _find_gui_chrome() -> str | None:
    for name in (
        "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
        "brave-browser", "brave-origin", "brave-origin-stable",
        "microsoft-edge", "microsoft-edge-stable",
    ):
        found = shutil.which(name)
        if found:
            return found
    return None


def main() -> int:
    source_id = sys.argv[1] if len(sys.argv) > 1 else "glm_investment"
    matches = [s for s in sources.load_sources() if s.get("id") == source_id]
    if not matches:
        print(f"المصدر غير موجود في config/project_sources.local.json: {source_id}")
        return 1
    src = matches[0]
    url = str(src.get("live_url") or "").strip()
    if not url:
        print(f"المصدر {source_id} ليس له live_url مسجّل.")
        return 1

    out = session_path_for(source_id)
    out.parent.mkdir(parents=True, exist_ok=True)

    from playwright.sync_api import sync_playwright  # noqa: PLC0415

    gui_chrome = _find_gui_chrome()
    launch_kwargs = {"headless": False}
    if gui_chrome:
        launch_kwargs["executable_path"] = gui_chrome

    print(f"فتح {url} في متصفح عادي لتسجيل الدخول ({source_id})...")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**launch_kwargs)
        context = browser.new_context(viewport={"width": 1280, "height": 900})
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded", timeout=30_000)
        input("\n>>> سجّل دخولك الآن في المتصفح وتأكد أن لوحة التحكم مفتوحة، ثم اضغط Enter هنا لحفظ الجلسة... ")
        context.storage_state(path=str(out))
        browser.close()

    print(f"✅ تم حفظ الجلسة محلياً (مستبعدة من Git): {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
