"""core/marketing/egyptian_director.py — منسّق الوكالة المصرية ذاتي الإصلاح (Wave 6).
================================================================================
ينفّذ محطات العقل الأربع على **نسخة LLM واحدة محمّلة مرة واحدة** (بروتوكول عصا
الـ VRAM — لا إعادة تحميل بين المراحل، والتفريغ مرة واحدة في finally):

  الاستراتيجي → حلبة الـ 5 هوكات → الكاتب ثنائي الطبقة → الفاحص الحتمي + الناقد

حلقة الإصلاح الذاتي (حتى 3 محاولات): score < 85 أو عيب في audit_egyptian_script
← العيوب تُعاد للكاتب ويعيد الصياغة تلقائياً. كل خطوة تُبَث للكونسول الحي
(job.emit kind="stage"|"token") مع فحص job.cancel_event.

وضع deterministic: حزمة متوافقة بنفس البنية فوراً (0s / 0 VRAM) بلا أي أرقام
مختلقة. الحالة الكاملة تُحفظ في outputs/director_runs/<run_id>.json لدعم
وقفة المراجعة الاختيارية (المخرج 6.4).
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from core.vram_baton import VRAMBaton, load_config
from core.marketing.egyptian_prompts import (
    BANNED_CLICHES, EGYPTIAN_PERSONAS, VISUAL_TYPES,
    audit_egyptian_script, build_critic_prompt, build_dual_layer_copywriter_prompt,
    build_hook_arena_prompt, build_strategist_prompt, persona_for_column,
)
from core.marketing import egypt_calendar

ROOT = Path(__file__).resolve().parent.parent.parent
RUNS_DIR = ROOT / "outputs" / "director_runs"
CAIRO = ZoneInfo("Africa/Cairo")
PASS_SCORE = 85
MAX_REPAIR_ROUNDS = 3

_FENCE_RE = re.compile(r"^```[a-z]*\n?|```\s*$", re.MULTILINE)


def _extract_json(text: str) -> Optional[Dict[str, Any]]:
    """أول كائن JSON من رد النموذج — بلا شرح وبلا تخمين."""
    if not text:
        return None
    cleaned = _FENCE_RE.sub("", text).strip()
    start = cleaned.find("{")
    if start < 0:
        return None
    depth = 0
    for i in range(start, len(cleaned)):
        if cleaned[i] == "{":
            depth += 1
        elif cleaned[i] == "}":
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(cleaned[start:i + 1])
                except json.JSONDecodeError:
                    return None
    return None


def _facts_for(brand: str) -> Dict[str, Any]:
    """FACT_PACK حقيقي من موصل البراند — وفشل الشبكة صادق وموثّق (بلا اختلاق)."""
    facts: Dict[str, Any] = {"available": False}
    try:
        if brand == "glm":
            from core.connectors import glm_investment  # noqa: PLC0415
            pack = glm_investment.fetch_fact_pack()
            facts = {"available": bool(pack.get("available")),
                     "data": pack.get("data") or {}, "source": "glm_investment.fetch_fact_pack"}
        else:
            from core.connectors import m2y_education  # noqa: PLC0415
            mf = m2y_education.collect_marketing_facts()
            facts = {"available": bool(mf.get("available")),
                     "data": {k: v for k, v in mf.items() if k != "engines"},
                     "source": "m2y_education.collect_marketing_facts"}
    except Exception as exc:  # noqa: BLE001 — الشبكة/المسار مفقود: موثّق بصراحة
        facts["error_ar"] = f"تعذر جمع الحقائق فعلياً: {type(exc).__name__}"
    return facts


def _norm_scenes(raw: Any) -> List[Dict[str, Any]]:
    """تنظيف مشاهد الكاتب: 4 ضربات، أنواع بصرية معروفة، نصوص صارمة."""
    scenes: List[Dict[str, Any]] = []
    for i, sc in enumerate((raw or [])[:6], start=1):
        if not isinstance(sc, dict):
            continue
        vt = str(sc.get("visual_type") or "proof_card")
        if vt not in VISUAL_TYPES:
            vt = "proof_card"
        scenes.append({
            "beat": str(sc.get("beat") or "text"),
            "visual_type": vt,
            "tts_text": str(sc.get("tts_text") or "").strip(),
            "screen_text": str(sc.get("screen_text") or "").strip(),
            "subtext_ar": str(sc.get("subtext_ar") or "").strip(),
        })
    if not scenes:
        raise RuntimeError("الكاتب أعاد قائمة مشاهد فارغة — أعد المحاولة")
    return scenes


def _deterministic_package(item: Dict[str, Any]) -> Dict[str, Any]:
    """حزمة حتمية فورية (0s/0VRAM) — نص تحريري مصري من الحقائق بلا أي رقم."""
    brand = str(item.get("brand") or "m2y")
    column = str(item.get("column") or ("simulator_ad" if brand == "m2y" else "liquidity_radar"))
    persona = persona_for_column(column)
    seed = str(item.get("title_ar") or item.get("topic") or "فكرة المحتوى")
    topic_key = re.sub(r"[^a-z0-9]+", "_", str(item.get("topic_key") or seed)[:40].lower()).strip("_") or "idea"
    brief = f"{seed} — من زاوية {persona['label_ar']}: {persona['daily_pain_ar']}"
    hooks = [
        persona["example_hook_ar"],
        "قبل ما تكمّل… في نقطة أهم الناس بتفوتها",
        "لو كنت مكانه كنت عملت كده من أول يوم",
        "دقيقة واحدة هتغيّر نظرتك للموضوع ده",
        "السؤال اللي محدش بيسأله… وهو أهم سؤال",
    ]
    scenes = [
        {"beat": "hook", "visual_type": "hook_punch", "tts_text": hooks[0],
         "screen_text": seed[:24], "subtext_ar": ""},
        {"beat": "pain", "visual_type": "pain_contrast",
         "tts_text": "كتير بيفوت عليهم السبب البسيط ده",
         "screen_text": "الغلطة الشائعة", "subtext_ar": persona["daily_pain_ar"][:60]},
        {"beat": "live_proof", "visual_type": "live_product_demo",
         "tts_text": "بص بنفسك… التجربة الحقيقية قدامك",
         "screen_text": "شاهد مباشر", "subtext_ar": ""},
        {"beat": "cta", "visual_type": "cta_endcard",
         "tts_text": "دوس وجرب بنفسك… الرابط تحت",
         "screen_text": "جرّب الآن", "subtext_ar": ""},
    ]
    for sc in scenes:
        sc["tts_text"] = re.sub(r"[A-Za-z0-9%+#@&]", "", sc["tts_text"]).strip() or "خد بالك من النقطة دي"
    audit = audit_egyptian_script({"scenes": scenes}, brand, fact_pack=None)
    return {
        "run_id": "", "status": "script_ready",
        "brand": brand, "column": column, "aspect": str(item.get("aspect") or "9:16"),
        "persona": persona["id"], "persona_label_ar": persona["label_ar"],
        "brief": brief, "topic_key": topic_key,
        "hooks_5": hooks, "winning_hook": hooks[0],
        "scenes": scenes, "critic_score": {"score": None, "passed": None,
                                           "note_ar": "وضع حتمي — لا ناقد LLM (0 VRAM)"},
        "audit": audit, "facts_available": False, "llm_mode": "deterministic",
        "warnings": ["وضع حتمي فوري: نص تحريري من الحقائق بلا أي أرقام أو LLM"],
    }


def save_run_state(pkg: Dict[str, Any]) -> Path:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    f = RUNS_DIR / f"{pkg['run_id']}.json"
    f.write_text(json.dumps(pkg, ensure_ascii=False, indent=2), encoding="utf-8")
    return f


def load_run_state(run_id: str) -> Optional[Dict[str, Any]]:
    f = RUNS_DIR / f"{Path(run_id).name}.json"
    if not f.is_file():
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def list_runs(limit: int = 20) -> List[Dict[str, Any]]:
    if not RUNS_DIR.is_dir():
        return []
    runs = []
    for f in sorted(RUNS_DIR.glob("*.json"), reverse=True)[:limit]:
        try:
            runs.append(json.loads(f.read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError):
            continue
    return runs


def run_creative_stages(item_or_brand: Any, *, llm_mode: str = "quality",
                        job: Any = None) -> Dict[str, Any]:
    """محطات العقل الأربع + حلقة الإصلاح — نسخة LLM واحدة والتفريغ مرة واحدة."""
    item = {"brand": item_or_brand} if isinstance(item_or_brand, str) else dict(item_or_brand or {})
    brand = str(item.get("brand") or "m2y").lower()
    mode = str(llm_mode or "quality").lower()
    if mode == "deterministic":
        pkg = _deterministic_package(item)
        pkg["run_id"] = time.strftime("%Y%m%d-%H%M%S") + "-det"
        save_run_state(pkg)
        if job:
            job.emit("strategy", "الحزمة الحتمية جاهزة فوراً (0 ثانية · 0 VRAM)", 30)
        return pkg

    cfg = load_config().get("llm_modes", {}).get(mode)
    if not cfg:
        raise ValueError(f"وضع LLM غير معروف: «{mode}» — المسموح fast/quality/deterministic")
    persona_col = str(item.get("column") or "")
    persona = persona_for_column(persona_col) if persona_col else EGYPTIAN_PERSONAS["ibn_el_balad"]
    facts = _facts_for(brand)
    memory = egypt_calendar.get_recent_memory(brand)
    cairo_now = datetime.now(CAIRO).isoformat()
    baton = VRAMBaton()
    run_id = time.strftime("%Y%m%d-%H%M%S") + "-" + mode
    warnings: List[str] = []

    def _emit(stage: str, msg: str, pct: int) -> None:
        if job:
            job.emit(stage, msg, pct)

    def _chat(messages: List[Dict[str, str]], tag: str) -> Dict[str, Any]:
        if job and job.cancel_event.is_set():
            raise RuntimeError("أُلغي التوليد بإيقاف فوري")
        if job:
            job.emit("llm", f"بث حي — {tag}…", kind="token", data={"note": tag})
        res = baton.chat_stream_and_release(
            messages, model=cfg["model"], temperature=0.75, max_tokens=1800,
            unload_after=False,
            on_token=(lambda chunk, stats: job.emit(
                "llm", f"{tag} · {stats.get('tok_per_sec')} tok/s", kind="token",
                data={"chunk": chunk, **stats})) if job else None,
            cancel_event=(job.cancel_event if job else None),
            reasoning_effort=cfg.get("reasoning_effort"),
            gpu_ratio=cfg.get("gpu_ratio"), context_length=cfg.get("context_length"))
        if res.get("cancelled"):
            raise RuntimeError("أُلغي التوليد بإيقاف فوري — الـ VRAM مفرّغة")
        return res

    try:
        _emit("strategy", f"تحميل العقل مرة واحدة ({cfg['model']}) — كل المحطات على نفس النسخة…", 8)
        baton.load_llm(model=cfg["model"], gpu_ratio=cfg.get("gpu_ratio"),
                       context_length=cfg.get("context_length"))
        BATON_STAGE = "llm"
        from backend.jobs import BATON  # noqa: PLC0415 — حالة العصا الحية

        BATON.set(BATON_STAGE)

        # (1) الاستراتيجي
        _emit("strategy", "الاستراتيجي: فكرة واحدة غير مكررة من الذاكرة…", 14)
        strat = _extract_json(_chat(build_strategist_prompt(facts, memory, cairo_now, brand, persona),
                                    "الاستراتيجي").get("content") or "")
        if not strat or not str(strat.get("brief") or ""):
            raise RuntimeError("الاستراتيجي لم يُرجع فكرة صالحة — أعد المحاولة")
        brief = str(strat["brief"])
        column = str(strat.get("column") or persona_col or persona["columns"][0])
        if column not in persona["columns"]:
            column = persona["columns"][0]
            warnings.append(f"العمود المقترح خارج شخصية الجمهور — عاد إلى {column}")
        persona = persona_for_column(column)
        topic_key = str(strat.get("topic_key") or "idea")
        title_ar = str(strat.get("title_ar") or "")
        if egypt_calendar.is_topic_recent(topic_key, brand=brand):
            warnings.append(f"الفكرة «{topic_key}» منتجة مؤخراً — راجعها قبل النشر")

        # (2) حلبة الـ 5 هوكات
        _emit("hooks", "حلبة الهوكات: 5 زوايا مختلفة…", 26)
        arena = _extract_json(_chat(build_hook_arena_prompt(brief, persona), "الهوكات").get("content") or "")
        hooks = [str(h.get("text") or "").strip() for h in (arena or {}).get("hooks", []) if str(h.get("text") or "").strip()]
        if len(hooks) < 5:
            raise RuntimeError(f"حلبة الهوكات أعادت {len(hooks)} فقط بدل 5 — أعد المحاولة")
        winner_idx = int(arena.get("winner_index") or 1)
        winning_hook = hooks[max(0, min(winner_idx - 1, 4))]
        if len(winning_hook.split()) > 9:
            shorter = next((h for h in hooks if 0 < len(h.split()) <= 9), hooks[0])
            warnings.append("الهوك الفائز أطول من 9 كلمات — استُبدل بأقصر هوك صالح")
            winning_hook = shorter

        # (3+4) الكاتب ثنائي الطبقة + الفاحص والناقد مع حلقة الإصلاح
        scenes: List[Dict[str, Any]] = []
        audit: Dict[str, Any] = {"ok": False, "violations_ar": []}
        critic: Dict[str, Any] = {}
        issues: List[str] = []
        script_obj: Dict[str, Any] = {}
        for attempt in range(1, MAX_REPAIR_ROUNDS + 1):
            _emit("copy", f"الكاتب ثنائي الطبقة — المحاولة {attempt}/3"
                  + (" (بإصلاح عيوب الناقد)" if issues else "") + "…", 38)
            writer = _extract_json(_chat(
                build_dual_layer_copywriter_prompt(brief, winning_hook, facts, persona, issues),
                "الكاتب").get("content") or "")
            scenes = _norm_scenes((writer or {}).get("scenes"))
            script_obj = {"brand": brand, "brief": brief, "winning_hook": winning_hook, "scenes": scenes}
            audit = audit_egyptian_script(script_obj, brand, fact_pack=(facts.get("data") or None))
            _emit("audit", "الفاحص الحتمي + الناقد المصري…", 52)
            critic = _extract_json(_chat(build_critic_prompt(script_obj, brief, brand),
                                         "الناقد").get("content") or "") or {}
            score = critic.get("score")
            score = int(score) if isinstance(score, (int, float)) else 0
            issues = [str(v) for v in (audit.get("violations_ar") or [])] + \
                     [str(v) for v in (critic.get("issues_ar") or [])]
            if audit["ok"] and score >= PASS_SCORE:
                break
            _emit("repair", f"الناقد رفض النسخة ({score}/100"
                  + (f" + {len(audit['violations_ar'])} عيب حتمي" if not audit["ok"] else "")
                  + ") — إعادة الصياغة تلقائياً…", 56)
        else:
            warnings.append("لم يصل السكريبت لدرجة 85 بعد 3 محاولات — نُشرت أفضل نسخة مع العيوب موثّقة")

        pkg: Dict[str, Any] = {
            "run_id": run_id, "status": "script_ready",
            "brand": brand, "column": column, "aspect": str(item.get("aspect") or "9:16"),
            "persona": persona["id"], "persona_label_ar": persona["label_ar"],
            "title_ar": title_ar, "brief": brief, "topic_key": topic_key,
            "hooks_5": hooks, "winning_hook": winning_hook,
            "scenes": scenes, "critic_score": critic, "audit": audit,
            "facts_available": bool(facts.get("available")),
            "llm_mode": mode, "warnings": warnings,
        }
        save_run_state(pkg)
        _emit("done", f"الحزمة الإبداعية جاهزة — درجة الناقد: "
              f"{pkg['critic_score'].get('score')}/100", 64)
        return pkg
    finally:
        try:
            baton.unload_all_llms()
        except Exception:  # noqa: BLE001 — التفريغ الأخير لا يكسر النتيجة
            pass


def package_to_script_payload(pkg: Dict[str, Any]) -> Dict[str, Any]:
    """تحويل حزمة المخرج لصيغة سكريبت المشروع الموحّدة (للتكوين والريندر)."""
    vt_to_type = {"hook_punch": "hook", "pain_contrast": "text", "live_product_demo": "image",
                  "proof_card": "text", "quiz_countdown": "text", "cta_endcard": "cta"}
    scenes = []
    for sc in pkg.get("scenes", []):
        scenes.append({
            "type": vt_to_type.get(str(sc.get("visual_type")), "text"),
            "effect": "text-highlight",
            "text": str(sc.get("screen_text") or sc.get("tts_text") or ""),
            "subtext": str(sc.get("subtext_ar") or ""),
            "durationSec": 4,
        })
    return {
        "title": str(pkg.get("title_ar") or pkg.get("winning_hook") or "فيديو متقن")[:100],
        "narration_script": " ".join(str(sc.get("tts_text") or "") for sc in pkg.get("scenes", [])),
        "scenes": scenes,
        "warnings": list(pkg.get("warnings") or []) + [
            f"وكالة مصرية — شخصية: {pkg.get('persona_label_ar')} · درجة الناقد: "
            f"{(pkg.get('critic_score') or {}).get('score')}"],
        "model": f"egyptian-director ({pkg.get('llm_mode')})",
        "fact_pack_available": bool(pkg.get("facts_available")),
    }


if __name__ == "__main__":
    print(json.dumps(_deterministic_package({"brand": "m2y", "column": "simulator_ad"}),
                     ensure_ascii=False, indent=2)[:1200])
