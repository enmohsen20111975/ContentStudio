"""backend/routers/director.py — موجّه «الفيديو المتقن» (Wave 6 — المخرج 6.4).
================================================================================
غرفة الوكالة المصرية في الخلفية — نظيف ومفصول (SRP):

  POST /api/marketing/director/start     — بدء محطات العقل الأربع (+ توجل
                                           pause_after_script لوقفة المراجعة).
  POST /api/marketing/director/{id}/approve — اعتماد المالك (هوك مختار/مشاهد
                                           معدّلة) ثم الصوت المتزامن ← الريندر
                                           ← الغلاف ← باقة النشر ← الذاكرة.
  GET  /api/marketing/director/runs      — آخر الفيديوهات المتقنة وتقاريرها.
  GET  /api/marketing/director/{id}      — تقرير تشغيل كامل.

  GET/PUT /api/marketing/personas/voices — ربط الشخصيات الأربع بأصوات
                                           media/voices/ في
                                           config/voice_personas.local.json
                                           (مستبعد من Git عبر .gitignore).
  POST /api/marketing/voices/audition    — عينة نطق مصرية ~4 ثوانٍ عبر
                                           Habibi-TTS بعد تفريغ الـ VRAM.
كل الفشل صادق وواضح بالعربية (Rule 27) — بلا نجاح مزيّف أبداً.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.jobs import BATON, start_job
from core.media import studio_library
from core.marketing import egypt_calendar
from core.marketing.audio_director import synthesize_scene_aligned_audio
from core.marketing.batch_runner import BRAND_TO_ID
from core.marketing.egyptian_director import (
    list_runs, load_run_state, package_to_script_payload, run_creative_stages,
    save_run_state)
from core.marketing.egyptian_prompts import EGYPTIAN_PERSONAS
from core.marketing.live_demo_resolver import ensure_live_demo_asset
from core.marketing.publish_kit import build_egypt_publish_kit, save_publish_kit

ROOT = Path(__file__).resolve().parent.parent.parent
OUTPUTS_DIR = ROOT / "outputs"
VOICES_MAP_PATH = ROOT / "config" / "voice_personas.local.json"
AUDITION_DIR = ROOT / "outputs" / "auditions"

director_router = APIRouter(prefix="/api/marketing/director", tags=["director"])
personas_router = APIRouter(prefix="/api/marketing", tags=["personas"])


class DirectorStartRequest(BaseModel):
    brand: Literal["glm", "m2y"] = "glm"
    column: str = ""                        # فارغاً → الاستراتيجي يختار تلقائياً
    llm_mode: Literal["quality", "fast", "deterministic"] = "quality"
    render_engine: Literal["hyperframes", "remotion"] = "hyperframes"
    voice_engine: Literal["habibi_clone", "edge_tts"] = "habibi_clone"
    voice_file: str = ""
    music_file: str = ""
    style_ref: str = ""
    pause_after_script: bool = False        # التوجل الصغير — وقفة مراجعة
    topic_hint: str = ""
    # Wave 7.5 — الستايل البصري: auto (تدوير بلا تكرار) أو أحد الستايلات الأربعة
    visual_style: Literal["auto", "viral_photo_clean", "editorial_infographic",
                          "browser_spotlight", "agency_kinetic"] = "auto"


class ApproveRequest(BaseModel):
    selected_hook_index: Optional[int] = None   # 1-based من hooks_5
    scenes: Optional[List[Dict[str, Any]]] = None  # تعديل نصوص المشاهد اختيارياً


class PersonaVoiceRequest(BaseModel):
    persona: str
    voice_file: str = ""                    # فارغاً = إلغاء الربط


class AuditionRequest(BaseModel):
    persona: str = "ibn_el_balad"
    voice_file: str
    text_ar: str = ""


class VoiceTranscriptRequest(BaseModel):
    transcript_ar: str                       # الجملة المنطوقة فعلاً في العينة (≤ 400 حرف)


def _load_voice_map() -> Dict[str, str]:
    if not VOICES_MAP_PATH.is_file():
        return {}
    try:
        data = json.loads(VOICES_MAP_PATH.read_text(encoding="utf-8"))
        return {k: str(v) for k, v in data.items() if k in EGYPTIAN_PERSONAS}
    except (OSError, json.JSONDecodeError):
        return {}


def _save_voice_map(mapping: Dict[str, str]) -> None:
    VOICES_MAP_PATH.write_text(json.dumps(mapping, ensure_ascii=False, indent=2),
                               encoding="utf-8")


def _public_pkg(pkg: Dict[str, Any]) -> Dict[str, Any]:
    """نسخة الواجهة من الحزمة — بلا مفاتيح داخلية."""
    out = {k: v for k, v in pkg.items() if not k.startswith("_")}
    out["scenes"] = [{k: v for k, v in sc.items() if not k.startswith("_")}
                     for sc in pkg.get("scenes", [])]
    return out


# ── Wave 7 — نص عينة الصوت (ref_text) — حماية صارمة ضد Path Traversal ─────

_VOICE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\-]{0,63}$")
_VOICE_AUDIO_EXTS = (".mp3", ".wav", ".m4a")


def _voice_transcript_path(voice_name: str) -> Path:
    """مسار <stem>.txt آمن — يرفض أي ../ أو فواصل مسارات أو أسماء مشبوهة صراحة."""
    name = str(voice_name or "").strip()
    if not name or not _VOICE_NAME_RE.match(name) or ".." in name:
        raise ValueError(
            f"اسم ملف الصوت غير آمن: «{name[:60]}» — الاسم المسموح حروف/أرقام/_-. فقط "
            "(حماية صارمة ضد Path Traversal)")
    stem = Path(name).stem
    audio = next((studio_library.folder_path("voices") / f"{stem}{ext}"
                  for ext in _VOICE_AUDIO_EXTS
                  if (studio_library.folder_path("voices") / f"{stem}{ext}").is_file()), None)
    if audio is None:
        raise ValueError(
            f"لا يوجد ملف صوت «{stem}» في media/voices — ارفع العينة أولاً ثم احفظ نصها")
    return audio.with_suffix(".txt")


def _read_voice_transcript(voice_name: str) -> str:
    try:
        p = _voice_transcript_path(voice_name)
    except ValueError:
        return ""
    try:
        return p.read_text(encoding="utf-8").strip()[:400] if p.is_file() else ""
    except OSError:
        return ""


# ── خط الإنتاج بعد الاعتماد: صوت متزامن ← لقطة حية ← رندر ← غلاف ← نشر ─────

def _continue_production(pkg: Dict[str, Any], job: Any) -> Dict[str, Any]:
    """يكمل الفيديو المتقن بعد اعتماد السكريبت — أو تلقائياً عندpause_after=False."""
    from backend import server as srv  # noqa: PLC0415 — استيراد مؤجل (لا دائري)
    from core.marketing import thumbnail_gen  # noqa: PLC0415
    from core.render import hyperframes_beats, hyperframes_runner  # noqa: PLC0415

    opts = dict(pkg.get("options") or {})
    brand = str(pkg.get("brand") or "m2y")
    brand_id = BRAND_TO_ID.get(brand)
    aspect = str(pkg.get("aspect") or "9:16")
    scenes = [dict(sc) for sc in pkg.get("scenes", [])]
    topic = str(pkg.get("title_ar") or pkg.get("winning_hook") or "فيديو متقن")

    # Wave 7.5 — الستايل البصري: طلب صريح من المالك أو تدوير ذكي بلا تكرار
    # آخر ستايل لنفس البراند في marketing_memory.json + مصادر صادقة لكل براند
    from core.render.styles import style_label_ar  # noqa: PLC0415

    requested_style = str(opts.get("visual_style_requested")
                          or pkg.get("visual_style_requested") or "auto")
    resolved_style = egypt_calendar.pick_next_visual_style(
        brand, str(pkg.get("column") or ""), requested_style)
    job.emit("style",
             f"الستايل البصري المختار: {style_label_ar(resolved_style)}"
             f" — {'طلب صريح من المالك' if requested_style != 'auto' else 'تدوير تلقائي بلا تكرار آخر ستايل للبراند'}",
             58)

    # اللقطة/الفيديو الحي لمشاهد live_product_demo — Wave 7: تصوير حي تلقائي عند الحاجة
    live_res = ensure_live_demo_asset(brand_id or "", str(pkg.get("column") or ""), job=job)
    live_path = str(live_res.get("path") or "")
    live_kind = str(live_res.get("kind") or "none")
    live_used = 0
    for sc in scenes:
        if sc.get("visual_type") != "live_product_demo" or not live_path:
            continue
        if live_kind == "image":
            sc["image"] = live_path
        elif live_kind == "video":
            sc["video"] = live_path
        live_used += 1
    if pkg.get("scenes") and live_used:
        job.emit("capture", f"أصل حي {live_kind} مربوط ({live_used} مشهد) — {Path(live_path).name}", 65)
    elif any(sc.get("visual_type") == "live_product_demo" for sc in scenes):
        job.emit("capture", live_res.get("warning_ar")
                 or "لا أصل حي محفوظ لهذا البراند — المشهد نصي بصراحة (بلا تزييف)", 65)

    # الصوت المتزامن بالميللي ثانية — يكتب voice_mastered.mp3 + الترجمات في مجلد المشروع
    project_id, pdir = srv._new_project_dir(brand_id)
    ref_audio = ""
    if opts.get("voice_engine") == "habibi_clone":
        chosen = str(opts.get("voice_file") or _load_voice_map().get(str(pkg.get("persona")), "") or "")
        if chosen:
            ref_audio = str(studio_library.resolve_library_item("voices", chosen))
    music_path = None
    if opts.get("music_file"):
        music_path = studio_library.resolve_library_item("music", str(opts["music_file"]))
    ares = synthesize_scene_aligned_audio(
        scenes, voice_engine=str(opts.get("voice_engine") or "habibi_clone"),
        ref_voice_path=ref_audio, out_dir=pdir, music_path=music_path, job=job)

    # تكوين المشروع بالمدد الحقيقية المقاسة من الصوت
    pkg["scenes"] = scenes
    script_payload = package_to_script_payload(pkg)
    project = srv._compose_project(project_id, pdir, brand_id, aspect, topic,
                                   str(pkg.get("brief") or ""), script_payload)
    project["director_run_id"] = pkg["run_id"]
    project["voiceover_duration_sec"] = ares["total_duration_sec"]
    project["files"]["voiceover"] = "voice_mastered.mp3"
    project["files"]["voiceover_public"] = f"/api/outputs/{project['rel_dir']}/voice_mastered.mp3"
    srv._save_project(pdir, project)

    # نسخة المعاينة العامة للواجهة + staticFile لـ Remotion
    pub_dst = srv.PUBLIC_STUDIO_DIR / project_id
    pub_dst.mkdir(parents=True, exist_ok=True)
    import shutil  # noqa: PLC0415
    shutil.copy2(pdir / "voice_mastered.mp3", pub_dst / "voiceover.mp3")

    # الريندر بالمحرك المختار
    engine = str(opts.get("render_engine") or "hyperframes")
    if engine == "hyperframes":
        style_dna = None
        if opts.get("style_ref"):
            style_dna = studio_library.load_style_dna(str(opts["style_ref"]))
        beats_sec: List[float] = []
        if music_path:
            bres = hyperframes_beats.run_hyperframes_beats(music_path)
            beats_sec = list(bres.get("beats_sec") or [])
            job.emit("rendering", f"ضربات الموسيقى: {len(beats_sec)} ضربة (bpm {bres.get('bpm')})",
                     74, None, kind="stage")
        captions = []
        cw = pdir / "captions_words.json"
        if cw.is_file():
            try:
                captions = json.loads(cw.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                pass
        spec = {
            "aspect": aspect, "title_ar": topic,
            "brand_name_ar": str(project.get("brand_name_ar") or "ContentStudio"),
            "cta_ar": str(project.get("cta_ar") or ""),
            "scenes": project.get("scenes") or [],
            "captions_words": captions,
            "audio_rel": "voice_mastered.mp3",
            "style_dna": style_dna or {},
            "beats_sec": beats_sec,
            "duration_sec": ares["total_duration_sec"],
            # Wave 7.5 — الستايل البصري المحلول + المصدر الصادق وعنوان المتصفح
            "visual_style": resolved_style,
            "source_label_ar": str(egypt_calendar.BRAND_SOURCE_LABEL.get(brand) or ""),
            "browser_url": str(egypt_calendar.BRAND_BROWSER_URL.get(brand) or ""),
        }
        hres = hyperframes_runner.render_hyperframes(
            spec, pdir, job_log=lambda m, pct=76: job.emit("rendering", m, pct),
            job=job)
        mp4_name = "render-hyperframes.mp4"
        render_info = {"engine": "hyperframes", "frames": hres.get("frames"),
                       "beats_used": len(beats_sec)}
    else:
        srv.run_render_stage(project_id, aspect, None, job=job,
                             options={"karaoke_captions": True, "master_audio": False})
        mp4_name = "render.mp4"
        render_info = {"engine": "remotion"}

    # نسخ تلقائي للفيديو النهائي إلى مجلد الخرج الموحّد media/export/ (HyperFrames ينسخ بالفعل، ننسخ Remotion فقط لمنع التكرار)
    exported_name = ""
    if engine != "hyperframes":
        try:
            import shutil as _shutil  # noqa: PLC0415
            src_mp4 = pdir / mp4_name
            if src_mp4.is_file():
                exp_dir = ROOT / "media" / "export"
                exp_dir.mkdir(parents=True, exist_ok=True)
                exported_name = f"{time.strftime('%Y-%m-%d_%H%M')}_{brand}_{pkg['run_id']}.mp4"
                _shutil.copy2(src_mp4, exp_dir / exported_name)
        except OSError:
            exported_name = ""

    # الغلاف الحقيقي من الفيديو المنتَج فعلاً
    thumb_note = ""
    try:
        thumbnail_gen.generate_thumbnail(pdir, aspect, mp4_name=mp4_name, title_ar=topic)
    except Exception as exc:  # noqa: BLE001 — الغلاف تحسين، فشله موثّق لا مصمت
        thumb_note = f"تعذر توليد الغلاف: {type(exc).__name__}"

    # باقة النشر المصرية + الذاكرة التسويقية
    kit = build_egypt_publish_kit(
        {"id": pkg["run_id"], "brand": brand, "title_ar": topic, "aspect": aspect,
         "params": {"cta_ar": str(project.get("cta_ar") or "")}},
        {"winning_hook": pkg.get("winning_hook"), "narration_script": ares.get("narration"),
         "director_scenes": pkg.get("scenes")},
        glm_fact_pack_available=bool(pkg.get("facts_available")),
        egypt_slot=pkg.get("egypt_slot") or {})
    save_publish_kit(pdir, kit)
    egypt_calendar.record_production({
        "brand": brand, "column": pkg.get("column"), "topic_key": pkg.get("topic_key"),
        "winning_hook": pkg.get("winning_hook"), "persona": pkg.get("persona"),
        "critic_score": (pkg.get("critic_score") or {}).get("score"),
        "run_id": pkg["run_id"],
        "visual_style": resolved_style,
    })

    pkg["status"] = "completed"
    pkg["visual_style"] = resolved_style
    pkg["visual_style_label_ar"] = style_label_ar(resolved_style)
    pkg["result"] = {"project_id": project_id, "rel_dir": project["rel_dir"],
                     "mp4_name": mp4_name, "mp4_url": f"/api/outputs/{project['rel_dir']}/{mp4_name}",
                     "audio_url": f"/api/outputs/{project['rel_dir']}/voice_mastered.mp3",
                     "srt_url": f"/api/outputs/{project['rel_dir']}/subtitles.srt",
                     "total_duration_sec": ares["total_duration_sec"],
                     "captions_words": ares["captions_words_count"],
                     "mastering_mode": ares["mastering_mode"],
                     "render": render_info, "thumbnail_note_ar": thumb_note,
                     "visual_style": resolved_style,
                     "visual_style_label_ar": style_label_ar(resolved_style)}
    save_run_state(pkg)
    job.emit("done", f"الفيديو المتقن جاهز فعلياً — {ares['total_duration_sec']:.1f} ثانية "
             f"بعد درجة ناقد {((pkg.get('critic_score') or {}).get('score') or '—')}/100", 100)
    return _public_pkg(pkg)


def _director_start_fn(req: DirectorStartRequest, job: Any) -> Dict[str, Any]:
    """جسم مهمة البدء: محطات العقل ← (وقفة مراجعة أو إكمال تلقائي)."""
    item = {"brand": req.brand, "column": req.column, "aspect": "9:16",
            "title_ar": req.topic_hint, "topic": req.topic_hint}
    pkg = run_creative_stages(item, llm_mode=req.llm_mode, job=job)
    pkg["options"] = {
        "render_engine": req.render_engine, "voice_engine": req.voice_engine,
        "voice_file": req.voice_file, "music_file": req.music_file,
        "style_ref": req.style_ref,
        "visual_style_requested": req.visual_style,  # Wave 7.5
    }
    pkg["egypt_slot"] = egypt_calendar.recommend_egypt_slot(req.brand, pkg.get("column", ""))
    if req.pause_after_script:
        pkg["status"] = "awaiting_approval"
        save_run_state(pkg)
        BATON.set("idle")  # عصا الـ VRAM آمنة أثناء انتظار مراجعة المالك
        job.emit("awaiting_approval",
                 f"الحزمة جاهزة للمراجعة (ناقد: "
                 f"{(pkg.get('critic_score') or {}).get('score')}/100) — الـ VRAM مفرّغة",
                 64, data={"run_id": pkg["run_id"], **_public_pkg(pkg)})
        return {"run_id": pkg["run_id"], "status": "awaiting_approval",
                "egypt_slot": pkg["egypt_slot"], "package": _public_pkg(pkg)}
    return _continue_production(pkg, job)


def _director_approve_fn(run_id: str, job: Any) -> Dict[str, Any]:
    state = load_run_state(run_id)
    if not state:
        raise RuntimeError(f"تشغيل غير موجود: {run_id}")
    return _continue_production(state, job)


# ── نقاط النهاية ────────────────────────────────────────────────────────────

@director_router.post("/start")
def director_start(req: DirectorStartRequest) -> Dict[str, Any]:
    if req.brand not in BRAND_TO_ID:
        raise HTTPException(status_code=422,
                            detail=f"براند غير معروف: «{req.brand}» — المسموح glm | m2y")
    job = start_job("director", lambda jb: _director_start_fn(req, jb))
    return {"job_id": job.id, "events_url": f"/api/jobs/{job.id}/events",
            "job_url": f"/api/jobs/{job.id}"}


@director_router.post("/{run_id}/approve")
def director_approve(run_id: str, req: ApproveRequest) -> Dict[str, Any]:
    state = load_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"تشغيل غير موجود: «{run_id}»")
    if state.get("status") != "awaiting_approval":
        raise HTTPException(status_code=409,
                            detail=f"التشغيل ليس في وضع المراجعة (الحالة: {state.get('status')}) "
                                   "— لا اعتماد مزدوج ولا خلط حالات")
    if req.selected_hook_index is not None:
        idx = int(req.selected_hook_index) - 1
        hooks = state.get("hooks_5") or []
        if idx < 0 or idx >= len(hooks):
            raise HTTPException(status_code=422,
                                detail=f"رقم الهوك خارج النطاق (1–{len(hooks)})")
        state["winning_hook"] = hooks[idx]
        if state.get("scenes"):
            state["scenes"][0]["tts_text"] = hooks[idx]
    if req.scenes:
        kept = []
        for sc in req.scenes[:6]:
            if isinstance(sc, dict) and (sc.get("tts_text") or sc.get("screen_text")):
                base = next((s for s in (state.get("scenes") or [])
                             if str(s.get("beat")) == str(sc.get("beat"))), {})
                merged = {**base, **{k: str(v) for k, v in sc.items()
                                     if k in ("tts_text", "screen_text", "subtext_ar") and v}}
                kept.append(merged)
        if kept:
            state["scenes"] = kept
    state["status"] = "script_approved"
    save_run_state(state)
    job = start_job("director-approve", lambda jb: _director_approve_fn(run_id, jb))
    return {"ok": True, "run_id": run_id, "job_id": job.id,
            "events_url": f"/api/jobs/{job.id}/events"}


@director_router.get("/runs")
def director_runs(limit: int = 20) -> Dict[str, Any]:
    return {"runs": [_public_pkg(r) for r in list_runs(max(1, min(limit, 50)))]}


@director_router.get("/{run_id}")
def director_run(run_id: str) -> Dict[str, Any]:
    state = load_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"تشغيل غير موجود: «{run_id}»")
    return _public_pkg(state)


@director_router.get("/{run_id}/export-zip")
def director_export_zip(run_id: str) -> FileResponse:
    """📦 باقة النشر ZIP للموبايل بضغطة واحدة (Wave 7) — 404 عربي صادق إن لم
    يُنتج الفيديو بعد."""
    from core.marketing.export_zip import ZIP_NAME, build_publish_zip  # noqa: PLC0415

    state = load_run_state(run_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"تشغيل غير موجود: «{run_id}»")
    rel_dir = str(((state.get("result") or {}).get("rel_dir")) or "")
    if not rel_dir:
        raise HTTPException(status_code=404,
                            detail="لم يُنتج الفيديو بعد لهذا التشغيل — لا باقة نشر محفوظة")
    pdir = OUTPUTS_DIR / rel_dir
    kit_file = pdir / "publish_kit.json"
    if not kit_file.is_file():
        raise HTTPException(status_code=404,
                            detail="لا باقة نشر محفوظة لهذا التشغيل — اكمل الإنتاج أولاً")
    try:
        kit = json.loads(kit_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=500, detail=f"ملف باقة النشر تالف: {exc}") from exc
    try:
        out = build_publish_zip(pdir, kit, pdir / ZIP_NAME,
                                egypt_slot=state.get("egypt_slot"))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return FileResponse(str(out), media_type="application/zip",
                        filename=f"نشر_موبايل_{run_id}.zip")


# ── ربط الشخصيات بالأصوات + تجربة النطق ─────────────────────────────────────

@personas_router.get("/personas/voices")
def get_persona_voices() -> Dict[str, Any]:
    voices = studio_library.list_folder("voices")
    return {
        "personas": [{"id": pid, "label_ar": p["label_ar"], "columns": p["columns"]}
                     for pid, p in EGYPTIAN_PERSONAS.items()],
        "mapping": _load_voice_map(),
        "voices_available": [it["name"] for it in voices],
        # Wave 7 — نص العينة المرجعية لكل ملف صوت (لتسريع ودقة الاستنساخ)
        "voices": [{"name": it["name"], "transcript_ar": _read_voice_transcript(it["name"])}
                   for it in voices],
    }


@personas_router.put("/voices/{voice_name}/transcript")
def set_voice_transcript(voice_name: str, req: VoiceTranscriptRequest) -> Dict[str, Any]:
    """حفظ/تحديث media/voices/<stem>.txt — الجملة المنطوقة فعلاً في العينة،
    يوفّر استدعاء Whisper في Habibi-TTS (أسرع وأدق). حماية صارمة ضد Path Traversal."""
    text = str(req.transcript_ar or "").strip()
    if not text:
        raise HTTPException(status_code=422,
                            detail="النص فارغ — اكتب الجملة المنطوقة فعلاً في العينة صوتياً")
    try:
        p = _voice_transcript_path(voice_name)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    p.write_text(text[:400] + "\n", encoding="utf-8")
    return {"ok": True, "voice_name": str(voice_name),
            "transcript_file": f"media/voices/{p.name}", "chars": len(text[:400]),
            "note_ar": "حُفظ فعلاً — سيُمرّر تلقائياً عبر --ref-text لاستنساخ أسرع وأدق بلا Whisper"}


@personas_router.put("/personas/voices")
def set_persona_voice(req: PersonaVoiceRequest) -> Dict[str, Any]:
    if req.persona not in EGYPTIAN_PERSONAS:
        raise HTTPException(status_code=422,
                            detail=f"شخصية غير معروفة: «{req.persona}» — "
                                   f"المسموح: {sorted(EGYPTIAN_PERSONAS)}")
    if req.voice_file:
        try:
            studio_library.resolve_library_item("voices", req.voice_file)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    mapping = _load_voice_map()
    if req.voice_file:
        mapping[req.persona] = req.voice_file
    else:
        mapping.pop(req.persona, None)
    _save_voice_map(mapping)
    return {"ok": True, "mapping": mapping,
            "note_ar": "محفوظ فعلياً في config/voice_personas.local.json (مستبعد من Git)"}


@personas_router.post("/voices/audition")
def audition_voice(req: AuditionRequest) -> Dict[str, Any]:
    """عينة نطق مصرية واحدة (~4 ثوانٍ) — تفريغ LLM أولاً بروتوكول العصا."""
    from core.vram_baton import VRAMBaton  # noqa: PLC0415
    from core.marketing.audio_director import _run_tts_scene  # noqa: PLC0415

    if not req.voice_file:
        raise HTTPException(status_code=422, detail="اختر ملف صوت أولاً من media/voices")
    try:
        ref = str(studio_library.resolve_library_item("voices", req.voice_file))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    text = (req.text_ar or "بص بنفسك… التجربة الحقيقية قدامك دلوقتي").strip()[:120]
    AUDITION_DIR.mkdir(parents=True, exist_ok=True)
    baton = VRAMBaton()
    BATON.set("unloading")
    baton.unload_all_llms()  # صوت الاستنساخ لا يشارك الـ VRAM مع LLM — بروتوكول العصا
    BATON.set("idle")
    out = AUDITION_DIR / f"aud_{int(time.time())}_{req.persona}.mp3"
    warnings: List[str] = []
    try:
        ok = _run_tts_scene(text, out, "habibi-eg", ref, None, warnings)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if not ok:
        raise HTTPException(status_code=502,
                            detail="فشل توليد عينة النطق فعلياً: " + " | ".join(warnings[-2:]))
    return {"ok": True, "audio_url": f"/api/outputs/auditions/{out.name}",
            "persona": req.persona, "voice_file": req.voice_file, "text_ar": text}
