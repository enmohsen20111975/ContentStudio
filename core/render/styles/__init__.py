"""core/render/styles/__init__.py — سجل الستايلات البصرية المصرية الرسمي (Wave 7.5).
================================================================================
حزمة الستايلات الأربعة المعتمدة لـ HyperFrames — كل ستايل في ملفه المستقل (SRP —
دستور المادة 8) وتوجيه واحد عبر resolve_style() يستهلكه hyperframes_runner حصراً:

  agency_kinetic         — القالب الوكيل الأصلي (تايبوغرافي حركي + Screen-Studio
                           + كاريوكي هرموزي + Beat Sync) — الافتراضي التاريخي.
  viral_photo_clean      — ريل بصري نظيف: الصورة ملء الشاشة بلا علب + Ken Burns
                           1.0→1.08 + عنوان أبيض ضخم بحدود سوداء في الثلث العلوي.
  editorial_infographic  — إنفوجرافيك تحليلي: خطوط قطرية فخمة + أيقونات SVG
                           كهرمانية + بطاقات مقارنة + سطر مصدر صادق أسفل الشاشة.
  browser_spotlight      — متصفح شرح تفاعلي: خلفيات متناوبة داكن/كريمي/زمردي
                           + Pill Highlight + موك-أب متصفح بعنوان صادق + كاريوكي
                           Pill سطر واحد.

قواعد الحزمة: أوفلاين 100%، ألوان الهوية حصراً (emerald/teal/amber/rose — ممنوع
indigo/blue/violet/purple)، وعقد window.__timelines.main موحّد من _shared.py
(Rule 28 — بلا نسخ ثانية) متوافق مع hyperframes lint / hyperframes render.
"""
from __future__ import annotations

from typing import Any, Callable, Dict, Tuple

# السجل الرسمي — التسمية العربية لكل ستايل كما تظهر في الواجهة والتقارير
VISUAL_STYLES: Dict[str, Dict[str, str]] = {
    "agency_kinetic": {
        "label_ar": "⚡ وكالة حركي",
        "desc_ar": "تايبوغرافي حركي + إطار Screen-Studio + كاريوكي هرموزي ومزامنة ضربات",
    },
    "viral_photo_clean": {
        "label_ar": "🖼️ ريل بصري نظيف",
        "desc_ar": "صورة/لقطة ملء الشاشة بلا علب + زوم سينمائي + عنوان أبيض ضخم بحدود سوداء",
    },
    "editorial_infographic": {
        "label_ar": "📊 إنفوجرافيك تحليلي",
        "desc_ar": "خطوط قطرية فخمة + أيقونات SVG كهرمانية + بطاقات مقارنة + سطر مصدر صادق",
    },
    "browser_spotlight": {
        "label_ar": "🌐 متصفح شرح تفاعلي",
        "desc_ar": "خلفيات متناوبة + موك-أب متصفح بعنوان حقيقي + كاريوكي Pill سطر واحد",
    },
}

DEFAULT_STYLE = "agency_kinetic"


def resolve_style(name: Any) -> Tuple[str, Callable]:
    """التوجيه الرسمي: اسم ستايل معروف ← بانيه؛ فارغ/مجهول ← agency_kinetic.
    يعيد (المفتاح المحلول, دالة build_html(ctx)) — استيراد مؤجل خفيف بلا دورات."""
    key = str(name or "").strip() or DEFAULT_STYLE
    if key not in VISUAL_STYLES:
        key = DEFAULT_STYLE
    if key == "viral_photo_clean":
        from core.render.styles import viral_photo_clean  # noqa: PLC0415

        return key, viral_photo_clean.build_html
    if key == "editorial_infographic":
        from core.render.styles import editorial_infographic  # noqa: PLC0415

        return key, editorial_infographic.build_html
    if key == "browser_spotlight":
        from core.render.styles import browser_spotlight  # noqa: PLC0415

        return key, browser_spotlight.build_html
    from core.render import hyperframes_templates  # noqa: PLC0415

    return key, hyperframes_templates.build_kinetic_html


def style_label_ar(key: str) -> str:
    """التسمية العربية للستايل — والمجهول يُعرض كما هو بصدق."""
    return VISUAL_STYLES.get(str(key), {}).get("label_ar", str(key))
