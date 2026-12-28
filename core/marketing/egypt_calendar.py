"""core/marketing/egypt_calendar.py — الذاكرة التسويقية + تقويم التوقيت المصري (Wave 6).
================================================================================
(1) الذاكرة التسويقية outputs/marketing_memory.json: كل فيديو متقن يُسجَّل فيه
    (date, brand, column, topic_key, winning_hook, persona, critic_score, run_id,
    visual_style — Wave 7.5) — ليقرأه الاستراتيجي ويتجنب تكرار نفس السهم/السؤال/
    المحاكي/الهوك، ويحفظ الستايل البصري المستخدم فعلاً لكل فيديو.
(2) recommend_egypt_slot: أفضل نافذة نشر قادمة بتوقيت القاهرة (Africa/Cairo)
    وأفضل منصات بالترتيب لكل عمود — وفق التقويم المصري المعتمد في مهمة Wave 6
    (سياسة توقيت مصرية معلنة — ليست إحصائيات مُختلقة، Rule 27).
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent.parent
MEMORY_PATH = ROOT / "outputs" / "marketing_memory.json"
CAIRO = ZoneInfo("Africa/Cairo")
MAX_MEMORY = 200

# python weekday: الاثنين=0 … الأحد=6
_SUN_THU = (6, 0, 1, 2, 3)
_FRI_SAT = (4, 5)
_THU_FRI = (3, 4)
_DAILY = (0, 1, 2, 3, 4, 5, 6)

# كل نافذة: (الأيام، ساعة البداية، ساعة النهاية، المنصات بالترتيب)
SLOT_POLICY: Dict[str, List[Dict[str, Any]]] = {
    "liquidity_radar": [
        {"days": _SUN_THU, "start": "08:30", "end": "10:00",
         "platforms": ["تليجرام", "فيسبوك", "تيك توك"]},
        {"days": _SUN_THU, "start": "15:30", "end": "17:00",
         "platforms": ["تليجرام", "فيسبوك", "تيك توك"]},
    ],
    "saas_feature": [
        {"days": _FRI_SAT, "start": "20:00", "end": "22:30",
         "platforms": ["فيسبوك", "ريلز إنستجرام", "يوتيوب"]},
    ],
    "school_trap": [
        {"days": _DAILY, "start": "20:30", "end": "23:30",
         "platforms": ["تيك توك", "ريلز إنستجرام", "يوتيوب شورتس"]},
    ],
    "simulator_ad": [
        {"days": _SUN_THU, "start": "17:30", "end": "19:30",
         "platforms": ["فيسبوك", "لينكدإن", "تيك توك"]},
    ],
    "cert_quiz": [
        {"days": _THU_FRI, "start": "19:00", "end": "22:00",
         "platforms": ["لينكدإن", "فيسبوك", "يوتيوب شورتس"]},
    ],
}

WEEKDAY_AR = {0: "الاثنين", 1: "الثلاثاء", 2: "الأربعاء", 3: "الخميس",
              4: "الجمعة", 5: "السبت", 6: "الأحد"}


# ── Wave 7.5 — تدوير الستايلات البصرية + مصادر صادقة لكل براند (Rule 27) ─────

# ترتيب مناسب لكل عمود — يُستخدم في وضع auto مع استبعاد ستايل آخر فيديو لنفس البراند
COLUMN_STYLE_PREF: Dict[str, List[str]] = {
    "simulator_ad": ["browser_spotlight", "viral_photo_clean",
                     "editorial_infographic", "agency_kinetic"],
    "saas_feature": ["browser_spotlight", "viral_photo_clean",
                     "editorial_infographic", "agency_kinetic"],
    "school_trap": ["editorial_infographic", "agency_kinetic",
                    "viral_photo_clean", "browser_spotlight"],
    "cert_quiz": ["editorial_infographic", "agency_kinetic",
                  "browser_spotlight", "viral_photo_clean"],
    "liquidity_radar": ["viral_photo_clean", "editorial_infographic",
                        "browser_spotlight", "agency_kinetic"],
}
DEFAULT_STYLE_ORDER = ["agency_kinetic", "viral_photo_clean",
                       "editorial_infographic", "browser_spotlight"]

# خرائط الصدق لكل براند — سطر المصدر في الستايل التحليلي وعنوان المتصفح في
# ستايل الشرح التفاعلي — والغائب يُعرض باسم البراند فقط (بلا مصادر مختلقة)
BRAND_SOURCE_LABEL = {
    "glm": "من رادار السيولة الحي — invest.m2y.net",
    "m2y": "من بنك محتوى M2Y Education — m2y.net",
}
BRAND_BROWSER_URL = {
    "glm": "invest.m2y.net",
    "m2y": "m2y.net/simulators",
}


# ── الذاكرة التسويقية ───────────────────────────────────────────────────────

def _read_memory() -> List[Dict[str, Any]]:
    if not MEMORY_PATH.is_file():
        return []
    try:
        data = json.loads(MEMORY_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def record_production(entry: Dict[str, Any]) -> Dict[str, Any]:
    """سجّل فيديو متقن في الذاكرة — يُستدعى بعد اكتمال الإنتاج فعلاً فقط."""
    memory = _read_memory()
    record = {
        "date": time.strftime("%Y-%m-%d"),
        "brand": str(entry.get("brand") or ""),
        "column": str(entry.get("column") or ""),
        "topic_key": str(entry.get("topic_key") or ""),
        "winning_hook": str(entry.get("winning_hook") or "")[:200],
        "persona": str(entry.get("persona") or ""),
        "critic_score": entry.get("critic_score"),
        "run_id": str(entry.get("run_id") or ""),
        # Wave 7.5 — الستايل البصري المستخدم فعلاً (أساس منع التكرار البصري)
        "visual_style": str(entry.get("visual_style") or ""),
        "recorded_at_iso": datetime.now(CAIRO).isoformat(),
    }
    memory.append(record)
    memory = memory[-MAX_MEMORY:]
    MEMORY_PATH.parent.mkdir(parents=True, exist_ok=True)
    MEMORY_PATH.write_text(json.dumps(memory, ensure_ascii=False, indent=2), encoding="utf-8")
    return record


def get_recent_memory(brand: str, limit: int = 30) -> List[Dict[str, Any]]:
    items = [m for m in _read_memory() if not brand or m.get("brand") == str(brand)]
    return items[-limit:]


def is_topic_recent(topic_key: str, brand: Optional[str] = None, days: int = 7) -> bool:
    """هل الفكرة أُنتجت خلال آخر «days» يوماً؟ — يمنع تكرار نفس السهم/المحاكي/السؤال."""
    if not str(topic_key or "").strip():
        return False
    cutoff = (datetime.now(CAIRO) - timedelta(days=days)).date().isoformat()
    for m in _read_memory():
        if m.get("topic_key") != str(topic_key):
            continue
        if brand and m.get("brand") != str(brand):
            continue
        if str(m.get("date") or "") >= cutoff:
            return True
    return False


# ── Wave 7.5 — محرك التدوير الذكي للستايلات البصرية ─────────────────────────

def last_visual_style_for_brand(brand: str) -> str:
    """ستايل آخر فيديو لنفس البراند من الذاكرة — والغائب سلسلة فارغة بصدق."""
    for m in reversed(_read_memory()):
        if m.get("brand") == str(brand) and str(m.get("visual_style") or ""):
            return str(m["visual_style"])
    return ""


def pick_next_visual_style(brand: str, column: str = "", requested: str = "auto") -> str:
    """اختيار الستايل البصري للفيديو القادم — منع التكرار البصري الذكي (Wave 7.5).

    - طلب المستخدم ستايل محدداً من الأربعة ← يُعاد كما هو حرفياً (قرار المالك).
    - «auto» (الافتراضي) ← يختار من ترتيب مناسب لعمود المحتوى (COLUMN_STYLE_PREF)
      **مع استبعاد ستايل آخر فيديو لنفس البراند في marketing_memory.json** —
      لا يتكرر نفس الستايل مرتين متتاليتين أبداً؛ وإن استُخدمت الأربعة كلها
      تعيد أول الترتيب (بلا طريق مسدود).
    - قيمة مجهولة ← تعامل كـ auto بصدق (بلا انهيار)."""
    from core.render.styles import VISUAL_STYLES  # noqa: PLC0415 — استيراد مؤجل

    req = str(requested or "auto").strip()
    if req != "auto" and req in VISUAL_STYLES:
        return req
    order = list(COLUMN_STYLE_PREF.get(str(column or ""), DEFAULT_STYLE_ORDER))
    last = last_visual_style_for_brand(brand)
    for s in order:
        if s != last:
            return s
    return order[0]


# ── تقويم التوقيت المصري ────────────────────────────────────────────────────

def _parse_hhmm(s: str) -> tuple[int, int]:
    h, m = s.split(":")
    return int(h), int(m)


def recommend_egypt_slot(brand: str, column: str,
                         now_cairo: Optional[datetime] = None) -> Dict[str, Any]:
    """أفضل نافذة نشر قادمة بتوقيت القاهرة + أفضل منصات بالترتيب لهذا العمود.

    يعيد {column, start_iso, end_iso, day_ar, label_ar, platforms, note_ar}.
    العمود غير معروف → نافذة عامة يومية 20:30 (معلنة بصراحة — بلا تخمين)."""
    now = now_cairo or datetime.now(CAIRO)
    windows = SLOT_POLICY.get(str(column or ""), SLOT_POLICY["school_trap"])
    unknown = str(column) not in SLOT_POLICY
    for offset in range(0, 8):
        day = (now + timedelta(days=offset))
        for w in windows:
            if day.weekday() not in w["days"]:
                continue
            sh, sm = _parse_hhmm(w["start"])
            eh, em = _parse_hhmm(w["end"])
            start = day.replace(hour=sh, minute=sm, second=0, microsecond=0)
            end = day.replace(hour=eh, minute=em, second=0, microsecond=0)
            if offset == 0 and now >= end:
                continue  # نافذة اليوم خلصت فعلاً
            if offset == 0 and now > start:
                start = now  # نافذة جارية — انشر فوراً داخلها
            label = (f"{WEEKDAY_AR[day.weekday()]} {start.strftime('%H:%M')}"
                     f"–{end.strftime('%H:%M')} بتوقيت القاهرة")
            return {
                "column": str(column or "general"),
                "start_iso": start.isoformat(),
                "end_iso": end.isoformat(),
                "day_ar": WEEKDAY_AR[day.weekday()],
                "label_ar": f"انشره {label}",
                "platforms": list(w["platforms"]),
                "note_ar": ("العمود غير معروف — استُخدمت نافذة المساء العامة المعلنة"
                            if unknown else
                            "أفضل نافذة قادمة وفق تقويم التوقيت المصري المعتمد"),
            }
    # نظرياً لا يُصل هنا (نافذة يومية دائماً) — لكن الصدق أولاً
    return {"column": str(column or "general"), "start_iso": "", "end_iso": "",
            "day_ar": "", "label_ar": "", "platforms": [],
            "note_ar": "لا نافذة متاحة خلال 8 أيام — راجع سياسة التوقيت"}


if __name__ == "__main__":
    for col in ("liquidity_radar", "saas_feature", "school_trap", "simulator_ad", "cert_quiz"):
        s = recommend_egypt_slot("glm", col)
        print(f"{col:16s} → {s['label_ar']} | {' + '.join(s['platforms'])}")
