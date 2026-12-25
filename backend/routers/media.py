"""media.py — موجّه اللمسة التجارية (Wave 3): هندسة الصوت + B-Roll (FastAPI).
================================================================================
نقطتان مستقلتان تحت مسارات خط الإنتاج والوسائط، مفصولتان عن server.py
(SRP — دستور المادة 8) ومتشاركتان معه مخزن المشاريع بلا استيراد دائري:

  POST /api/pipeline/master-audio  — هندسة إذاعية EBU R128 + Auto-Ducking
                                     (FFmpeg خالص 0 VRAM — mastering.py)
  POST /api/media/broll/search     — بحث B-Roll تجاري بكاش محلي (broll_fetcher.py)

قواعد ملزمة: المفاتيح من البيئة حصراً (Rule 61)، كل فشل رسالة عربية صادقة
(Rule 27)، لا روابط مختلقة ولا ملفات مزيّفة إطلاقاً.
"""
from __future__ import annotations

import shutil
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.media_paths import resolve_media_file
from backend.projects_store import OUTPUTS_DIR, ROOT, load_project_payload, save_project_payload
from core.audio import captions as captions_mod
from core.audio.mastering import ffmpeg_available, master_voice
from core.media.broll_fetcher import download_to_cache, search as broll_search

router = APIRouter(tags=["media-polish"])


def _err(status: int, message_ar: str) -> HTTPException:
    return HTTPException(status_code=status, detail=message_ar)


def _output_url(project: Dict[str, Any], name: str) -> str:
    return f"/api/outputs/{project['rel_dir']}/{name}"


# ── 1) هندسة الصوت الإذاعية (Mastering + Auto-Ducking) ─────────────────────

class MasterAudioRequest(BaseModel):
    project_id: str
    music_src: Optional[str] = Field(default=None, description="رابط موسيقى داخلية /api/outputs أو /public")
    karaoke_captions: bool = Field(default=True, description="أعد توليد الترجمة على الصوت المُعايَر")


@router.post("/api/pipeline/master-audio")
def pipeline_master_audio(req: MasterAudioRequest) -> Dict[str, Any]:
    """يشتغل على voiceover.mp3 الحالي → voice_mastered.mp3 (+ ترجمة محدثة)."""
    if not ffmpeg_available():
        raise _err(503, "ffmpeg غير مثبّت — هندسة الصوت الإذاعية غير متاحة على هذا الجهاز")
    project = load_project_payload(req.project_id)
    pdir = Path(project["dir"])
    voice = pdir / "voiceover.mp3"
    if not voice.exists():
        raise _err(422, "لا يوجد صوت خام (voiceover.mp3) — ولّد الصوت أولاً")

    music = resolve_media_file(req.music_src or "") if req.music_src else None
    if req.music_src and music is None:
        raise _err(422, "رابط الموسيقى غير صالح — استخدم أصولاً من مكتبة الأصول الداخلية حصراً")

    res = master_voice(voice, pdir, music_path=music)
    if not res.get("ok"):
        raise _err(502, res.get("message_ar") or "فشل هندسة الصوت الإذاعية")

    project["files"]["voice_mastered"] = "voice_mastered.mp3"
    project["files"]["voice_mastered_public"] = f"studio/{req.project_id}/voice_mastered.mp3"
    project["voice_mastered_duration_sec"] = res.get("duration_sec")
    project["audio_mastering"] = res.get("mode")
    project["mastering_warnings_ar"] = res.get("warnings", [])
    project["updated_at"] = datetime.now().isoformat()

    # انسخ المُعايَر إلى public/studio ليعبره Remotion staticFile
    pub_dir = ROOT / "remotion-engine" / "public" / "studio" / req.project_id
    pub_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(pdir / "voice_mastered.mp3", pub_dir / "voice_mastered.mp3")

    # ترجمة محدثة على المدة الجديدة (الصمت المُقصّ غيّر المدة)
    cap = None
    if req.karaoke_captions:
        script = str(project.get("narration_script") or "")
        cap = captions_mod.generate_captions(
            pdir / "voice_mastered.mp3", script, float(res.get("duration_sec") or 0), pdir)
        if cap.get("ok"):
            project["files"]["captions_words"] = "captions_words.json"
            project["files"]["subtitles_srt"] = "subtitles.srt"
            project["srt_url"] = _output_url(project, "subtitles.srt")
            project["captions_mode"] = cap.get("mode")

    save_project_payload(pdir, project)
    return {
        "ok": True,
        "mastered_url": _output_url(project, "voice_mastered.mp3"),
        "public_url": f"/public/studio/{req.project_id}/voice_mastered.mp3",
        "duration_sec": res.get("duration_sec"),
        "mode": res.get("mode"),
        "warnings_ar": res.get("warnings", []),
        "captions": cap,
        "srt_url": project.get("srt_url"),
    }


# ── 2) بحث B-Roll التجاري (Pexels / Pixabay + كاش محلي) ────────────────────

class BrollSearchRequest(BaseModel):
    query: str
    media: str = Field(default="image", description="image | video")
    limit: int = Field(default=6, ge=1, le=12)
    download: bool = Field(default=True, description="نزّل النتائج إلى الكاش المحلي وأعد روابط داخلية")


@router.post("/api/media/broll/search")
def media_broll_search(req: BrollSearchRequest) -> Dict[str, Any]:
    """بحث B-Roll — غياب المفتاح حالة عربية صادقة (صفر انهيار وصفر روابط مختلقة)."""
    res = broll_search(req.query, media=req.media, limit=req.limit)
    items = res.get("items") or []
    if res.get("ok") and req.download:
        for it in items:
            dl = download_to_cache(it)
            if dl.get("ok") and dl.get("cached_path"):
                cp = Path(dl["cached_path"])
                it["cached_path"] = str(cp)
                it["public_url"] = f"/api/outputs/broll_cache/{cp.name}"
                it["bytes"] = dl.get("bytes")
            else:
                it["download_error_ar"] = dl.get("message_ar")
    return res


class AutoBrollRequest(BaseModel):
    project_id: str
    query: str = ""


@router.post("/api/media/broll/attach")
def media_broll_attach(req: AutoBrollRequest) -> Dict[str, Any]:
    """يُرفق B-Roll من الكاش لمشاهد المشروع الخالية من الصور (auto_broll يدوي)."""
    from core.media.broll_fetcher import attach_auto_broll  # noqa: PLC0415
    project = load_project_payload(req.project_id)
    scenes = project.get("scenes") or []
    query = req.query.strip() or str(project.get("topic") or "")
    res = attach_auto_broll(scenes, query)
    if res.get("added"):
        save_project_payload(Path(project["dir"]), project)
    return res


# ── 3) توليد الترجمة المستقل (عند تحرير السكربت بعد الصوت) ─────────────────

class CaptionsRequest(BaseModel):
    project_id: str


@router.post("/api/pipeline/captions")
def pipeline_captions(req: CaptionsRequest) -> Dict[str, Any]:
    project = load_project_payload(req.project_id)
    pdir = Path(project["dir"])
    script = str(project.get("narration_script") or "")
    audio = pdir / "voice_mastered.mp3"
    if not audio.exists():
        audio = pdir / "voiceover.mp3"
    if not audio.exists():
        raise _err(422, "لا يوجد صوت في المشروع — ولّد الصوت أولاً ثم الترجمة")
    res = captions_mod.generate_captions(audio, script, float(project.get("voiceover_duration_sec") or 0), pdir)
    if not res.get("ok"):
        raise _err(502, res.get("message_ar") or "فشل توليد الترجمة")
    project["files"]["captions_words"] = "captions_words.json"
    project["files"]["subtitles_srt"] = "subtitles.srt"
    project["srt_url"] = _output_url(project, "subtitles.srt")
    project["captions_mode"] = res.get("mode")
    save_project_payload(pdir, project)
    return {
        "ok": True, "mode": res.get("mode"), "words_count": res.get("words_count"),
        "srt_url": project["srt_url"],
        "captions_words_url": _output_url(project, "captions_words.json"),
        "message_ar": res.get("message_ar"), "warnings": res.get("warnings", []),
    }
