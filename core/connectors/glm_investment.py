"""core/connectors/glm_investment.py — موصل GLMinvestment / invest.m2y.net (قراءة فقط).
================================================================================
Wave 4 — المخرج 4.1: يقرأ نبض السوق ورادار السيولة حيّاً عبر محوّل البراند
المعتمد (brands/invist_egx/adapter.py — قراءة HTTP فقط) وأحدث المنجزات
المنشورة من worklog.md للمشروع المسجّل في سجل المصادر.

قواعد ملزمة:
- صفر أرقام مختلقة (Rule 27) — كل رقم من Fact Pack الحي أو worklog المقروء.
- حارس الصدق العام validate_glm_public_copy():
  1) يمنع أي إشارة عامة لضرب وقف الخسارة / ضرب الستوب (سرّية تشغيلية).
  2) يوحّد رابط CTA العام على invest.m2y.net حصراً.
  3) يرفض الأرقام في نص عام عندما لا تتوفر حزمة أرقام حية.
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
WORKLOG_MAX_BYTES = 2 * 1024 * 1024
CANONICAL_CTA = "invest.m2y.net"
MAX_MILESTONES = 12

# ── حارس الصدق العام: أنماط ممنوعة + روابط غير قانونية ──
_STOP_LOSS_PATTERNS = (
    (re.compile(r"ضرب\s+(الوقف|الستوب|وقف\s+الخسارة)", re.IGNORECASE), "«ضرب الوقف/الستوب»"),
    (re.compile(r"(تم|أُصيب|اصطدم)\s*(ب)?\s*(الوقف|الستوب|وقف\s+الخسارة)", re.IGNORECASE), "إشارة تنفيذ وقف"),
    (re.compile(r"stop\s*loss\s*(hit|triggered)", re.IGNORECASE), "stop-loss hit language"),
    (re.compile(r"\bSTOP_LOSS\b", re.IGNORECASE), "STOP_LOSS"),
)
_NON_CANONICAL_CTA = re.compile(
    r"(?<!invest\.)(invist\.m2y\.net|[a-z0-9.-]*m2y\.net)", re.IGNORECASE)
_ANY_DIGIT = re.compile(r"\d")


def _glm_source() -> Dict[str, Any]:
    """مصدر GLMinvestment المسجّل — فشل صريح صادق إن لم يُسجّل."""
    from core.harvester import sources as src_reg  # noqa: PLC0415

    for src in src_reg.load_sources():
        haystack = " ".join(str(src.get(k) or "") for k in ("id", "brand_id", "name_ar", "description_ar", "live_url")).lower()
        if "glm" in haystack or "invist" in haystack or "invest" in haystack:
            return src
    raise ValueError(
        "GLMinvestment غير مسجّل في مصادر الاستوديو — أضفه أولاً من تبويب "
        "«مشاريعي والمصادر» (المسارات من config/project_sources.local.json حصراً)")


def _workspace() -> Path:
    from core.harvester import sources as src_reg  # noqa: PLC0415

    return src_reg.ensure_workspace(_glm_source())


def fetch_market_pulse() -> Dict[str, Any]:
    """Fact Pack حي عبر محوّل البراند المعتمد (قراءة HTTP فقط — بلا أرقام مختلقة)."""
    from core.brand_registry import load_brand_adapter  # noqa: PLC0415

    adapter = load_brand_adapter("invist_egx")
    return adapter.fetch_fact_pack(format_id="daily_recap")


def recent_milestones(limit: int = MAX_MILESTONES) -> List[str]:
    """أحدث المنجزات من worklog.md المقروء فعلياً (سطور عناوين/نقاط حقيقية)."""
    try:
        wl = _workspace() / "worklog.md"
        if not wl.is_file() or wl.stat().st_size > WORKLOG_MAX_BYTES:
            return []
        lines = wl.read_text(encoding="utf-8", errors="replace").splitlines()
    except (OSError, ValueError):
        return []
    picked: List[str] = []
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s.startswith("#") or s.startswith("- ") or s.startswith("* "):
            picked.append(s.lstrip("#-* ").strip()[:200])
        if len(picked) >= limit:
            break
    return picked


def collect_glm_facts() -> Dict[str, Any]:
    """جرد تسويقي قراءة فقط: نبض السوق + ملخص الرادار + منجزات worklog."""
    facts: Dict[str, Any] = {
        "brand": "invist_egx",
        "canonical_cta": CANONICAL_CTA,
        "collected_at_iso": datetime.now().isoformat(),
        "milestones": recent_milestones(),
    }
    try:
        pack = fetch_market_pulse()
        facts["available"] = bool(pack.get("available"))
        facts["market_pulse"] = pack.get("data", {}).get("market_pulse")
        facts["radar_summary"] = pack.get("data", {}).get("radar_summary")
        if not facts["available"]:
            facts["missing_reason"] = str(pack.get("missing_reason") or "Fact Pack غير متاح الآن")
    except (OSError, ValueError, KeyError) as exc:
        facts["available"] = False
        facts["missing_reason"] = f"تعذر جلب نبض السوق حياً: {type(exc).__name__}"
    try:
        facts["workspace_path"] = _workspace().name
    except ValueError:
        facts["workspace_path"] = ""
    return facts


# ── حارس الصدق الإلزامي العام (Wave 4) ──────────────────────────────────────

def validate_glm_public_copy(text: str, fact_pack_available: bool = True) -> tuple[bool, List[str]]:
    """حارس أي نص تسويقي عام لـ GLMinvestment:
    - يمنع لغة ضرب الوقف/الستوب نهائياً.
    - يوحّد دومين CTA على invest.m2y.net (يمنع invist.m2y.net وأي نسخة أخرى).
    - يرفض الأرقام عندما لا تتوفر حزمة أرقام حية (Rule 27).
    يعيد (ok, violations[]) برسائل عربية صادقة."""
    violations: List[str] = []
    t = str(text or "")
    for pattern, label in _STOP_LOSS_PATTERNS:
        hit = pattern.search(t)
        if hit:
            violations.append(
                f"ممنوع إشارة عامة إلى {label} في المحتوى العام (الوقف سرّية تشغيلية) — "
                f"أعد الصياغة بدون أي ذكر للوقف أو الستوب")
    for hit in _NON_CANONICAL_CTA.finditer(t):
        domain = hit.group(0).lower().lstrip(".")
        if domain.startswith("www."):
            domain = domain[4:]
        if domain != CANONICAL_CTA:
            violations.append(
                f"دومين CTA غير قانوني «{domain}» — الرابط العام المعتمد حصراً: {CANONICAL_CTA}")
    if not fact_pack_available:
        # الدومين القانوني نفسه يحتوي رقماً («m2y.net») — يُستثنى قبل فحص الأرقام
        t_without_cta = t.replace(CANONICAL_CTA, "").replace("invest.m2y.net", "")
        if _ANY_DIGIT.search(t_without_cta):
            violations.append(
                "نص عام يحتوي أرقاماً بينما Fact Pack غير متاح — Rule 27: ممنوع أي رقم "
                "غير مقروء من حزمة حية؛ أعد الكتابة بمحتوى نوعي أو حدّث الحزمة أولاً")
    return (len(violations) == 0, violations)


if __name__ == "__main__":
    print(json.dumps(collect_glm_facts(), ensure_ascii=False, indent=2)[:3000])
