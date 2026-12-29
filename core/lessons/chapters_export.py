"""chapters_export.py — مصدّر فصول الفيديو للموقع التفاعلي (Wave 9C — المخرج 5).
================================================================================
لكل فيديو درس مُصدَّر يولّد 3 ملفات متطابقة التوقيت بالملّي ثانية بجوار الـ MP4
داخل `media/export/`:
  1) `<slug>.chapters.json`        — فصول مرتبطة بكل ثانية (لمنصة M2Y).
  2) `<slug>.chapters.vtt`         — WebVTT قياسي متوافق مع <video> في المتصفح.
  3) `<slug>.youtube_timestamps.txt` — جاهز للنسخ في وصف يوتيوب.

التوقيت من مدد المشاهد الحقيقية عند توفر مدة الفيديو، وإلا تقدير صادق من
duration_hint_sec مع وسم estimated=true — بلا توقيتات مختلقة (Rule 27).
الفصول متلاصقة حصراً: نهاية كل فصل = بداية التالي، والأخير = المدة الكلية.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

CHAPTER_LABEL = {
    "intro": ("المقدمة", "Introduction"), "heading": ("فصل", "Section"),
    "paragraph": ("شرح", "Explanation"), "formula": ("معادلة", "Formula"),
    "worked-example": ("مثال محلول", "Worked Example"),
    "exam-tip": ("فخ امتحان", "Exam Trap"), "list": ("قائمة", "List"),
    "key-points": ("نقاط رئيسية", "Key Points"), "callout": ("توضيح", "Callout"),
    "mind-map": ("خريطة ذهنية", "Mind Map"), "diagram": ("مخطط", "Diagram"),
    "quiz": ("سؤال", "Quiz"), "answer": ("إجابة", "Answer"),
    "outro": ("الختام", "Outro"),
}
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,80}$")


def mmss(sec: float) -> str:
    """ثانية → MM:SS (صيغة يوتيوب)."""
    s = max(0, int(round(float(sec))))
    return f"{s // 60:02d}:{s % 60:02d}"


def vtt_ts(sec: float) -> str:
    """ثانية → HH:MM:SS.mmm (صيغة WebVTT)."""
    ms = max(0, int(round(float(sec) * 1000)))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def _key_terms(scene: Any) -> List[str]:
    """مصطلحات مفتاحية من محتوى المشهد الحقيقي: عنوان إنجليزي/معادلة/نص أبرز."""
    terms: List[str] = []
    st = getattr(scene, "screen_text", "") or ""
    if st and len(st) <= 60:
        terms.append(st)
    fx = getattr(scene, "formula", "") or ""
    if fx:
        terms.append(fx)
    for ln in (getattr(scene, "screen_lines", "") or [])[:1]:
        if isinstance(ln, str) and ln and len(ln) <= 50:
            terms.append(ln)
    return list(dict.fromkeys(t for t in terms if t))[:3]


def plan_chapters(storyboard: Any, video_duration_sec: Optional[float] = None) -> Dict[str, Any]:
    """خطة الفصول: توقيتات متلاصقة من مدد المشاهد (مقياس حقيقي عند توفر مدة
    الفيديو، وإلا تقدير موسوم estimated)."""
    scenes = list(getattr(storyboard, "scenes", []) or [])
    if not scenes:
        raise ValueError("لا مشاهد في الـ Storyboard — لا فصول بلا فيديو حقيقي (Rule 27)")
    hints = [max(0.3, float(getattr(s, "duration_hint_sec", 4.0) or 4.0)) for s in scenes]
    total_hint = sum(hints)
    estimated = not (video_duration_sec and float(video_duration_sec) > 0.5)
    scale = (float(video_duration_sec) / total_hint) if not estimated else 1.0
    chapters: List[Dict[str, Any]] = []
    cursor = 0.0
    for i, (sc, h) in enumerate(zip(scenes, hints), start=1):
        dur = max(0.3, h * scale)
        kind = str(getattr(sc, "kind", "") or "")
        lbl_ar, lbl_en = CHAPTER_LABEL.get(kind, (kind or "مقطع", kind or "Clip"))
        start = round(cursor, 2)
        end = round(cursor + dur, 2)
        chapters.append({
            "id": f"ch_{i:02d}", "index": i, "kind": kind,
            "title_ar": f"{lbl_ar}: {(getattr(sc, 'screen_text', '') or lbl_ar)[:60]}".strip(": "),
            "title_en": f"{lbl_en}: {getattr(sc, 'screen_text', '') or lbl_en}".strip(": "),
            "start_sec": start, "end_sec": end,
            "start_mmss": mmss(start), "end_mmss": mmss(end),
            "summary_ar": (getattr(sc, "tts_text", "") or "")[:140],
            "key_terms": _key_terms(sc),
            "thumbnail_time_sec": round(start + min(2.0, dur / 2), 2),
        })
        cursor += dur
    total = round(cursor, 2)
    return {"chapters": chapters, "total_duration_sec": total, "estimated": estimated}


def slug_of(storyboard: Any) -> str:
    """slug النظيف من lesson_id (آخر مقطع) — يُرفض الصيغ غير الآمنة صراحةً."""
    lid = str(getattr(storyboard, "lesson_id", "") or "")
    slug = lid.rstrip("/").split("/")[-1].lower().replace(".", "-")
    if not SLUG_RE.fullmatch(slug):
        raise ValueError(f"lesson_id «{lid or '—'}» لا ينتج slug آمناً — التصدير مرفوض")
    return slug


def export_chapters(storyboard: Any, out_dir: Path, video_file: str = "",
                    video_duration_sec: Optional[float] = None) -> Dict[str, str]:
    """كتابة الملفات الثلاثة بجوار الـ MP4 — يعيد مساراتها الثلاثة."""
    slug = slug_of(storyboard)
    plan = plan_chapters(storyboard, video_duration_sec)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "lesson_id": str(getattr(storyboard, "lesson_id", "") or ""),
        "title_ar": str(getattr(storyboard, "title", "") or ""),
        "title_en": str(getattr(storyboard, "title_en", "") or ""),
        "lang": str(getattr(storyboard, "lang", "") or "ar"),
        "voice": str(getattr(storyboard, "voice", "") or ""),
        "video_file": video_file or f"{slug}.mp4",
        "total_duration_sec": plan["total_duration_sec"],
        "estimated": plan["estimated"],
        "chapters": plan["chapters"],
    }
    f_json = out_dir / f"{slug}.chapters.json"
    f_vtt = out_dir / f"{slug}.chapters.vtt"
    f_yt = out_dir / f"{slug}.youtube_timestamps.txt"
    f_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    # WebVTT قياسي — cue لكل فصل بعنوانه ثنائي اللغة
    lines = ["WEBVTT", ""]
    for ch in plan["chapters"]:
        lines += [ch["id"],
                  f"{vtt_ts(ch['start_sec'])} --> {vtt_ts(ch['end_sec'])}",
                  f"{ch['title_ar']} — {ch['title_en']}", ""]
    f_vtt.write_text("\n".join(lines), encoding="utf-8")
    # يوتيوب — طوابع MM:SS جاهزة للنسخ في الوصف
    yt = [f"{ch['start_mmss']} {ch['title_ar']}" for ch in plan["chapters"]]
    f_yt.write_text("\n".join(yt) + "\n", encoding="utf-8")
    return {"slug": slug, "json": str(f_json), "vtt": str(f_vtt),
            "youtube": str(f_yt), "total_duration_sec": plan["total_duration_sec"],
            "estimated": plan["estimated"], "chapters_count": len(plan["chapters"])}


def load_chapters(slug: str, export_dir: Path) -> Dict[str, Any]:
    """قراءة فصول slug من مجلد التصدير — للراوتر (GET /api/lessons/chapters)."""
    slug = str(slug or "").strip().lower()
    if not SLUG_RE.fullmatch(slug):
        raise ValueError(f"slug غير آمن «{slug}» — مرفوض (حماية المسارات)")
    f_json = Path(export_dir) / f"{slug}.chapters.json"
    if not f_json.is_file():
        return {"slug": slug, "found": False, "chapters": []}
    data = json.loads(f_json.read_text(encoding="utf-8"))
    files = {}
    for key, suffix in (("json", ".chapters.json"), ("vtt", ".chapters.vtt"),
                        ("youtube", ".youtube_timestamps.txt")):
        f = Path(export_dir) / f"{slug}{suffix}"
        if f.is_file():
            files[key] = {"file": f.name, "size_bytes": f.stat().st_size,
                          "url": f"/api/editor-exports/{f.name}"}
    return {"slug": slug, "found": True, "files": files,
            "video_file": data.get("video_file"),
            "total_duration_sec": data.get("total_duration_sec"),
            "estimated": data.get("estimated"), "chapters": data.get("chapters") or []}
