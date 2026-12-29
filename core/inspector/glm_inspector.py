"""glm_inspector.py — محوّل GLMinvestment إلى ScreenBlueprint (Wave 9A — المخرج 1).
================================================================================
**حقائق المعمارية المستخرجة من الكود الفعلي (قراءة فقط):**
- GLMinvestment ليس موقع multi-page عادياً — إنه **SPA واحدة** (`src/app/page.tsx`)
  تعمل بـ **Hash Routing**: كل شاشة = `#/<view>` عبر `renderView()` switch، والقائمة
  الكانونية للـ views في `src/lib/valid-views.ts` (VALID_VIEWS) ونوعها `AppView`
  في `src/types/index.ts`.
- كل النصوص العربية في `messages/ar.json` (~486 مفتاحاً جذر) — المصدر الوحيد للعناوين.
- وحدات UI حقيقية تحت `src/modules/<module>/` (radar, screener, portfolio, …).
- مسار app-route حقيقي إضافي: `/insights` (مجلد `src/app/insights/` موجود فعلاً).

قواعد ملزمة:
- **قراءة فقط إطلاقاً** — فتحات `open(..., "r")` فقط، لا كتابة في المشروع الخارجي.
- **Rule 27:** ما لم يُعثر عليه في ar.json أو الكود لا يُخترع — العنوان يبقى معرّف
  الـ view الحرفي مع `note_ar` صادق.
- **0 VRAM / 0 شبكة** — ملفات محلية فقط.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List

from core.inspector.schema import (
    ARABIC_RE, ScreenBlueprint, detect_visual_features, extract_arabic_literals,
    parse_interactive_controls,
)

VIEWS_FILE = "src/lib/valid-views.ts"
AR_MESSAGES_FILE = "messages/ar.json"
MODULES_DIR = "src/modules"
_TYPES_FILE = "src/types/index.ts"
_MAX_VIEWS = 80
_MAX_TEXTS = 12
_AR_JSON_SLICE = 4 * 1024 * 1024  # ar.json كبير (~619 KB) — يُقرأ كاملاً بحد أقصى آمن


def _read(path: Path) -> str:
    """قراءة نصية آمنة — ملف غائب = سلسلة فارغة (الحكم لاحقاً بصدق، لا تزوير)."""
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def parse_valid_views(views_ts: str) -> List[str]:
    """استخراج قائمة VALID_VIEWS الحرفية من valid-views.ts — نفس القائمة الكانونية."""
    m = re.search(r"VALID_VIEWS[^=]*=\s*\[(.*?)\]\s*as const", views_ts or "", re.S)
    if not m:
        return []
    views: List[str] = []
    for tok in re.findall(r"['\"]([a-z0-9][a-z0-9-]{1,48})['\"]", m.group(1)):
        if tok not in views:
            views.append(tok)
        if len(views) >= _MAX_VIEWS:
            break
    return views


def _flatten_ar_strings(node: Any, out: List[str], limit: int) -> None:
    """تسطيح قسم ar.json إلى نصوص عربية حقيقية (حد أقصى آمن)."""
    if len(out) >= limit:
        return
    if isinstance(node, str):
        t = node.strip()
        if ARABIC_RE.search(t) and t not in out:
            out.append(t[:120])
    elif isinstance(node, dict):
        for v in node.values():
            _flatten_ar_strings(v, out, limit)
    elif isinstance(node, list):
        for v in node:
            _flatten_ar_strings(v, out, limit)


def _title_from_ar_json(ar: Dict[str, Any], view: str) -> str:
    """عنوان الشاشة من ar.json — سلسلة بحث حقيقية بلا تخمين، وتشمل مجموعات
    nav المتداخلة (market-pulse / stock-dna / portfolio / education …) كما هي."""
    section = ar.get(view)
    if isinstance(section, dict):
        for key in ("title", "header", "heading", "name", "label", "tabTitle"):
            v = section.get(key)
            if isinstance(v, str) and ARABIC_RE.search(v):
                return v.strip()[:80]
    nav = ar.get("nav")

    def _nav_search(node: Any) -> str:
        if not isinstance(node, dict):
            return ""
        v = node.get(view)
        if isinstance(v, str) and ARABIC_RE.search(v):
            return v.strip()[:80]
        for sub in node.values():
            if isinstance(sub, dict):
                hit = _nav_search(sub)
                if hit:
                    return hit
        return ""

    if isinstance(nav, dict):
        hit = _nav_search(nav)
        if hit:
            return hit
    return view  # المعرّف الحرفي من الكود — بيانات حقيقية بلا اختراع


def inspect_glm(source: Dict[str, Any]) -> List[ScreenBlueprint]:
    """يقرأ كود GLMinvestment ويخرج ScreenBlueprint لكل شاشة — قراءة فقط."""
    ws = Path(str(source.get("workspace_path") or "")).expanduser()
    source_id = str(source.get("id") or "glm_investment")
    brand_id = str(source.get("brand_id") or "invist_egx")

    views_ts = _read(ws / VIEWS_FILE)
    views = parse_valid_views(views_ts)
    if not views:
        raise ValueError(
            f"تعذر استخراج VALID_VIEWS من {VIEWS_FILE} في «{ws}» — "
            "تأكد أن workspace_path يشير إلى جذر GLMinvestment فعلاً (Rule 27)")

    try:
        ar = json.loads((ws / AR_MESSAGES_FILE).read_text(encoding="utf-8")[:_AR_JSON_SLICE])
        if not isinstance(ar, dict):
            raise ValueError("ar.json ليس كائناً")
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(
            f"تعذر قراءة {AR_MESSAGES_FILE} (مصدر النصوص العربية الوحيد): {exc}") from exc

    page_tsx = _read(ws / "src" / "app" / "page.tsx")
    types_ts = _read(ws / _TYPES_FILE)
    blueprints: List[ScreenBlueprint] = []

    for view in views:
        mod_dir = ws / MODULES_DIR / view
        if not mod_dir.is_dir():
            # مطابقة حتمية بالأجزاء: view «liquidity-radar» → مجلد «radar» الموجود فعلاً
            parts = set(view.split("-"))
            candidates = [d for d in sorted((ws / MODULES_DIR).glob("*"))
                          if d.is_dir() and (d.name in parts or set(d.name.split("-")) <= parts)]
            mod_dir = candidates[0] if candidates else mod_dir
        module_files: List[Path] = []
        if mod_dir.is_dir():
            module_files = [p for p in sorted(mod_dir.rglob("*"))
                            if p.suffix in (".tsx", ".ts") and p.is_file()][:10]
        module_text = "\n".join(_read(p) for p in module_files)
        section_texts: List[str] = []
        _flatten_ar_strings(ar.get(view), section_texts, _MAX_TEXTS)

        controls = parse_interactive_controls(module_text, MODULES_DIR + "/" + mod_dir.name)
        # فلاتر/أزرار الصفحة الرئيسية المرتبطة بالـ view إن غاب module الخاص به
        if not controls and f"case '{view}'" in page_tsx:
            controls = parse_interactive_controls(page_tsx, "src/app/page.tsx", limit=3)

        feats = detect_visual_features(module_text)
        if not feats and section_texts:
            feats = []  # بلا سمات مكتشفة في الكود — لا تخمين
        title = _title_from_ar_json(ar, view)
        note = "" if ARABIC_RE.search(title) else \
            "العنوان = معرّف الـ view الحرفي من valid-views.ts (لا قسم عربي مطابق في ar.json)"
        blueprints.append(ScreenBlueprint(
            source_id=source_id, brand_id=brand_id, screen_id=f"spa:{view}",
            title_ar=title, route_or_hash=f"#{view}", kind="spa_view",
            visible_texts_ar=section_texts, interactive_controls=controls,
            visual_features=feats,
            source_files=[VIEWS_FILE] + [str(p.relative_to(ws)) for p in module_files[:3]],
            note_ar=note))

    # مسارات app-route الحقيقية (landing + insights) — من مجلدات src/app الموجودة فعلاً
    app_dir = ws / "src" / "app"
    for route_dir, route in ((".", "/"), ("insights", "/insights")):
        p = app_dir / route_dir
        if route != "/" and not p.is_dir():
            continue
        page_file = p / "page.tsx"
        texts = extract_arabic_literals(_read(page_file) if page_file.is_file()
                                        else _read(ws / "src" / "app" / "landing" / "page.tsx"), 8)
        blueprints.append(ScreenBlueprint(
            source_id=source_id, brand_id=brand_id,
            screen_id=f"route:{route}", title_ar=(texts[0] if texts else route),
            route_or_hash=route, kind="app_route",
            visible_texts_ar=texts, interactive_controls=[], visual_features=[],
            source_files=[f"src/app/{route_dir}/page.tsx".replace("./", "")],
            note_ar="مسار Next.js حقيقي داخل SPA الرئيسية" if route != "/" else
                    "الصفحة الجذر — بوابة SPA بالـ Hash Routing"))
    return blueprints


if __name__ == "__main__":
    import sys
    ws = sys.argv[1] if len(sys.argv) > 1 else "."
    bps = inspect_glm({"id": "glm_investment", "brand_id": "invist_egx", "workspace_path": ws})
    print(json.dumps({"count": len(bps),
                      "sample": bps[0].to_dict() if bps else None}, ensure_ascii=False)[:600])
