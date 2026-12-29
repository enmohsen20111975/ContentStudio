"""shotlist_planner.py — مخطّط السكريبت + حركات الشاشة معاً (Wave 9A — المخرج 2).
================================================================================
يأخذ `ScreenBlueprint` لشاشة **واحدة** + `goal_ar` + `aspect` ويخرج `ShotList.json`
بوضعين:

1) **deterministic** — حتمي بالكامل (0 ثانية / 0 VRAM): لقطات مبنية من عناصر
   الـ Blueprint الحقيقية حصراً (goto الشاشة + نقر على عناصر لها selector حقيقي).
2) **llm** — عبر دالة محادثة محقونة (`llm_chat`) تعمل حصراً داخل بروتوكول
   `VRAMBaton` (تحميل واحد ثم تفريغ) — الخلفية هي من يستدعي العصا.

حراسة ملزمة:
- **إسقاط الـ selectors المخترعة:** كل selector/label يجب أن يكون موجوداً فعلياً
  في `ScreenBlueprint.interactive_controls` أو مسار goto مطابق لـ route_or_hash —
  أي شيء آخر يُسقَط بصراحة مع `warning_ar` (لا تخمين ولا تزييف — Rule 27).
- **حراس الصدق الكانونيون:** نصوص GLM عبر `validate_glm_public_copy` (ممنوع وقف
  الخسارة/الستوب + دومين invest.m2y.net) ونصوص M2Y عبر
  `validate_m2y_education_copy` (ممنوع وعد «ذكاء اصطناعي/AI») — أي مخالفة
  يستبدل نصها بديلاً محايداً مع تحذير موثّق.
"""
from __future__ import annotations

import json
import re
import uuid
from typing import Any, Callable, Dict, List, Optional

from core.connectors.glm_investment import validate_glm_public_copy
from core.connectors.m2y_education import validate_m2y_education_copy
from core.inspector.schema import ScreenBlueprint, blueprint_from_dict

ASPECTS = ("16:9", "9:16")
SHOT_ACTIONS = ("goto", "click", "hover", "fill", "scroll", "wait")
MAX_SHOTS = 8
MAX_CLICK_SHOTS = 3
ACTION_DURATION_SEC = {"goto": 3.0, "click": 3.0, "hover": 2.0, "fill": 3.0,
                       "scroll": 2.5, "wait": 1.5}

_LLM_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.S)


class ShotlistError(ValueError):
    """فشل صريح برسالة عربية واضحة — لا shotlist ناقص أو مختلق."""


# ── حراسة الـ selectors (نسخة واحدة — يستخدمها planner والـ router والاختبار) ─

def validate_and_filter_actions(actions: List[Dict[str, Any]], blueprint: ScreenBlueprint,
                               warnings: List[str]) -> List[Dict[str, Any]]:
    """يُسقِط بصراحة أي selector/label مخترع غير موجود في الـ Blueprint الحقيقي."""
    hints = {c.selector_hint for c in blueprint.interactive_controls if c.selector_hint}
    labels = {c.label for c in blueprint.interactive_controls if c.label}
    route = str(blueprint.route_or_hash or "")
    kept: List[Dict[str, Any]] = []
    for a in actions or []:
        action = str(a.get("action") or "").strip()
        if action not in SHOT_ACTIONS:
            warnings.append(f"أُسقِط فعل غير معروف «{action}» — المسموح: {SHOT_ACTIONS}")
            continue
        if action == "goto":
            path = str(a.get("path") or "").strip()
            if path and (path == route or path.startswith(route) or route.startswith(path)):
                kept.append({**a, "action": action})
            else:
                warnings.append(
                    f"أُسقِط goto لمسار «{path or '—'}» — المسار الحقيقي للشاشة حصراً: «{route}»")
            continue
        if action in ("scroll", "wait"):
            kept.append({**a, "action": action})
            continue
        selector = str(a.get("selector") or "").strip()
        label = str(a.get("label") or "").strip()
        if selector in hints:
            kept.append({**a, "action": action})
        elif label in labels:
            hint = next((c.selector_hint for c in blueprint.interactive_controls
                         if c.label == label and c.selector_hint), "")
            if hint:
                kept.append({**a, "action": action, "selector": hint})
                warnings.append(f"استُبدل selector اللقطة بـ hint الـ Blueprint الحقيقي للعنصر «{label}»")
            else:
                kept.append({**a, "action": action, "selector": ""})
                warnings.append(
                    f"العنصر «{label}» حقيقي بلا selector حي في الكود — نُفّذ كـ wait مراقبة")
        else:
            warnings.append(
                f"أُسقِط selector مخترع «{(selector or label)[:60]}» — غير موجود في "
                f"interactive_controls للشاشة «{blueprint.screen_id}» (Rule 27)")
    return kept


def _guard_text(text: str, brand_id: str, warnings: List[str]) -> str:
    """حارس الصدق الكانوني — المخالفة تستبدَل بديلاً محايداً مع تحذير موثّق."""
    t = str(text or "").strip()
    if not t:
        return t
    if brand_id == "invist_egx":
        ok, violations = validate_glm_public_copy(t, fact_pack_available=True)
    elif brand_id == "education":
        ok, violations = validate_m2y_education_copy(t)
    else:
        return t
    if ok:
        return t
    warnings.append("حراس الصدق اعترضوا على نص: " + (violations[0] if violations else "مخالفة") +
                    " — استُبدل بصياغة محايدة بصدق")
    return "شاشة حقيقية من المشروع — استعرضها بنفسك من داخل المنصة."


# ── الوضع الحتمي ─────────────────────────────────────────────────────────────

def _deterministic_shots(blueprint: ScreenBlueprint, goal_ar: str) -> List[Dict[str, Any]]:
    shots: List[Dict[str, Any]] = []
    title = blueprint.title_ar
    route = str(blueprint.route_or_hash or "")

    if route and "[" not in route:
        tts = _guard_text(f"تعالوا نبص على شاشة «{title}» كاملة — {goal_ar}".strip(" —"),
                          blueprint.brand_id, shots_warnings := [])
        shots.append({
            "id": f"shot_{len(shots) + 1}_intro", "tts_text": tts,
            "screen_text": title, "warnings_ar": shots_warnings,
            "actions": [{"action": "goto", "path": route, "wait_ms": 3000}],
            "zoom_target": None,
        })
    for c in blueprint.interactive_controls:
        if len(shots) > MAX_CLICK_SHOTS:
            break
        if c.action_type != "click" or not c.selector_hint:
            continue
        tts = _guard_text(f"دوس على «{c.label}» وشوف بنفسك — كله شغال حقيقي قدامك.",
                          blueprint.brand_id, shots_warnings := [])
        shots.append({
            "id": f"shot_{len(shots) + 1}_click", "tts_text": tts,
            "screen_text": c.label, "warnings_ar": shots_warnings,
            "actions": [{"action": "click", "selector": c.selector_hint, "label": c.label}],
            "zoom_target": c.selector_hint,
        })
        if len(shots) >= MAX_CLICK_SHOTS + 1:
            break
    if any(f in blueprint.visual_features for f in ("table", "cards", "chart")):
        tts = _guard_text("ننزل تحت شوية عشان نشوف كل التفاصيل اللي في الشاشة دي.",
                          blueprint.brand_id, shots_warnings := [])
        shots.append({
            "id": f"shot_{len(shots) + 1}_scroll", "tts_text": tts,
            "screen_text": title, "warnings_ar": shots_warnings,
            "actions": [{"action": "scroll", "delta_y": 480, "duration_sec": 2.5}],
            "zoom_target": None,
        })
    tts = _guard_text("آخر حاجة: خد بالك من الشاشة دي كويس — كلها من المشروع الحقيقي.",
                      blueprint.brand_id, shots_warnings := [])
    shots.append({
        "id": f"shot_{len(shots) + 1}_outro", "tts_text": tts,
        "screen_text": title, "warnings_ar": shots_warnings,
        "actions": [{"action": "wait", "duration_sec": 1.5}], "zoom_target": None,
    })
    return shots


# ── وضع الـ LLM (دالة محادثة محقونة — العصا خارج هذا الملف حصراً) ────────────

def _llm_prompt(blueprint: ScreenBlueprint, goal_ar: str) -> List[Dict[str, str]]:
    bp = blueprint.to_dict()
    return [
        {"role": "system", "content":
            "أنت كاتب سكريبتات فيديو مصري (عامية منطوقة بلا إنجليزي مربك). "
            "أخرِج JSON فقط بالشكل: {\"shots\": [{\"id\", \"tts_text\", \"screen_text\", "
            "\"actions\": [{\"action\": \"goto|click|hover|fill|scroll|wait\", \"path\"?, "
            "\"selector\"?, \"label\"?, \"delta_y\"?, \"duration_sec\"?}], \"zoom_target\"?}]}. "
            "قواعد صارمة: ممنوع اختراع selector أو label — استخدم فقط interactive_controls "
            "الموجودة في الـ Blueprint. من 3 إلى 6 لقطات. ممنوع أرقام غير موجودة في الـ Blueprint "
            "وممنوع ادعاء ذكاء اصطناعي أو إشارة وقف خسارة."},
        {"role": "user", "content":
            f"Blueprint الشاشة:\n{json.dumps(bp, ensure_ascii=False)}\n\n"
            f"هدف الفيديو: {goal_ar or 'عرض الشاشة بصدق'}"},
    ]


def _parse_llm_shots(content: str) -> List[Dict[str, Any]]:
    raw = (content or "").strip()
    m = _LLM_FENCE_RE.search(raw)
    if m:
        raw = m.group(1).strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start < 0 or end <= start:
        raise ShotlistError("رد النموذج بلا JSON صالح — أعد المحاولة أو استخدم الوضع الحتمي")
    try:
        data = json.loads(raw[start:end + 1])
    except json.JSONDecodeError as exc:
        raise ShotlistError(f"JSON النموذج تالف: {exc}") from exc
    shots = data.get("shots")
    if not isinstance(shots, list) or not shots:
        raise ShotlistError("رد النموذج بلا لقطات shots — مرفوض (Rule 27)")
    return shots[:MAX_SHOTS]


# ── الواجهة الوحيدة ──────────────────────────────────────────────────────────

def plan_shotlist(blueprint: Any, goal_ar: str = "", aspect: str = "16:9",
                  mode: str = "deterministic",
                  llm_chat: Optional[Callable[[List[Dict[str, str]]], str]] = None) -> Dict[str, Any]:
    """يبني ShotList لشاشة واحدة — الواجهة الوحيدة للمخرج 2 (الrouter والاختبار)."""
    bp = blueprint if isinstance(blueprint, ScreenBlueprint) else blueprint_from_dict(blueprint)
    if aspect not in ASPECTS:
        raise ShotlistError(f"aspect «{aspect}» غير مدعوم في الجولات — المسموح: {ASPECTS}")
    warnings: List[str] = []
    if mode == "deterministic":
        shots = _deterministic_shots(bp, str(goal_ar or "").strip()[:200])
    elif mode == "llm":
        if llm_chat is None:
            raise ShotlistError(
                "وضع llm يحتاج دالة محادثة محقونة عبر VRAMBaton — "
                "الخلفية (router) هي من يحضّر العصا؛ ممنوع LLM مباشر من هنا (دستور المادة 3)")
        raw_shots = _parse_llm_shots(llm_chat(_llm_prompt(bp, str(goal_ar or "").strip()[:300])))
        shots = []
        for s in raw_shots:
            acts = validate_and_filter_actions(s.get("actions") or [], bp, warnings)
            tts = _guard_text(str(s.get("tts_text") or "").strip(), bp.brand_id, warnings)
            screen = _guard_text(str(s.get("screen_text") or bp.title_ar).strip(),
                                 bp.brand_id, warnings)
            if not acts or not tts:
                warnings.append(f"أُسقِطت لقطة نموذج بلا أفعال/نص صالح: {str(s.get('id'))[:40]}")
                continue
            shots.append({"id": str(s.get("id") or f"shot_{len(shots) + 1}"),
                          "tts_text": tts, "screen_text": screen,
                          "warnings_ar": [], "actions": acts,
                          "zoom_target": s.get("zoom_target") or None})
        shots = shots[:MAX_SHOTS]
    else:
        raise ShotlistError(f"mode «{mode}» غير معروف — المسموح: deterministic | llm")

    if not shots:
        raise ShotlistError(
            f"لا لقطات صالحة للشاشة «{bp.screen_id}» — كل الأفعال أُسقِطت بصدق "
            f"(Rule 27): {' | '.join(warnings[:3]) or 'تحقق من المسار والعناصر'}")
    for s in shots:
        s["duration_sec"] = round(sum(ACTION_DURATION_SEC.get(a["action"], 2.0) for a in s["actions"]), 2)
    return {
        "shotlist_id": f"sl_{uuid.uuid4().hex[:8]}",
        "source_id": bp.source_id, "brand_id": bp.brand_id,
        "screen_id": bp.screen_id, "title_ar": bp.title_ar,
        "route_or_hash": bp.route_or_hash, "kind": bp.kind,
        "goal_ar": str(goal_ar or "").strip()[:300],
        "aspect": aspect, "mode": mode,
        "planned_at": __import__("datetime").datetime.now().isoformat(),
        "shots": shots, "warnings_ar": warnings,
        "honesty_note_ar": "كل selector/label هنا مستخرَج من كود المشروع أو DOM حي — "
                           "ما أُسقِط موثّق في warnings_ar (Rule 27)",
    }


def validate_shotlist(shotlist: Dict[str, Any], blueprint: Any) -> Dict[str, Any]:
    """تحقق نهائي قبل التسجيل — يُسقِط المختلَق ويجمع التحذيرات (تُستدعى من الـ recorder)."""
    bp = blueprint if isinstance(blueprint, ScreenBlueprint) else blueprint_from_dict(blueprint)
    warnings: List[str] = []
    shots = []
    for s in shotlist.get("shots") or []:
        acts = validate_and_filter_actions(s.get("actions") or [], bp, warnings)
        if acts:
            shots.append({**s, "actions": acts})
        else:
            warnings.append(f"أُسقِطت لقطة كاملة بلا أفعال صالحة: {str(s.get('id'))[:40]}")
    return {"shots": shots, "warnings_ar": warnings}
