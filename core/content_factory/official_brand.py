"""official_brand.py — الهوية الرسمية ومطبّع النطق المصري (Wave 1).

OFFICIAL_LINKS مطابقة حرفياً لـ src/modules/publishing/lib/official-links.ts
(SSOT — Rule 73). أي تعديل للروابط يبدأ من ملف الـ TS المصدر.

normalize_for_egyptian_tts: يحوّل الرموز والأرقام والنسب والمليارات/الملايين
إلى نطق مصري واضح لـ Habibi-TTS (النص المنطوق فقط — العرض المرئي يبقى كما هو).
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

# ── SSOT: مطابقة حرفية لـ src/modules/publishing/lib/official-links.ts ──────
OFFICIAL_LINKS: Dict[str, str] = {
    "website": "https://invist.m2y.net",
    "android": "https://play.google.com/store/apps/details?id=com.egx.investment",
    "facebook": "https://www.facebook.com/profile.php?id=61590600300048",
    "telegram": "https://t.me/Arabian_investment_guide",
    "whatsapp": "https://chat.whatsapp.com/L9hjEpJloAZAUvwMzB10Tc",
    "bot": "https://t.me/investusernamebot",
}

COMMUNITY_PROMPT = "انضم الآن إلى مجتمع المتداولين بلا مشاعر، ودع الأرقام تقود محفظتك!"
DISCLAIMER_AR = "تحليل كمي بالذكاء الاصطناعي — ليس نصيحة استثمارية. إدارة رأس المال مسؤوليتك أولاً."

MARKET_AR: Dict[str, str] = {
    "EGX": "البورصة المصرية", "TADAWUL": "السوق السعودي", "US": "السوق الأمريكي",
    "KSE": "بورصة الكويت", "QSE": "بورصة قطر", "CRYPTO": "العملات الرقمية",
}
FORMAT_AR: Dict[str, str] = {
    "daily_recap": "نشرة السوق اليومية", "radar_charts": "رادار الفرص",
    "winning_proof": "صفقات محققة موثقة", "academy_capsule": "كبسولة الأكاديمية",
}
FORMAT_HASHTAG: Dict[str, str] = {
    "daily_recap": "#نشرة_البورصة", "radar_charts": "#رادار_الفرص",
    "winning_proof": "#صفقات_محققة", "academy_capsule": "#اكاديمية_الاستثمار",
}

_INDEX_SPOKEN = {
    "EGX30": "مؤشر إيجي إكس تلاتين", "EGX70": "مؤشر إيجي إكس سبعين",
    "EGX100": "مؤشر إيجي إكس مية", "EGX": "إيجي إكس",
    "TASI": "مؤشر تداول", "SPX": "مؤشر إس آند بي خمسمية",
}
_CURRENCY_SPOKEN = {
    "EGP": "جنيه مصري", "USD": "دولار", "SAR": "ريال سعودي",
    "KWD": "دينار كويتي", "QAR": "ريال قطري", "EUR": "يورو",
}

_ONES = ["صفر", "واحد", "اتنين", "تلاتة", "أربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة"]
_TEENS = ["عشرة", "أحداشر", "اتناشر", "تلتاشر", "أربعتاشر", "خمستاشر",
          "ستاشر", "سبعتاشر", "تمنتاشر", "تسعتاشر"]
_TENS = ["", "", "عشرين", "تلاتين", "أربعين", "خمسين", "ستين", "سبعين", "تمانين", "تسعين"]
_HUNDREDS = ["", "مية", "ميتين", "تلاتمية", "أربعمية", "خمسمية",
             "ستمية", "سبعمية", "تمنمية", "تسعمية"]
_SCALES = [("مليار", "مليارين", "مليارات"), ("مليون", "مليونين", "ملايين"),
           ("ألف", "ألفين", "آلاف")]
_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def _int_to_egyptian_words(n: int) -> str:
    """رقم صحيح ← كلمات عامية مصرية (حتى التريليونات — ذكوري)."""
    if n < 0:
        return "سالب " + _int_to_egyptian_words(-n)
    if n < 10:
        return _ONES[n]
    if n < 20:
        return _TEENS[n - 10]
    if n < 100:
        u, t = n % 10, n // 10
        return f"{_ONES[u]} و{_TENS[t]}" if u else _TENS[t]
    if n < 1000:
        h, rest = n // 100, n % 100
        base = _HUNDREDS[h]
        return base if not rest else f"{base} و{_int_to_egyptian_words(rest)}"
    for scale_idx, (one, two, few) in enumerate(_SCALES):  # مليار ثم مليون ثم ألف
        group = 10 ** (9 - 3 * scale_idx)
        if n < group:
            continue
        cnt, rest = n // group, n % group
        if cnt == 1:
            base = one
        elif cnt == 2:
            base = two
        elif cnt <= 10:
            base = f"{_int_to_egyptian_words(cnt)} {few}"
        else:
            base = f"{_int_to_egyptian_words(cnt)} {one}"
        return base if not rest else f"{base} و{_int_to_egyptian_words(rest)}"
    return str(n)


def _decimal_words(num: str) -> str:
    """'4.2' ← أربعة واتنين من عشرة | '4.25' ← أربعة واتنين وخمسة من مية."""
    if "." in num:
        ip, fp = num.split(".", 1)
        fp = (fp or "0")[:2]
        words = _int_to_egyptian_words(int(ip or "0"))
        tail = f" و{_int_to_egyptian_words(int(fp))} من {'عشرة' if len(fp) == 1 else 'مية'}"
        return words + tail if int(ip or "0") or int(fp) else "صفر"
    return _int_to_egyptian_words(int(num))


_PCT_RE = re.compile(r"([+\-−]\s*)?(\d+(?:[.,]\d+)?)\s*%")
_NUM_RE = re.compile(r"(?<![\d.])(\d{1,15}(?:\.\d{1,2})?)(?![\d%])")


_URL_RE = re.compile(r"https?://\S+|t\.me/\S+")
_ISO_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
_SYM_LETTERS_DIGITS_RE = re.compile(r"^([A-Za-z]+)(\d+)$")


def _symbol_pattern(sym: str) -> str:
    """نمط الرمز مع مسافات اختيارية بين الحروف والأرقام (EGX30 أو EGX 30)."""
    m = _SYM_LETTERS_DIGITS_RE.match(sym)
    if m:
        return rf"\b{re.escape(m.group(1))}\s*{re.escape(m.group(2))}\b"
    return rf"\b{re.escape(sym)}\b"


def normalize_for_egyptian_tts(text: str,
                               ticker_names_ar: Optional[Dict[str, str]] = None) -> str:
    """حوّل الرموز والأرقام والنسب والمليارات إلى نطق مصري منطوق طبيعي.

    الروابط والتواريخ (ISO) تُحمى ولا تُحوَّل أرقامها (Rule 27 — لا تشويه).
    """
    if not text:
        return ""
    out = str(text).translate(_AR_DIGITS)

    shields: List[str] = []

    def _shield(m: re.Match) -> str:
        # رمز بلا أرقام/حروف لاتينية حتى لا يلمسه محوّل الأرقام لاحقاً
        shields.append(m.group(0))
        return f"\x00{chr(0xE000 + len(shields) - 1)}\x00"

    out = _URL_RE.sub(_shield, out)
    out = _ISO_DATE_RE.sub(_shield, out)

    for sym, spoken in list((_INDEX_SPOKEN or {}).items()) + \
            list((_CURRENCY_SPOKEN or {}).items()):
        out = re.sub(_symbol_pattern(sym), spoken, out, flags=re.IGNORECASE)
    for tk, name in (ticker_names_ar or {}).items():
        out = re.sub(rf"\b{re.escape(str(tk))}\b", str(name), out, flags=re.IGNORECASE)

    def _pct(m: re.Match) -> str:
        sign, num = m.group(1), m.group(2).replace(",", ".")
        words = _decimal_words(num)
        head = "ارتفاع " if sign == "+" else ("هبوط " if sign in ("-", "−") else "")
        return f"{head}{words} في المية"

    out = _PCT_RE.sub(_pct, out)

    def _plain(m: re.Match) -> str:
        num = m.group(1)
        try:
            if "." in num:
                ip, fp = num.split(".", 1)
                if int(ip or "0") == 0 and len(fp) <= 2:
                    return f"صفر و{_int_to_egyptian_words(int(fp))} من {'عشرة' if len(fp) == 1 else 'مية'}"
            return _decimal_words(num)
        except Exception:
            return num

    out = _NUM_RE.sub(_plain, out)
    for idx, original in enumerate(shields):
        out = out.replace(f"\x00{chr(0xE000 + idx)}\x00", original)
    out = re.sub(r"مؤشر\s+مؤشر", "مؤشر", out)
    out = re.sub(r"جنيه\s+جنيه", "جنيه", out)
    out = re.sub(r"(ارتفاع|هبوط)\s+\1", r"\1", out)
    return re.sub(r"\s{2,}", " ", out).strip()


def _highlights_block(highlights: Optional[List[str]]) -> str:
    if not highlights:
        return ""
    return "\n".join(f"• {h}" for h in highlights[:6])


def official_links_block() -> str:
    """بلوك الروابط الرسمي الكامل — مطابق لـ OFFICIAL_LINKS_BLOCK في الـ SSOT."""
    return (
        f"{COMMUNITY_PROMPT}\n\n"
        "🔗 روابطنا الرسمية:\n"
        f"🌐 الموقع الإلكتروني: {OFFICIAL_LINKS['website']}\n"
        f"📱 تطبيق أندرويد: {OFFICIAL_LINKS['android']}\n"
        f"🤖 بوت التحليل: {OFFICIAL_LINKS['bot']}\n"
        f"📘 فيسبوك: {OFFICIAL_LINKS['facebook']}\n"
        f"✈️ تليجرام: {OFFICIAL_LINKS['telegram']}\n"
        f"💬 واتساب: {OFFICIAL_LINKS['whatsapp']}\n\n"
        f"⚠️ {DISCLAIMER_AR}"
    )


def build_social_kit(format_id: str, market: str, hook: str,
                     highlights: Optional[List[str]] = None,
                     tickers: Optional[List[str]] = None) -> Dict[str, Any]:
    """حزمة النشر الجاهزة: العنوان + الكابشن + الهاشتاجات + أول تعليق مثبت."""
    fid = str(format_id or "").strip()
    if fid not in FORMAT_AR:
        raise ValueError(f"Unsupported format: '{format_id}'. Supported: {sorted(FORMAT_AR)}")
    mkt = str(market or "").strip().upper()
    if mkt not in MARKET_AR:
        raise ValueError(f"Unsupported market: '{market}'. Supported: {sorted(MARKET_AR)}")

    market_name = MARKET_AR[mkt]
    title = f"{FORMAT_AR[fid]} — {market_name}"
    base_tag = {
        "EGX": "#بورصة_مصر #EGX", "TADAWUL": "#تداول #Tadawul",
        "KSE": "#بورصة_الكويت #KSE", "QSE": "#بورصة_قطر #QSE",
        "US": "#USStocks #WallStreet", "CRYPTO": "#Crypto #Bitcoin",
    }[mkt]
    hashtags = f"{base_tag} {FORMAT_HASHTAG[fid]} #دليل_الاستثمار"

    parts: List[str] = []
    if hook:
        parts.append(str(hook).strip())
    hl = _highlights_block(highlights)
    if hl:
        parts.append(hl)
    if tickers:
        parts.append("أسهم مذكورة: " + "، ".join(tickers[:8]))
    parts.append(f"\n{official_links_block()}")
    caption = "\n\n".join(p for p in parts if p.strip())

    pinned_comment = f"{official_links_block()}\n\n🔗 {OFFICIAL_LINKS['website']}"
    return {
        "title": title,
        "caption": caption,
        "hashtags": hashtags,
        "pinned_comment": pinned_comment,
        "format": fid,
        "market": mkt,
    }
