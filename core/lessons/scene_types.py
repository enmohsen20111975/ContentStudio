"""scene_types.py — عقد مصنع الدروس المشترك (Wave 9B — Rule 28: نسخة واحدة).
================================================================================
LessonScene/LessonStoryboard + ثوابت الخريطة القانونية + المساعدات المشتركة
(المدة التقديرية، تقسيم الجمل، الصدق اللغوي) — يستخدمها الباني وبناة المشاهد
ومحوّل المحرر حصراً بلا أي تكرار.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional, Tuple

TONE_BY_BLOCK: Dict[str, str] = {
    "heading": "confident_intro", "paragraph": "calm_explain",
    "formula": "slow_formula", "worked-example": "step_by_step",
    "exam-tip": "urgent_tip", "callout": "crisp_recap",
    "key-points": "crisp_recap", "list": "crisp_recap",
    "mind-map": "crisp_recap", "diagram": "calm_explain",
}
INTRO_TONE, OUTRO_TONE = "confident_intro", "warm_cta"
QUIZ_TONE, ANSWER_TONE = "quiz_hook", "confident_intro"
EXAM_TRAP = {"ar": "فخ الامتحان!", "en": "Exam Trap!"}
VOICE_BY_LANG = {"ar": "habibi-eg", "en": "en-US-AndrewNeural"}
ASPECTS = ("16:9", "9:16", "1:1")
_QUIZ_THINKING_SEC = 2.5      # وقفة التفكير المقدسة في سيناريو السؤال
_LETTERS_AR = ("أ", "ب", "ج", "د")


class StoryboardError(ValueError):
    """فشل بناء صريح برسالة عربية (Rule 27)."""


@dataclass
class LessonScene:
    id: str
    kind: str
    tone_preset: str
    tts_text: str
    screen_text: str = ""
    screen_lines: List[str] = field(default_factory=list)
    formula: str = ""
    options: List[str] = field(default_factory=list)
    correct_index: int = -1
    explanation: str = ""
    reference: str = ""
    duration_hint_sec: float = 4.0
    warnings_ar: List[str] = field(default_factory=list)
    lang: str = "ar"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class LessonStoryboard:
    lesson_id: str
    source_id: str
    brand_id: str
    lang: str
    aspect: str
    title: str
    title_en: str = ""
    scenes: List[LessonScene] = field(default_factory=list)
    warnings_ar: List[str] = field(default_factory=list)
    tone_presets_used: List[str] = field(default_factory=list)
    question_count: int = 0
    estimated_minutes: int = 0
    simulator_route: str = ""
    source_file: str = ""

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        d["scenes"] = [s.to_dict() for s in self.scenes]
        return d


def _dur_hint(tts: str, tone: str, min_sec: float = 3.0) -> float:
    """مدة تقديرية صادقة (تُعدَّل في المحرر) — كلمات × 0.42ث + وقفتا النبرة."""
    from core.audio.tone_presets import get_preset  # noqa: PLC0415
    p = get_preset(tone)
    words = len((tts or "").split())
    return round(max(min_sec, words * 0.42 + (p.pause_before_ms + p.pause_after_ms) / 1000.0), 1)


def _split_sentences(text: str, limit: int = 3) -> List[str]:
    parts = [p.strip() for p in re.split(r"[.؟!\n]+", text or "") if p.strip()]
    return parts[:limit]


def _lang_text(ar: str, en: str, lang: str, kind: str,
               scene_warn: List[str]) -> Tuple[str, str]:
    """اختيار النص بالصدق اللغوي — en بلا حقل حقيقي يعيد العربي مع تحذير صريح."""
    ar = str(ar or "").strip()
    en = str(en or "").strip()
    if lang == "en" and en:
        return en, "en"
    if lang == "en" and ar:
        scene_warn.append(f"«{kind}» بلا نص إنجليزي حقيقي في الملف — عُرض العربي الأصلي "
                          "بلا ترجمة مختلقة (Rule 27)")
        return ar, "ar"
    return ar, "ar"
