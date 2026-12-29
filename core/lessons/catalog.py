"""catalog.py — فهرس الدروس الحقيقية (Wave 9B — المخرج 2.1).
================================================================================
يقرأ (قراءة فقط / 0 VRAM / 0 شبكة) دروس المشروعين المالكين المسجّلين في
`config/project_sources.local.json`:

- **M2Y-Education-Platform** (المعرّف يحوي «m2y»):
  - `content/certifications/<cert>/pillar-*.json` — 7 شهادات (lessons+questions).
  - `content/engineering/academy/*.json` — 23 ملفاً (course/lessons/guides).
  - `content/school/<subject>/*.json` — الثانوية (units[].lessons[].practice).
- **GLMinvestment** (المعرّف يحوي «glm» أو «invist»):
  - أكاديمية الاستثمار من `lessons.ts` عبر `core/lessons/glm_lessons.py`.

قواعد ملزمة:
- **Rule 27:** كل درس هنا موجود فعلياً في ملف مقروء — العدّاد والأنواع من
  الملف نفسه؛ ما غاب يظهر كتحذير صادق في `warnings_ar` ولا يُخترع أبداً.
- **قراءة فقط:** لا كتابة داخل أي مشروع خارجي (دستور المادة 2).
"""
from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Dict, List

from core.lessons.glm_lessons import _LESSONS_PATH, GlmLessonsError, load_glm_lessons

_CERT_DIR = "content/certifications"
_ENG_DIR = "content/engineering/academy"
_SCHOOL_DIR = "content/school"
_PILLAR_RE = re.compile(r"^pillar-\d+-[\w-]+\.json$")

_SUBJECT_AR = {"physics": "الفيزياء", "math": "الرياضيات", "biology": "الأحياء",
               "chemistry": "الكيمياء", "geology": "الجيولوجيا"}
_GLM_CATEGORY_AR = {"basics": "الأساسيات", "fundamental": "التحليل الأساسي",
                    "technical": "التحليل الفني", "smc": "مفاهيم المال الذكي (SMC)",
                    "risk": "إدارة المخاطر", "psychology": "السيكولوجيا",
                    "islamic": "التمويل الإسلامي", "strategy": "الاستراتيجيات"}

_SCHOOL_BLOCK_TYPES = ("heading", "paragraph", "list", "key-points", "formula",
                       "worked-example", "exam-tip", "callout", "mind-map", "diagram")


class CatalogError(ValueError):
    """فشل فهرسة صريح برسالة عربية."""


@dataclass
class LessonMeta:
    """عقد درس واحد في الفهرس — كل الأعلام من الملف الفعلي لا من تخمين."""
    lesson_id: str            # "<section>/<group>/<slug>" — معرّف فريد مستقر
    slug: str
    title_ar: str
    title_en: str = ""
    group_ar: str = ""
    section: str = ""         # certifications | engineering | school | glm
    has_ar: bool = True
    has_en: bool = False
    estimated_minutes: int = 0
    question_count: int = 0
    block_types: List[str] = field(default_factory=list)
    has_formula: bool = False
    has_exam_tip: bool = False
    has_worked_example: bool = False
    file: str = ""            # مسار نسبي داخل المشروع المالك (قراءة فقط)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _read_json(path: Path) -> Dict[str, Any]:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CatalogError(f"تعذر قراءة ملف الدروس «{path.name}»: {exc}") from exc


def _first_str(d: Dict[str, Any], *keys: str) -> str:
    for k in keys:
        v = str(d.get(k) or "").strip()
        if v:
            return v
    return ""


def _block_types_of(blocks: Any) -> List[str]:
    return sorted({str(b.get("type") or "") for b in (blocks or [])
                   if isinstance(b, dict) and b.get("type")})


# ── M2Y: الشهادات الدولية ────────────────────────────────────────────────────

def _cert_lessons(ws: Path, cert: str, out: List[LessonMeta],
                  warn: List[str]) -> int:
    cdir = ws / _CERT_DIR / cert
    if not cdir.is_dir():
        warn.append(f"مجلد الشهادة «{cert}» غير موجود — أُسقط من الفهرس بصدق")
        return 0
    n = 0
    for pf in sorted(cdir.glob("pillar-*.json")):
        if not _PILLAR_RE.match(pf.name):
            continue
        data = _read_json(pf)
        ptitle = _first_str((data.get("pillar") or {}), "titleAr", "titleEn") or cert.upper()
        for les in data.get("lessons") or []:
            title_ar = _first_str(les, "titleAr")
            if not title_ar:
                warn.append(f"درس بلا titleAr في {pf.name} — أُسقط بصدق (Rule 27)")
                continue
            blocks = les.get("blocks") or []
            types = _block_types_of(blocks)
            out.append(LessonMeta(
                lesson_id=f"certifications/{cert}/{les.get('slug') or n}",
                slug=str(les.get("slug") or ""),
                title_ar=title_ar,
                title_en=_first_str(les, "titleEn"),
                group_ar=f"{cert.upper()} — {ptitle}",
                section="certifications",
                has_ar=True,
                has_en=bool(_first_str(les, "titleEn")),
                estimated_minutes=int(les.get("estimatedMinutes") or 0),
                question_count=len(data.get("questions") or []),
                block_types=types,
                has_formula="formula" in types,
                has_exam_tip="exam-tip" in types,
                has_worked_example="worked-example" in types,
                file=f"{_CERT_DIR}/{cert}/{pf.name}"))
            n += 1
    return n


# ── M2Y: الأكاديمية الهندسية ─────────────────────────────────────────────────

def _engineering_lessons(ws: Path, out: List[LessonMeta], warn: List[str]) -> int:
    edir = ws / _ENG_DIR
    if not edir.is_dir():
        warn.append(f"مجلد الأكاديمية الهندسية «{_ENG_DIR}» غير موجود — أُسقط بصدق")
        return 0
    n = 0
    for f in sorted(edir.glob("*.json")):
        data = _read_json(f)
        if data.get("guides"):  # ملف الأدلة العربية — شكل guides[]
            for g in data["guides"]:
                title_ar = _first_str(g, "titleAr", "title")
                if not title_ar:
                    continue
                types = []
                if g.get("objectivesAr") or g.get("keyConceptsAr") or g.get("practicalNotesAr"):
                    types.append("list")
                if g.get("equations"):
                    types.append("formula")
                out.append(LessonMeta(
                    lesson_id=f"engineering/guides/{g.get('slug') or n}",
                    slug=str(g.get("slug") or ""),
                    title_ar=title_ar,
                    title_en=_first_str(g, "titleEn"),
                    group_ar="الأدلة العربية",
                    section="engineering",
                    has_ar=True,
                    has_en=bool(_first_str(g, "titleEn")),
                    question_count=0,
                    block_types=types,
                    has_formula=bool(g.get("equations")),
                    file=f"{_ENG_DIR}/{f.name}"))
                n += 1
            continue
        course = _first_str(data.get("course") or {}, "titleAr") or f.stem
        for les in data.get("lessons") or []:
            title_ar = _first_str(les, "titleAr")
            if not title_ar:
                warn.append(f"درس بلا titleAr في {f.name} — أُسقط بصدق")
                continue
            blocks = les.get("blocks") or []
            types = _block_types_of(blocks)
            out.append(LessonMeta(
                lesson_id=f"engineering/{f.stem}/{les.get('slug') or n}",
                slug=str(les.get("slug") or ""),
                title_ar=title_ar,
                title_en=_first_str(les, "titleEn"),
                group_ar=f"الأكاديمية الهندسية — {course}",
                section="engineering",
                has_ar=True,
                has_en=bool(_first_str(les, "titleEn")),
                estimated_minutes=int(les.get("estimatedMinutes") or 0) if str(
                    les.get("estimatedMinutes") or "").strip().isdigit() else 0,
                question_count=len(les.get("quiz") or []),
                block_types=types,
                has_formula="formula" in types,
                has_exam_tip="exam-tip" in types,
                has_worked_example="worked-example" in types,
                file=f"{_ENG_DIR}/{f.name}"))
            n += 1
    return n


# ── M2Y: الثانوية ────────────────────────────────────────────────────────────

def _school_lessons(ws: Path, out: List[LessonMeta], warn: List[str]) -> int:
    sdir = ws / _SCHOOL_DIR
    if not sdir.is_dir():
        warn.append(f"مجلد الثانوية «{_SCHOOL_DIR}» غير موجود — أُسقط بصدق")
        return 0
    n = 0
    for f in sorted(sdir.glob("*/*.json")):
        data = _read_json(f)
        if not isinstance(data, dict):
            continue
        subject = str(data.get("subject") or f.parent.name)
        grade = _first_str(data, "gradeLabelAr") or _SUBJECT_AR.get(subject, subject)
        for unit in data.get("units") or []:
            if not isinstance(unit, dict):
                continue
            unit_title = _first_str(unit, "titleAr") or "وحدة"
            for les in unit.get("lessons") or []:
                if not isinstance(les, dict):
                    continue
                title_ar = _first_str(les, "titleAr")
                if not title_ar:
                    warn.append(f"درس بلا titleAr في {f.name} — أُسقط بصدق")
                    continue
                types = _block_types_of(les.get("blocks"))
                has_f = bool(les.get("formulasLatex")) or "formula" in types
                has_w = bool(les.get("workedExamples")) or "worked-example" in types
                q = len(les.get("practice") or [])
                out.append(LessonMeta(
                    lesson_id=f"school/{subject}/{les.get('slug') or n}",
                    slug=str(les.get("slug") or ""),
                    title_ar=title_ar,
                    title_en=_first_str(les, "titleEn"),
                    group_ar=f"الثانوية ({grade}) — {unit_title}",
                    section="school",
                    has_ar=True,
                    has_en=bool(_first_str(les, "titleEn")),
                    question_count=q,
                    block_types=[t for t in types if t in _SCHOOL_BLOCK_TYPES],
                    has_formula=has_f,
                    has_exam_tip="exam-tip" in types,
                    has_worked_example=has_w,
                    file=str(f.relative_to(ws))))
                n += 1
    return n


# ── GLM: أكاديمية الاستثمار ──────────────────────────────────────────────────

def _glm_lessons(ws: Path, out: List[LessonMeta], warn: List[str]) -> int:
    try:
        lessons = load_glm_lessons(str(ws))
    except GlmLessonsError as exc:
        warn.append(f"دروس GLM غير متاحة بصدق: {exc}")
        return 0
    n = 0
    for les in lessons:
        title_ar = _first_str(les, "title")
        if not title_ar:
            warn.append(f"درس GLM بلا title (slug={les.get('slug')}) — أُسقط بصدق")
            continue
        cat = str(les.get("category") or "")
        quiz = les.get("quiz") or []
        out.append(LessonMeta(
            lesson_id=f"glm/{cat}/{les.get('slug') or n}",
            slug=str(les.get("slug") or ""),
            title_ar=title_ar,
            title_en=_first_str(les, "titleEn"),
            group_ar=f"أكاديمية الاستثمار — {_GLM_CATEGORY_AR.get(cat, cat or 'عام')}",
            section="glm",
            has_ar=True,
            has_en=bool(_first_str(les, "titleEn")),
            estimated_minutes=int(les.get("duration") or 0),
            question_count=len(quiz),
            block_types=["sections"] if les.get("sections") else [],
            file=_LESSONS_PATH))
        n += 1
    return n


# ── الواجهة العامة ───────────────────────────────────────────────────────────

def list_catalog(source: Dict[str, Any]) -> Dict[str, Any]:
    """الفهرس الكامل لمصدر مسجّل — مجموعات حسب القسم مع أعلام جاهزية اللغة."""
    ws_raw = str(source.get("workspace_path") or "").strip()
    if not ws_raw:
        raise CatalogError(f"المصدر «{source.get('id')}» بلا workspace_path — "
                           "الفهرسة من ملفات المشروع تحتاج مجلد المشروع المحلي (قراءة فقط)")
    ws = Path(ws_raw).expanduser().resolve()
    if not ws.is_dir():
        raise CatalogError(f"مجلد المشروع غير موجود: «{ws_raw}» — سجّل المسار الصحيح أولاً")

    out: List[LessonMeta] = []
    warn: List[str] = []
    sid = str(source.get("id") or "").lower()
    if "m2y" in sid:
        total = (_cert_lessons(ws, "cmrp", out, warn)
                 + _cert_lessons(ws, "cama", out, warn)
                 + _cert_lessons(ws, "cre", out, warn)
                 + _cert_lessons(ws, "crl", out, warn)
                 + _cert_lessons(ws, "pmp", out, warn)
                 + _cert_lessons(ws, "six-sigma", out, warn)
                 + _cert_lessons(ws, "mlt", out, warn)
                 + _engineering_lessons(ws, out, warn)
                 + _school_lessons(ws, out, warn))
    elif "glm" in sid or "invist" in sid:
        total = _glm_lessons(ws, out, warn)
    else:
        raise CatalogError(
            f"المصدر «{source.get('id')}» غير مدعوم في مصنع الدروس — المعرّف يجب أن "
            "يحوي «m2y» (M2Y-Education-Platform) أو «glm»/«invist» (GLMinvestment)")
    if not total:
        warn.append("لا دروس مقروءة فعلياً من هذا المصدر — لا فهرس مختلق (Rule 27)")

    sections: Dict[str, Dict[str, Any]] = {}
    for les in out:
        sec = sections.setdefault(les.section, {"key": les.section, "label_ar": "", "groups": {}})
        grp = sec["groups"].setdefault(les.group_ar, {"label_ar": les.group_ar, "lessons": []})
        grp["lessons"].append(les.to_dict())
    sec_labels = {"certifications": "الشهادات الدولية", "engineering": "الأكاديمية الهندسية",
                  "school": "الثانوية العامة", "glm": "أكاديمية الاستثمار (GLM)"}
    section_list = [{"key": k, "label_ar": sec_labels.get(k, k),
                     "groups": [g for g in v["groups"].values()]}
                    for k, v in sections.items()]
    return {
        "source_id": source.get("id"),
        "read_only": True,
        "zero_vram": True,
        "total": total,
        "stats": {
            "with_en": sum(1 for l in out if l.has_en),
            "with_questions": sum(1 for l in out if l.question_count),
            "formulas": sum(1 for l in out if l.has_formula),
            "exam_tips": sum(1 for l in out if l.has_exam_tip),
        },
        "sections": section_list,
        "warnings_ar": warn,
    }


def find_lesson(source: Dict[str, Any], lesson_id: str) -> LessonMeta:
    """اختيار درس واحد من الفهرس — فشل صريح إن غاب (لا تخمين مسار الملف)."""
    cat = list_catalog(source)
    for sec in cat["sections"]:
        for grp in sec["groups"]:
            for les in grp["lessons"]:
                if les["lesson_id"] == lesson_id:
                    return LessonMeta(**les)
    raise CatalogError(f"الدرس «{lesson_id}» غير موجود في فهرس «{source.get('id')}» — "
                       "احصل على الفهرس أولاً من /api/lessons/catalog")
