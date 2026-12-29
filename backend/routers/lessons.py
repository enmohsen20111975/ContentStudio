"""backend/routers/lessons.py — راوتر مصنع الدروس (Wave 9B — محدّث Wave 9C).
================================================================================
الخط المتكامل بضغطات: فهرس الدروس الحقيقية ← معاينة/تحرير المشاهد ← فتح في
المحرر اليدوي مع الهوية الكاملة (لوجو + اسم + رابط + ألوان) والنبرات المحفوظة:

  GET  /api/lessons/catalog/{source_id}    — فهرس الدروس (قراءة فقط / 0 VRAM / 0 شبكة)
  GET  /api/lessons/brand-logo/{source_id} — اللوجو الحقيقي من المشروع المالك
                                             (قراءة فقط + حارس traversal صارم)
  GET  /api/lessons/tones                  — النبرات الثمانية القياسية
  POST /api/lessons/storyboard             — درس واحد → LessonStoryboard
                                             (lang ar|en|both / صوت صريح /
                                              أسئلة / ربط محاكي)
  POST /api/lessons/open-in-editor         — Storyboard (بعد تعديلات المستخدم)
                                             → مستند المحرر اليدوي (Wave 8)
  GET  /api/lessons/chapters/{slug}        — فصول الفيديو الثلاثة (Wave 9C):
                                             chapters.json + vtt + youtube

كل الفشل صادق وواضح بالعربية (Rule 27) — بلا نجاح مزيّف ولا بيانات مختلقة.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from core.audio.tone_presets import TonePresetError, list_presets
from core.brands.identity import IdentityError, resolve_identity
from core.lessons.catalog import CatalogError, find_lesson, list_catalog
from core.lessons.chapters_export import load_chapters
from core.lessons.honesty import HonestyError
from core.lessons.storyboard_builder import (StoryboardError, build_storyboard,
                                             lesson_storyboard_to_editor_project,
                                             storyboard_from_dict)

from core.harvester import sources as src_reg

lessons_router = APIRouter(prefix="/api/lessons", tags=["lessons"])

ROOT = Path(__file__).resolve().parent.parent.parent
MEDIA_EXPORT_DIR = ROOT / "media" / "export"

_LOGO_MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
              ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml"}


def _get_source(source_id: str) -> Dict[str, Any]:
    try:
        return src_reg.get_source(source_id)
    except src_reg.SourceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _identity(source_id: str):
    try:
        return resolve_identity(source_id)
    except IdentityError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@lessons_router.get("/catalog/{source_id}")
def get_catalog(source_id: str) -> Dict[str, Any]:
    """فهرس الدروس الحقيقية للمصدر — قراءة فقط، بلا VRAM ولا شبكة."""
    source = _get_source(source_id)
    try:
        return list_catalog(source)
    except CatalogError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@lessons_router.get("/brand-logo/{source_id}")
def brand_logo(source_id: str) -> FileResponse:
    """خدمة اللوجو الحقيقي من مجلد المشروع المالك — قراءة فقط وحارس مسارات مزدوج."""
    identity = _identity(source_id)
    if not identity.logo_path:
        raise HTTPException(status_code=404, detail=(
            f"لا لوجو متاح للمصدر «{source_id}» — {identity.logo_note_ar or 'لا مرشح لوجو في brand.json'}"))
    p = Path(identity.logo_path)
    if not p.is_file():
        raise HTTPException(status_code=404, detail="ملف اللوجو المسجل اختفى — أعد الفحص بصدق")
    ws = Path(str(_get_source(source_id).get("workspace_path") or "")).expanduser().resolve()
    if not ws.is_dir() or not p.resolve().is_relative_to(ws):  # حارس ثانوي صارم
        raise HTTPException(status_code=422, detail="مسار اللوجو خارج مجلد المشروع — مرفوض (حماية المسارات)")
    mime = _LOGO_MIME.get(p.suffix.lower())
    if not mime:
        raise HTTPException(status_code=422, detail=f"صيغة لوجو غير مدعومة «{p.suffix}»")
    return FileResponse(str(p), media_type=mime,
                        headers={"Cache-Control": "public, max-age=3600"})


@lessons_router.get("/identity/{source_id}")
def identity_of(source_id: str) -> Dict[str, Any]:
    """بطاقة الهوية الحية للمصدر (اسم/رابط/ألوان/لوجو) — من brand.json الحقيقي."""
    return _identity(source_id).to_dict()


@lessons_router.get("/tones")
def tones() -> Dict[str, Any]:
    """النبرات الثمانية القياسية بمعاملاتها الحرفية (لعرضها في الواجهة)."""
    return {"presets": list_presets()}


class StoryboardRequest(BaseModel):
    source_id: str
    lesson_id: str
    lang: str = Field(default="ar", pattern="^(ar|en|both)$")
    aspect: str = Field(default="16:9", pattern="^(16:9|9:16|1:1)$")
    include_questions: bool = True
    max_questions: int = Field(default=2, ge=0, le=4)
    simulator_route: str = ""
    voice: str = Field(default="", pattern="^(habibi-eg|edge-tts)?$")


@lessons_router.post("/storyboard")
def storyboard(req: StoryboardRequest) -> Dict[str, Any]:
    """درس حقيقي واحد → LessonStoryboard بالخريطة القانونية blocks→scenes."""
    source = _get_source(req.source_id)
    try:
        meta = find_lesson(source, req.lesson_id)
    except CatalogError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    try:
        sb = build_storyboard(source, meta, lang=req.lang, aspect=req.aspect,
                              include_questions=req.include_questions,
                              max_questions=req.max_questions,
                              simulator_route=req.simulator_route,
                              voice=req.voice)
    except (StoryboardError, HonestyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"storyboard": sb.to_dict(),
            "identity": _identity(req.source_id).to_dict()}


class OpenInEditorRequest(BaseModel):
    source_id: str
    storyboard: Dict[str, Any]


@lessons_router.post("/open-in-editor")
def open_in_editor(req: OpenInEditorRequest) -> Dict[str, Any]:
    """Storyboard (بعد تعديلات المستخدم) → مستند المحرر اليدوي مع الهوية والنبرات."""
    source = _get_source(req.source_id)
    identity = _identity(req.source_id)
    try:
        sb = storyboard_from_dict(req.storyboard)
        if sb.source_id and sb.source_id != req.source_id:
            raise StoryboardError(
                f"الـ Storyboard يعود لمصدر آخر «{sb.source_id}» — غير متطابق مع «{req.source_id}»")
    except (StoryboardError, KeyError, TypeError) as exc:
        raise HTTPException(status_code=422, detail=f"Storyboard غير صالح: {exc}") from exc
    try:
        project = lesson_storyboard_to_editor_project(sb, identity)
    except (HonestyError, StoryboardError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    project["aspect"] = sb.aspect
    return project


@lessons_router.get("/chapters/{slug}")
def chapters(slug: str) -> Dict[str, Any]:
    """فصول الفيديو الثلاثة (Wave 9C — المخرج 5): chapters.json + vtt +
    youtube_timestamps من media/export — روابط تحميل عبر البروكسي القانوني."""
    try:
        data = load_chapters(slug, MEDIA_EXPORT_DIR)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not data.get("found"):
        raise HTTPException(status_code=404, detail=(
            f"لا فصول محفوظة للدرس «{slug}» في media/export — صدّر الفيديو أولاً "
            "من سكريبت الأتمتة أو المحرر"))
    return data
