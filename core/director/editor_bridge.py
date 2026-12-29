"""editor_bridge.py — جسر الجولة → المحرر اليدوي (Wave 9A — جزء من المخرج 4).
================================================================================
يحوّل (ShotList.json + events.json + مقاطع اللقطات المقصوصة) إلى مستند مشروع
جاهز يُفتَح مباشرة في «المحرر اليدوي» بتوقيتات حقيقية من التسجيل ونص النطق
لكل مشهد — بلا أي بيانات مختلقة (Rule 27): ما لا يوجد (مقاطع/فيديو) يُذكر
بصراحة في warnings ولا يُخترع.

شكل المشهد مطابق حرفياً لعقد `AdScene` في المحرر (GenericAdReel + normalize)
حتى يفتح فوراً عبر `normalizeAdProjectDoc` في studio-ui دون أي تحويل إضافي.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional


def _shot_windows(events: List[Dict[str, Any]]) -> Dict[str, Dict[str, float]]:
    """نوافذ زمنية حقيقية لكل لقطة من أحداث التسجيل (بالملي ثانية) — البداية من
    `shot_t_start_ms` والنهاية من حدث `shot_end` كما سجّله المسجّل فعلياً."""
    windows: Dict[str, Dict[str, float]] = {}
    for ev in events or []:
        sid = str(ev.get("shot_id") or "")
        if not sid:
            continue
        is_end = str(ev.get("action")) == "shot_end"
        t = int(ev.get("t_ms") or 0)
        w = windows.setdefault(sid, {"start_ms": t, "end_ms": t})
        if is_end:
            w["end_ms"] = max(w["end_ms"], t)  # نهاية اللقطة الحقيقية من المسجّل
        else:
            start = int(ev.get("shot_t_start_ms") or t)
            w["start_ms"] = min(w["start_ms"], start)
            w["end_ms"] = max(w["end_ms"], t)
    return windows


def build_editor_doc(shotlist: Dict[str, Any], events: List[Dict[str, Any]],
                     clip_urls: Optional[Dict[str, str]] = None,
                     video_url: str = "") -> Dict[str, Any]:
    """يبني مستند المحرر من التوقيتات الحقيقية — الواجهة الوحيدة للجسر.
    clip_urls: {shot_id: رابط عام /api/outputs/...} يُحسبه الـ router من مجلد التسجيل."""
    clips = clip_urls or {}
    warnings: List[str] = []
    windows = _shot_windows(events)
    scenes: List[Dict[str, Any]] = []
    zoom_points: List[Dict[str, Any]] = []

    for shot in shotlist.get("shots") or []:
        sid = str(shot.get("id") or "")
        w = windows.get(sid)
        if w:
            dur_sec = max(1.5, (w["end_ms"] - w["start_ms"]) / 1000.0)
        else:
            dur_sec = float(shot.get("duration_sec") or 4.0)
            warnings.append(f"اللقطة «{sid}» بلا أحداث مسجّلة — استُخدمت مدة التخطيط بصدق")
        frames = max(30, round(dur_sec * 30))
        screen_text = str(shot.get("screen_text") or shotlist.get("title_ar") or "").strip()
        elements: List[Dict[str, Any]] = [{
            "type": "text", "text": screen_text or "لقطة من الجولة",
            "x": 90, "y": 330, "width": 900, "fontSize": 58, "fontWeight": 900,
            "color": "#f8fafc", "align": "center", "entrance": "fade",
        }]
        clip = clips.get(sid)
        if clip and Path(clip).suffix in (".mp4", ".webm"):
            elements.append({
                "type": "image", "src": clip,
                "x": 140, "y": 520, "width": 800, "height": 450,
                "fit": "contain", "radius": 18, "entrance": "pop",
                "mediaKind": "video",
            })
        else:
            warnings.append(f"اللقطة «{sid}» بلا مقطع فيديو مقصوص — مشهد نصي صادق")
        for a in shot.get("actions") or []:
            if a.get("action") in ("click", "hover") and a.get("selector"):
                zoom_points.append({"shot_id": sid, "selector": str(a.get("selector")),
                                    "label_ar": str(shot.get("screen_text") or "")})
        scenes.append({
            "id": sid or f"shot_{len(scenes) + 1}",
            "background": "#060d18",
            "backgroundGradient": "#0b1220",
            "durationInFrames": frames,
            "elements": elements,
            "narration": str(shot.get("tts_text") or "").strip(),
            "text": screen_text,
            "transition": "fade",
        })

    if not scenes:
        raise ValueError("لا مشاهد صالحة لبناء مستند المحرر — ShotList فارغ أو تالف (Rule 27)")
    voiceover = "\n".join(str(s.get("tts_text") or "").strip()
                          for s in shotlist.get("shots") or []).strip()
    doc = {
        "name": f"جولة {shotlist.get('screen_id') or 'شاشة'} — {shotlist.get('title_ar') or ''}".strip(" —"),
        "voice": "habibi-eg",
        "voiceoverText": voiceover,
        "music": None,
        "scenes": scenes,
        "aspect": str(shotlist.get("aspect") or "16:9"),
        "projectId": str(shotlist.get("shotlist_id") or ""),
    }
    if video_url:
        doc["walkthrough_video_url"] = video_url  # للمعاينة خارج عقد AdScene الصارم
    return {"editor_doc": doc, "zoom_points": zoom_points, "warnings_ar": warnings}


def load_bridge_inputs(record_dir: Path) -> Dict[str, Any]:
    """يحمّل shotlist.json + events.json من مجلد تسجيل حقيقي — فشل صريح عند الغياب."""
    rdir = Path(record_dir)
    shotlist_p, events_p = rdir / "shotlist.json", rdir / "events.json"
    for p in (shotlist_p, events_p):
        if not p.is_file():
            raise FileNotFoundError(
                f"ملف «{p.name}» غير موجود في «{rdir}» — سجّل الجولة أولاً (لا بيانات مختلقة)")
    try:
        shotlist = json.loads(shotlist_p.read_text(encoding="utf-8"))
        events = json.loads(events_p.read_text(encoding="utf-8")).get("events") or []
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"ملفات التسجيل تالفة: {exc}") from exc
    return {"shotlist": shotlist, "events": events, "dir": rdir}
