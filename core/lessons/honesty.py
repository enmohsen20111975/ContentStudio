"""honesty.py — حراس صدق مصنع الدروس (Wave 9B).
================================================================================
كل نص نطق أو نص شاشة يخرج من الـ Storyboard يمر هنا قبل التسليم:

- **M2Y Education:** يمنع أي وعد تسويقي بـ «ذكاء اصطناعي / AI» — التسويق
  محتوى تعليمي ومحاكيات حتمية 100% في المتصفح (واجهة M2Y الصادقة).
- **GLMinvestment:** يمنع أي إشارة عامة إلى ضرب وقف الخسارة / الستوب، ويرفض
  أي دومين m2y.net مختلف عن الرابط المعتمد من brand.json الحقيقي
  (`invist.m2y.net` — SSOT المشروع الفعلي BRAVO 2026-12-10). أرقام الدروس
  مسموحة لأنها مقروءة فعلياً من ملفات المشروع (Rule 27 متحقق عند الاستخراج).

إعادة الاستخدام (Rule 28 — لا تكرار): أنماط الوقف أنماط الموصل الكانوني
`core/connectors/glm_investment.py` حصراً، وأنماط AI من
`core/connectors/m2y_education.py` حصراً — نسخة واحدة لكل قاعدة.
"""
from __future__ import annotations

import re
from typing import List, Optional, Tuple

from core.connectors.glm_investment import _STOP_LOSS_PATTERNS as _GLM_STOP_LOSS
from core.connectors.m2y_education import _AI_CLAIM_PATTERNS as _M2Y_AI

_M2Y_DOMAIN_RE = re.compile(r"(?:https?://)?(?:[a-z0-9.-]*\.)?m2y\.net", re.IGNORECASE)
_ALLOWED_CTX_KEYS = ("intro", "outro", "heading", "paragraph", "formula",
                     "worked_example", "exam_tip", "list", "key_points",
                     "callout", "quiz", "answer")


class HonestyError(ValueError):
    """خرق صدق صريح — الرسالة عربية تحدد المشهد والنص المخالف."""


def _ctx_label(ctx: str) -> str:
    return ctx if ctx in _ALLOWED_CTX_KEYS else f"مشهد «{ctx}»"


def validate_m2y_lesson_copy(text: str, ctx: str = "") -> Tuple[bool, List[str]]:
    """حارس M2Y: تفويض مباشر لواجهة الموصل الكانوني (منع وعود الـ AI)."""
    from core.connectors.m2y_education import validate_m2y_education_copy  # noqa: PLC0415
    ok, violations = validate_m2y_education_copy(str(text or ""))
    return ok, [f"{_ctx_label(ctx)}: {v}" for v in violations]


def validate_glm_lesson_copy(text: str, display_url: str,
                             ctx: str = "") -> Tuple[bool, List[str]]:
    """حارس GLM لمحتوى الدروس: 
    1) أنماط ضرب الوقف/الستوب (معاد استخدامها من الموصل — Rule 28).
    2) أي دومين m2y.net في النص يجب أن يساوي display_url المعتمد من brand.json.
    الأرقام مسموحة — مصدرها ملفات الدروس الحقيقية (Rule 27 متحقق عند الاستخراج)."""
    violations: List[str] = []
    t = str(text or "")
    for pattern, label in _GLM_STOP_LOSS:
        hit = pattern.search(t)
        if hit:
            violations.append(
                f"{_ctx_label(ctx)}: ممنوع إشارة عامة إلى {label} في المحتوى العام — "
                "أعد الصياغة بدون أي ذكر للوقف أو الستوب")
    allowed = (display_url or "").lower().lstrip(".")
    for m in _M2Y_DOMAIN_RE.finditer(t):
        domain = m.group(0).lower().removeprefix("https://").removeprefix("http://").lstrip(".")
        if domain.startswith("www."):
            domain = domain[4:]
        if domain != allowed:
            violations.append(
                f"{_ctx_label(ctx)}: دومين غير معتمد «{domain}» — الرابط المعتمد "
                f"حصراً من brand.json: {allowed or '—'}")
    return (len(violations) == 0, violations)


def guard_scene_texts(texts_and_ctx: List[Tuple[str, str]], *, brand_id: str,
                      display_url: str = "") -> List[str]:
    """يمرر كل (نص، سياق) على الحارس المناسب حسب البراند ويعيد كل المخالفات.
    براند غير معروف = رفض صريح (بلا تجاهل صامت)."""
    violations: List[str] = []
    bid = (brand_id or "").lower()
    for text, ctx in texts_and_ctx:
        if bid in ("invist_egx", "invist", "glm"):
            ok, v = validate_glm_lesson_copy(text, display_url, ctx)
        elif bid in ("education", "m2y"):
            ok, v = validate_m2y_lesson_copy(text, ctx)
        else:
            raise HonestyError(
                f"براند «{brand_id}» بلا حارس صدق معروف — أضف حارساً في core/lessons/honesty.py")
        violations.extend(v)
    return violations


def assert_lessons_honest(texts_and_ctx: List[Tuple[str, str]], *, brand_id: str,
                          display_url: str = "") -> None:
    """يمنع التسليم عند أي مخالفة — فشل صريح قبل بناء مستند المحرر."""
    violations = guard_scene_texts(texts_and_ctx, brand_id=brand_id, display_url=display_url)
    if violations:
        raise HonestyError("خرق صدق في نصوص الدروس (Rule 27):\n- " + "\n- ".join(violations[:8]))
