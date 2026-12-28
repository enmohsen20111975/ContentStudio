"""core/marketing/batch_runner.py — طابور الإنتاج التسلسلي (Wave 4 — المخرج 4.3).
================================================================================
تشغيل العناصر المحددة **واحداً تلو الآخر بالتسلسل الصارم** عبر بروتوكول عصا
الـ VRAM (دستور المادة 3) — صفر CUDA OOM:

  لكل عنصر مختار:
    1) التقاط حي (إن كان للبراند live_url مسجّل) — تخطٍّ صادق إن غاب.
    2) السكريبت: LLM عبر VRAMBaton — وفشل LMStudio يتحول حتمياً إلى سكريبت
       من الحقائق المكتشفة (بنص صادق واضح في التحذيرات — بلا اختلاق).
    3) تفريغ VRAM (>= 6000 MiB) قبل أي صوت CUDA.
    4) الصوت: Habibi Clone (ref-audio من media/voices) أو Edge-TTS (0-VRAM).
    5) هندسة الصوت + Auto-Ducking (media/music) + كاريوكي + SRT.
    6) الريندر: Remotion أو HyperFrames HTML/GSAP (وفق Style DNA المختار).
    7) الغلاف thumbnail.png ثم publish_kit.json (بعد حراس الصدق).

بث لحظي عبر Job.emit (SSE) + إيقاف آمن بين العناصر (POST /cancel — يكتمل
العنصر الجاري ولا يبدأ ما بعده). كل عنصر يُسجل نجاحه أو فشله الصادق في
ملف الحملة — لا حالة وهمية أبداً.
"""
from __future__ import annotations

import json
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.marketing import campaign_planner, egypt_calendar, publish_kit, thumbnail_gen
from core.render.styles import style_label_ar

ROOT = Path(__file__).resolve().parent.parent.parent
CANCEL_FLAGS: Dict[str, bool] = {}
_FLAGS_LOCK = threading.Lock()

VOICE_ENGINES = ("habibi_clone", "edge_tts")
RENDER_ENGINES = ("remotion", "hyperframes")
BRAND_TO_ID = {"m2y": "education", "glm": "invist_egx"}


def request_cancel(campaign_id: str) -> bool:
    with _FLAGS_LOCK:
        CANCEL_FLAGS[str(campaign_id)] = True
    return True


def is_cancelled(campaign_id: str) -> bool:
    with _FLAGS_LOCK:
        return bool(CANCEL_FLAGS.get(str(campaign_id)))


def _log(job: Any, stage: str, message_ar: str, pct: Optional[int] = None) -> None:
    if job is not None and hasattr(job, "emit"):
        job.emit(stage, message_ar, pct)


def _fact_pack_available_for(brand: str) -> bool:
    if brand == "glm":
        try:
            from core.connectors import glm_investment  # noqa: PLC0415

            return bool(glm_investment.collect_glm_facts().get("available"))
        except (OSError, ValueError):
            return False
    return True


def _fallback_script(item: Dict[str, Any]) -> Dict[str, Any]:
    """سكريبت حتمي 0-VRAM من الحقائق المكتشفة للعنصر نفسه (بلا أي اختلاق) —
    يُستخدم فقط عند غياب LMStudio، مع تحذير صادق مسجل على العنصر."""
    col = str(item.get("column"))
    params = item.get("params") or {}
    scenes: List[Dict[str, Any]] = []
    if col == "cert_quiz":
        q = str(params.get("question") or "").strip()
        scenes = [
            {"id": "sc1", "type": "hook", "effect": "typewriter-subtitle",
             "text": f"سؤال حقيقي من {str(params.get('cert_slug') or 'الشهادة').upper()}", "durationSec": 3},
            {"id": "sc2", "type": "text", "effect": "text-highlight", "text": q[:240], "durationSec": 5},
            {"id": "sc3", "type": "cta", "effect": "end-card", "text": "جرّب بنك الامتحانات كاملاً على المنصة",
             "durationSec": 3},
        ]
        title = f"سؤال امتحان {str(params.get('cert_slug') or '').upper()} — جرّب الإجابة"
        narration = f"{q} فكر في الإجابة وجرّب بنك الامتحانات كاملاً على المنصة."
    elif col == "simulator_ad":
        scenes = [
            {"id": "sc1", "type": "hook", "effect": "typewriter-subtitle",
             "text": str(item.get("title_ar") or "محاكي هندسي حي"), "durationSec": 3},
            {"id": "sc2", "type": "text", "effect": "animated-list",
             "text": "محاكاة تعمل كاملة في المتصفح — بلا تثبيت وبلا تسجيل", "durationSec": 4},
            {"id": "sc3", "type": "cta", "effect": "end-card", "text": "افتح المحاكي الآن", "durationSec": 3},
        ]
        title = str(item.get("title_ar") or "محاكي هندسي حي")
        narration = title + " محاكاة تفاعلية تعمل كاملة في المتصفح — افتحها الآن."
    elif col == "liquidity_radar":
        scenes = [
            {"id": "sc1", "type": "hook", "effect": "typewriter-subtitle",
             "text": str(item.get("title_ar") or "رادار السيولة"), "durationSec": 3},
            {"id": "sc2", "type": "cta", "effect": "end-card",
             "text": f"شاهد الرادار الحي على {publish_kit.BRAND_CTA.get('glm', '')}", "durationSec": 4},
        ]
        title = str(item.get("title_ar") or "رادار السيولة اليومي")
        narration = title + " تفاصيل القائمة الكاملة على دليل الاستثمار."
    else:
        scenes = [
            {"id": "sc1", "type": "hook", "effect": "typewriter-subtitle",
             "text": str(item.get("title_ar") or "محتوى جديد"), "durationSec": 3},
            {"id": "sc2", "type": "cta", "effect": "end-card", "text": str(params.get("cta_ar") or ""), "durationSec": 3},
        ]
        title = str(item.get("title_ar") or "محتوى جديد")
        narration = title
    return {
        "title": title[:100],
        "narration_script": narration[:600],
        "scenes": scenes,
        "warnings": ["سكريبت حتمي من الحقائق المكتشفة (LLM غير متاح الآن) — بلا أي أرقام خارج المصدر"],
        "model": "deterministic-facts",
        "fact_pack_available": False,
        # الوضع الحتمي بلا أي عمل GPU — صفر VRAM مستخدمة فعلاً (بلا تحميل LLM)
        "elapsed_sec": 0,
        "vram_after": {"used_mb": 0, "free_mb": None, "total_mb": None,
                       "note_ar": "وضع حتمي: صفر VRAM مستخدمة — لم يُحمَّل أي نموذج"},
    }


def script_for_mode(item: Dict[str, Any], llm_mode: str, job: Any = None,
                    brand_id: str = "") -> Dict[str, Any]:
    """Wave 5 — مبدّل سرعة العقل (حتمي فوري / سريع / جودة) بمسار صريح لكل وضع:
    deterministic → سكريبت الحقائق فوراً بلا أي LLM (0 ثانية · 0 VRAM)؛
    fast/quality  → run_script_stage ببث التوكنات الحي عبر chat_stream_and_release؛
    فشل LMStudio  → سقوط صادق موثّق إلى الحتمي (بلا تحويل خفي)."""
    mode = str(llm_mode or "").lower()
    if mode not in ("fast", "quality", "deterministic"):
        mode = "fast"
    if mode == "deterministic":
        _log(job, "llm", "وضع حتمي فوري: سكريبت من الحقائق المكتشفة — 0 ثانية · 0 VRAM", 0)
        return _fallback_script(item)
    from backend import server as srv  # noqa: PLC0415

    try:
        return srv.run_script_stage(brand_id, "9:16",
                                    str(item.get("title_ar") or ""), "", job=job, llm_mode=mode)
    except (RuntimeError, ValueError) as exc:
        script = _fallback_script(item)
        script["warnings"].append(f"LLM ({mode}) فشل فعلاً ({type(exc).__name__}) — سكريبت حتمي من الحقائق")
        _log(job, "llm", f"LMStudio غير متاح للوضع «{mode}» — سكريبت حتمي من الحقائق (بلا اختلاق)", 0)
        return script


def _cancel_requested(campaign_id: str, job: Any = None) -> bool:
    """إيقاف مطلوب؟ عبر علم الحملة أو زر الإيقاف الفوري للكونسول الحي."""
    if is_cancelled(campaign_id):
        return True
    ce = getattr(job, "cancel_event", None)
    return bool(ce is not None and ce.is_set())


def _produce_item(item: Dict[str, Any], campaign: Dict[str, Any], options: Dict[str, Any],
                  job: Any, base_pct: int, span_pct: int) -> Dict[str, Any]:
    """ينتج عنصراً واحداً كاملاً ويعيد ملخصاً — يرفع الاستثناء بأمانة للسجل."""
    from backend import server as srv  # noqa: PLC0415 — استيراد مؤجل (لا دائري)

    brand = str(item.get("brand"))
    brand_id = BRAND_TO_ID.get(brand)
    aspect = str(item.get("aspect") or "9:16")
    engine = str(options.get("render_engine") or "remotion")
    voice_engine = str(options.get("voice_engine") or "habibi_clone")

    # Wave 7.5 — الستايل البصري: طلب صريح أو تدوير ذكي بلا تكرار آخر ستايل للبراند
    requested_style = str(options.get("visual_style") or "auto")
    resolved_style = egypt_calendar.pick_next_visual_style(
        brand, str(item.get("column") or ""), requested_style)
    _log(job, "style",
         f"الستايل البصري المختار: {style_label_ar(resolved_style)}"
         f" — {'طلب صريح' if requested_style != 'auto' else 'تدوير تلقائي بلا تكرار'}",
         base_pct + 6)

    # 1) التقاط حي إن توفر live_url مسجّل للبراند — تخطٍّ صادق غيره
    _log(job, "capture", "التقاط حي: فحص المصادر المسجلة للبراند…", base_pct + 2)
    captures: List[str] = []
    try:
        from core.harvester import sources as src_reg  # noqa: PLC0415

        for src in src_reg.load_sources():
            if str(src.get("brand_id")) == brand_id and src.get("live_url") and src.get("capture_routes"):
                captures.append(str(src.get("id")))
    except (OSError, ValueError):
        pass
    if captures:
        _log(job, "capture", f"مصادر حية مسجلة: {', '.join(captures)} — يُستخدم مشهد screenshot في القوالب", base_pct + 4)
    else:
        _log(job, "capture", "لا live_url مسجّل لهذا البراند — التخطيط بأمانة (بلا لقطات وهمية)", base_pct + 4)

    # 2) السكريبت عبر مبدّل السرعة (Wave 5) — الحتمي فوري والباقي ببث حي وسقوط صادق
    topic = str(item.get("title_ar") or "محتوى تسويقي")
    brief = " ".join(str(v) for v in (item.get("params") or {}).values())[:300]
    item["brand_id"] = brand_id
    _log(job, "llm", f"المرحلة 1 — العقل ({options.get('llm_mode') or 'fast'}): «{topic[:50]}…»", base_pct + 10)
    script = script_for_mode(item, str(options.get("llm_mode") or "fast"), job=job, brand_id=brand_id)

    project_id, pdir = srv._new_project_dir(brand_id)
    project = srv._compose_project(project_id, pdir, brand_id, aspect, topic, brief, script)
    project["marketing_item_id"] = item.get("id")
    project["campaign_id"] = campaign.get("id")
    srv._save_project(pdir, project)

    # 3+4) الصوت: تفريغ VRAM (habibi فقط) ثم المحرك المختار
    voice_file = str(options.get("voice_file") or "")
    ref_audio = ""
    ref_text = ""
    if voice_engine == "habibi_clone" and voice_file:
        from core.media import studio_library  # noqa: PLC0415
        from core.marketing.audio_director import ref_text_for  # noqa: PLC0415 — Wave 7

        ref_audio = str(studio_library.resolve_library_item("voices", voice_file))
        ref_text = ref_text_for(ref_audio)
    voice_label = "استنساخ Habibi المخصص" if voice_engine == "habibi_clone" else "Edge-TTS سريع 0-VRAM"
    _log(job, "tts", f"المرحلة 2 — الصوت ({voice_label})…", base_pct + 35)
    if ref_text:
        _log(job, "tts", f"نص العينة المرجعية موجود ({len(ref_text)} حرف) — استنساخ أسرع وأدق بلا Whisper", base_pct + 36)
    try:
        srv.run_voice_stage(
            project_id, script["narration_script"], "habibi-eg", job=job,
            master_audio=bool(options.get("master_audio", True)),
            music_src=options.get("music_file"),
            karaoke_captions=True,
            ref_audio=ref_audio,
            ref_text=ref_text,
            voice_engine=voice_engine)
    except Exception as exc:
        if voice_engine == "edge_tts":
            _log(job, "tts", f"تعذر الاتصال بـ Edge-TTS ({type(exc).__name__}) — التحويل التلقائي إلى Habibi-TTS المحلي (CUDA)…", base_pct + 42)
            fallback_ref = ""
            if voice_file:
                from core.media import studio_library  # noqa: PLC0415
                fallback_ref = str(studio_library.resolve_library_item("voices", voice_file))
            srv.run_voice_stage(
                project_id, script["narration_script"], "habibi-eg", job=job,
                master_audio=bool(options.get("master_audio", True)),
                music_src=options.get("music_file"),
                karaoke_captions=True,
                ref_audio=fallback_ref,
                voice_engine="habibi_clone")
        else:
            raise

    # 5) الريندر بالمحرك المختار
    project = srv.load_project_payload(project_id)
    music_label = "مع موسيقى Auto-Ducking" if options.get("music_file") else "بدون موسيقى"
    if engine == "hyperframes":
        from core.media import studio_library  # noqa: PLC0415
        from core.render import hyperframes_runner  # noqa: PLC0415

        _log(job, "rendering", f"المرحلة 3 — رندر HyperFrames HTML/GSAP ({aspect}) {music_label}…", base_pct + 55)
        style_dna = studio_library.load_style_dna(str(options.get("style_ref") or "")) if options.get("style_ref") else None
        if options.get("style_ref") and not style_dna:
            _log(job, "rendering", "الريل المرجعي لم يُحلَّل بعد — الافتراضات المحايدة للـ Style DNA", base_pct + 56)
        # Wave 5 — مزامنة الضربات: ضربات الموسيقى الحقيقية من hyperframes beats (0 VRAM)
        beats_sec: List[float] = []
        if options.get("music_file"):
            from core.render import hyperframes_beats  # noqa: PLC0415

            try:
                music_path = studio_library.resolve_library_item("music", str(options.get("music_file")))
                bres = hyperframes_beats.run_hyperframes_beats(music_path)
                beats_sec = list(bres.get("beats_sec") or [])
                _log(job, "rendering",
                     f"ضربات الموسيقى: {len(beats_sec)} ضربة (bpm {bres.get('bpm')}) — "
                     f"المصدر: {bres.get('source')}" + (f" · {bres.get('note_ar')}" if bres.get("note_ar") else ""),
                     base_pct + 57)
            except (ValueError, OSError) as exc:
                _log(job, "rendering", f"تعذر استخراج الضربات ({type(exc).__name__}) — القوالب بلا مزامنة ضربات (بلا تخمين)", base_pct + 57)
        spec = {
            "aspect": aspect,
            "title_ar": str(project.get("title") or topic),
            "brand_name_ar": str(project.get("brand_name_ar") or ""),
            "cta_ar": str((publish_kit.BRAND_CTA.get(brand) or "") if brand else ""),
            "scenes": [
                {"text": str(s.get("text") or ""), "subtext": str(s.get("subtext") or ""),
                 "kind": str(s.get("type") or "text"),
                 "duration_sec": float(s.get("durationSec") or 3),
                 "image": str(s.get("image") or ""),
                 "video": str(s.get("video") or "")}
                for s in (project.get("scenes") or [])
            ],
            "captions_words": _read_captions(pdir),
            "audio_rel": "voice_mastered.mp3" if (pdir / "voice_mastered.mp3").exists() else "voiceover.mp3",
            "style_dna": style_dna or {},
            "beats_sec": beats_sec,
            "duration_sec": float(project.get("voiceover_duration_sec") or 0) or None,
            # Wave 7.5 — الستايل المحلول + المصدر الصادق وعنوان المتصفح لكل براند
            "visual_style": resolved_style,
            "source_label_ar": str(egypt_calendar.BRAND_SOURCE_LABEL.get(brand) or ""),
            "browser_url": str(egypt_calendar.BRAND_BROWSER_URL.get(brand) or ""),
        }
        hres = hyperframes_runner.render_hyperframes(spec, pdir,
                                                     job_log=lambda m, pct=base_pct + 58: _log(job, "rendering", m, pct),
                                                     job=job)
        project["files"]["mp4"] = hres["mp4"]
        project["render_engine"] = "hyperframes-html-gsap"
    else:
        _log(job, "rendering", f"المرحلة 3 — رندر Remotion ({aspect}) {music_label}…", base_pct + 55)
        rres = srv.run_render_stage(project_id, aspect, None, job=job,
                                    options={"karaoke_captions": True,
                                             "screen_studio_frame": bool(captures)})
        project["files"]["mp4"] = "render.mp4"
        project["render_engine"] = "remotion"
    project["updated_at"] = datetime.now().isoformat()
    srv._save_project(pdir, project)

    # 6) الغلاف
    _log(job, "thumbnail", "توليد الغلاف التجاري…", base_pct + 80)
    thumb = thumbnail_gen.generate_thumbnail(pdir, aspect, str(project["files"]["mp4"]),
                                             str(project.get("title") or topic),
                                             job_log=lambda m, pct=base_pct + 82: _log(job, "thumbnail", m, pct))
    # 7) باقة النشر بعد حراس الصدق
    _log(job, "publish-kit", "بناء باقة النشر لكل المنصات (بعد حراس الصدق)…", base_pct + 90)
    kit = publish_kit.build_publish_kit(
        item, {"narration_script": project.get("narration_script"), "title": project.get("title")},
        glm_fact_pack_available=_fact_pack_available_for(brand))
    publish_kit.save_publish_kit(pdir, kit)
    # Wave 7.5 — تسجيل الستايل المستخدم فعلاً في الذاكرة التسويقية (منع التكرار
    # البصري يعمل عبر مسار الحملات أيضاً — لا المدير فقط)
    egypt_calendar.record_production({
        "brand": brand, "column": str(item.get("column") or ""),
        "topic_key": str(item.get("id") or ""), "winning_hook": topic,
        "run_id": project_id, "visual_style": resolved_style,
    })
    return {
        "project_id": project_id,
        "rel_dir": project.get("rel_dir"),
        "mp4_url": f"/api/outputs/{project.get('rel_dir')}/{project['files']['mp4']}",
        "thumbnail_url": f"/api/outputs/{project.get('rel_dir')}/{thumb['file']}",
        "srt_url": project.get("srt_url"),
        "engine": project.get("render_engine"),
        "visual_style": resolved_style,
        "visual_style_label_ar": style_label_ar(resolved_style),
        "warnings": script.get("warnings", []),
    }


def _read_captions(pdir: Path) -> List[Dict[str, Any]]:
    f = pdir / "captions_words.json"
    if not f.is_file():
        return []
    try:
        return json.loads(f.read_text(encoding="utf-8"))[:400]
    except (OSError, json.JSONDecodeError):
        return []


def run_selected_items(campaign_id: str, item_ids: List[str], options: Dict[str, Any],
                       job: Any) -> Dict[str, Any]:
    """الطابور التسلسلي الصارم — عنصر واحد في كل لحظة، إيقاف آمن بين العناصر."""
    campaign = campaign_planner.load_campaign(campaign_id)
    with _FLAGS_LOCK:
        CANCEL_FLAGS.pop(str(campaign_id), None)  # علم قديم لا يوقف تشغيلاً جديداً
    selected = [it for it in campaign["items"] if it["id"] in set(item_ids)]
    if not selected:
        raise ValueError("لا عناصر مختارة صالحة في هذا الطلب")
    voice_engine = str(options.get("voice_engine") or "edge_tts")
    render_engine = str(options.get("render_engine") or "remotion")
    if voice_engine not in VOICE_ENGINES or render_engine not in RENDER_ENGINES:
        raise ValueError(f"محرك غير معروف — الصوت: {VOICE_ENGINES} والريندر: {RENDER_ENGINES}")
    span = max(80 // len(selected), 1)
    results: List[Dict[str, Any]] = []
    for idx, item in enumerate(selected):
        if _cancel_requested(campaign_id, job):
            campaign_planner.update_item(campaign_id, item["id"], {"status": item.get("status") or "draft"})
            _log(job, "cancelled", "إيقاف آمن: اكتمل العنصر الجاري ولم يبدأ ما بعده", None)
            break
        base_pct = 5 + idx * span
        _log(job, "item", f"عنصر {idx + 1}/{len(selected)}: {item.get('title_ar', '')[:60]}", base_pct)
        try:
            summary = _produce_item(item, campaign, options, job, base_pct, span)
            campaign_planner.update_item(campaign_id, item["id"], {"status": "ready", "project": summary})
            item_entry = {"id": item["id"], "ok": True, **summary}
            _log(job, "item", f"اكتمل الإنتاج: {item['id']} — جاهز للنشر", base_pct + span - 1)
        except (RuntimeError, ValueError, OSError) as exc:
            item_entry = {"id": item["id"], "ok": False,
                          "error_ar": f"{type(exc).__name__}: {exc}"[:400]}
            _log(job, "item", f"فشل العنصر {item['id']} بأمانة: {item_entry['error_ar'][:120]}", base_pct + span - 1)
            try:
                campaign_planner.update_item(campaign_id, item["id"], {"status": "draft"})
            except ValueError:
                pass
        results.append(item_entry)
    with _FLAGS_LOCK:
        CANCEL_FLAGS.pop(str(campaign_id), None)
    ok_count = sum(1 for r in results if r.get("ok"))
    return {
        "campaign_id": campaign_id,
        "total": len(selected),
        "ok": ok_count,
        "failed": len(selected) - ok_count,
        "results": results,
    }


if __name__ == "__main__":
    print(json.dumps({"voice_engines": VOICE_ENGINES, "render_engines": RENDER_ENGINES},
                     ensure_ascii=False))
