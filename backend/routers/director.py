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
import time
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend.jobs import BATON, start_job
from core.media import studio_library
from core.marketing import egypt_calendar
from core.marketing.audio_director import (
    resolve_live_demo_image, synthesize_scene_aligned_audio)
from core.marketing.batch_runner import BRAND_TO_ID
from core.marketing.egyptian_director import (
    list_runs, load_run_state, package_to_script_payload, run_creative_stages,
    save_run_state)
from core.marketing.egyptian_prompts import EGYPTIAN_PERSONAS
from core.marketing.publish_kit import build_egypt_publish_kit, save_publish_kit

ROOT = Path(__file__).resolve().parent.parent.parent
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

    # اللقطة الحية لمشاهد live_product_demo — أحدث لقطة موجودة فعلاً أو بلا شيء
    live_img = resolve_live_demo_image(brand_id or "")
    live_used = 0
    for sc in scenes:
        if sc.get("visual_type") == "live_product_demo" and live_img:
            sc["image"] = live_img
            live_used += 1
    if pkg.get("scenes") and live_img and live_used:
        job.emit("capture", f"رُبطت أحدث لقطة حية ({live_used} مشهد) — {Path(live_img).name}", 65)
    elif any(sc.get("visual_type") == "live_product_demo" for sc in scenes):
        job.emit("capture", "لا لقطة حية محفوظة لهذا البراند — المشهد نصي بصراحة (بلا تزييف)", 65)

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
    })

    pkg["status"] = "completed"
    pkg["result"] = {"project_id": project_id, "rel_dir": project["rel_dir"],
                     "mp4_name": mp4_name, "mp4_url": f"/api/outputs/{project['rel_dir']}/{mp4_name}",
                     "audio_url": f"/api/outputs/{project['rel_dir']}/voice_mastered.mp3",
                     "srt_url": f"/api/outputs/{project['rel_dir']}/subtitles.srt",
                     "total_duration_sec": ares["total_duration_sec"],
                     "captions_words": ares["captions_words_count"],
                     "mastering_mode": ares["mastering_mode"],
                     "render": render_info, "thumbnail_note_ar": thumb_note}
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


# ── ربط الشخصيات بالأصوات + تجربة النطق ─────────────────────────────────────

@personas_router.get("/personas/voices")
def get_persona_voices() -> Dict[str, Any]:
    return {
        "personas": [{"id": pid, "label_ar": p["label_ar"], "columns": p["columns"]}
                     for pid, p in EGYPTIAN_PERSONAS.items()],
        "mapping": _load_voice_map(),
        "voices_available": [it["name"] for it in studio_library.list_folder("voices")],
    }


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
