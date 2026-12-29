"""core/connectors/m2y_education.py — موصل M2Y-Education-Platform (قراءة فقط).
================================================================================
Wave 4 — المخرج 4.1: يقرأ مباشرة من مجلد مشروع M2Y-Education-Platform المسجّل
في سجل المصادر (config/project_sources.local.json عبر core/harvester/sources.py):

  - الشهادات الـ 7 الدولية (cmrp, cama, cre, crl, mlt, pmp, six-sigma):
    أسئلة حقيقية من exam-bank.json + بطاقات flashcards.json + عناوين manifest.json.
  - دروس الثانوية العامة: content/school/{math,physics}/*.json — عناوين درسية
    حقيقية + فخاخ امتحانية من كتل exam-tip.
  - المحاكيات الهندسية والأدوات المجانية: plc / spice-lab / logic / ac-pipe-lab /
    kinetic-lab + pipelines + free-tools + certifications/cmrp (الاكتشاف الفعلي).

قواعد ملزمة:
- قراءة فقط — أي فشل رسالة عربية صادقة (Rule 27)، وكل رقم من الملفات المقروءة.
- حارس الصدق الإلزامي validate_m2y_education_copy(): يمنع أي وعد بـ «ذكاء اصطناعي»
  لمنتجات المنصة — المنصة محركات علمية وهندسية حتمية تعمل في المتصفح.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
MAX_JSON_BYTES = 8 * 1024 * 1024  # سقف قراءة ملف JSON واحد (حماية ذاكرة)

CERT_SLUGS = ("cmrp", "cama", "cre", "crl", "mlt", "pmp", "six-sigma")
SIMULATOR_SLUGS = ("plc", "spice-lab", "logic", "ac-pipe-lab", "kinetic-lab", "mechanical-civil")
ENGINE_ROOT_CANDIDATES = ("engineering", "public/engineering", "apps/engineering")
TOOL_ROOT_CANDIDATES = ("free-tools", "public/free-tools", "app/free-tools")

# ── حارس الصدق: أنماط ادعاء الذكاء الاصطناعي الممنوعة على M2Y Education ──
# تدقيق Wave 9A: صيغة التعريف «الذكاء الاصطناعي» بأحرف «ال» كانت تسرب من النمط
# الأول — أُصلحت بأقل تعديل ممكن وموثّقة في worklog.md (حارس كانوني مشترك).
_AI_CLAIM_PATTERNS = (
    (re.compile(r"(?:ال)?ذكاء\s*(?:ال)?اصطناعي", re.IGNORECASE), "عبارة «ذكاء اصطناعي»"),
    (re.compile(r"توليد\s+ب(الذكاء|أذك)", re.IGNORECASE), "عبارة «توليد بالذكاء الاصطناعي»"),
    (re.compile(r"مدعوم[ةه]?\s+ب(الذكاء|الـ\s*AI)", re.IGNORECASE), "عبارة «مدعوم بالذكاء الاصطناعي»"),
    (re.compile(r"\bAI\b(?!\s*[-]?\s*(powered|generated|driven))", re.IGNORECASE), "مصطلح «AI»"),
    (re.compile(r"\bAI[-\s]?(powered|generated|driven)\b", re.IGNORECASE), "مصطلح AI-powered/generated"),
)
HONEST_POSITIONING_AR = (
    "منصة M2Y التعليمية محركات علمية وهندسية حتمية تعمل داخل المتصفح — صِفها "
    "بالواقع: «محاكاة فيزيائية دقيقة» أو «حاسبات هندسية تفاعلية» بدون أي ادعاء ذكاء اصطناعي."
)


def _education_source() -> Dict[str, Any]:
    """مصدر M2Y-Education المسجّل — فشل صريح صادق إن لم يُسجّل (Rule 61/27)."""
    from core.harvester import sources as src_reg  # noqa: PLC0415

    items = src_reg.load_sources()
    for src in items:
        haystack = " ".join(str(src.get(k) or "") for k in ("id", "brand_id", "name_ar", "description_ar")).lower()
        if "m2y-education" in haystack or "education-platform" in haystack or (
            "education" in haystack and "glm" not in haystack and "invist" not in haystack
        ):
            return src
    raise ValueError(
        "M2Y-Education-Platform غير مسجّل في مصادر الاستوديو — "
        "أضفه أولاً من تبويب «مشاريعي والمصادر» (المسارات تُقرأ من "
        "config/project_sources.local.json — لا مسارات شخصية في الكود)")


def _workspace() -> Path:
    from core.harvester import sources as src_reg  # noqa: PLC0415

    return src_reg.ensure_workspace(_education_source())


def _read_json(path: Path) -> Optional[Any]:
    """قراءة JSON واحد بحجم مقيد — None عند الفشل (بلا تخمين)."""
    try:
        if not path.is_file() or path.stat().st_size > MAX_JSON_BYTES:
            return None
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None


def _first_existing(ws: Path, candidates: tuple[str, ...]) -> Optional[Path]:
    for cand in candidates:
        p = ws / cand
        if p.is_dir():
            return p
    return None


# ── الشهادات الدولية الـ 7 ──────────────────────────────────────────────────

def discover_certifications(ws: Path) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for slug in CERT_SLUGS:
        base: Optional[Path] = None
        for cand in (ws / "content" / "certifications" / slug, ws / "content" / slug):
            if cand.is_dir():
                base = cand
                break
        entry: Dict[str, Any] = {"slug": slug, "available": False}
        if base:
            entry["dir"] = base.relative_to(ws).as_posix()
            bank = _read_json(base / "exam-bank.json")
            questions = bank if isinstance(bank, list) else (bank or {}).get("questions") if isinstance(bank, dict) else None
            if questions:
                entry["available"] = True
                entry["questions_count"] = len(questions)
                q0 = questions[0] if isinstance(questions[0], dict) else {}
                entry["sample_question"] = str(q0.get("question") or q0.get("q") or q0.get("title") or "")[:180]
            cards = _read_json(base / "flashcards.json")
            cards_list = cards if isinstance(cards, list) else (cards or {}).get("cards") if isinstance(cards, dict) else None
            if cards_list:
                entry["flashcards_count"] = len(cards_list)
            manifest = _read_json(base / "manifest.json")
            if isinstance(manifest, dict):
                entry["title"] = str(manifest.get("title") or manifest.get("titleAr") or slug)[:80]
        out.append(entry)
    return out


# ── دروس الثانوية العامة (عناوين + فخاخ امتحانية حقيقية) ────────────────────

def discover_school_lessons(ws: Path) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    school = ws / "content" / "school"
    if not school.is_dir():
        return out
    for subject_dir in sorted(p for p in school.iterdir() if p.is_dir()):
        for lesson_file in sorted(subject_dir.glob("*.json")):
            data = _read_json(lesson_file)
            if not isinstance(data, dict):
                continue
            lesson: Dict[str, Any] = {
                "subject": subject_dir.name,
                "file": lesson_file.name,
                "title": str(data.get("titleAr") or data.get("title") or lesson_file.stem)[:100],
            }
            traps: List[str] = []
            for block in data.get("blocks") or []:
                if isinstance(block, dict) and block.get("type") == "exam-tip":
                    tip = str(block.get("tip") or "").strip()
                    if tip:
                        traps.append(tip[:160])
            if traps:
                lesson["exam_traps"] = traps[:3]
            out.append(lesson)
    return out


# ── المحاكيات الهندسية والأدوات المجانية (اكتشاف فعلي) ──────────────────────

def discover_engines(ws: Path) -> Dict[str, List[Dict[str, Any]]]:
    engines_root = _first_existing(ws, ENGINE_ROOT_CANDIDATES)
    tools_root = _first_existing(ws, TOOL_ROOT_CANDIDATES)
    simulators: List[Dict[str, Any]] = []
    for slug in SIMULATOR_SLUGS:
        sim_dir = engines_root / "simulators" / slug if engines_root else None
        if sim_dir and sim_dir.is_dir():
            files = [f.name for f in sorted(sim_dir.iterdir()) if f.is_file()][:6]
            simulators.append({"slug": slug, "dir": sim_dir.relative_to(ws).as_posix(), "files": files})
    pipelines = engines_root / "pipelines" if engines_root else None
    tools: List[Dict[str, Any]] = []
    if tools_root and tools_root.is_dir():
        tools = [{"slug": d.name, "dir": d.relative_to(ws).as_posix()}
                 for d in sorted(tools_root.iterdir()) if d.is_dir()][:12]
    cmrp_page = ws / "certifications" / "cmrp"
    extra: List[str] = []
    if pipelines and pipelines.is_dir():
        extra.append(pipelines.relative_to(ws).as_posix())
    if cmrp_page.is_dir():
        extra.append(cmrp_page.relative_to(ws).as_posix())
    return {"simulators": simulators, "free_tools": tools, "extra": extra}


def collect_marketing_facts() -> Dict[str, Any]:
    """جرد تسويقي كامل قراءة فقط — كل رقم هنا مقروء فعلياً من ملفات المشروع."""
    try:
        ws = _workspace()
    except ValueError as exc:
        return {"available": False, "missing_reason": str(exc), "workspace_path": ""}
    certs = discover_certifications(ws)
    school = discover_school_lessons(ws)
    engines = discover_engines(ws)
    return {
        "available": True,
        "workspace_path": ws.name,
        "certifications": certs,
        "certifications_available": sum(1 for c in certs if c.get("available")),
        "school_lessons_count": len(school),
        "school_sample": school[:8],
        "engines": engines,
        "collected_at_iso": __import__("datetime").datetime.now().isoformat(),
    }


# ── حارس الصدق الإلزامي (Wave 4) ────────────────────────────────────────────

def validate_m2y_education_copy(text: str) -> tuple[bool, List[str]]:
    """يرفض أي وعد تسويقي بـ AI/ذكاء اصطناعي لمنتجات M2Y Education.
    يعيد (ok, violations[]) — الرسائل عربية صادقة تشرح الصياغة المسموحة."""
    violations: List[str] = []
    t = str(text or "")
    for pattern, label in _AI_CLAIM_PATTERNS:
        hit = pattern.search(t)
        if hit:
            violations.append(
                f"ممنوع {label} في تسويق M2Y Education (ظهرت في «{t[max(hit.start()-20,0):hit.end()+20].strip()}») — "
                + HONEST_POSITIONING_AR)
    return (len(violations) == 0, violations)


if __name__ == "__main__":
    import sys

    print(json.dumps(collect_marketing_facts(), ensure_ascii=False, indent=2)[:4000])
    sys.stdout.flush()
