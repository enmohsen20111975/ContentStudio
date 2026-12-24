#!/usr/bin/env python3
"""capture_screens.py — التقاط لقطات حية من صفحات المنصة لمشاهد type=screenshot.
=================================================================================
تعميم نمط prepare_tiktok_ad.py (الاقتراض #6 — html-to-video):
يقرأ ملف المشاهد الموحد، ويجد كل مشهد screenshot يملك مواصفة capture،
ثم يلتقط الصفحة عبر Playwright ويحفظ PNG في remotion-studio/public/screenshots/
ويملأ حقل image في ملف المشاهد نفسه.

قواعد ملزمة:
- Rule 27 (لا بيانات وهمية): أي فشل التقاط = رسالة عربية واضحة + خروج 1 —
  لا صورة بديلة مصطنعة أبداً (الرندر يُوقف قبل أن ينتج فيديو كاذباً).
- منع SSRF من التصميم: ملف المشاهد لا يملك أبدًا مضيفاً أو URL كاملاً —
  مسار فقط يبدأ بـ '/'؛ الأساس يأتي من المشغّل فقط (--base-url أو
  متغير البيئة SCREEN_BASE_URL، الافتراضي http://127.0.0.1:3000).

الاستخدام:
    python3 capture_screens.py --scenes configs/c.scenes.json
    python3 capture_screens.py --scenes configs/c.scenes.json --force
"""
import argparse
import json
import os
import sys
from pathlib import Path

STUDIO = Path(__file__).resolve().parent
SCREENS_DIR = STUDIO / 'public' / 'screenshots'

VIEWPORTS = {
    'mobile': {'width': 390, 'height': 844, 'deviceScaleFactor': 2},
    'desktop': {'width': 1440, 'height': 900, 'deviceScaleFactor': 1.5},
}

# ما يُحجب صراحة في مسار اللقطة — أي محاولة تهريب مضيف تُرفض فوراً.
FORBIDDEN_TOKENS = ('://', '@', '\\', '`', '${', '\n', '\r', '\t', ' ')


def validate_capture_path(raw: str) -> str | None:
    """يرجع رسالة الخطأ العربية إن كان المسار غير آمن، أو None إن كان سليماً."""
    p = str(raw or '')
    if not p:
        return 'مسار اللقطة فارغ — مطلوب مسار يبدأ بـ /'
    if not p.startswith('/'):
        return f'المسار يجب أن يبدأ بـ / (مسار داخلي فقط): {p[:40]}'
    if p.startswith('//'):
        return f'المسار البروتوكول-النسبي ممنوع (تهريب مضيف محتمل): {p[:40]}'
    for tok in FORBIDDEN_TOKENS:
        if tok in p:
            return f'المسار يحتوي رمزاً محظوراً ({tok!r}) — ممنوع تهريب مضيف أو أمر: {p[:40]}'
    if len(p) > 200:
        return 'المسار أطول من الحد المسموح (200 حرف)'
    if '..' in p:
        return 'المسار يحتوي «..» — ممنوع تجاوز المجلدات'
    return None


def load_screenshot_scenes(scenes_file: Path) -> tuple[list[dict], str | None]:
    """يقرأ ملف المشاهد ويرجع (مشاهد screenshot سليمة، رسالة خطأ أو None)."""
    try:
        raw = json.loads(scenes_file.read_text(encoding='utf-8'))
    except Exception as exc:  # noqa: BLE001
        return [], f'تعذر قراءة ملف المشاهد: {exc}'
    scenes = raw.get('scenes') if isinstance(raw, dict) else None
    if not isinstance(scenes, list) or not scenes:
        return [], 'ملف المشاهد لا يحتوي قائمة scenes صالحة'
    picked: list[dict] = []
    for sc in scenes:
        if not isinstance(sc, dict) or sc.get('type') != 'screenshot':
            continue
        cap = sc.get('capture')
        if not isinstance(cap, dict) or not cap.get('path'):
            return [], f'مشهد اللقطة «{sc.get("id")}» بلا مواصفة capture.path — أضفها أو احذف المشهد'
        err = validate_capture_path(str(cap['path']))
        if err:
            return [], f'مشهد اللقطة «{sc.get("id")}»: {err}'
        picked.append(sc)
    return picked, None


def capture_all(scenes: list[dict], base_url: str, force: bool = False) -> tuple[int, list[str]]:
    """يلتقط كل المشاهد المطلوبة. يرجع (عدد الناجح، قائمة معرفات الفاشل).
    ملف المشاهد يُحدَّث في الذاكرة فقط — الكاتب مسؤولية استدعاء write_back()."""
    from playwright.async_api import async_playwright  # استيراد محلي — يفشل برسالة واضحة إن غاب

    SCREENS_DIR.mkdir(parents=True, exist_ok=True)
    ok, failed = 0, []

    async def _run() -> None:
        nonlocal ok
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True)
            for sc in scenes:
                sid = str(sc.get('id') or 'screen')
                cap = sc.get('capture') or {}
                vp = VIEWPORTS[str(cap.get('viewport') or 'mobile')]
                out_path = SCREENS_DIR / f'{sid}.png'
                rel_image = f'screenshots/{sid}.png'
                if out_path.exists() and not force:
                    sc['image'] = rel_image
                    ok += 1
                    print(f'   ⊘ {sid} — اللقطة موجودة مسبقاً (استخدم --force لإعادة الالتقاط)', flush=True)
                    continue
                url = f"{base_url.rstrip('/')}{cap['path']}"
                try:
                    page = await browser.new_page(viewport={'width': vp['width'], 'height': vp['height']},
                                                  device_scale_factor=vp['deviceScaleFactor'])
                    await page.goto(url, wait_until='networkidle', timeout=30_000)
                    await page.wait_for_timeout(700)  # استقرار الرسم قبل الالتقاط
                    selector = str(cap.get('selector') or '').strip()
                    if selector:
                        el = page.locator(selector).first
                        await el.screenshot(path=str(out_path), timeout=10_000)
                    else:
                        await page.screenshot(path=str(out_path), full_page=False)
                    await page.close()
                    sc['image'] = rel_image
                    ok += 1
                    print(f'   ✓ {sid} — التُقطت: {rel_image} ({vp["width"]}×{vp["height"]})', flush=True)
                except Exception as exc:  # noqa: BLE001
                    failed.append(sid)
                    print(f'   ✗ {sid} — فشل الالتقاط من {url}: {exc}', flush=True)
            await browser.close()

    import asyncio
    asyncio.run(_run())
    return ok, failed


def write_back(scenes_file: Path, scenes: list[dict]) -> None:
    """يملأ حقول image في ملف المشاهد الأصلي (تعديل JSON فقط — بنية التحرير CapCut)."""
    raw = json.loads(scenes_file.read_text(encoding='utf-8'))
    by_id = {str(sc.get('id')): sc for sc in scenes if isinstance(sc, dict)}
    for sc in raw.get('scenes', []):
        if isinstance(sc, dict) and str(sc.get('id')) in by_id:
            sc['image'] = by_id[str(sc.get('id'))].get('image')
    scenes_file.write_text(json.dumps(raw, ensure_ascii=False, indent=2), encoding='utf-8')


def main() -> int:
    parser = argparse.ArgumentParser(description='التقاط اللقطات الحية لمشاهد screenshot')
    parser.add_argument('--scenes', required=True, help='ملف المشاهد الموحد (scenes JSON)')
    parser.add_argument('--base-url', default=os.environ.get('SCREEN_BASE_URL', 'http://127.0.0.1:3000'),
                        help='أساس المنصة (المشغّل فقط — لا يُقرأ من ملف المشاهد)')
    parser.add_argument('--force', action='store_true', help='إعادة الالتقاط حتى لو وُجدت اللقطة')
    args = parser.parse_args()

    scenes_file = Path(args.scenes).resolve()
    if not scenes_file.exists():
        print(f'✗ ملف المشاهد غير موجود: {scenes_file}', flush=True)
        return 1

    scenes, err = load_screenshot_scenes(scenes_file)
    if err:
        print(f'✗ {err}', flush=True)
        return 1
    if not scenes:
        print('لا توجد مشاهد لقطة حية في هذا الملف — لا شيء لفعله.', flush=True)
        return 0

    print(f'⚙ التقاط {len(scenes)} لقطة حية من {args.base_url} ...', flush=True)
    ok, failed = capture_all(scenes, args.base_url, force=args.force)
    if failed:
        print(f'✗ فشل التقاط {len(failed)} مشهد: {", ".join(failed)}', flush=True)
        print('  أصلح الصفحات المستهدفة أو احذف هذه المشاهد من ملف المشاهد ثم أعد المحاولة.', flush=True)
        return 1
    write_back(scenes_file, scenes)
    print(f'✓ تم — {ok} لقطة حية جاهزة وملف المشاهد محدث.', flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
