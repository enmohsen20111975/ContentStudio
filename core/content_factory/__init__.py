"""content_factory — مصنع المحتوى وجلب العملاء (Wave 1 — Python Brain).

يبني 4 حزم بيانات حقيقية 100% (Fact Packs) عبر DAL فقط، ثم يكتب سكربت
بالعامية المصرية (LMStudio محلي أو قوالب احتياطية صادقة) مع حارس أرقام
صارم ومطبّع نطق لـ Habibi-TTS وحزمة نشر جاهزة بالروابط الرسمية.

Rule 27: صفر أرقام مختلقة — النقص = available=False مع سبب صريح.
Rule 20: Python هو العقل — Wave 2/3 (Remotion) تستهلك وتعرض فقط.
"""
from content_factory.official_brand import (  # noqa: F401
    OFFICIAL_LINKS,
    build_social_kit,
    normalize_for_egyptian_tts,
)
from content_factory.fact_packs import (  # noqa: F401
    SUPPORTED_MARKETS,
    SUPPORTED_FORMATS,
    build_fact_pack,
    build_daily_bundle,
)
from content_factory.script_writer import (  # noqa: F401
    generate_script_package,
    validate_script_against_facts,
)

__all__ = [
    "OFFICIAL_LINKS",
    "build_social_kit",
    "normalize_for_egyptian_tts",
    "SUPPORTED_MARKETS",
    "SUPPORTED_FORMATS",
    "build_fact_pack",
    "build_daily_bundle",
    "generate_script_package",
    "validate_script_against_facts",
]
