"""core/render/styles/viral_photo_clean.py — الستايل «ريل بصري نظيف» (Wave 7.5).
================================================================================
فلسفة الستايل: الصورة/اللقطة هي البطل — ملء الشاشة 100% بلا أي علب أو شارات أو
كاريوكي فوقها، مع زوم سينمائي ناعم (Ken Burns 1.0 → 1.08) وعنوان عربي ضخم
(سطران كحد أقصى) في الثلث العلوي فقط: أبيض نقي #ffffff بحدود سوداء سميكة
(-webkit-text-stroke) وظل واضح (text-shadow).

لقطة 16:9 أفقية داخل ريل 9:16 تظهر **كاملة** (object-fit:contain) مع خلفية
مموّهة من نفس الصورة أعلى/أسفلها — بلا أي قص قبيح. ومشهد بلا وسائط يظهر بخلفية
داكنة بتوهج زمردي ناعم والعنوان نفسه — بلا صور مختلقة (Rule 27).

أوفلاين 100%: خط CairoLocal محلي، حركة حتمية عبر window.__timelines.main،
صفر CDN وصفر ألوان خارج الهوية (emerald/teal/amber/rose حصراً).
"""
from __future__ import annotations

import json
from typing import Any, Dict

from core.render.styles._shared import TIMELINE_CONTRACT_JS, wrap_html

TITLE_CSS = '''
  @font-face {{ font-family: CairoLocal; src: local('Cairo'), local('Cairo-Bold'), local('Cairo-Regular'); }}
  :root {{ --emerald: #10b981; --teal: #14b8a6; --amber: #f59e0b; --rose: #f43f5e; }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w}px; height: {h}px; background: #0a0f0d; overflow: hidden; }}
  body {{ font-family: CairoLocal, Cairo, 'Noto Naskh Arabic', sans-serif; }}
  .stage {{ position: relative; width: {w}px; height: {h}px; background: #0a0f0d; }}
  .vp-scene {{ position: absolute; inset: 0; opacity: 0; overflow: hidden;
    will-change: opacity; }}
  .vp-media {{ position: absolute; inset: 0; }}
  .vp-bgfill {{ position: absolute; inset: -8%; background-size: cover;
    background-position: center; filter: blur(30px) brightness(.5) saturate(1.15);
    transform: scale(1.12); will-change: transform; }}
  .vp-img, .vp-vid {{ position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: contain; will-change: transform; }}
  .vp-nomedia {{ position: absolute; inset: 0;
    background: radial-gradient(circle at 50% 38%, rgba(16,185,129,.14) 0%, transparent 60%),
      radial-gradient(circle at 50% 85%, rgba(20,184,166,.08) 0%, transparent 55%), #0a0f0d; }}
  .vp-title {{ position: absolute; top: 8%; inset-inline: 5%; text-align: center;
    direction: rtl; font-weight: 900; color: #ffffff; line-height: 1.28;
    font-size: {title_px}px; -webkit-text-stroke: {stroke_px}px #000000;
    text-shadow: 0 4px 10px rgba(0,0,0,.85), 0 10px 34px rgba(0,0,0,.7), 0 0 2px #000;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
    overflow: hidden; will-change: opacity, transform; }}'''


def _scene_media(scene: Dict[str, Any], i: int) -> str:
    """وسائط المشهد: فيديو ← لقطة مع خلفية مموّهة من نفس الصورة ← خلفية نظيفة بصدق."""
    vid = str(scene.get("video") or "")
    img = str(scene.get("image") or "")
    if vid:
        return (f'<div class="vp-media"><video id="vp-media-{i}" class="vp-vid" '
                f'src="{vid}" muted playsinline preload="auto"></video></div>')
    if img:
        return (f'<div class="vp-media"><div id="vp-fill-{i}" class="vp-bgfill" '
                f"style=\"background-image:url('{img}')\"></div>"
                f'<img id="vp-media-{i}" class="vp-img" src="{img}" alt="" /></div>')
    return '<div class="vp-nomedia"></div>'


def build_body(ctx: Dict[str, Any]) -> str:
    scenes = ctx["scenes"]
    parts = []
    for i, (sc, t) in enumerate(zip(scenes, ctx["timing"])):
        text = str(sc.get("text") or "")
        parts.append(
            f'  <section id="scene-{i}" class="vp-scene" data-start="{t["start"]:.2f}">\n'
            f'    {_scene_media(sc, i)}\n'
            f'    <h2 class="vp-title" id="vp-title-{i}">{text}</h2>\n'
            f'  </section>')
    return "\n".join(parts) + f'\n  {ctx["audio_html"]}'


def build_script(ctx: Dict[str, Any]) -> str:
    timing_json = json.dumps(ctx["timing"], ensure_ascii=False)
    return f'''
  var SCENES = {timing_json};
  var TOTAL = {ctx["total_sec"]:.2f};
  var sceneEls = document.querySelectorAll('.vp-scene');
  function easeOutCubic(x) {{ x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }}
  function renderAt(t) {{
    var now = Math.max(0, Math.min(TOTAL, Number(t) || 0));
    var act = -1;
    SCENES.forEach(function (sc, i) {{
      var el = sceneEls[i];
      if (!el) return;
      var on = now >= sc.start && (now < sc.start + sc.dur || (i === SCENES.length - 1 && now <= TOTAL));
      el.style.opacity = on ? '1' : '0';
      if (on) act = i;
    }});
    if (act < 0) return;
    var sc = SCENES[act];
    var lt = now - sc.start;
    var p = Math.max(0, Math.min(1, lt / Math.max(sc.dur, 0.1)));
    // العنوان الضخم: دخول ناعم من الأسفل في أول 0.45 ثانية من المشهد
    var tl = sceneEls[act].querySelector('.vp-title');
    if (tl) {{
      var e = easeOutCubic(Math.min(1, lt / 0.45));
      tl.style.opacity = String(e);
      tl.style.transform = 'translateY(' + ((1 - e) * 26).toFixed(2) + 'px)';
    }}
    // Ken Burns سينمائي ناعم 1.0 → 1.08 على الوسائط + خلفية مموّهة تتنفس أعمق
    var media = sceneEls[act].querySelector('.vp-img, .vp-vid');
    if (media) media.style.transform = 'scale(' + (1 + 0.08 * p).toFixed(4) + ')';
    var fill = sceneEls[act].querySelector('.vp-bgfill');
    if (fill) fill.style.transform = 'scale(' + (1.12 + 0.06 * p).toFixed(4) + ')';
    // مزامنة فيديو حتمية (muted + currentTime) — نفس عقد Wave 7
    SCENES.forEach(function (s2, i2) {{
      var vd = sceneEls[i2] ? sceneEls[i2].querySelector('video') : null;
      if (!vd) return;
      var on2 = now >= s2.start && now < s2.start + s2.dur;
      if (!on2) {{ try {{ vd.pause(); }} catch (e) {{}} return; }}
      var lt2 = now - s2.start;
      if (vd.readyState >= 1 && vd.duration && lt2 > vd.duration - 0.05) lt2 = Math.max(0, vd.duration - 0.05);
      if (Math.abs(vd.currentTime - lt2) > 0.034) {{
        try {{ vd.pause(); vd.currentTime = lt2; }} catch (e) {{}}
      }}
    }});
  }}{TIMELINE_CONTRACT_JS}'''


def build_html(ctx: Dict[str, Any]) -> str:
    """يبني ريل «الصورة النظيفة» كاملاً — بلا علب/شارات/كاريوكي فوق الصورة إطلاقاً."""
    w, h = ctx["width"], ctx["height"]
    title_px = min(max(w // 12, 56), 112)
    stroke_px = max(2, round(w / 380))
    css = TITLE_CSS.format(w=w, h=h, title_px=title_px, stroke_px=stroke_px)
    return wrap_html(ctx["title"], w, h, ctx["total_sec"], css,
                     build_body(ctx), build_script(ctx))
