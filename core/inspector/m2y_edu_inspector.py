"""m2y_edu_inspector.py — محوّل M2Y-Education-Platform إلى ScreenBlueprint (Wave 9A).
================================================================================
**حقائق المعمارية المستخرجة من الكود الفعلي (قراءة فقط):**
- Next.js App Router: كل شاشة = `src/app/**/page.tsx` (75 صفحة فعلياً في d9af14f).
- الشاشات التفاعلية مجمّعة بوضوح في:
  - `src/domains/engineering/simulators/<folder>/` (محاكيات هندسية)
  - `src/domains/engineering/calculators/<folder>/` (حاسبات هندسية)
  - `src/domains/school/simulations/simulations.ts` — سجل `SIMULATIONS` فيه
    10 محاكيات ثانوية عامة بمعرّفات وعناوين `titleAr` و`params[].labelAr` حقيقية.
- مسارات التركيب الحقيقية: `src/app/engineering/simulators/<x>/page.tsx` و
  `src/app/school/labs/simulations/page.tsx` — تُكتشف بالمسح لا بالتخمين.

قواعد ملزمة: قراءة فقط (دستور المادة 2) — Rule 27 بلا اختراع — 0 VRAM / 0 شبكة.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List

from core.inspector.schema import (
    ARABIC_RE, InteractiveControl, ScreenBlueprint, detect_visual_features,
    extract_arabic_literals, parse_interactive_controls,
)

APP_DIR = "src/app"
SIMULATORS_DIR = "src/domains/engineering/simulators"
CALCULATORS_DIR = "src/domains/engineering/calculators"
SIMS_REGISTRY = "src/domains/school/simulations/simulations.ts"
_MAX_ROUTES = 90
_MAX_MODULES = 40
_MAX_TEXTS = 10

_SIM_BLOCK_RE = re.compile(r'id:\s*["\'](sim-[a-z0-9-]+)["\']')
_TITLE_AR_RE = re.compile(r'titleAr:\s*["\']([^"\']{3,80})["\']')
_DESC_AR_RE = re.compile(r'descriptionAr:\s*["\']([^"\']{10,300})["\']')
_PARAM_LABEL_RE = re.compile(r'labelAr:\s*["\']([^"\']{2,60})["\']')
_METADATA_TITLE_RE = re.compile(r'title:\s*(?:["\']([^"\']{3,120})["\']|`([^`]{3,120})`)')


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _route_for_page(p: Path, ws: Path) -> str:
    """المسار الحقيقي من بنية مجلد page.tsx — بما فيها الأقسام الديناميكية كما هي."""
    rel = p.parent.relative_to(ws / APP_DIR).as_posix()
    return "/" if rel == "." else "/" + rel


def _page_title(page_text: str, fallback: str) -> str:
    for m in _METADATA_TITLE_RE.finditer(page_text or ""):
        t = (m.group(1) or m.group(2) or "").strip()
        if ARABIC_RE.search(t):
            return t[:90]
        if t and "—" in t:  # عناوين عربية بمعرّفات لاتينية مخلطة
            ar_part = next((seg for seg in t.split("—") if ARABIC_RE.search(seg)), "")
            if ar_part.strip():
                return ar_part.strip()[:90]
    return fallback


def _mounted_simulator_route(ws: Path, folder: str) -> str:
    """مسار التركيب الحقيقي للمحاكي — مطابقة مجلد صفحة موجودة فعلاً (بلا تخمين)."""
    sim_pages = ws / APP_DIR / "engineering" / "simulators"
    if not sim_pages.is_dir():
        return ""
    for candidate in (folder, f"{folder}-lab", f"training"):
        p = sim_pages / candidate / "page.tsx"
        if p.is_file():
            return _route_for_page(p, ws)
    return ""


def _module_blueprint(source: Dict[str, Any], ws: Path, mod_path: Path, kind: str,
                      route: str, title_fallback: str) -> ScreenBlueprint:
    """Blueprint لمحاكٍ/حاسبة من مجلد module حقيقي — نصوص من ملفاته حصراً."""
    files = [p for p in sorted(mod_path.rglob("*")) if p.suffix in (".ts", ".tsx")][:8]
    text = "\n".join(_read(p) for p in files)
    texts = extract_arabic_literals(text, _MAX_TEXTS)
    title = next((t for t in texts if len(t) >= 6), "") or title_fallback
    return ScreenBlueprint(
        source_id=str(source.get("id") or "m2y_education"),
        brand_id=str(source.get("brand_id") or "education"),
        screen_id=f"{kind}:{mod_path.name}",
        title_ar=title, route_or_hash=route, kind=kind,
        visible_texts_ar=texts,
        interactive_controls=parse_interactive_controls(text, mod_path.name),
        visual_features=detect_visual_features(text),
        source_files=[p.relative_to(ws).as_posix() for p in files[:3]],
        note_ar="" if route else
                "لم يُعثر على مسار page.tsx مثبّت لهذا المجلد — التصوير يحتاج رابطاً حياً مطابقاً")


def _school_simulations(source: Dict[str, Any], ws: Path) -> List[ScreenBlueprint]:
    """محاكيات الثانوية من سجل SIMULATIONS الحقيقي — id/titleAr/params كما وردت."""
    reg = _read(ws / SIMS_REGISTRY)
    if not reg:
        return []
    route = "/school/labs/simulations" if (ws / APP_DIR / "school" / "labs" /
                                           "simulations" / "page.tsx").is_file() else ""
    # تقطيع آمن على كتل المعرّفات — كل كتلة تمتد حتى المعرف التالي
    ids = list(_SIM_BLOCK_RE.finditer(reg))
    sims: List[ScreenBlueprint] = []
    for i, m in enumerate(ids):
        block = reg[m.start(): ids[i + 1].start() if i + 1 < len(ids) else m.end() + 2500]
        title = (_TITLE_AR_RE.search(block) or _DESC_AR_RE.search(block))
        title_ar = title.group(1).strip() if title else m.group(1)
        params = [p.strip() for p in _PARAM_LABEL_RE.findall(block)[:6]]
        controls = [InteractiveControl(role="slider", label=l, selector_hint="",
                                       action_type="none", source_file=SIMS_REGISTRY)
                    for l in params]
        texts = ([_DESC_AR_RE.search(block).group(1).strip()] if _DESC_AR_RE.search(block) else [])
        sims.append(ScreenBlueprint(
            source_id=str(source.get("id") or "m2y_education"),
            brand_id=str(source.get("brand_id") or "education"),
            screen_id=f"simulation:{m.group(1)}", title_ar=title_ar,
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

    blueprints: List[ScreenBlueprint] = []
    pages = sorted((ws / APP_DIR).rglob("page.tsx"))[:_MAX_ROUTES]
    for p in pages:
        route = _route_for_page(p, ws)
        page_text = _read(p)
        title = _page_title(page_text, route)
        texts = extract_arabic_literals(page_text, 6)
        blueprints.append(ScreenBlueprint(
            source_id=str(source.get("id") or "m2y_education"),
            brand_id=str(source.get("brand_id") or "education"),
            screen_id=f"route:{route}", title_ar=title, route_or_hash=route,
            kind="app_route", visible_texts_ar=texts, interactive_controls=[],
            visual_features=[], source_files=[p.relative_to(ws).as_posix()],
            note_ar="مسار ديناميكي — التصوير يحتاج معاملاً فعلياً" if "[" in route else ""))

    sim_root = ws / SIMULATORS_DIR
    if sim_root.is_dir():
        for d in sorted(x for x in sim_root.iterdir() if x.is_dir())[:_MAX_MODULES]:
            blueprints.append(_module_blueprint(
                source, ws, d, "simulator",
                _mounted_simulator_route(ws, d.name), d.name))
    calc_root = ws / CALCULATORS_DIR
    if calc_root.is_dir():
        for d in sorted(x for x in calc_root.iterdir() if x.is_dir())[:_MAX_MODULES]:
            blueprints.append(_module_blueprint(
                source, ws, d, "calculator", "", d.name))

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
