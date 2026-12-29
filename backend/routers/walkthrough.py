"""backend/routers/walkthrough.py — راوتر الجولات الحية من الكود (Wave 9A — 4).
================================================================================
مسار متكامل: كود الشاشة → ScreenBlueprint → ShotList → تسجيل حي → فتح في المحرر:

  GET  /api/walkthrough/blueprints/{source_id}  — استكشاف شاشات المشروع من الكود
                                                  (قراءة فقط / 0 VRAM / 0 شبكة).
  POST /api/walkthrough/plan                    — ShotList لشاشة واحدة
                                                  (deterministic أو llm عبر العصا).
  POST /api/walkthrough/record                  — تسجيل Playwright حقيقي + فيديو
                                                  + events.json (متزامن — الجولات
                                                  مقيدة بـ 8 لقطات لتبقى تحت مهلة
                                                  البروكسي 180s بصدق).
  POST /api/walkthrough/open-in-editor          — تحويل التسجيل إلى مستند المحرر
                                                  اليدوي (Wave 8) بتوقيتات حقيقية
                                                  + مقاطع لكل لقطة إن توفر ffmpeg.

كل الفشل صادق وواضح بالعربية (Rule 27) — بلا نجاح مزيّف ولا بيانات مختلقة.
"""
from __future__ import annotations

import json
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from core.capture import walkthrough_recorder as rec
from core.capture.live_capture import public_rel_url
from core.director.editor_bridge import build_editor_doc, load_bridge_inputs
from core.director.shotlist_planner import ShotlistError, plan_shotlist
from core.harvester import sources as src_reg
from core.inspector.registry import find_blueprint, inspect_project
from core.vram_baton import VRAMBaton

from backend.jobs import BATON, start_job

walkthrough_router = APIRouter(prefix="/api/walkthrough", tags=["walkthrough"])


class PlanRequest(BaseModel):
    source_id: str
    screen_id: str
    goal_ar: str = ""
    aspect: Literal["16:9", "9:16"] = "16:9"
    mode: Literal["deterministic", "llm"] = "deterministic"


class RecordRequest(BaseModel):
    source_id: str
    shotlist: Dict[str, Any]
    viewport: Literal["desktop", "mobile"] = "desktop"


class OpenInEditorRequest(BaseModel):
    record_dir: str                    # مجلد الخرج من /record (shotlist.json + events.json)
    cut_clips: bool = True             # مقاطع لكل لقطة — تحتاج ffmpeg محلياً


def _get_source(source_id: str) -> Dict[str, Any]:
    try:
        return src_reg.get_source(source_id)
    except src_reg.SourceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _blueprint(source_id: str, screen_id: str) -> Dict[str, Any]:
    source = _get_source(source_id)
    try:
        inspected = inspect_project(source)
        return find_blueprint(inspected, screen_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@walkthrough_router.get("/blueprints/{source_id}")
def list_blueprints(source_id: str) -> Dict[str, Any]:
    """استكشاف الشاشات من كود المشروع — قراءة فقط، بلا VRAM ولا شبكة."""
    source = _get_source(source_id)
    try:
        return inspect_project(source)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _llm_via_baton() -> Any:
    """دالة محادثة واحدة تعمل حصراً داخل بروتوكول العصا: تحميل ← سؤال ← تفريغ."""
    baton = VRAMBaton()

    def _chat(messages: Any) -> str:
        BATON.set("llm")
        try:
            res = baton.chat_and_release(messages, temperature=0.5, max_tokens=1600)
            return str(res.get("content") or "")
        finally:
            BATON.set("idle")

    return _chat


@walkthrough_router.post("/plan")
def plan(req: PlanRequest) -> Dict[str, Any]:
    """ShotList لشاشة واحدة — selectors من الـ Blueprint حصراً والباقي يُسقَط بصدق."""
    bp = _blueprint(req.source_id, req.screen_id)
    try:
        shotlist = plan_shotlist(
            bp, goal_ar=req.goal_ar, aspect=req.aspect, mode=req.mode,
            llm_chat=_llm_via_baton() if req.mode == "llm" else None)
    except (ShotlistError, RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"shotlist": shotlist}


@walkthrough_router.post("/record")
def record(req: RecordRequest) -> Dict[str, Any]:
    """تسجيل حي متزامن — يعيد مسار الفيديو + events.json + ملخص النجاح/الفشل."""
    if not req.shotlist.get("shots"):
        raise HTTPException(status_code=422,
                            detail="ShotList بلا لقطات — خطّط السكريبت أولاً (Rule 27)")
    source = _get_source(req.source_id)
    if not source.get("live_url"):
        raise HTTPException(status_code=422,
                            detail=f"المصدر «{req.source_id}» بلا live_url — "
                                   "التسجيل الحي يحتاج رابطاً حياً مسجّلاً")
    out_dir = rec.record_dir(source)
    try:
        payload = rec.execute_shotlist(source, req.shotlist, req.viewport, out_dir)
    except rec.LiveCaptureError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    payload["dir"] = str(out_dir)
    return payload


@walkthrough_router.post("/open-in-editor")
def open_in_editor(req: OpenInEditorRequest) -> Dict[str, Any]:
    """تحويل التسجيل إلى مستند المحرر اليدوي (Wave 8) — توقيتات + مقاطع حقيقية."""
    try:
        data = load_bridge_inputs(req.record_dir)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    shotlist, events, rdir = data["shotlist"], data["events"], data["dir"]
    video_url = ""
    for name in ("walkthrough.mp4", "walkthrough.webm"):
        p = rdir / name
        if p.is_file():
            video_url = public_rel_url(rdir, name)
            break
    clip_urls: Dict[str, str] = {}
    cut_warnings: list[str] = []
    if req.cut_clips:
        clips = rec.cut_shot_clips(rdir / "walkthrough.mp4", events, rdir / "clips")
        for sid, path in clips.items():
            clip_urls[sid] = public_rel_url(rdir / "clips", Path(path).name)
        if events and not clips:
            cut_warnings.append("ffmpeg غير متاح أو فشل التقطيع — المشاهد نصية بصدق "
                                "والفيديو الكامل متاح للمعاينة")
    try:
        bridge = build_editor_doc(shotlist, events, clip_urls, video_url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    bridge["warnings_ar"] = (bridge.get("warnings_ar") or []) + cut_warnings
    bridge["record_dir"] = str(rdir)
    bridge["video_url"] = video_url
    return bridge


# إبقاء استيراد start_job صريحاً للتوسعة المستقبلية (مهام طويلة إن طلب المالك) —
# الراوتر الحالي متزامن عمداً لأن الجولات مقيدة بـ 8 لقطات تحت مهلة البروكسي.
_ = start_job
_ = BATON
