"""marketing.py — موجّه «مدير التسويق» (Wave 4 — المخرج 4.5 / FastAPI APIRouter).
================================================================================
كل نقاط مدير التسويق تحت `/api/marketing` — مفصولة عن backend/server.py (SRP —
دستور المادة 8) وتتشارك معه backend/jobs.py بلا استيراد دائري:

  GET  /overview                       — جرد حي للمشروعين + مكتبة الوسائط.
  GET  /library                        — سرد كل مجلدات media/ الموحدة.
  POST /library/upload                 — رفع إلى style-reference|voices|music|raw-video.
  GET  /library/file/{folder}/{name}   — تقديم ملف وسائط (معاينة/تحميل).
  POST /library/analyze-style          — hyperframes measure → style_dna.json.
  GET  /campaigns · POST /generate · GET/{id} · DELETE /{id}
  POST /campaigns/{id}/run             — الطابور التسلسلي (SSE + إيقاف آمن).
  POST /campaigns/{id}/cancel          — علم إيقاف بين العناصر.
  PATCH /campaigns/{id}/items/{item_id} — ready↔published / aspect.
  POST /campaigns/{id}/items/{item_id}/publish-telegram — بضغطة المالك حصراً.

قواعد ملزمة: قراءة فقط على المشاريع الخارجية، حراس الصدق قبل أي نص عام،
والنشر قرار المالك وحده (دستور المادة 10).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from backend.jobs import start_job
from core.marketing import batch_runner, campaign_planner, publish_kit, thumbnail_gen  # noqa: F401
from core.media import studio_library

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"

router = APIRouter(prefix="/api/marketing", tags=["marketing"])


def _err(status: int, message_ar: str) -> HTTPException:
    return HTTPException(status_code=status, detail=message_ar)


class GenerateRequest(BaseModel):
    target_items: int = Field(default=10, ge=7, le=14)


class RunRequest(BaseModel):
    item_ids: List[str]
    render_engine: str = "remotion"          # remotion | hyperframes
    style_ref: Optional[str] = None          # اسم فيديو في media/style-reference
    voice_file: Optional[str] = None         # اسم كليب في media/voices
    voice_engine: str = "habibi_clone"       # habibi_clone | edge_tts (فشل Edge → Habibi تلقائياً)
    music_file: Optional[str] = None         # اسم ملف في media/music (مزامنة الضربات)
    llm_mode: Literal["fast", "quality", "deterministic"] = "fast"  # مبدّل السرعة (Wave 5)
    # Wave 7.5 — الستايل البصري: auto (تدوير بلا تكرار) أو أحد الستايلات الأربعة
    visual_style: Literal["auto", "viral_photo_clean", "editorial_infographic",
                          "browser_spotlight", "agency_kinetic"] = "auto"


class ItemPatch(BaseModel):
    status: Optional[str] = None             # draft | ready | published
    aspect: Optional[str] = None
    params: Optional[Dict[str, Any]] = None


class TelegramRequest(BaseModel):
    message: str = ""                        # نص مخصص — الافتراضي من publish_kit.json


# ── الجرد الحي والمكتبة ─────────────────────────────────────────────────────

@router.get("/overview")
def marketing_overview() -> Dict[str, Any]:
    from core.connectors import glm_investment, m2y_education  # noqa: PLC0415

    m2y = m2y_education.collect_marketing_facts()
    glm = glm_investment.collect_glm_facts()
    return {
        "m2y_education": {
            "available": bool(m2y.get("available")),
            "workspace": m2y.get("workspace_path") or "",
            "certifications_available": m2y.get("certifications_available", 0),
            "certifications_total": len(m2y.get("certifications") or []),
            "school_lessons": m2y.get("school_lessons_count", 0),
            "simulators": len((m2y.get("engines") or {}).get("simulators") or []),
            "free_tools": len((m2y.get("engines") or {}).get("free_tools") or []),
            "missing_reason": m2y.get("missing_reason", ""),
        },
        "glm_investment": {
            "available": bool(glm.get("available")),
            "workspace": glm.get("workspace_path") or "",
            "market_pulse_live": bool(glm.get("available")),
            "milestones": len(glm.get("milestones") or []),
            "canonical_cta": glm.get("canonical_cta"),
            "missing_reason": glm.get("missing_reason", ""),
        },
        "library": {
            "style_reference": len(studio_library.list_folder("style-reference")),
            "voices": len(studio_library.list_voice_clips()),
            "music": len(studio_library.list_folder("music")),
            "raw_video": len(studio_library.list_folder("raw-video")),
            "export": len(studio_library.list_folder("export")),
        },
        "campaigns": len(campaign_planner.list_campaigns()),
    }


@router.get("/library")
def library_all() -> Dict[str, Any]:
    data = studio_library.library_overview()
    data["voices"] = studio_library.list_voice_clips()
    return data


@router.post("/library/upload")
async def library_upload(folder: str, file: UploadFile = File(...)) -> Dict[str, Any]:
    data = await file.read()
    try:
        return studio_library.upload_item(folder, file.filename or "", data)
    except ValueError as exc:
        raise _err(415, str(exc)) from exc


@router.get("/library/file/{folder}/{name}")
def library_file(folder: str, name: str) -> FileResponse:
    try:
        f = studio_library.resolve_library_item(folder, name)
    except ValueError as exc:
        raise _err(404, str(exc)) from exc
    media_types = {".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
                   ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg"}
    return FileResponse(str(f), media_type=media_types.get(f.suffix.lower(), "application/octet-stream"),
                        filename=f.name)


@router.post("/library/analyze-style")
def analyze_style(payload: Dict[str, Any]) -> Dict[str, Any]:
    name = str(payload.get("name") or "").strip()
    if not name:
        raise _err(422, "حدد اسم الفيديو المرجعي من المكتبة أولاً")
    try:
        video = studio_library.resolve_library_item("style-reference", name)
        dna = studio_library.analyze_style_reference(video)
    except ValueError as exc:
        raise _err(422, str(exc)) from exc
    except (OSError, RuntimeError) as exc:
        raise _err(502, f"فشل تحليل الإستايل فعلياً: {type(exc).__name__}: {exc}") from exc
    return {"ok": True, "style_dna": dna}


# ── الحملات ─────────────────────────────────────────────────────────────────

@router.get("/campaigns")
def campaigns_list() -> Dict[str, Any]:
    return {"campaigns": campaign_planner.list_campaigns()}


@router.post("/campaigns/generate")
def campaigns_generate(req: GenerateRequest) -> Dict[str, Any]:
    try:
        campaign = campaign_planner.generate_weekly_campaign(target_items=req.target_items)
    except (OSError, ValueError) as exc:
        raise _err(502, f"فشل توليد الحملة فعلياً: {type(exc).__name__}: {exc}") from exc
    return {"ok": True, "campaign": campaign}


@router.get("/campaigns/{campaign_id}")
def campaign_detail(campaign_id: str) -> Dict[str, Any]:
    try:
        return campaign_planner.load_campaign(campaign_id)
    except ValueError as exc:
        raise _err(404, str(exc)) from exc


@router.delete("/campaigns/{campaign_id}")
def campaign_delete(campaign_id: str) -> Dict[str, Any]:
    try:
        return {"ok": True, "deleted": campaign_planner.delete_campaign(campaign_id)}
    except ValueError as exc:
        raise _err(404, str(exc)) from exc


@router.post("/campaigns/{campaign_id}/run")
def campaigns_run(campaign_id: str, req: RunRequest) -> Dict[str, Any]:
    try:
        campaign_planner.load_campaign(campaign_id)  # تحقق مبكر 404
    except ValueError as exc:
        raise _err(404, str(exc)) from exc

    def run(job) -> Dict[str, Any]:  # type: ignore[no-untyped-def]
        return batch_runner.run_selected_items(
            campaign_id, req.item_ids, req.model_dump(), job)

    job = start_job("marketing-batch", run)
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


@router.post("/campaigns/{campaign_id}/cancel")
def campaigns_cancel(campaign_id: str) -> Dict[str, Any]:
    try:
        campaign_planner.load_campaign(campaign_id)
    except ValueError as exc:
        raise _err(404, str(exc)) from exc
    batch_runner.request_cancel(campaign_id)
    return {"ok": True, "message_ar": "علم الإيقاف مرفوع — يكتمل العنصر الجاري ولا يبدأ ما بعده (إيقاف آمن)"}


@router.patch("/campaigns/{campaign_id}/items/{item_id}")
def campaign_item_patch(campaign_id: str, item_id: str, patch: ItemPatch) -> Dict[str, Any]:
    try:
        updated = campaign_planner.update_item(campaign_id, item_id, patch.model_dump(exclude_none=True))
    except ValueError as exc:
        raise _err(422, str(exc)) from exc
    return {"ok": True, "item": updated}


@router.post("/campaigns/{campaign_id}/items/{item_id}/publish-telegram")
def campaign_item_telegram(campaign_id: str, item_id: str, req: TelegramRequest) -> Dict[str, Any]:
    """إرسال تليجرام — بضغطة المالك الصريحة حصراً (دستور المادة 10)."""
    try:
        campaign = campaign_planner.load_campaign(campaign_id)
    except ValueError as exc:
        raise _err(404, str(exc)) from exc
    item = next((it for it in campaign.get("items") or [] if it.get("id") == item_id), None)
    if not item:
        raise _err(404, f"العنصر غير موجود في الحملة: {item_id}")
    project = item.get("project") or {}
    rel_dir = str(project.get("rel_dir") or "")
    message = str(req.message or "").strip()
    if not message and rel_dir:
        kit_file = OUTPUTS_DIR / rel_dir / "publish_kit.json"
        if kit_file.is_file():
            try:
                kit = json.loads(kit_file.read_text(encoding="utf-8"))
                message = str((kit.get("platforms") or {}).get("telegram", {}).get("post") or "")
            except json.JSONDecodeError:
                message = ""
    if not message:
        message = str(item.get("title_ar") or "محتوى جديد من ContentStudio")
    result = publish_kit.send_to_telegram(message)
    return {"ok": bool(result.get("ok")), "sent": bool(result.get("sent")),
            "message_ar": result.get("message_ar"), "item_id": item_id}


@router.get("/campaigns/{campaign_id}/items/{item_id}/export-zip")
def campaign_item_export_zip(campaign_id: str, item_id: str) -> FileResponse:
    """📦 باقة النشر ZIP للموبايل لعنصر حملة (Wave 7) — 404 عربي صادق إن لم
    يُنتج الفيديو بعد."""
    from core.marketing.export_zip import ZIP_NAME, build_publish_zip  # noqa: PLC0415

    try:
        campaign = campaign_planner.load_campaign(campaign_id)
    except ValueError as exc:
        raise _err(404, str(exc)) from exc
    item = next((it for it in campaign.get("items") or [] if it.get("id") == item_id), None)
    if not item:
        raise _err(404, f"العنصر غير موجود في الحملة: {item_id}")
    rel_dir = str(((item.get("project") or {}).get("rel_dir")) or "")
    pdir = OUTPUTS_DIR / rel_dir if rel_dir else None
    kit_file = (pdir / "publish_kit.json") if pdir else None
    if kit_file is None or not kit_file.is_file():
        raise _err(404, "لم يُنتج الفيديو بعد لهذا العنصر — لا باقة نشر محفوظة")
    try:
        kit = json.loads(kit_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise _err(500, f"ملف باقة النشر تالف: {exc}") from exc
    try:
        out = build_publish_zip(pdir, kit, pdir / ZIP_NAME)
    except FileNotFoundError as exc:
        raise _err(404, str(exc)) from exc
    return FileResponse(str(out), media_type="application/zip",
                        filename=f"نشر_موبايل_{item_id}.zip")
