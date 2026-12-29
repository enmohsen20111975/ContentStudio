"""m2y_edu_inspector.py — محوّل M2Y-Education-Platform إلى ScreenBlueprint (Wave 9A.1).
================================================================================
**حقائق المعمارية المستخرجة من الكود الفعلي (قراءة فقط):**
- Next.js App Router: كل شاشة = `src/app/**/page.tsx` (75 صفحة فعلياً) — مع تنظيف
  Route Groups مثل `(auth)` من المسار: `/(auth)/login` ← `/login` (فحص e87ebcc الحي).
- الشاشات التفاعلية في `src/domains/engineering/simulators/<folder>/` والمجلدات
  غير القابلة للعرض (`shared`, `catalogs`, `challenges`, `core`) يرفضها فلتر
  `is_screen` — شاشات الحاسبات تُكتشف **لكل ملف تعريف** بـ slug الحقيقي وتربط
  بمسار `/engineering/<slug>` عبر `src/app/engineering/[slug]/page.tsx`.
- سلسلة أولوية العنوان (فحص e87ebcc أثبت أن أول نص عربي رسالة خطأ غالباً):
  `metadata.title` النظيف ← `titleAr`/`nameAr`/`heading` ← `<h1>` حرفي ←
  اسم المسار من خريطة nav الحقيقية في `src/lib/i18n-copy-ar.ts` ← المسار نفسه.
- فخاخ الامتحان من `content/school/**` و`content/certifications/**/exam-bank.json`
  عبر `core/inspector/exam_tips.py` (≤ 5 لكل شاشة).

قواعد ملزمة: قراءة فقط (دستور المادة 2) — Rule 27 بلا اختراع — 0 VRAM / 0 شبكة.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

from core.inspector.exam_tips import attach_exam_points
from core.inspector.schema import (
    ARABIC_RE, InteractiveControl, ScreenBlueprint, detect_visual_features,
    extract_arabic_literals, is_clean_title_ar, parse_interactive_controls,
    strip_title_suffix,
)

APP_DIR = "src/app"
SIMULATORS_DIR = "src/domains/engineering/simulators"
CALCULATORS_DIR = "src/domains/engineering/calculators"
SIMS_REGISTRY = "src/domains/school/simulations/simulations.ts"
I18N_COPY_FILE = "src/lib/i18n-copy-ar.ts"
_MAX_ROUTES = 90
_MAX_MODULES = 40
_MAX_TEXTS = 10
_MAX_SIBLINGS = 6
# فلتر is_screen: مجلدات بنية تحتية/كتالوجات لا تعرض شاشة بذاتها (فحص الحي)
_NON_SCREEN_FOLDERS = {"shared", "catalogs", "challenges", "core", "common",
                       "lib", "utils", "helpers"}

_SIM_BLOCK_RE = re.compile(r'id:\s*["\'](sim-[a-z0-9-]+)["\']')
_TITLE_AR_RE = re.compile(r'titleAr:\s*["\']([^"\']{3,80})["\']')
_DESC_AR_RE = re.compile(r'descriptionAr:\s*["\']([^"\']{10,300})["\']')
_PARAM_LABEL_RE = re.compile(r'labelAr:\s*["\']([^"\']{2,60})["\']')
# metadata.title حرفي أو قالب backtick — القالب بالـ ${} يُرفض لاحقاً بـ is_clean_title_ar
_METADATA_TITLE_RE = re.compile(
    r'title:\s*(?:["\']([^"\']{3,120})["\']|`([^`]{3,120})`)')
_TITLE_FIELD_RE = re.compile(
    r'(?:titleAr|nameAr|heading):\s*["\']([^"\']{3,90})["\']')
_H1_RE = re.compile(r"<h1[^>]*>\s*([^<{]{3,90})\s*</h1>")
_NAV_PAIR_RE = re.compile(r"""(\w+):\s*["']([^"']{2,60})["']""")
_NAV_BLOCK_RE = re.compile(r"nav:\s*\{([^{}]+)\}")
_CALC_SLUG_RE = re.compile(r'slug:\s*["\']([a-z0-9][a-z0-9-]{1,60})["\']')
_CALC_NAME_RE = re.compile(r'nameAr:\s*["\']([^"\']{3,90})["\']')
_OUTPUT_SPLIT = "outputFields"


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _clean_route(rel: str) -> str:
    """المسار الحقيقي القابل للعرض — حذف Route Groups `(auth)` والـ `@parallel`."""
    segs = [s for s in rel.split("/") if s and not s.startswith("@")
            and not (s.startswith("(") and s.endswith(")"))]
    return "/" + "/".join(segs) if segs else "/"


def _is_screen_folder(name: str) -> bool:
    """فلتر is_screen: مجلد module يعرض شاشة حقيقية وليس بنية تحتية/كتالوج."""
    return name not in _NON_SCREEN_FOLDERS


def _sibling_text(page_path: Path, ws: Path) -> str:
    """نص المكونات الفرعية المباشرة (نفس مجلد page.tsx فقط، بلا تكرار)."""
    parts = [page_path.name]
    siblings = sorted(p for p in page_path.parent.iterdir()
                      if p.is_file() and p.suffix in (".ts", ".tsx")
                      and p.name != page_path.name)[:_MAX_SIBLINGS]
    parts.extend(_read(p) for p in siblings)
    return "\n".join(parts)


def _nav_labels(ws: Path) -> Dict[str, str]:
    """خريطة أسماء المسارات العربية الحقيقية من i18n-copy-ar.ts (nav الحقيقي)."""
    m = _NAV_BLOCK_RE.search(_read(ws / I18N_COPY_FILE))
    if not m:
        return {}
    return {k: v for k, v in _NAV_PAIR_RE.findall(m.group(1))
            if ARABIC_RE.search(v)}


def _title_from_route_name(route: str, nav: Dict[str, str]) -> str:
    """اسم مسار مفهوم: مقاطع معروفة من nav الحقيقي + المقاطع الحرفية المفهومة.
    المقاطع الديناميكية `[slug]` تُسقط (لست عنواناً مفهوماً بصدق)."""
    if route == "/":
        return nav.get("home", "/")
    parts: List[str] = []
    for seg in route.strip("/").split("/"):
        if "[" in seg:
            continue
        label = nav.get(seg) or nav.get(seg.replace("-", ""))
        parts.append(label if label else seg)
    name = " — ".join(p for p in parts if p)
    return name if ARABIC_RE.search(name) else route


def _screen_title(page_text: str, sib_text: str, route: str,
                  nav: Dict[str, str]) -> str:
    """سلسلة الأولوية الكاملة: metadata ← titleAr/nameAr/heading ← h1 ← nav ← route."""
    for m in _METADATA_TITLE_RE.finditer(page_text):
        t = strip_title_suffix(m.group(1) or m.group(2) or "")
        if is_clean_title_ar(t):
            return t[:90]
    for text in (sib_text, page_text):
        if not text:
            continue
        for m in _TITLE_FIELD_RE.finditer(text):
            t = m.group(1).strip()
            if is_clean_title_ar(t):
                return t[:90]
        for m in _H1_RE.finditer(text):
            t = m.group(1).strip()
            if is_clean_title_ar(t):
                return t[:90]
    return _title_from_route_name(route, nav)


def _route_for_page(p: Path, ws: Path) -> str:
    """المسار من بنية مجلد page.tsx بعد التنظيف — الأقسام الديناميكية كما هي."""
    return _clean_route(p.parent.relative_to(ws / APP_DIR).as_posix())


def _mounted_simulator_route(ws: Path, folder: str) -> str:
    """مسار التركيب الحقيقي للمحاكي — مطابقة مجلد صفحة موجود فعلاً (بلا تخمين).
    المرشح `training` مثبت من الكود: training-lab-view يستورد hydraulic-training."""
    sim_pages = ws / APP_DIR / "engineering" / "simulators"
    if not sim_pages.is_dir():
        return ""
    for candidate in (folder, f"{folder}-lab", "training"):
        p = sim_pages / candidate / "page.tsx"
        if p.is_file():
            return _route_for_page(p, ws)
    return ""


def _mount_folder_text(ws: Path, route: str) -> str:
    """نص صفحة التركيب + مكوناتها المباشرة (نفس مجلدها) — هي الشاشة فعلاً."""
    if not route:
        return ""
    mount = ws / APP_DIR.lstrip("/") / route.strip("/") / "page.tsx"
    if not mount.is_file():
        return ""
    parts = [_read(mount)]
    parts.extend(_read(p) for p in sorted(p for p in mount.parent.iterdir()
                                          if p.is_file() and p.suffix == ".tsx"
                                          and p.name != mount.name)[:4])
    return "\n".join(parts)


def _module_title(mod_text: str, folder: str, ws: Path, route: str) -> str:
    """عنوان المحاكي: metadata صفحة التركيب ← titleAr/nameAr في ملفاته ← حرفي نظيف."""
    for m in _METADATA_TITLE_RE.finditer(_mount_folder_text(ws, route) or ""):
        t = strip_title_suffix(m.group(1) or m.group(2) or "")
        if is_clean_title_ar(t):
            return t[:90]
    for m in _TITLE_FIELD_RE.finditer(mod_text):
        t = m.group(1).strip()
        if is_clean_title_ar(t):
            return t[:90]
    for t in extract_arabic_literals(mod_text, 8):
        if len(t) >= 6 and is_clean_title_ar(t):
            return t[:90]
    return folder


def _module_blueprint(source: Dict[str, Any], ws: Path, mod_path: Path, kind: str,
                      route: str) -> ScreenBlueprint:
    """Blueprint لمحاكٍ من مجلد module حقيقي + مكونات صفحة التركيب المباشرة
    (نفس مجلد page.tsx) — نصوص وعناصر حصراً من الكود الفعلي (Wave 9A.1)."""
    files = [p for p in sorted(mod_path.rglob("*")) if p.suffix in (".ts", ".tsx")][:8]
    text = "\n".join(_read(p) for p in files)
    mount_text = _mount_folder_text(ws, route)
    if mount_text:
        text = text + "\n" + mount_text
        files = files + [p for p in sorted((ws / APP_DIR.lstrip("/") / route.strip("/")).iterdir())
                         if p.suffix == ".tsx"][:2]
    texts = extract_arabic_literals(text, _MAX_TEXTS)
    rel_files: List[str] = []
    seen: set = set()
    for p in files:
        rel = p.relative_to(ws).as_posix()
        if rel not in seen:
            seen.add(rel)
            rel_files.append(rel)
    return ScreenBlueprint(
        source_id=str(source.get("id") or "m2y_education"),
        brand_id=str(source.get("brand_id") or "education"),
        screen_id=f"{kind}:{mod_path.name}",
        title_ar=_module_title(text, mod_path.name, ws, route),
        route_or_hash=route, kind=kind, visible_texts_ar=texts,
        interactive_controls=parse_interactive_controls(text, mod_path.name),
        visual_features=detect_visual_features(text),
        source_files=rel_files[:3],
        note_ar="" if route else
                "لم يُعثر على مسار page.tsx مثبّت لهذا المجلد — التصوير يحتاج رابطاً حياً مطابقاً")


def _calculator_blueprints(source: Dict[str, Any], ws: Path) -> List[ScreenBlueprint]:
    """حاسبة واحدة لكل ملف تعريف حقيقي: slug/nameAr/inputFields كما وردت —
    والمسار الحقيقي `/engineering/<slug>` عبر src/app/engineering/[slug]/page.tsx."""
    calc_root = ws / CALCULATORS_DIR
    if not calc_root.is_dir():
        return []
    mounted = (ws / APP_DIR / "engineering" / "[slug]" / "page.tsx").is_file()
    registry = "src/domains/engineering/calculators/core/registry.ts"
    blueprints: List[ScreenBlueprint] = []
    for f in sorted(p for p in calc_root.rglob("*.ts")
                    if _is_screen_folder(p.parent.name))[:_MAX_MODULES]:
        text = _read(f)
        slug_m = _CALC_SLUG_RE.search(text)
        name_m = _CALC_NAME_RE.search(text)
        if not slug_m or not name_m:
            continue  # ملف بلا تعريف حاسبة كامل — ليس شاشة (بلا تخمين)
        slug, name = slug_m.group(1), name_m.group(1).strip()
        desc = _DESC_AR_RE.search(text)
        inputs_text = text.split(_OUTPUT_SPLIT, 1)[0]
        labels = list(dict.fromkeys(_PARAM_LABEL_RE.findall(inputs_text)))[:8]
        controls = [InteractiveControl(role="input", label=l, selector_hint="",
                                       action_type="fill",
                                       source_file=f.relative_to(ws).as_posix())
                    for l in labels if ARABIC_RE.search(l)]
        texts = [t for t in ([desc.group(1).strip()] if desc else [])
                 + extract_arabic_literals(text, 3)][: _MAX_TEXTS]
        blueprints.append(ScreenBlueprint(
            source_id=str(source.get("id") or "m2y_education"),
            brand_id=str(source.get("brand_id") or "education"),
            screen_id=f"calculator:{slug}", title_ar=name,
            route_or_hash=f"/engineering/{slug}" if mounted else "",
            kind="calculator", visible_texts_ar=texts,
            interactive_controls=controls,
            visual_features=["form"] if mounted else [],
            source_files=[f.relative_to(ws).as_posix(), registry],
            note_ar="" if mounted else
                    "تعريف حقيقي لكن صفحة /engineering/[slug] غير موجودة في src/app"))
    return blueprints


def _school_simulations(source: Dict[str, Any], ws: Path) -> List[ScreenBlueprint]:
    """محاكيات الثانوية من سجل SIMULATIONS الحقيقي — id/titleAr/params كما وردت."""
    reg = _read(ws / SIMS_REGISTRY)
    if not reg:
        return []
    route = "/school/labs/simulations" if (ws / APP_DIR / "school" / "labs" /
                                           "simulations" / "page.tsx").is_file() else ""
    ids = list(_SIM_BLOCK_RE.finditer(reg))
    sims: List[ScreenBlueprint] = []
    for i, m in enumerate(ids):
        block = reg[m.start(): ids[i + 1].start() if i + 1 < len(ids) else m.end() + 2500]
        title_m = _TITLE_AR_RE.search(block)
        title_ar = title_m.group(1).strip() if title_m else m.group(1)
        params = [p.strip() for p in _PARAM_LABEL_RE.findall(block)[:6]]
        controls = [InteractiveControl(role="slider", label=l, selector_hint="",
                                       action_type="none", source_file=SIMS_REGISTRY)
                    for l in params]
        desc = _DESC_AR_RE.search(block)
        texts = [desc.group(1).strip()] if desc else []
        sims.append(ScreenBlueprint(
            source_id=str(source.get("id") or "m2y_education"),
            brand_id=str(source.get("brand_id") or "education"),
            screen_id=f"simulation:{m.group(1)}",
            title_ar=title_ar if is_clean_title_ar(title_ar) else m.group(1),
            route_or_hash=route, kind="simulator",
            visible_texts_ar=texts[:_MAX_TEXTS], interactive_controls=controls,
            visual_features=["svg"], source_files=[SIMS_REGISTRY],
            note_ar="من سجل SIMULATIONS الحقيقي — عناصر التحكم مزلقات بـ labelAr حقيقي"
                    if route else "سجل حقيقي لكن مسار العرض غير مؤكد في src/app"))
    return sims


def inspect_m2y_education(source: Dict[str, Any]) -> List[ScreenBlueprint]:
    """يقرأ كود M2Y-Education ويخرج ScreenBlueprint لكل شاشة ومحاكٍ — قراءة فقط."""
    ws = Path(str(source.get("workspace_path") or "")).expanduser()
    if not (ws / APP_DIR).is_dir():
        raise ValueError(
            f"لا مجلد src/app في «{ws}» — تأكد أن workspace_path يشير إلى جذر "
            "M2Y-Education-Platform فعلاً (Rule 27)")

    nav = _nav_labels(ws)
    blueprints: List[ScreenBlueprint] = []
    for p in sorted((ws / APP_DIR).rglob("page.tsx"))[:_MAX_ROUTES]:
        route = _route_for_page(p, ws)
        page_text = _read(p)
        sib_text = _sibling_text(p, ws)
        combined = page_text + "\n" + sib_text
        texts = extract_arabic_literals(combined, 6)
        files = [p.relative_to(ws).as_posix()]
        texts, files = attach_exam_points(route, texts, files, ws)
        blueprints.append(ScreenBlueprint(
            source_id=str(source.get("id") or "m2y_education"),
            brand_id=str(source.get("brand_id") or "education"),
            screen_id=f"route:{route}", title_ar=_screen_title(
                page_text, sib_text, route, nav),
            route_or_hash=route, kind="app_route",
            visible_texts_ar=texts[:_MAX_TEXTS + 5],
            interactive_controls=parse_interactive_controls(combined, route, limit=6),
            visual_features=detect_visual_features(combined),
            source_files=files[:4],
            note_ar="مسار ديناميكي — التصوير يحتاج معاملاً فعلياً" if "[" in route else ""))

    sim_root = ws / SIMULATORS_DIR
    if sim_root.is_dir():
        for d in sorted(x for x in sim_root.iterdir()
                        if x.is_dir() and _is_screen_folder(x.name))[:_MAX_MODULES]:
            blueprints.append(_module_blueprint(
                source, ws, d, "simulator", _mounted_simulator_route(ws, d.name)))
    blueprints.extend(_calculator_blueprints(source, ws))
    blueprints.extend(_school_simulations(source, ws))
    return blueprints


if __name__ == "__main__":
    import sys
    ws = sys.argv[1] if len(sys.argv) > 1 else "."
    bps = inspect_m2y_education({"id": "m2y_education", "brand_id": "education", "workspace_path": ws})
    print(json.dumps({"count": len(bps),
                      "kinds": {k: sum(1 for b in bps if b.kind == k) for k in
                                ("app_route", "simulator", "calculator")}},
                     ensure_ascii=False))
