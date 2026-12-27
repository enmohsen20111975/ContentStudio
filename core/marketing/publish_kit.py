"""core/marketing/publish_kit.py — باقة النشر لكل منصة (Wave 4 — المخرج 4.3).
================================================================================
يبني publish_kit.json لكل عنصر إنتاج جاهز:
  - tiktok_reels      : Hook + كابشن قصير + هاشتاجات + ملفات MP4/SRT.
  - youtube           : عنوان SEO + وصف مقسّم + Tags + مرجع الغلاف PNG.
  - facebook_linkedin : منشور تجاري مقنع + CTA قانوني.
  - telegram          : منشور جاهز + زر إرسال اختياري للمالك فقط.

قواعد ملزمة:
- كل نص يمر عبر حارس الصدق للبراند قبل الحفظ (ذكاء اصطناعي ممنوع على M2Y،
  وضرب الوقف + الدومين القانوني invest.m2y.net على GLM) — Rule 27.
- الإرسال لتليجرام بضغطة المالك الصريحة حصراً (دستور المادة 10) — بلا توكن
  في البيئة يُفشل برسالة صادقة واضحة، ولا رسالة وهمية أبداً.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.connectors import glm_investment, m2y_education

ROOT = Path(__file__).resolve().parent.parent.parent
PLATFORMS = ("tiktok_reels", "youtube", "facebook_linkedin", "telegram")

BRAND_HASHTAGS = {
    "m2y": "#تعليم_هندسي #محاكاة_تفاعلية #CMRP #PMP #M2Y",
    "glm": "#البورصة_المصرية #دليل_الاستثمار #سيولة #invest",
}
BRAND_CTA = {
    "m2y": "جرّب المنصة التعليمية الآن — محاكاة وحسابات تفاعلية تعمل كاملة في المتصفح",
    "glm": f"شاهد الرادار الحي على {glm_investment.CANONICAL_CTA}",
}
PLATFORM_LABELS = {
    "tiktok_reels": "TikTok / Instagram Reels",
    "youtube": "YouTube / Shorts",
    "facebook_linkedin": "Facebook / LinkedIn",
    "telegram": "Telegram",
}


def _hook(item: Dict[str, Any]) -> str:
    return str(item.get("title_ar") or "محتوى جديد")


def _caption(item: Dict[str, Any], project_meta: Dict[str, Any]) -> str:
    parts: List[str] = [_hook(item)]
    narration = str(project_meta.get("narration_script") or "").strip()
    if narration:
        parts.append(narration[:400])
    cta = str(item.get("params", {}).get("cta_ar") or BRAND_CTA.get(str(item.get("brand")), ""))
    if cta:
        parts.append(cta)
    if item.get("brand") == "glm":
        parts.append("تنبيه: هذا محتوى تثقيفي وليس توصية استثمارية.")
    parts.append(BRAND_HASHTAGS.get(str(item.get("brand")), "#ContentStudio"))
    return "\n\n".join(p for p in parts if p)


def build_publish_kit(item: Dict[str, Any], project_meta: Dict[str, Any],
                      glm_fact_pack_available: bool = True) -> Dict[str, Any]:
    """يبني الباقة الكاملة لكل المنصات — ويرفض صراحةً أي نص يخالف حارس الصدق."""
    brand = str(item.get("brand") or "m2y")
    hook = _hook(item)
    caption = _caption(item, project_meta)
    kits: Dict[str, Dict[str, Any]] = {
        "tiktok_reels": {
            "label": PLATFORM_LABELS["tiktok_reels"],
            "hook": hook,
            "caption": caption[:2200],
            "hashtags": BRAND_HASHTAGS.get(brand, "#ContentStudio"),
            "files": ["render.mp4", "subtitles.srt", "thumbnail.png"],
            "aspect": item.get("aspect") or "9:16",
        },
        "youtube": {
            "label": PLATFORM_LABELS["youtube"],
            "title": (hook + " | M2Y")[:95],
            "description": caption,
            "tags": ([f"#{brand.upper()}", "M2Y", "محتوى عربي", "تعليم", "استثمار"] if brand == "glm"
                     else ["M2Y", "تعليم هندسي", "محاكاة", "CMRP", "PMP", "ثانوية عامة"]),
            "thumbnail": "thumbnail.png",
            "files": ["render.mp4", "thumbnail.png"],
        },
        "facebook_linkedin": {
            "label": PLATFORM_LABELS["facebook_linkedin"],
            "post": caption,
            "cta": BRAND_CTA.get(brand, ""),
            "files": ["render.mp4"],
        },
        "telegram": {
            "label": PLATFORM_LABELS["telegram"],
            "post": caption + (f"\n\n{BRAND_CTA.get(brand, '')}" if brand != "glm" else ""),
            "files": ["render.mp4", "thumbnail.png"],
        },
    }
    # ── حارس الصدق على نصوص كل المنصات (إلزامي — Rule 27) ──
    texts = " ".join(str(k.get("post") or k.get("caption") or k.get("description") or "") for k in kits.values()) + " " + hook
    if brand == "m2y":
        ok, violations = m2y_education.validate_m2y_education_copy(texts)
    else:
        ok, violations = glm_investment.validate_glm_public_copy(texts, glm_fact_pack_available)
    if not ok:
        raise ValueError("حارس الصدق رفض باقة النشر: " + " | ".join(violations[:3]))
    kit = {
        "brand": brand,
        "item_id": item.get("id"),
        "generated_at_iso": datetime.now().isoformat(),
        "honesty": "validated",
        "canonical_cta": glm_investment.CANONICAL_CTA if brand == "glm" else "",
        "platforms": kits,
    }
    return kit


def save_publish_kit(pdir: Path, kit: Dict[str, Any]) -> Path:
    f = Path(pdir) / "publish_kit.json"
    f.write_text(json.dumps(kit, ensure_ascii=False, indent=2), encoding="utf-8")
    return f


# ── Wave 6 — تكييف المنصات المصرية (المخرج 6.3) ─────────────────────────────

_EGYPT_FIRST_COMMENT_URL = {"glm": f"https://{glm_investment.CANONICAL_CTA}"}


def _egypt_story(hook: str, project_meta: Dict[str, Any]) -> str:
    """قصة/موقف مصري قصير للبوست — من سكريبت الإنتاج الفعلي (بلا اختلاق)."""
    scenes = project_meta.get("director_scenes") or []
    line = ""
    for sc in scenes:
        t = str((sc.get("tts_text") if isinstance(sc, dict) else "") or "")
        if t:
            line = t
            break
    return " ".join(p for p in (hook, line) if p)[:320]


def build_egypt_publish_kit(item: Dict[str, Any], project_meta: Dict[str, Any],
                            glm_fact_pack_available: bool = True,
                            egypt_slot: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """باقة نشر مصرية لكل منصة بقواعد الخوارزميات المعلنة:

    - فيسبوك: بوست قصة قصيرة **بدون رابط** + الرابط والـ CTA في حقل
      `first_comment_ar` المستقل (حتى لا تقتل خوارزمية فيسبوك وصول البوست).
    - تيك توك/ريلز: كابشن قصير + سؤال تفاعل للكومنتات.
    - يوتيوب: عنوان بحث مصري واقعي + وصف + تاجز.
    - لينكدإن/تليجرام: نبرة مهنية مختصرة + توصية وقت النشر من recommend_egypt_slot.
    كل النصوص تمر بنفس حراس الصدق الإلزاميين (Rule 27)."""
    brand = str(item.get("brand") or "m2y")
    hook = str(project_meta.get("winning_hook") or item.get("title_ar") or "محتوى جديد")
    story = _egypt_story(hook, project_meta)
    cta = str(item.get("params", {}).get("cta_ar") or BRAND_CTA.get(brand, ""))
    url = _EGYPT_FIRST_COMMENT_URL.get(brand, "")
    slot_label = str((egypt_slot or {}).get("label_ar") or "")
    slot_platforms = (egypt_slot or {}).get("platforms") or []

    first_comment = f"{cta}" + (f"\nالرابط: {url}" if url else "\nالرابط في البايو")
    question_ar = {
        "glm": "إنت في سهم أهل دلوقتي؟ اكتب اسمه في كومنت 👇",
        "m2y": "أنهي درس كان أصعب عليك؟ اكتبه في كومنت 👇",
    }.get(brand, "قولنا رأيك في كومنت 👇")
    yt_title = {
        "glm": f"{hook} | دليل الاستثمار المصري",
        "m2y": f"{hook} | شرح M2Y المبسّط",
    }.get(brand, hook)[:95]

    kits: Dict[str, Dict[str, Any]] = {
        "facebook": {
            "label": "Facebook",
            "post": story,
            "first_comment_ar": first_comment,
            "files": ["render.mp4"],
        },
        "tiktok_reels": {
            "label": "TikTok / Instagram Reels",
            "hook": hook,
            "caption": f"{hook}\n{question_ar}",
            "question_ar": question_ar,
            "hashtags": BRAND_HASHTAGS.get(brand, "#ContentStudio"),
            "files": ["render.mp4", "subtitles.srt"],
        },
        "youtube": {
            "label": "YouTube / Shorts",
            "title": yt_title,
            "description": f"{hook}\n\n{story}\n\n{cta}" + (f"\n{url}" if url else ""),
            "tags": (["البورصة المصرية", "أسهم", "سيولة", "دليل الاستثمار"] if brand == "glm"
                     else ["ثانوية عامة", "محاكاة", "شرح مبسط", "CMRP", "PMP", "محاكيات هندسة"]),
            "thumbnail": "thumbnail.png",
            "files": ["render.mp4", "thumbnail.png"],
        },
        "linkedin": {
            "label": "LinkedIn",
            "post": f"{hook}\n\n{story}\n\n{cta}" + (f"\n{url}" if url else ""),
            "files": ["render.mp4"],
        },
        "telegram": {
            "label": "Telegram",
            "post": f"{hook}\n\n{story}\n\n{cta}" + (f"\n{url}" if url else ""),
            "files": ["render.mp4", "thumbnail.png"],
        },
    }
    if slot_label:
        kits["linkedin"]["publish_recommendation_ar"] = slot_label
        kits["telegram"]["publish_recommendation_ar"] = slot_label

    # ── حراس الصدق على كل النصوص (إلزامي — Rule 27) ──
    texts = " ".join(str(v) for k in kits.values() for v in
                     (k.get("post"), k.get("caption"), k.get("description"),
                      k.get("first_comment_ar"), k.get("title")) if v) + " " + hook
    if brand == "m2y":
        ok, violations = m2y_education.validate_m2y_education_copy(texts)
    else:
        ok, violations = glm_investment.validate_glm_public_copy(texts, glm_fact_pack_available)
    if not ok:
        raise ValueError("حارس الصدق رفض الباقة المصرية: " + " | ".join(violations[:3]))

    return {
        "brand": brand,
        "item_id": item.get("id"),
        "generated_at_iso": datetime.now().isoformat(),
        "honesty": "validated",
        "variant": "egyptian-wave6",
        "canonical_cta": glm_investment.CANONICAL_CTA if brand == "glm" else "",
        "egypt_slot": egypt_slot or {},
        "recommended_platforms_ar": list(slot_platforms),
        "platforms": kits,
    }


def send_to_telegram(message: str, parse_mode: str = "") -> Dict[str, Any]:
    """إرسال صريح بضغطة المالك فقط — بلا توكن: فشل صادق واضح (بلا رسالة وهمية)."""
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        return {
            "ok": False,
            "sent": False,
            "message_ar": (
                "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID غير مضبوطين في .env — "
                "لم يُرسل شيء فعلاً. أضف المتغيرين ثم اضغط الإرسال مجدداً (قرار النشر لك وحده — المادة 10)"),
        }
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": message[:4000]})
    if parse_mode in ("HTML", "Markdown"):
        data += f"&parse_mode={parse_mode}"
    try:
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{token}/sendMessage",
            data=data.encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded"})
        with urllib.request.urlopen(req, timeout=25) as r:
            res = json.loads(r.read().decode("utf-8"))
        sent = bool(res.get("ok"))
        return {"ok": sent, "sent": sent,
                "message_ar": "أُرسل إلى تليجرام فعلياً" if sent else f"رفض تليجرام الطلب: {res}"}
    except (OSError, json.JSONDecodeError) as exc:
        return {"ok": False, "sent": False, "message_ar": f"فشل إرسال تليجرام فعلياً: {type(exc).__name__}"}


if __name__ == "__main__":
    demo_item = {"id": "demo", "brand": "m2y", "title_ar": "محاكاة فيزيائية تفاعلية", "aspect": "9:16"}
    print(json.dumps(build_publish_kit(demo_item, {}, glm_fact_pack_available=True),
                     ensure_ascii=False, indent=2)[:2500])
