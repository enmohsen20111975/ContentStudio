"""backend/server.py — ContentStudio Local Orchestrator (FastAPI, port 4001).
=============================================================================
واجهة خط الإنتاج المحلية لاستوديو ContentStudio — تشغّل كل شيء محلياً على
لابتوب المالك (لا VPS ولا سحابة):

  1) السكريبت     → VRAMBaton.chat_and_release() عبر LMStudio (gpt-oss-20b)
  2) تفريغ الـ VRAM → lms unload --all + free_vram >= 6000 MiB (بروتوكول العصا)
  3) الصوت المصري  → remotion-engine/generate_voiceover.py عبر .venv-gpu
                     (Subprocess معزول — يفرّغ الكارت تلقائياً عند الانتهاء)
  4) الريندر       → remotion-engine/render-reel.mjs (Remotion h264 yuv420p)

بروتوكول عصا الـ VRAM إلزامي: ممنوع تشغيل LLM وTTS وRemotion في نفس اللحظة
(8 GB VRAM على RTX 4000 Max-Q — CUDA OOM فوري لو خالف الترتيب).

القواعد:
  - Rule 20: Python هو العقل — كل قرارات خط الإنتاج من هنا.
  - Rule 27: لا بيانات مختلقة — السكريبت يمر عبر حارس الأرقام الصارم
    (core/content_factory/script_writer.validate_script_against_facts) وكل رقم
    في النص يجب أن يكون موجوداً حرفياً في Fact Pack البراند (قراءة فقط).
  - Rule 73: أسماء التأثيرات وأنواع المشاهد مطابقة حرفياً لمخطط scene.schema.ts.

تشغيل: python3 backend/server.py  (أو scripts/start_studio.sh)
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))            # core.* (vram_baton, brand_registry)
sys.path.insert(0, str(ROOT / "core"))   # content_factory.script_writer

from fastapi import FastAPI, File, HTTPException, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from core.vram_baton import VRAMBaton, get_gpu_telemetry, get_gpu_vram_mb, load_config  # noqa: E402
from core.brand_registry import list_brands, load_brand_adapter  # noqa: E402
from content_factory.script_writer import validate_script_against_facts  # noqa: E402
from backend.jobs import BATON, JOBS, JOBS_LOCK, Job, job_events_stream, start_job  # noqa: E402
from backend.media_paths import resolve_media_file  # noqa: E402
from backend.projects_store import load_project_payload, save_project_payload  # noqa: E402
from core.audio import captions as captions_mod  # noqa: E402
from core.audio.mastering import master_voice  # noqa: E402
from core.marketing.audio_director import synthesize_scene_aligned_audio  # noqa: E402 (Wave 8)
from core.media.broll_fetcher import attach_auto_broll, has_any_api_key  # noqa: E402

CFG = load_config()
OUTPUTS_DIR = ROOT / "outputs"
UPLOADS_DIR = OUTPUTS_DIR / "uploads"
REMOTION_DIR = ROOT / CFG["render"]["engine_dir"]
PUBLIC_STUDIO_DIR = REMOTION_DIR / "public" / "studio"
# Wave 8 — مجلد النسخ النهائية للمحرر (media/export/<timestamp>_editor.mp4)
MEDIA_EXPORT_DIR = ROOT / "media" / "export"
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_STUDIO_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_EXPORT_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_AUDIO_EXT = {".mp3", ".wav", ".m4a", ".ogg"}
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # صوت ≤ 25MB وصورة ≤ 8MB تُفحص لاحقاً بدقة

# هاشتاغات تحريرية ثابتة لكل براند (نصوص هوية — ليست بيانات سوق — Rule 27)
BRAND_HASHTAGS: Dict[str, str] = {
    "invist_egx": "#البورصة_المصرية #دليل_الاستثمار #تحليل_أسواق",
    "engineering": "#هندسة #شرح_هندسي #مشاريع",
    "education": "#تعليم #درس #كبسولة_معرفية",
}

STUDIO_VERSION = "1.0.0"

# ── عقود المشاهد — مطابقة حرفية لـ remotion-engine/src/schemas/scene.schema.ts (Rule 73)
SCENE_TYPES = {
    "hook", "chart", "proof", "text", "image", "screenshot",
    "list", "comparison", "quote", "cta",
}
SCENE_EFFECTS = {
    "line-chart", "area-chart", "donut-chart", "stat-counter", "comparison-chart",
    "progress-bars", "ken-burns", "parallax-pan", "zoom-pulse",
    "typewriter-subtitle", "text-highlight", "animated-list", "glitch-text",
    "camera-shake", "cross-dissolve", "clock-wipe", "slide-wipe",
    "lower-third", "end-card", "subscribe-reminder", "quote-card",
    "whiteboard-reveal", "screenshot-frame", "screen-studio",
}
DEFAULT_EFFECT_BY_TYPE = {
    "hook": "typewriter-subtitle",
    "chart": "line-chart",
    "proof": "stat-counter",
    "text": "text-highlight",
    "image": "ken-burns",
    "screenshot": "screenshot-frame",
    "list": "animated-list",
    "comparison": "comparison-chart",
    "quote": "quote-card",
    "cta": "end-card",
}
# أرقام بنية مسموح بها دائماً (عدّ الكلمات/النقاط — ليست بيانات سوق)
STRUCTURAL_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 45, 60, 90, 100]

FORMAT_DIMENSIONS = {
    "9:16": {"width": 1080, "height": 1920},
    "16:9": {"width": 1920, "height": 1080},
    "1:1": {"width": 1080, "height": 1080},
}
ASPECT_FACT_FORMAT = {"9:16": "daily_recap", "16:9": "lecture_16_9", "1:1": "daily_recap"}


def pick_composition(brand_id: str, aspect: str, scenes: List[Dict[str, Any]]) -> str:
    """يختار تركيبة الرندر حسب المقاس والبراند ومحتوى المشاهد.

    9:16 → SceneReel (التركيبة الرأسية الأصلية).
    1:1  → SquarePost1x1.
    16:9 → WhiteboardLesson16x9 لو المشاهد سبورة، EngineeringExplain16x9
           لبراند الهندسة، وإلا LectureVideo16x9 (الدروس العلمية).
    """
    if aspect == "9:16":
        return "SceneReel"
    if aspect == "1:1":
        return "SquarePost1x1"
    if any((s.get("effect") or "") == "whiteboard-reveal" for s in scenes):
        return "WhiteboardLesson16x9"
    if brand_id == "engineering":
        return "EngineeringExplain16x9"
    return "LectureVideo16x9"


# عصا الـ VRAM + إدارة المهام + SSE في backend/jobs.py (SRP — مشتركة مع الموجّهات)
_baton = VRAMBaton(CFG)

def fetch_fact_pack(brand: Dict[str, Any], aspect: str, topic: str) -> Dict[str, Any]:
    """Fact Pack قراءة فقط من محوّل البراند (Rule 27 — مصدر الأرقام الوحيد)."""
    fmt = ASPECT_FACT_FORMAT.get(aspect, "daily_recap")
    adapter = load_brand_adapter(brand["id"])
    try:
        return adapter.fetch_fact_pack(format_id=fmt, topic=topic)
    except TypeError:
        return adapter.fetch_fact_pack(format_id=fmt)


def guard_pack(fact_pack: Dict[str, Any]) -> Dict[str, Any]:
    """يضيف أرقام العدّ البنيوية (1..100) إلى الحزمة قبل الحارس — ليست بيانات سوق."""
    pack = dict(fact_pack or {})
    pack["structural_counts"] = list(STRUCTURAL_COUNTS)
    return pack


def _truncate_for_prompt(pack: Dict[str, Any], depth: int = 0) -> Dict[str, Any]:
    """يقلص الحزمة للبرومبت بحجم صارم (≤ 3500 حرف) لمنع exceed_context_size_error على 8192 token."""
    if depth > 3 or not isinstance(pack, dict):
        return pack
    out: Dict[str, Any] = {}
    for k, v in pack.items():
        if k in {"candles", "candlesticks", "history", "series", "ohlc"} and isinstance(v, list):
            out[k] = v[-5:]
        elif isinstance(v, list):
            trimmed = [_truncate_for_prompt(x, depth + 1) if isinstance(x, dict) else x for x in v[:6]]
            out[k] = trimmed
        elif isinstance(v, dict):
            out[k] = _truncate_for_prompt(v, depth + 1)
        elif isinstance(v, str) and len(v) > 400:
            out[k] = v[:400] + "…"
        else:
            out[k] = v
    if depth == 0:
        raw_js = json.dumps(out, ensure_ascii=False)
        if len(raw_js) > 3500:
            out = {
                "brand_id": out.get("brand_id"),
                "format": out.get("format"),
                "topic": out.get("topic"),
                "available": out.get("available"),
                "summary_excerpt": raw_js[:3000],
            }
    return out


def _extract_json(text: str) -> Optional[Dict[str, Any]]:
    """يستخرج أول كائن JSON من رد النموذج (يتحمّل fences ونصاً زائداً)."""
    if not text:
        return None
    cleaned = re.sub(r"```(?:json)?", "", text).strip()
    start = cleaned.find("{")
    if start < 0:
        return None
    depth = 0
    in_str = False
    esc = False
    for i in range(start, len(cleaned)):
        ch = cleaned[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                candidate = cleaned[start:i + 1]
                try:
                    parsed = json.loads(candidate)
                    return parsed if isinstance(parsed, dict) else None
                except json.JSONDecodeError:
                    return None
    return None


def _normalize_scenes(raw_scenes: Any) -> tuple[List[Dict[str, Any]], List[str]]:
    """تنظيف مشاهد النموذج: معرّفات scN، أنواع/تأثيرات معروفة، مدد منطقية.
    يعيد (scenes, warnings[]) — الحذف الصريح بدل التخمين (Rule 27)."""
    warnings: List[str] = []
    scenes: List[Dict[str, Any]] = []
    if not isinstance(raw_scenes, list) or not raw_scenes:
        raise ValueError("النموذج أعاد قائمة مشاهد فارغة — أعد المحاولة بموضوع أوضح")
    for i, raw in enumerate(raw_scenes[:40], start=1):
        if not isinstance(raw, dict):
            warnings.append(f"مشهد {i} تجاهل (ليس كائناً)")
            continue
        stype = str(raw.get("type") or "text").strip()
        if stype == "screenshot":
            # screenshot يحتاج مواصفة التقاط من Playwright — غير مدعوم في خط الواجهة
            stype = "image"
        if stype not in SCENE_TYPES:
            warnings.append(f"مشهد {i}: نوع غير معروف '{stype}' → text")
            stype = "text"
        effect = str(raw.get("effect") or "").strip()
        if effect and effect not in SCENE_EFFECTS:
            warnings.append(f"مشهد {i}: تأثير غير معروف '{effect}' → الافتراضي")
            effect = ""
        if not effect:
            effect = DEFAULT_EFFECT_BY_TYPE[stype]
        try:
            dur = float(raw.get("durationSec") or 3.0)
        except (TypeError, ValueError):
            dur = 3.0
        dur = max(1.5, min(15.0, dur))
        data: List[Dict[str, Any]] = []
        for d in (raw.get("data") or [])[:20]:
            if isinstance(d, dict) and str(d.get("label") or "").strip():
                try:
                    value = float(d.get("value"))
                except (TypeError, ValueError):
                    continue  # قيمة غير رقمية تُحذف — لا ملفّق
                data.append({"label": str(d["label"])[:40], "value": value})
        scene: Dict[str, Any] = {
            "id": f"sc{i}", "type": stype, "effect": effect, "durationSec": round(dur, 1),
        }
        if raw.get("text"):
            scene["text"] = str(raw["text"])[:300]
        if raw.get("subtext"):
            scene["subtext"] = str(raw["subtext"])[:500]
        if data:
            scene["data"] = data
        if raw.get("image"):
            scene["image"] = str(raw["image"])[:500]
        scenes.append(scene)
    if not scenes:
        raise ValueError("لا مشاهد صالحة في رد النموذج — أعد المحاولة")
    return scenes, warnings


def _all_text_of(scenes: List[Dict[str, Any]], narration: str) -> str:
    parts = [narration]
    for s in scenes:
        parts.append(str(s.get("text") or ""))
        parts.append(str(s.get("subtext") or ""))
    return "\n".join(parts)


# ═══════════════════════════════ خطوات خط الإنتاج ═══════════════════════════════

def _brand_map() -> Dict[str, Dict[str, Any]]:
    return {b["id"]: b for b in list_brands()}


def _new_project_dir(brand_id: str) -> tuple[str, Path]:
    today = datetime.now().strftime("%Y-%m-%d")
    project_id = f"{brand_id}_{datetime.now().strftime('%H%M%S')}_{uuid.uuid4().hex[:6]}"
    pdir = OUTPUTS_DIR / brand_id / today / project_id
    pdir.mkdir(parents=True, exist_ok=True)
    return project_id, pdir


def _save_project(pdir: Path, payload: Dict[str, Any]) -> None:
    save_project_payload(pdir, payload)  # النسخة الوحيدة في backend/projects_store.py (Rule 28)


def _build_social_kit(brand: Dict[str, Any], aspect: str, topic: str, title: str) -> Dict[str, str]:
    """حزمة النشر — نصوص تحريرية من إعدادات البراند حصراً (Rule 27: لا بيانات مختلقة)."""
    cta = str(brand.get("default_cta") or "").strip()
    disclaimer = str(brand.get("disclaimer_ar") or "").strip()
    website = str(brand.get("website") or "").strip()
    caption_parts = [t for t in [title, topic, cta, disclaimer] if t]
    pinned_parts = [t for t in [website, disclaimer] if t]
    return {
        "title": title or topic,
        "caption": "\n\n".join(caption_parts),
        "hashtags": BRAND_HASHTAGS.get(str(brand.get("id")), "#ContentStudio"),
        "pinned_comment": "\n".join(pinned_parts),
        "format": aspect,
        "market": str(brand.get("id") or ""),
    }


def _compose_project(project_id: str, pdir: Path, brand_id: str, aspect: str,
                     topic: str, brief: str, script: Dict[str, Any]) -> Dict[str, Any]:
    brands = _brand_map()
    brand = brands.get(brand_id, {})
    scenes = script["scenes"]
    return {
        "project_id": project_id,
        "brand_id": brand_id,
        "brand_name_ar": brand.get("name_ar"),
        "aspect": aspect,
        "topic": topic,
        "brief": brief,
        "title": script["title"],
        "narration_script": script["narration_script"],
        "scenes": scenes,
        "warnings": script.get("warnings", []),
        "model": script.get("model"),
        "fact_pack_available": script.get("fact_pack_available", False),
        "voice": "habibi-eg",
        "palette": "dark",
        "composition": pick_composition(brand_id, aspect, scenes),
        "social_kit": _build_social_kit(brand, aspect, topic, script["title"]),
        "files": {},
        "subtitles": [],
        "created_at": datetime.now().isoformat(),
        "updated_at": datetime.now().isoformat(),
        "rel_dir": f"{brand_id}/{pdir.parent.name}/{project_id}",
    }


# load_project_payload مستوردة من backend/projects_store.py — نسخة واحدة حصراً (Rule 28)


def run_script_stage(brand_id: str, aspect: str, topic: str, brief: str,
                     model: Optional[str] = None, job: Optional[Job] = None,
                     llm_mode: str = "") -> Dict[str, Any]:
    """المرحلة 1 — العقل: سكريبت + مشاهد موحدة عبر VRAMBaton (Wave 5 — أوضاع سرعة).

    llm_mode: "fast" (qwen2.5-7b ~5 ثوانٍ · بث حي) | "quality" (gpt-oss-20b · بث حي
    وreasoning_effort=low) | "deterministic" (0 ثانية · 0 VRAM · بلا LLM) — والفراغ
    يفعل السلوك الافتراضي التاريخي (gpt-oss-20b بلا بث). لا تحويل خفي بين الأوضاع.
    """
    brands = _brand_map()
    brand = brands.get(brand_id)
    if not brand:
        raise ValueError(f"براند غير معروف: '{brand_id}' — المسموح: {sorted(brands)}")
    dims = FORMAT_DIMENSIONS.get(aspect)
    if not dims:
        raise ValueError(f"مقاس غير مدعوم: '{aspect}' — المسموح: 9:16 / 16:9 / 1:1")

    if job:
        job.emit("llm", "جلب Fact Pack من محوّل البراند (قراءة فقط)…", 5)
    fact_pack = fetch_fact_pack(brand, aspect, topic)

    if job:
        job.emit("llm",
                 f"تحميل النموذج وتوليد السكريبت عبر {CFG['lmstudio']['default_script_model']}…", 12)
    BATON.set("llm")

    # أرقام البنية مسموحة دائماً؛ بقية الأرقام من الحزمة حصراً (Rule 27)
    allowed_pack = guard_pack(fact_pack)
    pack_for_prompt = _truncate_for_prompt(fact_pack)
    pack_available = bool(fact_pack.get("available"))
    no_numbers_rule = "" if pack_available else (
        "\nمهم جداً: Fact Pack غير متاح الآن — ممنوع نهائياً ذكر أي رقم أو سعر أو نسبة أو تاريخ. "
        "اكتب محتوى نوعياً فقط (بدون أي أرقام مطلقاً) ومشاهد data فارغة."
    )

    system_prompt = (
        "أنت كاتب سكربتات إعلانية وتعليمية بالعامية المصرية لاستوديو إنتاج فيديو محلي.\n"
        "قواعد صارمة غير قابلة للتفاوض:\n"
        "1) ممنوع تختلق أي رقم أو سعر أو نسبة أو تاريخ — كل رقم لازم يكون موجود حرفياً في FACT_PACK.\n"
        "2) ممنوع كلمات لاتينية غير موجودة في FACT_PACK (رموز مثل EGX مسموحة فقط لو موجودة).\n"
        "3) عامية مصرية طبيعية صالحة للنطق بصوت Habibi-TTS (جمل قصيرة واضحة).\n"
        "4) ردّك JSON واحد صالح فقط — بدون أي شرح خارج JSON وبدون علامات ```.\n"
        "مخطط JSON المطلوب:\n"
        '{"title": "عنوان قصير جذاب", "narration_script": "النص الكامل اللي هيتقرأ صوتياً", '
        '"scenes": [{"id": "sc1", "type": "hook|chart|proof|text|image|list|comparison|quote|cta", '
        '"effect": "اسم التأثير", "text": "نص المشهد", "subtext": "نص ثانوي اختياري", '
        '"data": [{"label": "وصف", "value": 0}], "durationSec": 3}]}\n'
        f"التأثيرات المسموحة: {', '.join(sorted(SCENE_EFFECTS))}"
    )
    user_prompt = (
        f"البراند: {brand.get('name_ar')} (معرّف: {brand_id})\n"
        f"اللهجة: {brand.get('dialect')} | المقاس المستهدف: {aspect} "
        f"({dims['width']}×{dims['height']} على 30fps)\n"
        + ("المقاس " + aspect + " يعني: " + {
            "9:16": "ريلز قصير ومكثف (12-20 ثانية إجمالاً، 4-6 مشاهد)",
            "16:9": "درس أو شرح علمي (45-90 ثانية، 6-10 مشاهد)",
            "1:1": "منشور مربع قصير (10-15 ثانية، 3-4 مشاهد)",
           }[aspect] + "\n")
        + f"الموضوع: {topic}\n"
        + (f"تفاصيل إضافية من المستخدم: {brief}\n" if brief else "")
        + f"دعوة الإجراء المعتمدة للبراند: {brand.get('default_cta')}\n"
        + f"إخلاء المسؤولية المعتمد: {brand.get('disclaimer_ar')}\n"
        + "أضف مشهد cta أخير يستخدم دعوة الإجراء أعلاه حرفياً.\n"
        + no_numbers_rule
        + "\nFACT_PACK (المرجع الوحيد للأرقام — Rule 27):\n"
        + json.dumps(pack_for_prompt, ensure_ascii=False)
    )

    messages = [{"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}]

    # ── Wave 5: وضع حتمي فوري (0 VRAM) — سكريبت تحريري من الحقائق بلا أي أرقام ──
    if str(llm_mode or "").lower() == "deterministic":
        if job:
            job.emit("llm", "وضع حتمي فوري: سكريبت من الحقائق بلا LLM وبلا VRAM…", 20)
        cta = str(brand.get("default_cta") or "")
        raw_scenes = [
            {"id": "sc1", "type": "hook", "effect": "typewriter-subtitle",
             "text": str(topic)[:90], "durationSec": 3},
            {"id": "sc2", "type": "text", "effect": "text-highlight",
             "text": (str(brief)[:120] or str(brand.get("name_ar") or "")), "durationSec": 4},
            {"id": "sc3", "type": "cta", "effect": "end-card", "text": cta, "durationSec": 3},
        ]
        scenes, warnings = _normalize_scenes(raw_scenes)
        narration = " ".join(str(s.get("text") or "") for s in scenes if s.get("text")).strip()
        return {
            "title": str(topic)[:100],
            "narration_script": narration,
            "scenes": scenes,
            "warnings": warnings + ["وضع حتمي فوري (0 VRAM — بلا LLM): نص تحريري من الحقائق المكتشفة "
                                    "بلا أي رقم خارج Fact Pack (Rule 27)"],
            "model": "deterministic-facts",
            "elapsed_sec": 0,
            "fact_pack_available": pack_available,
            "vram_after": get_gpu_vram_mb(),
        }

    mode_cfg = (CFG.get("llm_modes") or {}).get(str(llm_mode or "").lower())
    if mode_cfg:
        used_model = model or mode_cfg["model"]
        if job:
            tel = get_gpu_telemetry()
            job.emit("llm", f"GPU قبل التحميل: {tel['used_mb']}/{tel['total_mb']} MB "
                     f"({tel['gpu_util_pct']}% استخدام)", kind="gpu", data=tel)
            job.emit("llm", f"بث حي عبر {used_model} ({llm_mode}) — التوكنات تظهر لحظياً في الكونسول…", 20)
        chat = _baton.chat_stream_and_release(
            messages, model=used_model, temperature=0.65, max_tokens=2600,
            on_token=(lambda chunk, stats: job.emit(
                "llm", f"{stats.get('model', '')} · {stats.get('tok_per_sec')} tok/s",
                kind="token", data={"chunk": chunk, **stats})) if job else None,
            cancel_event=(job.cancel_event if job else None),
            reasoning_effort=mode_cfg.get("reasoning_effort"),
            gpu_ratio=mode_cfg.get("gpu_ratio"),
            context_length=mode_cfg.get("context_length"))
        if chat.get("cancelled"):
            raise RuntimeError("أُلغي توليد السكريبت بإيقاف فوري — نُهي البث وفُرّغت الـ VRAM")
    else:
        used_model = model or CFG["lmstudio"]["default_script_model"]
        chat = _baton.chat_and_release(messages, model=used_model, temperature=0.65, max_tokens=2600)
    content = chat.get("content") or ""
    parsed = _extract_json(content)
    if not parsed:
        raise ValueError("رد النموذج لا يحتوي JSON صالحاً — أعد المحاولة أو وضّح الموضوع")
    title = str(parsed.get("title") or topic).strip()[:120] or topic
    narration = str(parsed.get("narration_script") or "").strip()
    scenes, warnings = _normalize_scenes(parsed.get("scenes"))

    if not narration:
        # من نصوص المشاهد نفسها (لا اختلاق — Rule 27)
        narration = " ".join(str(s.get("text") or "") for s in scenes if s.get("text")).strip()

    # حارس الأرقام — محاولة تصحيح واحدة ثم رفض صريح
    ok, violations = validate_script_against_facts(_all_text_of(scenes, narration), allowed_pack)
    if not ok and violations:
        if job:
            job.emit("llm", "الحارس رصد أرقاماً خارج Fact Pack — إعادة تصحيح للنموذج…", 25)
        fix_user = (
            "الرد السابق فيه أرقام/رموز غير موجودة في FACT_PACK (ممنوع — Rule 27):\n"
            + "\n".join(f"- {v}" for v in violations[:20])
            + "\nأعد إخراج نفس JSON معدّلاً: احذف كل رقم غير موجود في FACT_PACK أو استبدله بصياغة "
            "نوعية بدون أرقام. أعد نفس المخطط بالحرف بدون أي شرح خارج JSON."
        )
        chat2 = _baton.chat_and_release(
            [messages[0], {"role": "user", "content": user_prompt + "\n\n" + fix_user}],
            model=used_model, temperature=0.5, max_tokens=1800)
        parsed2 = _extract_json(chat2.get("content") or "")
        if parsed2:
            title = str(parsed2.get("title") or title).strip()[:120] or title
            narration = str(parsed2.get("narration_script") or narration).strip() or narration
            scenes, warnings2 = _normalize_scenes(parsed2.get("scenes"))
            warnings = warnings + warnings2
        ok, violations = validate_script_against_facts(_all_text_of(scenes, narration), allowed_pack)
        if not ok:
            raise ValueError(
                "حارس الأرقام رفض السكريبت بعد التصحيح — أرقام غير موجودة في Fact Pack: "
                + ", ".join(violations[:10]))

    return {
        "title": title,
        "narration_script": narration,
        "scenes": scenes,
        "warnings": warnings,
        "model": chat.get("model", used_model),
        "elapsed_sec": chat.get("elapsed_sec"),
        "fact_pack_available": pack_available,
        "vram_after": get_gpu_vram_mb(),
    }


def ensure_vram_for_tts(job: Optional[Job] = None) -> Dict[str, int]:
    """المرحلة 2أ — تفريغ الـ LLM والتأكد من free >= 6000 MiB قبل Habibi-TTS."""
    if job:
        job.emit("unloading", "تفريغ كل نماذج LMStudio من الـ VRAM…", 45)
    BATON.set("unloading")
    vram = _baton.unload_all_llms()
    min_free = int(CFG["vram_baton"]["min_free_vram_mb_for_tts"])
    if 0 <= vram["free_mb"] < min_free:
        raise RuntimeError(
            f"الـ VRAM غير كافية للتوليد الصوتي: {vram['free_mb']} MiB متاحة والمطلوب {min_free} MiB — "
            "أغلق النماذج الثقيلة ثم أعد المحاولة (لا نجبر الكارت — حماية من CUDA OOM)")
    if vram["free_mb"] < 0 and job:
        job.emit("unloading", "تحذير: nvidia-smi غير متاح — لا يمكن التحقق من الـ VRAM", 45)
    return vram


def run_voice_stage(project_id: str, text: str, voice: str,
                    job: Optional[Job] = None,
                    master_audio: bool = True,
                    music_src: Optional[str] = None,
                    karaoke_captions: bool = True,
                    ref_audio: str = "",
                    ref_text: str = "",
                    voice_engine: str = "") -> Dict[str, Any]:
    """المرحلة 2ب — Habibi-TTS EGY عبر .venv-gpu كـ Subprocess معزول.

    Wave 4 — محركان اختياريان (voice_engine):
      "" / "habibi_clone" : Habibi-TTS CUDA — وref_audio (كليب media/voices)
                            يستنسخ صوتاً مخصصاً عبر --ref-audio (عصا VRAM إلزامية).
      "edge_tts"          : Edge-TTS فوري 0-VRAM (ar-EG-ShakirNeural/Salma).

    Wave 7 — ref_text اختياري: نص العينة المرجعية المنطوقة فعلاً (من
    media/voices/<stem>.txt) يُمرّر عبر --ref-text — استنساخ أسرع وأدق بلا Whisper.

    Wave 3 بعد التوليد مباشرة (0 VRAM — CPU حصراً):
      - هندسة إذاعية: قص صمت + EBU R128 + دمج موسيقى مع Auto-Ducking (اختياري).
      - ترجمة كاريوكي: captions_words.json + subtitles.srt (whisper أو حتمي).
    كل فشل هنا سقوط رشيق صادق — الصوت الخام يبقى أساس التسليم دائماً.
    """
    project = load_project_payload(project_id)
    pdir = Path(project["dir"])
    out_mp3 = pdir / "voiceover.mp3"
    if not text.strip():
        raise ValueError("لا يوجد نص تعليق صوتي — اكتب السكريبت أو ولّده أولاً")

    if voice_engine == "edge_tts":
        # 0 VRAM — بلا تفريغ ولا بيئة CUDA (فشل الشبكة = خطأ صادق، لا تحويل خفي)
        if job:
            job.emit("tts", "توليد الصوت عبر Edge-TTS (0 VRAM)…", 55)
        BATON.set("tts")
        if str(REMOTION_DIR) not in sys.path:
            sys.path.insert(0, str(REMOTION_DIR))
        from generate_voiceover import generate as _gen_vo  # noqa: PLC0415
        edge_voice = voice if str(voice).startswith("ar-") else "ar-EG-ShakirNeural"
        try:
            res = _gen_vo(text, voice=edge_voice, out_path=out_mp3)
        except Exception as exc:  # noqa: BLE001 — خطأ صادق واضح على الحد
            raise RuntimeError(f"فشل Edge-TTS فعلياً: {type(exc).__name__}: {exc}") from exc
        voice_meta: Dict[str, Any] = {
            "duration_sec": res.get("duration_sec"),
            "subtitles": res.get("subtitles") or [],
            "engine": res.get("engine") or f"edge-tts ({edge_voice})",
        }
    else:
        ensure_vram_for_tts(job)
        if ref_audio:
            ref_path = Path(ref_audio)
            if not ref_path.is_file():
                raise ValueError(f"كليب الصوت المرجعي غير موجود: «{ref_path.name}» — اختر كليباً من مكتبة الأصوات")
            if job:
                job.emit("tts", f"استنساخ صوت مخصص من «{ref_path.name}» على CUDA…", 55)
        if job:
            job.emit("tts", f"توليد الصوت المصري ({voice}) — يستغرق نحو 20 ثانية…", 55)
        BATON.set("tts")

        venv_python = ROOT / CFG["tts"]["venv_python"]
        if not venv_python.exists():
            raise RuntimeError(
                f"بيئة الصوت غير موجودة: {venv_python} — ثبّت .venv-gpu أولاً "
                "(لا تحويل تلقائي إلى محرك آخر — صوت المالك المعتمد فقط)")
        cmd = [str(venv_python), "generate_voiceover.py",
               "--text", text, "--voice", voice, "--out", str(out_mp3)]
        if ref_audio:
            cmd += ["--ref-audio", str(Path(ref_audio).resolve())]
        if ref_text:
            cmd += ["--ref-text", str(ref_text)[:400]]  # Wave 7 — نص العينة (بلا Whisper)
        # Wave 5 — Popen مراقَب: بث stdout سطراً بسطر للكونسول الحي + إلغاء فوري
        proc = subprocess.Popen(cmd, cwd=str(REMOTION_DIR), stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, bufsize=1)
        if job:
            job.register_process(proc)
        out_lines: List[str] = []
        assert proc.stdout is not None
        for line in proc.stdout:
            s = line.rstrip()
            if not s:
                continue
            out_lines.append(s)
            if job:
                job.emit("tts", s[:240], None, {"log": True}, kind="stdout")
            if job and job.cancel_event.is_set():
                proc.terminate()
                break
        code = proc.wait(timeout=60)
        if job:
            job.unregister_process(proc)
        if job and job.cancel_event.is_set():
            raise RuntimeError("أُلغي توليد الصوت بإيقاف فوري — نُهيت العملية وسيُفرَّغ الـ VRAM")
        if code != 0 or not out_mp3.exists():
            tail = "\n".join(out_lines[-8:])[-500:]
            raise RuntimeError(f"فشل توليد الصوت (exit {code}): {tail}")

        # stdout ينتهي بكائن JSON النتيجة (التفاصيل على stderr)
        voice_meta = {}
        for line in reversed(out_lines):
            line = line.strip()
            if line.startswith("{"):
                try:
                    voice_meta = json.loads(line)
                    break
                except json.JSONDecodeError:
                    continue
    subtitles = voice_meta.get("subtitles") or []
    duration = float(voice_meta.get("duration_sec") or 0.0)
    engine = str(voice_meta.get("engine") or "habibi-tts (EGY)")

    # انسخ الصوت إلى public/studio/<pid> ليعبره Remotion staticFile + معاينة الواجهة
    pub_dst = PUBLIC_STUDIO_DIR / project_id
    pub_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(out_mp3, pub_dst / "voiceover.mp3")

    # ── Wave 3: هندسة الصوت الإذاعية + Auto-Ducking (FFmpeg خالص — 0 VRAM) ──
    mastering_warnings: List[str] = []
    mastered = False
    if master_audio:
        if job:
            job.emit("audio", "هندسة الصوت الإذاعية: قص الصمت + معايرة EBU R128"
                     + (" + دمج موسيقى بكتم تلقائي" if music_src else ""), 58)
        music = resolve_media_file(music_src or "", CFG["render"]["engine_dir"]) if music_src else None
        if music_src and music is None:
            mastering_warnings.append("رابط الموسيقى غير صالح — الإهمال بأمان (الأصول الداخلية حصراً)")
        mres = master_voice(out_mp3, pdir, music_path=music)
        if mres.get("ok"):
            mastered = True
            if mres.get("duration_sec"):
                duration = float(mres["duration_sec"])
            shutil.copy2(pdir / "voice_mastered.mp3", pub_dst / "voice_mastered.mp3")
            mastering_warnings.extend(mres.get("warnings", []))
            if job:
                job.emit("audio", f"الصوت المُعايَر جاهز ({mres.get('mode')}) — "
                         f"المدة {duration:.1f} ثانية", 59)
        else:
            mastering_warnings.append(mres.get("message_ar") or "فشل هندسة الصوت — الصوت الخام أساس التسليم")
            if job:
                job.emit("audio", mastering_warnings[-1], 59)

    # ── Wave 3: ترجمة الكاريوكي كلمة بكلمة + SRT (0 VRAM) ──
    cap: Dict[str, Any] = {}
    captions_words: List[Dict[str, Any]] = []
    if karaoke_captions:
        if job:
            job.emit("captions", "توليد ترجمة الكاريوكي كلمة بكلمة + ملف SRT…", 60)
        cap_audio = pdir / "voice_mastered.mp3" if mastered else out_mp3
        cap = captions_mod.generate_captions(cap_audio, text, duration, pdir)
        if cap.get("ok"):
            captions_words = json.loads((pdir / "captions_words.json").read_text(encoding="utf-8"))
            if job:
                job.emit("captions",
                         f"الترجمة جاهزة ({cap.get('mode')}) — {cap.get('words_count')} كلمة + subtitles.srt", 61)
        else:
            mastering_warnings.append(cap.get("message_ar") or "فشل توليد الترجمة — استمرار بدون كاريوكي")
            if job:
                job.emit("captions", mastering_warnings[-1], 61)

    project["narration_script"] = text
    project["voice"] = voice
    project["files"]["voiceover"] = "voiceover.mp3"
    # الصوت المُعايَر هو أساس الرندر والمعاينة عند توفره (السقوط: الخام)
    project["files"]["voiceover_public"] = (
        f"studio/{project_id}/voice_mastered.mp3" if mastered
        else f"studio/{project_id}/voiceover.mp3")
    if mastered:
        project["files"]["voice_mastered"] = "voice_mastered.mp3"
        project["files"]["voice_mastered_public"] = f"studio/{project_id}/voice_mastered.mp3"
        project["audio_mastering"] = "mastered" if not music_src else "mastered+ducked"
    if cap.get("ok"):
        project["files"]["captions_words"] = "captions_words.json"
        project["files"]["subtitles_srt"] = "subtitles.srt"
        project["srt_url"] = f"/api/outputs/{project['rel_dir']}/subtitles.srt"
        project["captions_mode"] = cap.get("mode")
    project["mastering_warnings_ar"] = mastering_warnings
    project["subtitles"] = subtitles
    project["voiceover_duration_sec"] = duration
    project["voice_engine"] = engine
    project["updated_at"] = datetime.now().isoformat()
    _save_project(pdir, project)

    return {
        "audio_url": (f"/api/outputs/{project['rel_dir']}/voice_mastered.mp3" if mastered
                      else f"/api/outputs/{project['rel_dir']}/voiceover.mp3"),
        "mastered": mastered,
        "srt_url": project.get("srt_url"),
        "captions_mode": cap.get("mode"),
        "captions_words": captions_words[:400],
        "subtitles": subtitles,
        "duration_sec": duration,
        "engine": engine,
        "warnings_ar": mastering_warnings,
        "vram": get_gpu_vram_mb(),
    }


TRANSITIONS = {"none", "fade", "slide", "wipe"}


def run_render_stage(project_id: str, aspect: Optional[str], composition: Optional[str],
                     job: Optional[Job] = None,
                     options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """المرحلة 3 — Remotion render عبر render-reel.mjs (h264 yuv420p).

    خيارات اللمسة التجارية (Wave 3 — كلها 0 VRAM أو CPU):
      transition         : none | fade | slide | wipe — انتقالات المشاهد.
      karaoke_captions   : كاريوكي كلمة بكلمة من captions_words.json.
      screen_studio_frame: استبدال screenshot-frame بـ screen-studio (إطار استوديو).
      auto_broll         : إرفاق B-Roll من الكاش للمشاهد الخالية من الصور (بمفتاح API فقط).
    المشاهد تُنسخ للرندر فقط — project.json يبقى كما اعتُمد (لا تعديل خفي).
    """
    project = load_project_payload(project_id)
    pdir = Path(project["dir"])
    scenes = project.get("scenes") or []
    if not scenes:
        raise ValueError("لا مشاهد في المشروع — ولّد السكريبت أولاً")
    aspect = aspect or project.get("aspect") or "9:16"
    comp = composition or project.get("composition") or pick_composition(
        project["brand_id"], aspect, scenes)

    if job:
        job.emit("rendering", f"تجهيز Props ورندر {comp}…", 70)
    BATON.set("rendering")

    settings: Dict[str, Any] = {
        "brandName": project.get("brand_name_ar") or project.get("title") or "",
        "palette": project.get("palette") or "dark",
        "font": "cairo",
        "logoUrl": "logo-square.png",
    }

    # ── خيارات اللمسة التجارية (نسخة عمل — لا تعديل على المشروع المعتمد) ──
    opts = options or {}
    work_scenes = [dict(s) for s in scenes]
    if opts.get("screen_studio_frame"):
        swapped = 0
        for s in work_scenes:
            if (s.get("effect") or "") == "screenshot-frame" or s.get("type") == "screenshot":
                s["effect"] = "screen-studio"
                swapped += 1
        if job and swapped:
            job.emit("rendering", f"إطار Screen-Studio مُطبّق على {swapped} مشهد لقطات", 71)
    if opts.get("auto_broll"):
        if has_any_api_key():
            bres = attach_auto_broll(work_scenes, str(project.get("topic") or ""))
            if bres.get("added") and job:
                job.emit("rendering", f"أُرفقت {bres['added']} وسائط B-Roll من الكاش", 71)
            elif job:
                job.emit("rendering", bres.get("message_ar") or "لا B-Roll متاح", 71)
            # مسارات الكاش المطلقة → داخل public/studio ليفهمها staticFile
            for s in work_scenes:
                img = str(s.get("image") or "")
                if img.startswith(str(OUTPUTS_DIR)):
                    cached = Path(img)
                    dst_dir = PUBLIC_STUDIO_DIR / project_id
                    dst_dir.mkdir(parents=True, exist_ok=True)
                    dst = dst_dir / f"broll_{cached.name}"
                    if not dst.exists():
                        shutil.copy2(cached, dst)
                    s["image"] = f"studio/{project_id}/broll_{cached.name}"
        elif job:
            job.emit("rendering",
                     "B-Roll التلقائي معطّل — لا مفتاح PEXELS_API_KEY/PIXABAY_API_KEY في البيئة (بلا روابط مختلقة)", 71)
    transition = str(opts.get("transition") or "fade")
    settings["transition"] = transition if transition in TRANSITIONS else "fade"

    props: Dict[str, Any] = {
        "scenes": work_scenes,
        "settings": settings,
        "subtitles": project.get("subtitles") or [],
    }
    # كاريوكي الكلمات — من ملف الترجمة الحقيقي للمشروع إن وجد (Rule 27)
    if opts.get("karaoke_captions", True):
        cap_file = pdir / "captions_words.json"
        if cap_file.exists():
            try:
                props["captionWords"] = json.loads(cap_file.read_text(encoding="utf-8"))[:400]
                if job:
                    job.emit("rendering", "كاريوكي الكلمات مُحمَّل من captions_words.json", 72)
            except json.JSONDecodeError:
                if job:
                    job.emit("rendering", "ملف الترجمة تالف — الرندم بدون كاريوكي (بلا تخمين)", 72)
    # مدة الرندر = مجموع المشاهد، وتُمدَّد لتغطية الصوت لو أطول (voice-last آمن)
    fps = 30
    scene_frames = sum(max(round((s.get("durationSec") or 3) * fps), 1) for s in scenes)
    voice_dur = float(project.get("voiceover_duration_sec") or 0)
    total_frames = max(scene_frames, int(voice_dur * fps) + fps) if voice_dur > 0 else scene_frames
    props["durationInFrames"] = total_frames
    if project.get("files", {}).get("voiceover_public"):
        props["voiceoverUrl"] = project["files"]["voiceover_public"]

    props_path = pdir / "render-props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding="utf-8")

    out_mp4 = pdir / "render.mp4"
    cmd = ["node", "render-reel.mjs", "--composition", comp,
           "--props", str(props_path), "--out", str(out_mp4)]
    proc = subprocess.Popen(cmd, cwd=str(REMOTION_DIR), stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    if job:
        job.register_process(proc)
    assert proc.stdout is not None
    for line in proc.stdout:
        line = line.rstrip()
        if not line:
            continue
        if job:
            job.emit("rendering", line[:300], 75, {"log": True}, kind="stdout")
        if job and job.cancel_event.is_set():
            proc.terminate()
            break
    code = proc.wait(timeout=3900)
    if job:
        job.unregister_process(proc)
    if job and job.cancel_event.is_set():
        raise RuntimeError("أُلغي الرندر بإيقاف فوري — نُهيت عملية Remotion وسيُفرَّغ الـ VRAM")
    if code != 0 or not out_mp4.exists() or out_mp4.stat().st_size < 50_000:
        raise RuntimeError(f"فشل الرندر (exit {code}) — راجع سجل الرندر في الأحداث")

    project["files"]["mp4"] = "render.mp4"
    project["composition"] = comp
    project["updated_at"] = datetime.now().isoformat()
    _save_project(pdir, project)

    return {
        "mp4_url": f"/api/outputs/{project['rel_dir']}/render.mp4",
        "composition": comp,
        "size_bytes": out_mp4.stat().st_size,
        "duration_frames": total_frames,
    }


def run_auto_pipeline(payload: Dict[str, Any], job: Job) -> Dict[str, Any]:
    """الخط الكامل: سكريبت → (اعتماد تلقائي) → تفريغ VRAM → صوت → رندر."""
    brand_id = payload["brand_id"]
    aspect = payload["aspect"]
    topic = payload["topic"]
    result: Dict[str, Any] = {"brand_id": brand_id, "aspect": aspect, "topic": topic}

    script = run_script_stage(brand_id, aspect, topic, payload.get("brief", ""),
                              model=payload.get("model"), job=job,
                              llm_mode=str(payload.get("llm_mode") or ""))
    result.update(script)

    project_id, pdir = _new_project_dir(brand_id)
    project = _compose_project(project_id, pdir, brand_id, aspect, topic,
                               payload.get("brief", ""), script)
    _save_project(pdir, project)
    result["project_id"] = project_id

    if not payload.get("auto_approve", True):
        # توقف لمراجعة المالك — الصوت آخر خطوة بعد اعتماد السكريبت
        result["needs_approval"] = True
        job.emit("awaiting_approval",
                 "السكريبت جاهز للمراجعة — عدّله ثم اضغط «صوت مصري» ثم «ريندر MP4»", 40)
        return result

    voice_res = run_voice_stage(
        project_id, script["narration_script"], payload.get("voice") or "habibi-eg",
        job=job,
        master_audio=bool((payload.get("options") or {}).get("master_audio", True)),
        music_src=(payload.get("options") or {}).get("music_src"),
        karaoke_captions=bool((payload.get("options") or {}).get("karaoke_captions", True)))
    result["voice"] = voice_res
    render_res = run_render_stage(project_id, aspect, None, job=job,
                                  options=payload.get("options"))
    result["render"] = render_res
    return result


# ═══════════════════════ رندر المحرر اليدوي (GenericAdReel) ═══════════════════════

def _stage_local_asset(src: str, project_id: str) -> str:
    """يضمن وصول أصل الصورة/الصوت إلى محرك الرندر محلياً ويعيد مساراً نسبياً
    يفهمه staticFile داخل remotion-engine/public (الشعار/أصول الاستوديو تبقى كما هي)."""
    if not src or src.startswith(("http://", "https://", "blob:")):
        return src
    if src.startswith("/api/outputs/"):
        f = OUTPUTS_DIR / src[len("/api/outputs/"):]
        if f.exists():
            dst_dir = PUBLIC_STUDIO_DIR / project_id
            dst_dir.mkdir(parents=True, exist_ok=True)
            dst = dst_dir / f.name
            if not dst.exists():
                shutil.copy2(f, dst)
            return f"studio/{project_id}/{f.name}"
        return src
    if src.startswith("/api/marketing/library/file/"):
        # Wave 8 — ملفات مكتبة التسويق (media/music|voices/…) تُجهَّز للمحرك فعلياً
        try:
            from core.media.studio_library import resolve_library_item  # noqa: PLC0415
            parts = src[len("/api/marketing/library/file/"):].split("/", 1)
            if len(parts) == 2:
                f = resolve_library_item(parts[0], parts[1])
                dst_dir = PUBLIC_STUDIO_DIR / project_id
                dst_dir.mkdir(parents=True, exist_ok=True)
                dst = dst_dir / f.name
                if not dst.exists():
                    shutil.copy2(f, dst)
                return f"studio/{project_id}/{f.name}"
        except ValueError:
            return src
        return src
    if src.startswith("/public/"):
        rel = src[len("/public/"):]
        return rel if (REMOTION_DIR / "public" / rel).exists() else src
    if src.startswith("/"):
        return src.lstrip("/") if (REMOTION_DIR / "public" / src.lstrip("/")).exists() else src
    return src


def _editor_caption(doc: Dict[str, Any]) -> str:
    """كابشن تحريري من نصوص المستند نفسها (لا اختراع — Rule 27)."""
    texts: List[str] = []
    for s in doc.get("scenes") or []:
        for el in s.get("elements") or []:
            if isinstance(el, dict) and el.get("type") == "text" and el.get("text"):
                texts.append(str(el["text"]).strip())
    parts = [str(doc.get("name") or "").strip()]
    parts += texts[:3]
    return "\n\n".join(p for p in parts if p) + "\n\n#ContentStudio"


def run_editor_render_stage(doc: Dict[str, Any], mode: str, frame: int, voice: str,
                            job: Optional[Job] = None) -> Dict[str, Any]:
    """رندر مستند المحرر (مشاهد بعناصر) عبر GenericAdReel — نفس بروتوكول العصا:
    video → تفريغ VRAM ثم Habibi-TTS ثم Remotion؛ draft → مسودة صامتة؛ still → PNG."""
    if mode not in ("draft", "video", "still"):
        raise ValueError(f"وضع رندر غير معروف: '{mode}' — المسموح draft/video/still")
    scenes = doc.get("scenes") or []
    if not scenes:
        raise ValueError("لا مشاهد في مستند المحرر — أضف مشهداً أولاً")

    today = datetime.now().strftime("%Y-%m-%d")
    project_id = f"editor_{datetime.now().strftime('%H%M%S')}_{uuid.uuid4().hex[:6]}"
    pdir = OUTPUTS_DIR / "editor" / today / project_id
    pdir.mkdir(parents=True, exist_ok=True)
    (pdir / "project.json").write_text(
        json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

    fps = 30
    total_frames = sum(max(round(float(s.get("durationInFrames") or 90)), 1) for s in scenes)
    props: Dict[str, Any] = {
        "scenes": scenes,
        "subtitles": [],
        "durationInFrames": total_frames,
    }
    # أصول الصور المحلية → مسارات staticFile مضمونة داخل public/
    staged_scenes: List[Dict[str, Any]] = []
    for s in scenes:
        staged = dict(s)
        staged["elements"] = [
            (dict(el) | {"src": _stage_local_asset(str(el.get("src") or ""), project_id)})
            if isinstance(el, dict) and el.get("type") == "image" else el
            for el in (s.get("elements") or [])
        ]
        staged_scenes.append(staged)
    props["scenes"] = staged_scenes

    music = doc.get("music")
    if isinstance(music, dict) and music.get("src"):
        props["bgMusicUrl"] = _stage_local_asset(str(music["src"]), project_id)
        props["bgMusicVolume"] = music.get("volume", 0.15)
        props["bgMusicFadeInSec"] = music.get("fadeInSec", 0)
        props["bgMusicFadeOutSec"] = music.get("fadeOutSec", 0)

    if mode == "video":
        text = str(doc.get("voiceoverText") or "").strip()
        if not text:
            raise ValueError("لا نص تعليق صوتي — اكتب السكربت في الخطوة 1 أو ولّده من المشاهد")
        ensure_vram_for_tts(job)
        if job:
            job.emit("tts", f"توليد الصوت المصري ({voice}) — يستغرق نحو 20 ثانية…", 35)
        BATON.set("tts")
        venv_python = ROOT / CFG["tts"]["venv_python"]
        if not venv_python.exists():
            raise RuntimeError(f"بيئة الصوت غير موجودة: {venv_python} — ثبّت .venv-gpu أولاً")
        out_mp3 = pdir / "voiceover.mp3"
        proc = subprocess.run(
            [str(venv_python), "generate_voiceover.py", "--text", text,
             "--voice", voice, "--out", str(out_mp3)],
            cwd=str(REMOTION_DIR), capture_output=True, text=True, timeout=1800)
        if proc.returncode != 0 or not out_mp3.exists():
            tail = ((proc.stderr or "") + (proc.stdout or ""))[-500:]
            raise RuntimeError(f"فشل توليد الصوت (exit {proc.returncode}): {tail}")
        voice_meta: Dict[str, Any] = {}
        for line in reversed((proc.stdout or "").splitlines()):
            line = line.strip()
            if line.startswith("{"):
                try:
                    voice_meta = json.loads(line)
                    break
                except json.JSONDecodeError:
                    continue
        props["subtitles"] = voice_meta.get("subtitles") or []
        pub_dst = PUBLIC_STUDIO_DIR / project_id
        pub_dst.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_mp3, pub_dst / "voiceover.mp3")
        props["voiceoverUrl"] = f"studio/{project_id}/voiceover.mp3"
        voice_dur = float(voice_meta.get("duration_sec") or 0.0)
        if voice_dur > 0:
            props["durationInFrames"] = max(total_frames, int(voice_dur * fps) + fps)

    if job:
        job.emit("rendering", "رندر GenericAdReel محلياً عبر Remotion…", 65)
    BATON.set("rendering")
    props_path = pdir / "render-props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")

    rel_dir = f"editor/{pdir.parent.name}/{project_id}"
    if mode == "still":
        out_file = pdir / "still.png"
        cmd = ["node", "render-still.mjs", "--composition", "GenericAdReel",
               "--props", str(props_path), "--frame",
               str(max(0, min(int(frame), total_frames - 1))), "--out", str(out_file)]
    else:
        out_file = pdir / "render.mp4"
        cmd = ["node", "render-reel.mjs", "--composition", "GenericAdReel",
               "--props", str(props_path), "--out", str(out_file)]
    proc = subprocess.Popen(cmd, cwd=str(REMOTION_DIR), stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    assert proc.stdout is not None
    for line in proc.stdout:
        line = line.rstrip()
        if not line:
            continue
        if job:
            job.emit("rendering", line[:300], 75, {"log": True}, kind="log")
    code = proc.wait(timeout=3900)
    ok_size = out_file.exists() and out_file.stat().st_size > 1_000
    if code != 0 or not ok_size:
        raise RuntimeError(f"فشل الرندر (exit {code}) — راجع سجل الرندر في الأحداث")

    # Wave 8 — نسخ الفيديو النهائي تلقائياً إلى media/export/<timestamp>_editor.mp4
    # فشل النسخ لا يُسقط الرندر — يُوثّق بصراحة في النتيجة (بلا ادعاء)
    export_result: Dict[str, Any] = {}
    if mode in ("video", "draft") and out_file.suffix == ".mp4":
        try:
            MEDIA_EXPORT_DIR.mkdir(parents=True, exist_ok=True)
            export_name = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_editor.mp4"
            shutil.copy2(out_file, MEDIA_EXPORT_DIR / export_name)
            export_result = {
                "export_filename": export_name,
                "export_path": f"media/export/{export_name}",
                "export_url": f"/api/editor-exports/{export_name}",
            }
        except OSError as exc:
            if job:
                job.emit("done", f"تعذر نسخ الفيديو إلى media/export: {exc}", 100, kind="warn")

    return {
        "ok": True,
        "filename": out_file.name,
        "downloadUrl": f"/api/outputs/{rel_dir}/{out_file.name}",
        "caption": _editor_caption(doc),
        "draft": mode == "draft",
        "mode": mode,
        "rel_dir": rel_dir,
        "duration_frames": props["durationInFrames"],
        **export_result,
    }


# ═════════ Wave 8 — صوت المحرر المتزامن (editor-tts) ═════════

def run_editor_tts_stage(texts: List[str], voice_engine: str, ref_voice_path: str,
                         job: Optional[Job] = None) -> Dict[str, Any]:
    """توليد صوت متزامن لكل مشاهد المحرر عبر audio_director (عصا الـ VRAM إلزامية):
    تفريغ LLM → Habibi-TTS لكل مشهد → قياس المدد الفعلية بالميللي ثانية →
    دمج ومعايرة (Auto-Ducking مع الموسيقى إن وُجدت) → ترجمة متطابقة."""
    scenes = [{"tts_text": t, "visual_type": "editor"} for t in texts]
    today = datetime.now().strftime("%Y-%m-%d")
    pid = f"tts_{datetime.now().strftime('%H%M%S')}_{uuid.uuid4().hex[:6]}"
    pdir = OUTPUTS_DIR / "editor" / today / pid
    pdir.mkdir(parents=True, exist_ok=True)

    if job:
        job.emit("tts", f"تفريغ الـ VRAM ثم توليد صوت {len(texts)} مشهد ({voice_engine})…", 20)
    ensure_vram_for_tts(job)
    BATON.set("tts")
    try:
        res = synthesize_scene_aligned_audio(
            scenes, voice_engine=voice_engine, ref_voice_path=ref_voice_path,
            out_dir=pdir, job=job)
    finally:
        BATON.set("idle")

    # تجهيز الصوت النهائي للمعاينة الحية عبر staticFile داخل remotion-engine/public
    final_audio = Path(res["final_audio"])
    pub_dst = PUBLIC_STUDIO_DIR / pid
    pub_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(final_audio, pub_dst / "voiceover.mp3")

    scene_durs = [
        {
            "index": m["index"],
            "duration_sec": m["duration_sec"],
            "duration_ms": int(round(float(m["duration_sec"]) * 1000)),
        }
        for m in res.get("scenes_audio", [])
    ]
    rel_dir = f"editor/{today}/{pid}"
    if job:
        job.emit("tts", f"الصوت المتزامن جاهز — {len(scene_durs)} مشهد · {res['total_duration_sec']:.2f}s", 95)
    return {
        "ok": True,
        "audio_url": f"studio/{pid}/voiceover.mp3",
        "audio_download_url": f"/api/outputs/{rel_dir}/voice_mastered.mp3",
        "total_duration_sec": res["total_duration_sec"],
        "scenes": scene_durs,
        "mastering_mode": res.get("mastering_mode", "raw-concat"),
        "captions_words_count": res.get("captions_words_count", 0),
        "warnings": res.get("warnings", []),
        "rel_dir": rel_dir,
    }


# ═══════════════════════════════ التطبيق والنقاط ═══════════════════════════════

app = FastAPI(title="ContentStudio Local Orchestrator", version=STUDIO_VERSION)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

# ملفات المخرجات الثابتة (صوت/فيديو) — عبر البروكسي: /api/backend/outputs/...
app.mount("/api/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs-static")
app.mount("/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs")
# Wave 8 — نسخ media/export النهائية للمحرر — عبر البروكسي: /api/backend/editor-exports/...
app.mount("/api/editor-exports", StaticFiles(directory=str(MEDIA_EXPORT_DIR)), name="editor-exports")
# أصول المحرك العامة (الشعار + studio/<pid>/voiceover.mp3) — للمعاينة عبر بروكسي /public/*
app.mount("/studio-assets", StaticFiles(directory=str(REMOTION_DIR / "public")), name="studio-assets")

# Wave 2 — موجّه «مشاريعي والمصادر» (Harvester + Story Miner + Live Capture)
from backend.routers.projects import router as projects_router  # noqa: E402

app.include_router(projects_router)

# Wave 3 — موجّه اللمسة التجارية (هندسة الصوت الإذاعية + B-Roll + الترجمة)
from backend.routers.media import router as media_router  # noqa: E402

app.include_router(media_router)

# Wave 4 — موجّه «مدير التسويق» (الموصلات + مكتبة الوسائط + الحملات + النشر)
from backend.routers.marketing import router as marketing_router  # noqa: E402

app.include_router(marketing_router)

# Wave 6 — موجّه «الفيديو المتقن» (وكالة مصرية) + ربط الشخصيات بالأصوات
from backend.routers.director import director_router, personas_router  # noqa: E402

app.include_router(director_router)
app.include_router(personas_router)

# Wave 9A — موجّه «الجولات الحية من الكود»: استكشاف الشاشات + ShotList + تسجيل حي
from backend.routers.walkthrough import walkthrough_router  # noqa: E402

app.include_router(walkthrough_router)

# Wave 9B — موجّه «مصنع الدروس»: فهرس الدروس الحقيقية + Storyboard + فتح في المحرر
from backend.routers.lessons import lessons_router  # noqa: E402

app.include_router(lessons_router)


class ScriptRequest(BaseModel):
    brand_id: str
    aspect: str = Field(default="9:16")
    topic: str
    brief: str = ""
    model: Optional[str] = None
    llm_mode: Literal["fast", "quality", "deterministic"] = "fast"


class VoiceRequest(BaseModel):
    project_id: str
    text: str = ""
    voice: str = "habibi-eg"
    master_audio: bool = True
    music_src: Optional[str] = None
    karaoke_captions: bool = True


class RenderOptions(BaseModel):
    """خيارات اللمسة التجارية (Wave 3) — كلها مفاتيح رسومية في الواجهة بلا كتابة."""
    karaoke_captions: bool = True
    master_audio: bool = True
    music_src: Optional[str] = None
    auto_broll: bool = False
    transition: str = "fade"          # none | fade | slide | wipe
    screen_studio_frame: bool = False


class RenderRequest(BaseModel):
    project_id: str
    aspect: Optional[str] = None
    composition: Optional[str] = None
    options: Optional[RenderOptions] = None


class AutoRequest(BaseModel):
    brand_id: str
    aspect: str = "9:16"
    topic: str
    brief: str = ""
    voice: str = "habibi-eg"
    auto_approve: bool = True
    model: Optional[str] = None
    llm_mode: Literal["fast", "quality", "deterministic"] = "fast"
    options: Optional[RenderOptions] = None


class EditorRenderRequest(BaseModel):
    """رندر مستند المحرر اليدوي (مشاهد بعناصر حرّة) عبر GenericAdReel."""
    doc: Dict[str, Any]
    mode: str = Field(default="draft")  # draft | video | still
    frame: int = Field(default=0, ge=0)
    voice: str = "habibi-eg"


class EditorTtsRequest(BaseModel):
    """Wave 8 — صوت متزامن لكل مشاهد المحرر من media/voices/ عبر عصا الـ VRAM."""
    texts: List[str] = Field(default_factory=list)
    voice_file: Optional[str] = None          # اسم كليب في media/voices/
    voice_engine: Literal["habibi_clone", "edge_tts"] = "habibi_clone"


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "studio_name": CFG.get("studio_name"),
        "version": STUDIO_VERSION,
        "lmstudio_base_url": CFG["lmstudio"]["base_url"],
        "default_model": CFG["lmstudio"]["default_script_model"],
        "tts_engine": CFG["tts"]["engine"],
        "ui_port": CFG.get("ui_port", 4000),
        "brands_count": len(list_brands()),
    }


@app.get("/api/vram")
def vram() -> Dict[str, Any]:
    return {
        "vram": get_gpu_vram_mb(),
        "telemetry": get_gpu_telemetry(),
        "baton": BATON.snapshot(),
        "min_free_vram_mb_for_tts": CFG["vram_baton"]["min_free_vram_mb_for_tts"],
        "studio_name": CFG.get("studio_name"),
    }


# ── Wave 5 — الإيقاف الفوري + تفريغ طوارئ (الكونسول الحي) ───────────────────

@app.post("/api/jobs/{job_id}/force-stop")
def job_force_stop(job_id: str) -> Dict[str, Any]:
    """إيقاف فوري لمهمة جارية: إنهاء العمليات الفرعية + تفريغ LMStudio من الـ VRAM."""
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="المهمة غير موجودة أو انتهت بالفعل")
    res = job.force_cancel(unload_fn=_baton.unload_all_llms)
    return {"ok": True, "job_id": job_id, **res,
            "telemetry": get_gpu_telemetry(), "baton": BATON.snapshot()}


@app.post("/api/vram/force-unload")
def vram_force_unload() -> Dict[str, Any]:
    """طوارئ الشريط العلوي/الكونسول: تفريغ كل نماذج LMStudio فوراً (lms unload --all)."""
    BATON.set("unloading")
    vram = _baton.unload_all_llms()
    BATON.set("idle")
    tel = get_gpu_telemetry()
    return {"ok": True,
            "message_ar": f"فُرّغت كل نماذج LMStudio فوراً — الذاكرة الحرة الآن: {vram['free_mb']} MiB",
            "vram": vram, "telemetry": tel, "baton": BATON.snapshot()}


@app.get("/api/brands")
def brands() -> Dict[str, Any]:
    items = []
    for b in list_brands():
        items.append({
            "id": b["id"], "name_ar": b.get("name_ar"), "name_en": b.get("name_en"),
            "formats": b.get("formats"), "dialect": b.get("dialect"),
            "palette": b.get("palette"), "default_cta": b.get("default_cta"),
            "disclaimer_ar": b.get("disclaimer_ar"),
        })
    return {"brands": items}


@app.post("/api/pipeline/script")
def pipeline_script(req: ScriptRequest) -> Dict[str, Any]:
    try:
        result = run_script_stage(req.brand_id, req.aspect, req.topic, req.brief, req.model,
                              llm_mode=req.llm_mode)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    project_id, pdir = _new_project_dir(req.brand_id)
    project = _compose_project(project_id, pdir, req.brand_id, req.aspect, req.topic,
                               req.brief, result)
    _save_project(pdir, project)
    return {**result, "project_id": project_id, "output_dir": str(pdir.relative_to(ROOT))}


@app.post("/api/pipeline/voice")
def pipeline_voice(req: VoiceRequest) -> Dict[str, Any]:
    load_project_payload(req.project_id)  # تحقق مبكر 404
    text = req.text.strip()
    if not text:
        project = load_project_payload(req.project_id)
        text = str(project.get("narration_script") or "")
    try:
        return run_voice_stage(req.project_id, text, req.voice,
                               master_audio=req.master_audio,
                               music_src=req.music_src,
                               karaoke_captions=req.karaoke_captions)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/pipeline/render")
def pipeline_render(req: RenderRequest) -> Dict[str, Any]:
    load_project_payload(req.project_id)  # تحقق مبكر 404
    job = start_job("render", lambda jb: run_render_stage(
        req.project_id, req.aspect, req.composition, job=jb,
        options=req.options.model_dump() if req.options else None))
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


@app.post("/api/pipeline/auto")
def pipeline_auto(req: AutoRequest) -> Dict[str, Any]:
    job = start_job("auto", lambda jb: run_auto_pipeline(req.model_dump(), jb))
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


@app.get("/api/jobs/{job_id}/events")
async def job_events(job_id: str) -> StreamingResponse:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"مهمة غير معروفة: {job_id}")
    return StreamingResponse(job_events_stream(job), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/jobs/{job_id}")
def job_snapshot(job_id: str) -> Dict[str, Any]:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"مهمة غير معروفة: {job_id}")
    return {"id": job.id, "kind": job.kind, "status": job.status, "stage": job.stage,
            "error": job.error, "result": job.result, "events": job.events_since(0),
            "created_at": job.created_at}


@app.get("/api/outputs")
def outputs_tree() -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    for pj in sorted(OUTPUTS_DIR.glob("*/*/*/project.json")):
        try:
            payload = json.loads(pj.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        pdir = pj.parent
        files = []
        for f in sorted(pdir.iterdir()):
            if f.is_file():
                files.append({
                    "name": f.name, "size_bytes": f.stat().st_size,
                    "url": f"/api/outputs/{pdir.parent.parent.name}/{pdir.parent.name}/{pdir.name}/{f.name}",
                })
        srt = pdir / "subtitles.srt"
        items.append({
            "project_id": payload.get("project_id"), "brand_id": payload.get("brand_id"),
            "aspect": payload.get("aspect"), "title": payload.get("title"),
            "created_at": payload.get("created_at"),
            "rel_dir": f"{pdir.parent.parent.name}/{pdir.parent.name}/{pdir.name}",
            "has_video": bool((pdir / "render.mp4").exists()),
            "has_audio": bool((pdir / "voiceover.mp3").exists()),
            "has_mastered": bool((pdir / "voice_mastered.mp3").exists()),
            "has_srt": srt.exists(),
            "srt_url": f"/api/outputs/{pdir.parent.parent.name}/{pdir.parent.name}/{pdir.name}/subtitles.srt" if srt.exists() else None,
            "files": files,
        })
    return {"projects": sorted(items, key=lambda x: str(x.get("created_at")), reverse=True)}


@app.get("/api/projects/{project_id}")
def project_detail(project_id: str) -> Dict[str, Any]:
    project = load_project_payload(project_id)
    # كلمات الكاريوكي الحقيقية للمشروع — للمعاينة الحية في مصنع اليوم (Rule 27)
    cap_file = Path(project["dir"]) / "captions_words.json"
    if cap_file.exists():
        try:
            project["caption_words"] = json.loads(cap_file.read_text(encoding="utf-8"))[:400]
        except json.JSONDecodeError:
            project["caption_words"] = []
    return project


@app.post("/api/pipeline/editor-render")
def pipeline_editor_render(req: EditorRenderRequest) -> Dict[str, Any]:
    """رندر المحرر اليدوي — job + SSE (نفس بروتوكول العصا: تفريغ قبل TTS)."""
    job = start_job("editor-render", lambda jb: run_editor_render_stage(
        req.doc, req.mode, req.frame, req.voice, job=jb))
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


@app.post("/api/pipeline/editor-tts")
def pipeline_editor_tts(req: EditorTtsRequest) -> Dict[str, Any]:
    """Wave 8 — صوت متزامن لمشاهد المحرر: يفرّغ الـ LLM عبر VRAMBaton ثم
    يولّد صوتاً لكل مشهد ويقيس المدد الفعلية بالميللي ثانية ويعيد رابط الصوت
    ومدد المشاهد للواجهة فوراً. رفض صادق عند غياب النص أو ملف الصوت."""
    texts = [str(t or "").strip() for t in (req.texts or [])]
    texts = [t for t in texts if t]
    if not texts:
        raise HTTPException(
            status_code=422,
            detail="لا نص لولّد له صوت — اكتب نص النطق أو نص المشهد أولاً (بلا صوت مزيّف)")
    ref_voice = ""
    if req.voice_file:
        from core.media.studio_library import resolve_library_item  # noqa: PLC0415
        try:
            ref_voice = str(resolve_library_item("voices", req.voice_file))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    job = start_job("editor-tts", lambda jb: run_editor_tts_stage(
        texts, req.voice_engine, ref_voice, job=jb))
    return {"job_id": job.id, "status": "running",
            "events_url": f"/api/jobs/{job.id}/events", "job_url": f"/api/jobs/{job.id}"}


# ── مكتبة الوسائط (رفع/حذف/سرد) — AssetRail ──


def _media_of(ext: str) -> Optional[str]:
    if ext in ALLOWED_AUDIO_EXT:
        return "audio"
    if ext in ALLOWED_IMAGE_EXT:
        return "image"
    return None


@app.get("/api/assets")
def assets_list() -> Dict[str, Any]:
    uploads: List[Dict[str, Any]] = []
    if UPLOADS_DIR.exists():
        for f in sorted(UPLOADS_DIR.iterdir()):
            if not f.is_file():
                continue
            media = _media_of(f.suffix.lower())
            if not media:
                continue
            uploads.append({
                "name": f.name, "src": f"/api/outputs/uploads/{f.name}",
                "size": f.stat().st_size, "media": media,
                "mtime": datetime.fromtimestamp(f.stat().st_mtime).isoformat(),
            })
    studio: List[Dict[str, Any]] = []
    public_dir = REMOTION_DIR / "public"
    if public_dir.exists():
        for f in sorted(public_dir.iterdir()):
            if not f.is_file() or f.stat().st_size > 8 * 1024 * 1024:
                continue
            media = _media_of(f.suffix.lower())
            if not media:
                continue
            studio.append({
                "name": f.name, "src": f"/public/{f.name}",
                "size": f.stat().st_size, "media": media,
            })
    return {"uploads": uploads, "studio": studio}


@app.post("/api/assets/upload")
async def assets_upload(file: UploadFile = File(...)) -> Dict[str, Any]:
    name = Path(file.filename or "upload").name
    ext = Path(name).suffix.lower()
    media = _media_of(ext)
    if not media:
        raise HTTPException(status_code=415,
                            detail="نوع الملف غير مدعوم — المسموح صور PNG/JPG/WEBP أو صوت MP3/WAV/M4A/OGG")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="الملف أكبر من 25MB")
    if media == "image" and len(data) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="الصورة أكبر من 8MB")
    safe_name = f"{datetime.now().strftime('%H%M%S')}_{uuid.uuid4().hex[:6]}_{name}"
    dst = UPLOADS_DIR / safe_name
    dst.write_bytes(data)
    return {"ok": True, "name": safe_name, "src": f"/api/outputs/uploads/{safe_name}", "media": media}


@app.delete("/api/assets/{name}")
def assets_delete(name: str) -> Dict[str, Any]:
    # الاسم فقط داخل مجلد الرفع — منع الخروج من الشجرة (path traversal)
    f = (UPLOADS_DIR / Path(name).name)
    if not f.exists():
        raise HTTPException(status_code=404, detail=f"الملف غير موجود: {name}")
    f.unlink()
    return {"ok": True, "deleted": f.name}


if __name__ == "__main__":
    import os

    import uvicorn

    port = int(os.environ.get("STUDIO_BACKEND_PORT", "4001"))
    print(f"🎬 ContentStudio backend on http://127.0.0.1:{port} "
          f"(ui on :{CFG.get('ui_port', 4000)})", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")
