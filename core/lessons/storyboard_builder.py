"""storyboard_builder.py — درس حقيقي → LessonStoryboard (Wave 9B — المخرج 2.2).
================================================================================
الخريطة القانونية blocks→scenes (حرفياً من تكليف Wave 9B):

  intro تلقائي (لوجو+اسم+عنوان+رابط، tone=confident_intro)
  heading → كارت فصل (confident_intro) · paragraph → شرح (calm_explain)
  formula → إبراز بخط كبير (slow_formula) · worked-example → خطوات مرقّمة
  (step_by_step) · exam-tip → كارت كهرماني «فخ الامتحان!» (urgent_tip)
  callout/key-points/list → قائمة متحركة (crisp_recap)
  questions (حتى 2) → quiz_hook ثم confident_intro للإجابة
  outro تلقائي (لوجو+CTA+الرابط الرسمي+إخلاء مسؤولية، warm_cta)

الصدق اللغوي (Rule 27): lang="en" يستخدم الحقول الإنجليزية الحقيقية فقط —
الدرس بلا حقل إنجليزي يبقى عربياً مع warning صريح، ممنوع أي ترجمة مختلقة.
التقسيم حسب SRP: العقد والمساعدات في scene_types، بناة المشاهد في scenes،
ومحوّل مستند المحرر في editor_project (يُعاد تصديره من هنا كواجهة واحدة).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.lessons.catalog import CatalogError, LessonMeta, find_lesson
from core.lessons.editor_project import (  # noqa: F401 — الواجهة الموحدة
    lesson_storyboard_to_editor_project)
from core.lessons.glm_lessons import load_glm_lessons
from core.lessons.scene_types import (ASPECTS, INTRO_TONE, LANGS, LessonScene,
                                      LessonStoryboard, OUTRO_TONE, StoryboardError,
                                      _lang_text, resolve_voice)
from core.lessons.scenes import (_glm_scenes, _guide_scenes, _quiz_scenes,
                                 _scene_of_block, _school_scenes)

ROOT = Path(__file__).resolve().parent.parent.parent


# ── تحميل محتوى الدرس الخام من الملف الفعلي ──────────────────────────────────

def _load_payload(source: Dict[str, Any], meta: LessonMeta) -> Dict[str, Any]:
    ws = Path(str(source.get("workspace_path"))).expanduser().resolve()
    fpath = ws / meta.file
    if meta.section == "glm":
        for les in load_glm_lessons(str(ws)):
            if les.get("slug") == meta.slug:
                return {"kind": "glm", "lesson": les, "questions": les.get("quiz") or []}
        raise StoryboardError(f"الدرس «{meta.slug}» لم يعد موجوداً في lessons.ts (Rule 27)")
    if not fpath.is_file():
        raise StoryboardError(f"ملف الدروس غاب: «{meta.file}» — لا بناء بلا ملف حقيقي")
    data = json.loads(fpath.read_text(encoding="utf-8"))
    if meta.section == "certifications":
        for les in data.get("lessons") or []:
            if les.get("slug") == meta.slug:
                return {"kind": "certifications", "lesson": les,
                        "questions": data.get("questions") or []}
        raise StoryboardError(f"الدرس «{meta.slug}» لم يعد موجوداً في {fpath.name}")
    if meta.section == "engineering":
        if data.get("guides"):
            for g in data["guides"]:
                if g.get("slug") == meta.slug:
                    return {"kind": "guide", "lesson": g, "questions": []}
        for les in data.get("lessons") or []:
            if les.get("slug") == meta.slug:
                return {"kind": "engineering", "lesson": les, "questions": les.get("quiz") or []}
        raise StoryboardError(f"الدرس «{meta.slug}» لم يعد موجوداً في {fpath.name}")
    # school
    for unit in data.get("units") or []:
        for les in unit.get("lessons") or []:
            if les.get("slug") == meta.slug:
                return {"kind": "school", "lesson": les,
                        "questions": les.get("practice") or [],
                        "grade_ar": str(data.get("gradeLabelAr") or "")}
    raise StoryboardError(f"الدرس «{meta.slug}» لم يعد موجوداً في {fpath.name}")


def _intro_outro_scenes(title: str, title_en: str, lang: str) -> tuple:
    """مشهدتا الفتح والختام بنص نطق حقيقي غير فارغ (Wave 9C — إغلاق ثغرة
    tts_text="" التي كانت تكسر الصوت العربي) — نص تحريري عام بلا ادعاءات."""
    if lang == "en" and title_en:
        intro = f"Welcome to the lesson: {title_en}. Let's go step by step."
        outro = (f"You finished the lesson: {title_en}. Review the key points, "
                 "try the practice questions, and share it with your classmates.")
        sl = "en"
    else:
        intro = f"أهلاً بيك في درس «{title}». خلينا نبدأ خطوة بخطوة بأسلوب مبسط."
        outro = (f"كده خلصنا درس «{title}». راجع النقاط الأساسية وجرّب أسئلة التطبيق، "
                 "وشارك الدرس مع زمايلك.")
        sl = "en" if lang == "en" else "ar"
    from core.lessons.tts_normalizer import normalize_for_tts  # noqa: PLC0415
    intro_sc = LessonScene("intro", "intro", INTRO_TONE,
                           tts_text=normalize_for_tts(intro, "en" if sl == "en" else "ar"),
                           screen_text=title, lang=sl)
    outro_sc = LessonScene("outro", "outro", OUTRO_TONE,
                           tts_text=normalize_for_tts(outro, "en" if sl == "en" else "ar"),
                           screen_text=title, lang=sl)
    return intro_sc, outro_sc


def build_storyboard(source: Dict[str, Any], meta: LessonMeta, lang: str = "ar",
                     aspect: str = "16:9", include_questions: bool = True,
                     max_questions: int = 2, simulator_route: str = "",
                     voice: str = "") -> LessonStoryboard:
    """بناء الـ Storyboard من درس حقيقي — الواجهة الوحيدة للراوتر والاختبار.
    Wave 9C: lang يسمح بـ both (عربي + إنجليزي) والصوت يُختار صراحةً."""
    if lang not in LANGS:
        raise StoryboardError(f"اللغة «{lang}» غير معروفة — المسموح: {LANGS}")
    if aspect not in ASPECTS:
        raise StoryboardError(f"المقاس «{aspect}» غير معروف — المسموح: {ASPECTS}")
    payload = _load_payload(source, meta)
    les = payload["lesson"]
    warn: List[str] = []
    title, tl = _lang_text(les.get("titleAr") or les.get("title"), les.get("titleEn"),
                           lang, "العنوان", [])
    sb = LessonStoryboard(
        lesson_id=meta.lesson_id, source_id=str(source.get("id") or ""),
        brand_id=str(source.get("brand_id") or ""), lang=lang, aspect=aspect,
        title=title, title_en=str(les.get("titleEn") or ""),
        voice=resolve_voice(voice, lang),
        warnings_ar=warn, question_count=len(payload.get("questions") or []),
        estimated_minutes=meta.estimated_minutes,
        simulator_route=str(simulator_route or "").strip(),
        source_file=meta.file)
    if lang == "en" and tl == "ar":
        warn.append("الدرس بلا عنوان إنجليزي حقيقي — التجربة الإنجليزية جزئية بصدق "
                    "(النصوص العربية الأصلية عُرضت كما هي، بلا ترجمة مختلقة — Rule 27)")
    if lang == "both":
        warn.append("وضع AR+EN: العناوين والمصطلحات القصيرة مزدوجة اللغة كما في الملف، "
                    "والفقرات الطويلة تبقى عربية كما هي بصدق (بلا ترجمة مختلقة)")

    kind = payload["kind"]
    if kind == "school":
        scenes = _school_scenes(les, lang, warn)
        questions = payload.get("questions") or []
        if questions and include_questions:
            scenes += _quiz_scenes(questions, lang, max_questions, warn, "سؤال تطبيقي")
    elif kind == "certifications":
        scenes = []
        for i, b in enumerate(les.get("blocks") or []):
            sc = _scene_of_block(i, b, lang, warn)
            if sc:
                scenes.append(sc)
        questions = payload.get("questions") or []
        if questions and include_questions:
            warn.append("أسئلة الشهادة على مستوى المحور كما في الملف فعلياً — "
                        "أول سؤالين معروضان بدون ربط تخميني بالدرس (Rule 27)")
            scenes += _quiz_scenes(questions, lang, max_questions, warn, "سؤال المحور")
    elif kind == "guide":
        scenes = _guide_scenes(les, lang, warn)
    elif kind == "glm":
        scenes = _glm_scenes(les, lang, warn)
        if lang == "en":
            warn.append("دروس GLM أجسامها عربية أصلاً (titleEn فقط بالإنجليزية) — "
                        "المحتوى عُرض كما هو بصدق")
        if include_questions:
            scenes += _quiz_scenes(les.get("quiz") or [], lang, max_questions, warn, "سؤال")
    else:  # engineering course lessons
        scenes = []
        for i, b in enumerate(les.get("blocks") or []):
            sc = _scene_of_block(i, b, lang, warn)
            if sc:
                scenes.append(sc)
        if include_questions:
            scenes += _quiz_scenes(les.get("quiz") or [], lang, max_questions, warn, "سؤال")

    if not scenes:
        raise StoryboardError("لا مشاهد حقيقية من هذا الدرس — البناء مرفوض بصدق (Rule 27)")
    if sb.simulator_route:
        warn.append(f"ربط محاكي حي: {sb.simulator_route} — يُفتح من المحرر عند التصوير")

    intro_sc, outro_sc = _intro_outro_scenes(sb.title, sb.title_en, lang)
    sb.scenes = [intro_sc] + scenes + [outro_sc]
    sb.tone_presets_used = sorted({s.tone_preset for s in sb.scenes})
    return sb



def storyboard_from_dict(d: Dict[str, Any]) -> LessonStoryboard:
    """إعادة بناء الـ Storyboard من JSON (بعد تعديلات المستخدم في الواجهة) —
    فشل صريح عند خرق العقد أو مشاهد فارغة (Rule 27)."""
    if not isinstance(d, dict):
        raise StoryboardError("Storyboard يجب أن يكون كائن JSON صالحاً")
    scenes: List[LessonScene] = []
    for s in d.get("scenes") or []:
        if not isinstance(s, dict):
            raise StoryboardError("مشهد غير صالح في Storyboard — كل مشهد كائن مطلوب")
        known = {k: s[k] for k in LessonScene.__dataclass_fields__ if k in s}
        known.setdefault("kind", "")
        known.setdefault("tone_preset", "")
        known.setdefault("tts_text", "")
        scenes.append(LessonScene(**known))
    sb = LessonStoryboard(
        lesson_id=str(d.get("lesson_id") or ""),
        source_id=str(d.get("source_id") or ""),
        brand_id=str(d.get("brand_id") or ""),
        lang=str(d.get("lang") or "ar"),
        aspect=str(d.get("aspect") or "16:9"),
        title=str(d.get("title") or ""),
        title_en=str(d.get("title_en") or ""),
        voice=resolve_voice(str(d.get("voice") or ""), str(d.get("lang") or "ar")),
        scenes=scenes,
        warnings_ar=[str(w) for w in (d.get("warnings_ar") or [])],
        tone_presets_used=[str(t) for t in (d.get("tone_presets_used") or [])],
        question_count=int(d.get("question_count") or 0),
        estimated_minutes=int(d.get("estimated_minutes") or 0),
        simulator_route=str(d.get("simulator_route") or ""),
        source_file=str(d.get("source_file") or ""))
    if not sb.lesson_id:
        raise StoryboardError("Storyboard بلا lesson_id — مرفوض (لا بناء بلا درس حقيقي)")
    if sb.lang not in LANGS:
        raise StoryboardError(f"اللغة «{sb.lang}» غير معروفة — المسموح: {LANGS}")
    if sb.aspect not in ASPECTS:
        raise StoryboardError(f"المقاس «{sb.aspect}» غير معروف — المسموح: {ASPECTS}")
    return sb
