"""editor_project.py — Storyboard → مستند المحرر اليدوي (Wave 9B، عقد Wave 8).
================================================================================
يحوّل LessonStoryboard إلى مستند AdScene/AdElement متوافق حرفياً مع عقد Wave 8
مع حقن تلقائي: اللوجو الحقيقي + Watermark + اسم المنصة + الرابط الرسمي + النبرة
لكل مشهد (حقل tone الاختياري الجديد) — وحراس الصدق قبل التسليم حصراً.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from core.lessons.honesty import assert_lessons_honest
from core.lessons.scene_types import (ANSWER_TONE, EXAM_TRAP, INTRO_TONE,
                                      OUTRO_TONE, LessonScene,
                                      LessonStoryboard, VOICE_BY_LANG,
                                      _LETTERS_AR)

def _text_el(text: str, y: int, size: int, color: str, weight: int = 800,
             align: str = "center", entrance: str = "rise") -> Dict[str, Any]:
    return {"type": "text", "text": text, "x": 90, "y": y, "width": 900,
            "fontSize": size, "fontWeight": weight, "color": color,
            "align": align, "entrance": entrance}


def _logo_el(identity: Any, y: int = 220, size: int = 200) -> Optional[Dict[str, Any]]:
    if not getattr(identity, "logo_path", ""):
        return None
    return {"type": "image", "src": identity.logo_url, "x": (1080 - size) // 2,
            "y": y, "width": size, "height": size, "fit": "contain", "radius": 24,
            "entrance": "pop"}


def _watermark_el(identity: Any, lang: str) -> Optional[Dict[str, Any]]:
    """علامة مائية: اللوجو الصغير إن وجد وإلا اسم المنصة — أسفل يسار كل مشهد محتوى."""
    if getattr(identity, "logo_path", ""):
        return {"type": "image", "src": identity.logo_url, "x": 40, "y": 1770,
                "width": 120, "height": 120, "fit": "contain", "radius": 16,
                "entrance": "none"}
    name = identity.name_en if lang == "en" else identity.name_ar
    return _text_el(name, 1780, 30, "#94a3b8", weight=700, entrance="none")


def _content_scene(sb: LessonStoryboard, s: LessonScene, identity: Any) -> Dict[str, Any]:
    pal = identity.palette
    bg = pal.get("bg", "#0b1220")
    primary = pal.get("primary", "#10b981")
    amber = pal.get("warning", "#f59e0b")
    els: List[Dict[str, Any]] = []
    wm = _watermark_el(identity, s.lang)
    title = s.screen_text or sb.title
    if s.kind == "quiz":
        els.append(_text_el(title, 300, 46, "#f8fafc", 900))
        for i, o in enumerate(s.options[:4]):
            els.append(_text_el(f"{_LETTERS_AR[i]}) {o}", 640 + i * 210, 40, "#e2e8f0", 700,
                                entrance="fade"))
        if wm:
            els.append(wm)
        return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
                "backgroundGradient": "#0f172a", "durationInFrames": max(30, int(s.duration_hint_sec * 30)),
                "elements": els, "narration": s.tts_text, "text": title,
                "tone": s.tone_preset, "transition": "fade"}
    if s.kind == "answer":
        els.append(_text_el(title, 320, 52, primary, 900))
        for i, ln in enumerate(s.screen_lines[:3]):
            els.append(_text_el(ln, 560 + i * 190, 36, "#cbd5e1", 600, entrance="fade"))
        if s.reference:
            els.append(_text_el(f"المرجع: {s.reference}", 1480, 28, "#94a3b8", 600,
                                entrance="none"))
        if wm:
            els.append(wm)
        return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
                "backgroundGradient": "#0f172a",
                "durationInFrames": max(30, int(s.duration_hint_sec * 30)),
                "elements": els, "narration": s.tts_text, "text": title,
                "tone": s.tone_preset, "transition": "fade"}
    if s.kind == "formula":
        els.append(_text_el(sb.title if s.lang != "en" else sb.title_en or sb.title,
                            560, 44, "#e2e8f0", 700))
        els.append(_text_el(s.formula, 860, 88, primary, 900, entrance="zoom-in"))
        if wm:
            els.append(wm)
        return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
                "backgroundGradient": "#0f172a",
                "durationInFrames": max(30, int(s.duration_hint_sec * 30)),
                "elements": els, "narration": s.tts_text, "text": s.formula,
                "tone": s.tone_preset, "transition": "zoom"}
    if s.kind == "exam-tip":
        els.append(_text_el(EXAM_TRAP["en"] if s.lang == "en" else EXAM_TRAP["ar"],
                            360, 72, amber, 900, entrance="pop"))
        for i, ln in enumerate(s.screen_lines[:3]):
            els.append(_text_el(ln, 620 + i * 180, 38, "#fde68a", 700, entrance="fade"))
        if wm:
            els.append(wm)
        return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
                "backgroundGradient": "#1c1408",
                "durationInFrames": max(30, int(s.duration_hint_sec * 30)),
                "elements": els, "narration": s.tts_text, "text": title,
                "tone": s.tone_preset, "transition": "wipe"}
    # heading / paragraph / list / key-points
    els.append(_text_el(title, 280, 50, primary, 900))
    for i, ln in enumerate(s.screen_lines[:5]):
        els.append(_text_el(ln, 560 + i * 170, 34, "#e2e8f0", 600, entrance="fade"))
    if wm:
        els.append(wm)
    return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
            "backgroundGradient": "#0f172a",
            "durationInFrames": max(30, int(s.duration_hint_sec * 30)),
            "elements": els, "narration": s.tts_text, "text": title,
            "tone": s.tone_preset, "transition": "fade"}


def _worked_scene(sb: LessonStoryboard, s: LessonScene, identity: Any) -> Dict[str, Any]:
    """مثال محلول ببطاقات الخطوات الأربع المتسلسلة (Wave 9C — المخرج 2):
    المعطيات ← القانون ← التعويض ← الناتج النهائي (مُبرز بلون العلامة)."""
    pal = identity.palette
    primary = pal.get("primary", "#10b981")
    bg = pal.get("bg", "#0b1220")
    els: List[Dict[str, Any]] = []
    wm = _watermark_el(identity, s.lang)
    els.append(_text_el(s.screen_text or "مثال محلول", 240, 44, primary, 900))
    steps = s.steps or [{"title_ar": "الخطوات", "text": ln}
                        for ln in s.screen_lines[:4]]
    y = 470
    for i, st in enumerate(steps[:4]):
        is_answer = str(st.get("key")) == "answer"
        els.append(_text_el(
            f"{i + 1}. {st.get('title_ar')}: {st.get('text')}",
            y, 36 if is_answer else 33,
            primary if is_answer else "#e2e8f0",
            900 if is_answer else 600, entrance="fade"))
        y += 300
    if wm:
        els.append(wm)
    return {"id": f"{sb.lesson_id}_{s.id}", "background": bg,
            "backgroundGradient": "#0f172a",
            "durationInFrames": max(60, int(s.duration_hint_sec * 30)),
            "elements": els, "narration": s.tts_text,
            "text": s.screen_text or "مثال محلول", "tone": s.tone_preset,
            "transition": "fade"}



def lesson_storyboard_to_editor_project(storyboard: LessonStoryboard, identity: Any,
                                        video_clips: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    """Storyboard → مستند المحرر اليدوي — حراس الصدق قبل التسليم حصراً."""
    texts = [(s.tts_text or s.screen_text, s.id) for s in storyboard.scenes
             if (s.tts_text or s.screen_text)]
    assert_lessons_honest(texts, brand_id=identity.brand_id,
                          display_url=identity.display_url)
    lang = storyboard.lang
    pal = identity.palette
    intro_els: List[Dict[str, Any]] = []
    lg = _logo_el(identity)
    if lg:
        intro_els.append(lg)
    else:
        intro_els.append(_text_el(identity.name_ar, 300, 64, pal["primary"], 900))
    intro_els.append(_text_el(identity.name_en, 480, 34, "#94a3b8", 700))
    intro_els.append(_text_el(storyboard.title, 760, 60, "#f8fafc", 900, entrance="zoom-in"))
    if identity.display_url:
        intro_els.append(_text_el(identity.display_url, 1560, 36, pal["primary"], 800,
                                  entrance="fade"))
    intro_scene = {"id": f"{storyboard.lesson_id}_intro", "background": pal.get("bg", "#060d18"),
                   "backgroundGradient": "#0f172a", "durationInFrames": 150,
                   "elements": intro_els, "narration": "",
                   "text": storyboard.title, "tone": INTRO_TONE, "transition": "none"}

    outro_els: List[Dict[str, Any]] = []
    lg2 = _logo_el(identity, y=300)
    if lg2:
        outro_els.append(lg2)
    cta = identity.default_cta_en if lang == "en" and identity.default_cta_en else identity.default_cta
    disc = identity.disclaimer_en if lang == "en" and identity.disclaimer_en else identity.disclaimer_ar
    outro_els.append(_text_el(identity.name_ar if lang == "ar" else identity.name_en,
                              700, 56, pal["primary"], 900))
    if cta:
        outro_els.append(_text_el(cta, 900, 44, "#f8fafc", 800, entrance="rise"))
    if identity.display_url:
        outro_els.append(_text_el(identity.display_url, 1120, 48, pal.get("secondary", pal["primary"]),
                                  900, entrance="pop"))
    if disc:
        outro_els.append(_text_el(disc, 1500, 28, "#94a3b8", 600, entrance="fade"))
    outro_scene = {"id": f"{storyboard.lesson_id}_outro", "background": pal.get("bg", "#060d18"),
                   "backgroundGradient": "#0f172a", "durationInFrames": 150,
                   "elements": outro_els, "narration": "",
                   "text": cta or identity.name_ar, "tone": OUTRO_TONE, "transition": "fade"}

    scenes = [intro_scene]
    for s in storyboard.scenes:
        if s.kind in ("intro", "outro"):
            continue
        if s.kind == "worked-example":
            scenes.append(_worked_scene(storyboard, s, identity))
        else:
            scenes.append(_content_scene(storyboard, s, identity))
    scenes.append(outro_scene)

    # Wave 9C — سرد الفتح/الختام من مشهدي الـ Storyboard الحقيقيين (بلا فراغ)
    sb_narr = {s.id: s.tts_text for s in storyboard.scenes if s.kind in ("intro", "outro")}
    intro_scene["narration"] = sb_narr.get("intro", "") or intro_scene.get("narration", "")
    outro_scene["narration"] = sb_narr.get("outro", "") or outro_scene.get("narration", "")
    voiceover = "\n".join(str(sc.get("narration") or "").strip()
                          for sc in scenes).strip()
    doc = {
        "name": f"درس: {storyboard.title} — {identity.name_ar}",
        "voice": storyboard.voice or VOICE_BY_LANG.get(lang, "habibi-eg"),
        "voiceoverText": voiceover,
        "music": None,
        "scenes": scenes,
        "aspect": storyboard.aspect,
        "projectId": storyboard.lesson_id,
    }
    return {"editor_doc": doc,
            "scene_tones": {str(sc.get("id")): str(sc.get("tone") or "")
                            for sc in scenes},
            "brand_identity": identity.to_dict(),
            "warnings_ar": list(storyboard.warnings_ar)}
