"""core/brands/identity.py — هوية المنصات الحقيقية لمصنع الدروس (Wave 9B — المخرج 1).
================================================================================
يجمع لكل مصدر مسجّل (`config/project_sources.local.json`) هوية براند كاملة
للاستخدام في مشاهد intro/outro والـ Watermark:

  brand_id + الاسم (ar/en) + الرابط المعروض + الألوان + CTA + إخلاء المسؤولية
  + مسار اللوجو الحقيقي (أول مرشح موجود فعلياً في workspace/public — Rule 27:
  ما غاب لا يُخترع، يُذكر بملاحظة صادقة) + logo_url عبر الراوتر القانوني.

قواعد ملزمة:
- **القراءة فقط:** كل شيء يُقرأ من brand.json ومجلد المشروع — لا كتابة خارجية.
- **SSOT (Rule 73):** المصدر الوحيد للهوية هو `brands/<brand_id>/brand.json`.
- **حماية path traversal:** أي مسار لوجو يُحل داخل workspace_path حصراً.
- **ألوان الواجهة المقدسة:** emerald / teal / amber / rose فقط — رفض صريح لأي
  لون من عائلة indigo / blue / violet / purple.
"""
from __future__ import annotations

import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent.parent

# ألوان مسموحة (عائلة الهوية المقدسة) — ألوان السطح الداكنة المحايدة مسموحة أيضاً
_ALLOWED_HEXES = {
    # emerald
    "#10b981", "#059669", "#047857", "#065f46", "#6ee7b7", "#2dd4bf",
    # teal
    "#14b8a6", "#0d9488", "#0f766e", "#134e4a",
    # amber
    "#f59e0b", "#d97706", "#b45309", "#fbbf24",
    # rose
    "#f43f5e", "#e11d48", "#be123c", "#fb7185",
    # خلفيات داكنة محايدة (سطح — ليست ألواناً أساسية)
    "#06101a", "#060d18", "#0b1220", "#0f172a", "#1e293b", "#020617",
}
_BANNED_HEXES = ("#6366f1", "#818cf8", "#3b82f6", "#2563eb", "#1d4ed8",
                 "#8b5cf6", "#7c3aed", "#a855f7", "#6d28d9")


class IdentityError(ValueError):
    """خطأ هوية صريح برسالة عربية (Rule 27)."""


@dataclass
class BrandIdentity:
    """عقد الهوية الواحد — كل الحقول من brand.json الحقيقي أو ملاحظة صادقة."""
    source_id: str
    brand_id: str
    name_ar: str
    name_en: str
    website: str
    display_url: str
    palette: Dict[str, str] = field(default_factory=dict)
    default_cta: str = ""
    default_cta_en: str = ""
    disclaimer_ar: str = ""
    disclaimer_en: str = ""
    logo_path: str = ""        # مسار مطلق للوجو الموجود فعلياً — فارغ إن غاب
    logo_url: str = ""         # /api/backend/lessons/brand-logo/<source_id> عند وجود اللوجو
    logo_note_ar: str = ""     # ملاحظة صادقة عند غياب اللوجو أو الرابط
    read_only: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _brand_meta(brand_id: str) -> Dict[str, Any]:
    """قراءة brand.json من السجل الكانوني — فشل صريح إن غاب."""
    from core.brand_registry import list_brands  # noqa: PLC0415 — استيراد مؤجل
    for b in list_brands():
        if b.get("id") == brand_id:
            return b
    raise IdentityError(f"البراند «{brand_id}» غير مسجل في brands/*/brand.json (Rule 73)")


def _resolve_display_url(brand: Dict[str, Any]) -> str:
    """الرابط المعروض: website (أو website_env إن وُجدت قيمة فعلية) ← hostname
    ثم display_url من brand.json — بلا اختراع روابط (Rule 27)."""
    website = str(brand.get("website") or "").strip()
    env_key = str(brand.get("website_env") or "").strip()
    if env_key:
        website = os.environ.get(env_key, "").strip() or website
    if website:
        host = urlsplit(website).hostname or ""
        return host or website
    return str(brand.get("display_url") or "").strip()


def _resolve_logo(source: Dict[str, Any], brand: Dict[str, Any]) -> tuple[str, str]:
    """أول مرشح لوجو موجود فعلياً داخل workspace_path — حارس traversal صارم.
    يعيد (المسار المطلق أو "", ملاحظة عربية صادقة عند الغياب)."""
    ws_raw = str(source.get("workspace_path") or "").strip()
    if not ws_raw:
        return "", f"المصدر «{source.get('id')}» بلا workspace_path — لا يمكن التحقق من اللوجو (قراءة فقط)"
    ws = Path(ws_raw).expanduser().resolve()
    if not ws.is_dir():
        return "", f"مجلد المشروع غير موجود: «{ws_raw}» — اللوجو غير مُتحقق منه بصدق"
    candidates = [str(c).strip() for c in (brand.get("logo_candidates") or []) if str(c).strip()]
    for rel in candidates:
        p = (ws / rel).resolve()
        if not p.is_relative_to(ws):  # حماية path traversal — خارج المشروع = رفض
            raise IdentityError(
                f"مرشح اللوجو «{rel}» يهرب من مجلد المشروع — مرفوض (حماية المسارات)")
        if p.is_file():
            return str(p), ""
    return "", ("لا لوجو موجود فعلياً من المرشحين "
                + (", ".join(candidates) if candidates else "— قائمة فارغة")
                + " — المشاهد تُبنى نصية بصدق (Rule 27)")


def identity_from_source(source: Dict[str, Any]) -> BrandIdentity:
    """بناء الهوية من مصدر مسجّل كامل — الواجهة الوحيدة للراوتر والباني."""
    source_id = str(source.get("id") or "").strip()
    if not source_id:
        raise IdentityError("المصدر بلا معرّف — لا هوية بدون مصدر مسجّل")
    brand_id = str(source.get("brand_id") or "").strip()
    if not brand_id:
        raise IdentityError(f"المصدر «{source_id}» بلا brand_id — سجّله أولاً من مشاريعي")
    brand = _brand_meta(brand_id)

    palette: Dict[str, str] = {}
    for key, val in (brand.get("palette") or {}).items():
        c = str(val or "").strip().lower()
        if not c.startswith("#") or len(c) != 7:
            raise IdentityError(f"لون غير صالح في palette («{key}: {val}») — صيغة #rrggbb مطلوبة")
        if c in _BANNED_HEXES:
            raise IdentityError(f"لون ممنوع في هوية الواجهة («{key}: {c}») — indigo/blue/violet/purple محرّمة")
        if c not in _ALLOWED_HEXES:
            raise IdentityError(
                f"لون خارج عائلة الهوية المقدسة («{key}: {c}») — المسموح emerald/teal/amber/rose + أسطح داكنة")
        palette[key] = c
    if not palette.get("primary"):
        raise IdentityError(f"البراند «{brand_id}» بلا primary في palette — الهوية ناقصة")

    logo_path, logo_note = _resolve_logo(source, brand)
    display_url = _resolve_display_url(brand)

    return BrandIdentity(
        source_id=source_id,
        brand_id=brand_id,
        name_ar=str(brand.get("display_name_ar") or brand.get("name_ar") or "").strip(),
        name_en=str(brand.get("display_name_en") or brand.get("name_en") or "").strip(),
        website=str(brand.get("website") or "").strip(),
        display_url=display_url,
        palette=palette,
        default_cta=str(brand.get("default_cta") or "").strip(),
        default_cta_en=str(brand.get("default_cta_en") or "").strip(),
        disclaimer_ar=str(brand.get("disclaimer_ar") or "").strip(),
        disclaimer_en=str(brand.get("disclaimer_en") or "").strip(),
        logo_path=logo_path,
        logo_url=f"/api/backend/lessons/brand-logo/{source_id}" if logo_path else "",
        logo_note_ar=logo_note,
    )


def resolve_identity(source_id: str) -> BrandIdentity:
    """حل الهوية من معرّف المصدر المسجّل — فشل صريح إن لم يكن مسجلاً."""
    from core.harvester.sources import get_source  # noqa: PLC0415 — استيراد مؤجل
    try:
        source = get_source(source_id)
    except Exception as exc:  # SourceError أو أي فشل سجل — رسالة عربية واضحة
        raise IdentityError(f"تعذر حل الهوية: {exc}") from exc
    return identity_from_source(source)


if __name__ == "__main__":
    import json
    import sys
    sid = sys.argv[1] if len(sys.argv) > 1 else ""
    if not sid:
        print(json.dumps({"note": "استخدام: python -m core.brands.identity <source_id>"},
                         ensure_ascii=False))
        sys.exit(0)
    print(json.dumps(resolve_identity(sid).to_dict(), ensure_ascii=False, indent=2))
