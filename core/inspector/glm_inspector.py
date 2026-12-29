"""glm_inspector.py — محوّل GLMinvestment إلى ScreenBlueprint (Wave 9A.1).
================================================================================
**حقائق المعمارية المستخرجة من الكود الفعلي (قراءة فقط):**
- GLMinvestment **SPA واحدة** (`src/app/page.tsx`) بـ **Hash Routing**: كل شاشة =
  `#/<view>` عبر `renderView()`، والقائمة الكانونية في `src/lib/valid-views.ts`.
- الشاشات تُنفّذ عبر مكونات: `src/components/layout/lazy-views.tsx` يربط اسم
  المكون بمسار استيراده الحقيقي (`StocksView` ← `@/modules/stock-analysis/…`)،
  و`page.tsx` يربط الـ views بالمكونات عبر `case 'x': return <XView />` —
  بما فيها الحالات المجموعة (`stock-filters`/`top-performers`/`screener` ← نفس
  `StocksView`) كما وردت حرفياً (فحص e87ebcc الحي).
- النصوص العربية في `messages/ar.json` (486 مفتاحاً جذر) — والوصول إليها في
  الكود بـ `t('prefix.…')`: لذا يُطابق الـ view بمرونة (kebab/camel/أساس اسم
  المكون) وبادئة `t(` الفعلية في ملف المكون (مثل `stocks` و`academyView`).
- الاستيراد يُتبع **مستوى واحد**: ملف shim مثل
  `export { StocksView } from './stocks-view/StocksView'` يُتبع لملفه الحقيقي،
  وتُقرأ ملفات الوحدة (المجلد + أشقاء الملف) لاستخراج عناصر التحكم الحقيقية.

قواعد ملزمة: قراءة فقط — Rule 27 بلا اختراع — 0 VRAM / 0 شبكة.
"""
from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from core.inspector.schema import (
    ARABIC_RE, ScreenBlueprint, detect_visual_features, extract_arabic_literals,
    is_clean_title_ar, parse_interactive_controls,
)

VIEWS_FILE = "src/lib/valid-views.ts"
AR_MESSAGES_FILE = "messages/ar.json"
MODULES_DIR = "src/modules"
_LAZY_VIEWS_FILE = "src/components/layout/lazy-views.tsx"
_TYPES_FILE = "src/types/index.ts"
_MAX_VIEWS = 80
_MAX_TEXTS = 12
_MAX_MODULE_FILES = 12
_AR_JSON_SLICE = 4 * 1024 * 1024

_LAZY_RE = re.compile(r"export const (\w+) = lazy\(\(\) =>\s*import\('([^']+)'\)")
_PAGE_IMPORT_RE = re.compile(
    r"import\s*\{?\s*([A-Z]\w*)\s*\}?\s*from\s*['\"]([^'\"]+)['\"]")
_CASE_RE = re.compile(r"case '([a-z0-9-]+)':")
_RETURN_COMP_RE = re.compile(r"return\s*<(\w+)\s*/?>")
_SHIM_RE = re.compile(r"export\s*\{[^}]*\}\s*from\s*['\"](\.[^'\"]+)['\"]")
_T_PREFIX_RE = re.compile(r"\bt\(\s*['\"]([A-Za-z][A-Za-z0-9_]*)\.")


def _read(path: Path) -> str:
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


def _kebab_to_camel(s: str) -> str:
    head, *rest = s.split("-")
    return head + "".join(p.capitalize() for p in rest)


def parse_view_switch(page_tsx: str) -> Dict[str, str]:
    """ربط view → اسم المكون من switch الحقيقي — مع الحالات المجموعة كما هي."""
    mapping: Dict[str, str] = {}
    pending: List[str] = []
    for line in (page_tsx or "").splitlines():
        for m in _CASE_RE.finditer(line):
            pending.append(m.group(1))
        comp = _RETURN_COMP_RE.search(line)
        if comp and pending:
            for v in pending:
                mapping.setdefault(v, comp.group(1))
            pending = []
    return mapping


def parse_lazy_views(ws: Path) -> Dict[str, str]:
    """خريطة اسم المكون → مسار استيراده الحقيقي من lazy-views.ts (المصدر الكانوني)."""
    return {name: path for name, path in
            _LAZY_RE.findall(_read(ws / _LAZY_VIEWS_FILE))}


def _resolve_path(ws: Path, imp: str) -> Optional[Path]:
    """مسار استيراد → ملف فعلي: `@/x` ← src/x مع تجربة .tsx ثم .ts."""
    if not imp:
        return None
    rel = imp[2:] if imp.startswith("@/") else imp
    base = ws / rel
    for cand in (base.with_suffix(".tsx"), Path(str(base) + ".tsx"),
                 base.with_suffix(".ts"), Path(str(base) + ".ts"), base):
        if cand.is_file():
            return cand
    return None


def _follow_shim(ws: Path, file: Path) -> Tuple[Path, str]:
    """متابعة مستوى واحد: shim `export {X} from './y'` ← الملف الحقيقي."""
    text = _read(file)
    m = _SHIM_RE.search(text)
    if not m:
        return file, text
    target = _resolve_path(ws, str(file.parent / m.group(1)))
    if target and target != file:
        return target, _read(target)
    return file, text


def _component_file(ws: Path, comp: str, lazy: Dict[str, str],
                    page_imports: Dict[str, str]) -> Optional[Path]:
    """ملف المكون: خريطة lazy ← استيراد page.tsx ← بحث اسم الملف (بحدود)."""
    for source in (lazy.get(comp), page_imports.get(comp)):
        if source:
            f = _resolve_path(ws, source)
            if f:
                return f
    src = ws / "src"
    if src.is_dir() and comp:
        for cand in sorted(src.rglob(f"{comp}.tsx"))[:3]:
            return cand
    return None


def _module_files(ws: Path, file: Path) -> Tuple[List[Path], str]:
    """ملفات الوحدة الحقيقية: الملف المحلول (+هدف الـ shim) وأشقاؤه ومجلد الوحدة."""
    real, real_text = _follow_shim(ws, file)
    files: List[Path] = [real]
    seen = {real}
    for sibling in sorted(real.parent.glob("*")):
        if sibling.is_file() and sibling.suffix in (".tsx", ".ts") and sibling not in seen:
            files.append(sibling)
            seen.add(sibling)
        if len(files) >= 9:
            break
    parts = real.relative_to(ws).parts
    if "modules" in parts:
        i = parts.index("modules")
        mod_root = ws / Path(*parts[: i + 2])
        for f in sorted(mod_root.glob("*.ts*")):
            if f.is_file() and f not in seen and len(files) < _MAX_MODULE_FILES:
                files.append(f)
                seen.add(f)
    return files[:_MAX_MODULE_FILES], real_text


def _section_for_view(ar: Dict[str, Any], view: str, comp: str,
                      mod_text: str, mod_dir: str) -> Tuple[Optional[Dict[str, Any]], str]:
    """قسم ar.json للشاشة بمطابقة مرنة: view ← camel ← بادئة t( الفعلية في
    كود المكون ← أساس اسم المكون ← مجلد الوحدة (كلها مفاتيح حقيقية).
    تعيد (القسم، المفتاح الجذري الذي طابقه) — المفتاح يُستخدم للعنوان والـ t()."""
    camel = _kebab_to_camel(view)
    prefixes = [p for p, _ in Counter(
        _T_PREFIX_RE.findall(mod_text or "")).most_common(6)]
    comp_base = comp[:-4] if comp and comp.endswith("View") else (comp or "")
    for key in [view, camel, *prefixes, _kebab_to_camel(comp_base or ""), mod_dir]:
        if key and isinstance(ar.get(key), dict):
            return ar[key], key
    return None, ""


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


def _flatten_t_keys(node: Any, prefix: str, out: Dict[str, str],
                    limit: int = 300) -> None:
    """خريطة مفاتيح i18n المسطّحة ← نص عربي حقيقي من قسم الشاشة في ar.json —
    تُستخدم لحل تعابير `t('section.key')` في الأزرار (لا اختراع نصوص)."""
    if len(out) >= limit:
        return
    if isinstance(node, str):
        t = node.strip()
        if ARABIC_RE.search(t):
            out[prefix] = t[:80]
    elif isinstance(node, dict):
        for k, v in node.items():
            _flatten_t_keys(v, f"{prefix}.{k}" if prefix else str(k), out, limit)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            _flatten_t_keys(v, f"{prefix}.{i}", out, limit)


def _title_from_section(section: Dict[str, Any]) -> str:
    """عنوان الشاشة من قسمها الحقيقي — مفاتيح العناوين الشائعة كما وردت."""
    for key in ("title", "header", "heading", "name", "label", "tabTitle"):
        v = section.get(key)
        if isinstance(v, str) and ARABIC_RE.search(v):
            return v.strip()[:80]
    return ""


def _nav_title(ar: Dict[str, Any], view: str) -> str:
    """بحث nav المتداخل (market-pulse / stock-dna / portfolio / education …)."""
    nav = ar.get("nav")

    def _search(node: Any) -> str:
        if not isinstance(node, dict):
            return ""
        v = node.get(view)
        if isinstance(v, str) and ARABIC_RE.search(v):
            return v.strip()[:80]
        for sub in node.values():
            if isinstance(sub, dict):
                hit = _search(sub)
                if hit:
                    return hit
        return ""

    return _search(nav) if isinstance(nav, dict) else ""


def inspect_glm(source: Dict[str, Any]) -> List[ScreenBlueprint]:
    """يقرأ كود GLMinvestment ويخرج ScreenBlueprint لكل شاشة — قراءة فقط."""
    ws = Path(str(source.get("workspace_path") or "")).expanduser()
    source_id = str(source.get("id") or "glm_investment")
    brand_id = str(source.get("brand_id") or "invist_egx")

    views = parse_valid_views(_read(ws / VIEWS_FILE))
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
    switch_map = parse_view_switch(page_tsx)
    lazy_map = parse_lazy_views(ws)
    page_imports = {name: path for name, path in _PAGE_IMPORT_RE.findall(page_tsx)}
    blueprints: List[ScreenBlueprint] = []

    for view in views:
        # 1) مجلد الوحدة المطابق بالاسم (كما في e87ebcc) — بلا تغيير فيما نجح
        mod_dir = ws / MODULES_DIR / view
        parts = set(view.split("-"))
        if not mod_dir.is_dir():
            candidates = [d for d in sorted((ws / MODULES_DIR).glob("*"))
                          if d.is_dir() and (d.name in parts
                                             or set(d.name.split("-")) <= parts)]
            mod_dir = candidates[0] if candidates else mod_dir
        # 2) متابعة المكون الحقيقي من switch/lazy/page-import (Wave 9A.1)
        comp = switch_map.get(view) or (_kebab_to_camel(view).capitalize() + "View")
        comp_file = _component_file(ws, comp, lazy_map, page_imports)
        module_files: List[Path] = []
        mod_dir_name = ""
        if mod_dir.is_dir():
            module_files = [p for p in sorted(mod_dir.rglob("*"))
                            if p.suffix in (".tsx", ".ts") and p.is_file()][:8]
            mod_dir_name = mod_dir.name
        real_files: List[Path] = []
        if comp_file is not None:
            real_files, _ = _module_files(ws, comp_file)
        merged: List[Path] = []
        seen: set = set()
        for f in module_files + real_files:
            if f not in seen:
                seen.add(f)
                merged.append(f)
        module_text = "\n".join(_read(p) for p in merged)

        section, section_key = _section_for_view(ar, view, comp, module_text, mod_dir_name)
        texts: List[str] = []
        t_labels: Dict[str, str] = {}
        if section:
            _flatten_ar_strings(section, texts, _MAX_TEXTS)
            _flatten_t_keys(section, section_key, t_labels)
        if not texts:
            texts = extract_arabic_literals(module_text, 8)

        controls = parse_interactive_controls(
            module_text, MODULES_DIR + "/" + (mod_dir_name or view), t_labels=t_labels)
        if not controls and f"case '{view}'" in page_tsx:
            controls = parse_interactive_controls(page_tsx, "src/app/page.tsx", limit=3)

        feats = detect_visual_features(module_text)
        sec_title = _title_from_section(section) if section else ""
        title = next((t for t in (sec_title, _nav_title(ar, view),
                                  _nav_title(ar, section_key) if section_key else "")
                      if t and is_clean_title_ar(t)), view)
        note = "" if ARABIC_RE.search(title) else \
            "العنوان = معرّف الـ view الحرفي من valid-views.ts (لا قسم عربي مطابق في ar.json)"
        source_files = [VIEWS_FILE] + [str(p.relative_to(ws)) for p in merged[:3]]
        blueprints.append(ScreenBlueprint(
            source_id=source_id, brand_id=brand_id, screen_id=f"spa:{view}",
            title_ar=title, route_or_hash=f"#{view}", kind="spa_view",
            visible_texts_ar=texts, interactive_controls=controls,
            visual_features=feats, source_files=source_files, note_ar=note))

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
