"""core/render/styles/_shared.py — الأساس المشترك لحزمة الستايلات المصرية (Wave 7.5).
================================================================================
المسؤوليات الوحيدة (Rule 28 — بلا نسخ ثانية في أي ستايل):

  1) ASPECT_SIZES + resolve_style_dna — نقلت من hyperframes_runner إلى هنا كمصدر
     وحيد، ويعيد hyperframes_runner تصديرها للتوافق الخلفي فقط.
  2) prepare_ctx(spec) — تحضير سياق موحّد (dna/timing/captions/beats/audio/brand
     /source_label_ar/browser_url) يستهلكه الستايلات الأربعة حرفياً — عقد واحد.
  3) wrap_html — هيكل المستند الوحيد (data-composition-id="main" + data-width/
     height/duration/fps) المتوافق مع hyperframes lint / hyperframes render.
  4) TIMELINE_CONTRACT_JS — عقد window.__timelines.main الحتمي (pause/duration/
     time/seek + renderAt(0)) نسخة واحدة تُحقن في كل ستايل.

أوفلاين 100% — خطوط محلية CairoLocal وبلا أي CDN أو روابط خارجية (دستور المادة 8)
وألوان الهوية حصراً emerald/teal/amber/rose — ممنوع indigo/blue/violet/purple.
"""
from __future__ import annotations

import json
from typing import Any, Dict, List

ASPECT_SIZES = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
    "1:1": (1080, 1080),
}


def resolve_style_dna(style_dna: Any, aspect: str) -> Dict[str, Any]:
    """Style DNA آمن: القيم المقاسة أو الافتراضات المحايدة — بلا أرقام وهمية."""
    dna = dict(style_dna or {})
    width, height = ASPECT_SIZES.get(aspect, ASPECT_SIZES["9:16"])
    pacing = str(dna.get("pacing") or "medium")
    avg_cut = float(dna.get("avg_cut_sec") or (1.2 if pacing == "fast" else 2.4))
    return {
        "width": width, "height": height, "aspect": aspect,
        "pacing": pacing if pacing in ("fast", "medium", "calm") else "medium",
        "avg_cut_sec": max(0.8, min(avg_cut, 6.0)),
        "palette": str(dna.get("palette") or "dark-emerald-teal-amber"),
        "motion_style": str(dna.get("motion_style") or "smooth-parallax"),
        "source": str(dna.get("source") or "defaults"),
    }


def normalize_captions_words(captions: Any) -> List[Dict[str, Any]]:
    """توحيد الكلمات (startMs/endMs أو start/end) إلى ثوانٍ مرتّبة — النسخة الوحيدة."""
    norm: List[Dict[str, Any]] = []
    for w in captions:
        st = float(w.get("start") if w.get("start") is not None else float(w.get("startMs") or 0) / 1000.0)
        en = float(w.get("end") if w.get("end") is not None else float(w.get("endMs") or 0) / 1000.0)
        txt = str(w.get("text") or w.get("word") or "").strip()
        if txt:
            norm.append({"text": txt, "start": round(st, 3), "end": round(max(en, st + 0.1), 3)})
    return norm


def make_audio_tag(audio_rel: str, total_sec: float) -> str:
    """وسم الصوت المحلي الوحيد (voice_mastered.mp3 داخل assets/) — أو فارغ بصدق."""
    if not audio_rel:
        return ""
    return (f'<audio id="vo" src="{audio_rel}" data-start="0" '
            f'data-duration="{float(total_sec):.2f}" preload="auto"></audio>')


def wrap_html(title: str, w: int, h: int, total_sec: float,
              css: str, body_inner: str, script: str) -> str:
    """هيكل المستند الوحيد لكل الستايلات — عقد hyperframes render سليم بلا نسخ."""
    return f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>{title}</title>
<style>{css}
</style>
</head>
<body>
<div id="main" class="stage" data-composition-id="main" data-width="{w}" data-height="{h}" data-duration="{float(total_sec):.2f}" data-fps="30">
{body_inner}
</div>
<script>{script}
</script>
</body>
</html>'''


# عقد window.__timelines.main الحتمي — يُحقن حرفياً في كل ستايل بعد تعريف
# TOTAL و renderAt(t) الخاصين به (متوافق مع hyperframes lint / render حرفياً).
TIMELINE_CONTRACT_JS = '''
  var __curTime = 0;
  window.__timelines = window.__timelines || {};
  window.__timelines.main = {
    pause: function () { return this; },
    duration: function () { return TOTAL; },
    time: function (v) { if (arguments.length) { __curTime = Number(v) || 0; renderAt(__curTime); return this; } return __curTime; },
    seek: function (t) { __curTime = Number(t) || 0; renderAt(__curTime); return this; },
  };
  renderAt(0);'''


def prepare_ctx(spec: Dict[str, Any]) -> Dict[str, Any]:
    """السياق الموحّد لكل الستايلات — توقيت المشاهد وكلمات الكاريوكي والصوت مرة
    واحدة بالضبط، ثم يبني كل ستايل CSS/HTML/JS خاصته فوقه بلا تكرار."""
    dna = resolve_style_dna(spec.get("style_dna"), str(spec.get("aspect") or "9:16"))
    scenes: List[Dict[str, Any]] = list(spec.get("scenes") or [])
    beats: List[float] = [round(float(b), 3) for b in (spec.get("beats_sec") or [])]
    total_sec = spec.get("duration_sec")
    if not total_sec:
        total_sec = round(sum(float(s.get("duration_sec") or dna["avg_cut_sec"]) for s in scenes), 2) or 8.0
    delay = 0.0
    timing: List[Dict[str, Any]] = []
    for scene in scenes:
        d = float(scene.get("duration_sec") or dna["avg_cut_sec"])
        timing.append({"start": round(delay, 2), "dur": round(d, 2)})
        delay += d
    captions_json = json.dumps(
        normalize_captions_words(list(spec.get("captions_words") or [])), ensure_ascii=False)
    return {
        "spec": spec, "dna": dna, "scenes": scenes, "beats": beats, "timing": timing,
        "total_sec": float(total_sec), "captions_json": captions_json,
        "audio_html": make_audio_tag(str(spec.get("audio_rel") or ""), float(total_sec)),
        "brand": str(spec.get("brand_name_ar") or "ContentStudio"),
        "cta": str(spec.get("cta_ar") or ""),
        "title": str(spec.get("title_ar") or "إعلان"),
        "style": str(spec.get("visual_style") or "agency_kinetic"),
        # مصدر صادق يمرره الموجّه لكل براند — والغائب يُعرض باسم البراند فقط (Rule 27)
        "source_label_ar": str(spec.get("source_label_ar") or ""),
        "browser_url": str(spec.get("browser_url") or ""),
        "width": int(dna["width"]), "height": int(dna["height"]),
    }
