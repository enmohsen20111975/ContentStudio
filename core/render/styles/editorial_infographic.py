"""core/render/styles/editorial_infographic.py — الستايل «إنفوجرافيك تحليلي» (Wave 7.5).
================================================================================
خلفية داكنة بخطوط قطرية فخمة (repeating-linear-gradient بظلال زمردي/تيل داكنة —
بلا أي أزرق)، وترويسة علوية: اسم البراند/الموضوع يميناً + تسمية فئة قصيرة يساراً
+ خط تقدم كهرماني رفيع متوهج يمتد عبر الشاشة مع الزمن.

المحتوى المركزي: أيقونة SVG خطية كهرمانية لكل نوع مشهد (hook/pain/proof/quiz/cta)
+ عنوان عربي واضح يُبرز الأرقام والكلمات المفتاحية بالكهرماني + بطاقتا مقارنة
للمشاهد pain_contrast/vs (إطار زمردي للصحيح، وردي للخطأ في الوجع وكهرماني في
المقارنة) + دعم scene.image بإطار أنيق + فيديو مُزامَن عند توفره.

أسفل الشاشة: سطر مصدر صادق (source_label_ar يمرره الموجّه لكل براند — والغائب
يُعرض باسم البراند فقط، بلا مصادر مختلقة — Rule 27).
أوفلاين 100% — أيقونات SVG مضمّنة وخط CairoLocal وبلا أي CDN.
"""
from __future__ import annotations

import json
import re
from typing import Any, Dict

from core.render.styles._shared import TIMELINE_CONTRACT_JS, wrap_html

_KIND_AR = {
    "hook": "الخطاف", "pain": "الوجع", "proof": "الدليل", "quiz": "سؤال",
    "quiz_countdown": "سؤال", "cta": "الخطوة", "text": "فكرة", "vs": "مقارنة",
    "pain_contrast": "مقارنة", "screenshot": "لقطة حية", "live_product_demo": "عرض حي",
}

# أيقونات SVG خطية مضمّنة (نمط feather — MIT) بلا أي ملفات خارجية
_ICON_PATHS = {
    "hook": '<path d="M13 2 5 13h6l-1 9 8-11h-6l1-9z"/>',
    "pain": ('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'
             '<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
    "proof": ('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/>'
              '<line x1="6" y1="20" x2="6" y2="14"/><path d="M2 20h20"/>'),
    "quiz": ('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>'
             '<line x1="12" y1="17" x2="12.01" y2="17"/>'),
    "cta": ('<circle cx="12" cy="12" r="10"/><line x1="16" y1="12" x2="6" y2="12"/>'
            '<polyline points="10 8 6 12 10 16"/>'),
    "text": ('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/>'
             '<line x1="12" y1="8" x2="12.01" y2="8"/>'),
}
_DEFAULT_ICON = _ICON_PATHS["text"]


def _icon(kind: str, px: int, color: str = "#f59e0b") -> str:
    path = _ICON_PATHS.get(str(kind or "").lower(), _DEFAULT_ICON)
    return (f'<svg class="ei-icon" viewBox="0 0 24 24" fill="none" stroke="{color}" '
            f'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
            f'width="{px}" height="{px}" aria-hidden="true">{path}</svg>')


def _highlight_nums(text: str) -> str:
    """إبراز الأرقام (عربية أو غربية) وكلماتها بالكهرماني — حتمي وبلا اختلاق."""
    return re.sub(r"([0-9٠-٩]+(?:[.,٪%][0-9٠-٩]*)?)", r'<b class="ei-num">\1</b>', str(text))


def _pair_html(scene: Dict[str, Any], i: int, kind: str) -> str:
    wrong = str(scene.get("wrong_ar") or "")
    right = str(scene.get("right_ar") or "")
    if kind not in ("pain_contrast", "vs") or not (wrong or right):
        return ""
    bad_cls = "ei-bad-rose" if kind == "pain_contrast" else "ei-bad-amber"
    wrong = wrong or "الطريقة الغلط"
    right = right or "الطريقة الصح"
    return (f'<div class="ei-pair" id="ei-pair-{i}">'
            f'<div class="ei-card {bad_cls}"><svg viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="2.4" stroke-linecap="round" width="34" height="34">'
            f'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
            f'<span>{wrong}</span></div>'
            f'<div class="ei-card ei-card-good"><svg viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="2.4" stroke-linecap="round" width="34" height="34">'
            f'<polyline points="20 6 9 17 4 12"/></svg>'
            f'<span>{right}</span></div></div>')


def _scene_center(scene: Dict[str, Any], i: int, kind: str) -> str:
    icon = _icon(kind if kind in _ICON_PATHS else "text", 96)
    title = f'<h2 class="ei-title" id="ei-title-{i}">{_highlight_nums(scene.get("text"))}</h2>'
    sub = (f'<p class="ei-sub">{scene.get("subtext")}</p>'
           if str(scene.get("subtext") or "").strip() else "")
    pair = _pair_html(scene, i, kind)
    vid = str(scene.get("video") or "")
    img = str(scene.get("image") or "")
    media = ""
    if vid:
        media = (f'<div class="ei-frame"><video id="ei-vid-{i}" class="ei-vid" src="{vid}" '
                 f'muted playsinline preload="auto"></video></div>')
    elif img:
        media = f'<div class="ei-frame"><img id="ei-img-{i}" src="{img}" alt="" /></div>'
    return f"    {icon}\n    {title}\n    {pair}\n    {media}\n    {sub}".rstrip()


CSS_TMPL = '''
  @font-face {{ font-family: CairoLocal; src: local('Cairo'), local('Cairo-Bold'), local('Cairo-Regular'); }}
  :root {{ --emerald: #10b981; --teal: #14b8a6; --amber: #f59e0b; --rose: #f43f5e;
    --ink: #e7f2ec; --soft: #8fa8a0; }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w}px; height: {h}px; background: #0a0f0d; overflow: hidden; }}
  body {{ font-family: CairoLocal, Cairo, 'Noto Naskh Arabic', sans-serif; color: var(--ink); }}
  .stage {{ position: relative; width: {w}px; height: {h}px;
    background:
      radial-gradient(circle at 50% 0%, rgba(245,158,11,.06) 0%, transparent 42%),
      repeating-linear-gradient(135deg, rgba(16,185,129,.055) 0 16px,
        rgba(20,184,166,.03) 16px 22px, transparent 22px 44px),
      #0a0f0d; }}
  /* خط التقدم الكهرماني المتوهج — يمتد عبر الشاشة مع الزمن */
  .ei-progressline {{ position: absolute; top: 0; right: 0; left: 0; height: 5px;
    background: #131f1a; z-index: 40; }}
  .ei-progressline i {{ display: block; height: 100%; width: 0%;
    background: linear-gradient(90deg, var(--amber), rgba(245,158,11,.55));
    box-shadow: 0 0 16px rgba(245,158,11,.6); }}
  .ei-scene {{ position: absolute; inset: 0; opacity: 0; display: flex; flex-direction: column;
    padding: 4.5% 6% 3%; will-change: opacity; }}
  .ei-head {{ display: flex; align-items: center; justify-content: space-between; }}
  .ei-topic {{ font-size: 30px; font-weight: 900; color: var(--teal); }}
  .ei-cat {{ font-size: 22px; font-weight: 900; color: var(--soft); border: 1px solid #1e2c26;
    background: rgba(16,26,21,.7); border-radius: 999px; padding: 4px 18px; }}
  .ei-body {{ flex: 1; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 22px; text-align: center; padding-bottom: 4%; }}
  .ei-icon {{ filter: drop-shadow(0 0 22px rgba(245,158,11,.35)); will-change: transform; }}
  .ei-title {{ direction: rtl; font-weight: 900; color: var(--ink);
    font-size: {title_px}px; line-height: 1.4; max-width: 92%; will-change: opacity, transform; }}
  .ei-title .ei-num {{ color: var(--amber); text-shadow: 0 0 26px rgba(245,158,11,.45); }}
  .ei-sub {{ font-size: 30px; color: var(--soft); line-height: 1.6; max-width: 88%; }}
  .ei-pair {{ display: flex; gap: 20px; justify-content: center; flex-wrap: wrap; }}
  .ei-card {{ display: flex; align-items: center; gap: 12px; border-radius: 16px;
    padding: 14px 28px; font-weight: 900; font-size: {card_px}px; direction: rtl;
    background: rgba(16,26,21,.72); will-change: opacity, transform; }}
  .ei-bad-rose {{ border: 2px solid var(--rose); color: var(--rose);
    box-shadow: 0 0 26px rgba(244,63,94,.15); }}
  .ei-bad-amber {{ border: 2px solid var(--amber); color: var(--amber);
    box-shadow: 0 0 26px rgba(245,158,11,.15); }}
  .ei-card-good {{ border: 2px solid var(--emerald); color: var(--emerald);
    box-shadow: 0 0 26px rgba(16,185,129,.18); }}
  .ei-frame {{ border: 1px solid rgba(20,184,166,.4); border-radius: 18px; overflow: hidden;
    box-shadow: 0 24px 60px rgba(0,0,0,.5); max-width: 86%; background: #0c1210; }}
  .ei-frame img, .ei-frame video {{ display: block; width: 100%; max-height: 46vh;
    object-fit: cover; }}
  .ei-source {{ position: absolute; bottom: 3.2%; inset-inline: 6%; text-align: center;
    font-size: 25px; font-weight: 700; color: var(--soft); opacity: .9; direction: rtl;
    border-top: 1px solid rgba(20,184,166,.22); padding-top: 12px; }}'''


def build_body(ctx: Dict[str, Any]) -> str:
    parts = ['  <div class="ei-progressline"><i id="ei-prog"></i></div>']
    for i, (sc, t) in enumerate(zip(ctx["scenes"], ctx["timing"])):
        kind = str(sc.get("kind") or "text")
        parts.append(
            f'  <section id="scene-{i}" class="ei-scene" data-start="{t["start"]:.2f}">\n'
            f'    <div class="ei-head"><b class="ei-topic">{ctx["brand"]}</b>'
            f'<span class="ei-cat">{_KIND_AR.get(kind, kind or "فكرة")}</span></div>\n'
            f'    <div class="ei-body">\n{_scene_center(sc, i, kind)}\n    </div>\n'
            f'    <div class="ei-source">{ctx["source_label_ar"] or ctx["brand"]}</div>\n'
            f'  </section>')
    return "\n".join(parts) + f'\n  {ctx["audio_html"]}'


def build_script(ctx: Dict[str, Any]) -> str:
    timing_json = json.dumps(ctx["timing"], ensure_ascii=False)
    return f'''
  var SCENES = {timing_json};
  var TOTAL = {ctx["total_sec"]:.2f};
  var sceneEls = document.querySelectorAll('.ei-scene');
  var prog = document.getElementById('ei-prog');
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
    if (prog) prog.style.width = (100 * now / TOTAL).toFixed(2) + '%';
    if (act < 0) return;
    var sc = SCENES[act];
    var lt = now - sc.start;
    var el = sceneEls[act];
    var e = easeOutCubic(Math.min(1, lt / 0.4));
    var icon = el.querySelector('.ei-icon');
    if (icon) icon.style.transform = 'scale(' + (0.82 + 0.18 * e).toFixed(4) + ')';
    var title = el.querySelector('.ei-title');
    if (title) {{
      title.style.opacity = String(e);
      title.style.transform = 'translateY(' + ((1 - e) * 22).toFixed(2) + 'px)';
    }}
    var pair = el.querySelector('.ei-pair');
    if (pair) {{
      var pe = easeOutCubic(Math.max(0, Math.min(1, (lt - 0.45) / 0.4)));
      pair.style.opacity = String(pe);
      pair.style.transform = 'translateY(' + ((1 - pe) * 18).toFixed(2) + 'px)';
    }}
    var img = el.querySelector('.ei-frame img');
    if (img) {{
      var p = Math.max(0, Math.min(1, lt / Math.max(sc.dur, 0.1)));
      img.style.transform = 'scale(' + (1 + 0.05 * p).toFixed(4) + ')';
    }}
    SCENES.forEach(function (s2, i2) {{
      var vd = sceneEls[i2] ? sceneEls[i2].querySelector('video') : null;
      if (!vd) return;
      var on2 = now >= s2.start && now < s2.start + s2.dur;
      if (!on2) {{ try {{ vd.pause(); }} catch (e2) {{}} return; }}
      var lt2 = now - s2.start;
      if (vd.readyState >= 1 && vd.duration && lt2 > vd.duration - 0.05) lt2 = Math.max(0, vd.duration - 0.05);
      if (Math.abs(vd.currentTime - lt2) > 0.034) {{
        try {{ vd.pause(); vd.currentTime = lt2; }} catch (e2) {{}}
      }}
    }});
  }}{TIMELINE_CONTRACT_JS}'''


def build_html(ctx: Dict[str, Any]) -> str:
    w = ctx["width"]
    css = CSS_TMPL.format(w=w, h=ctx["height"],
                          title_px=min(max(w // 15, 44), 78),
                          card_px=min(max(w // 30, 26), 42))
    return wrap_html(ctx["title"], w, ctx["height"], ctx["total_sec"], css,
                     build_body(ctx), build_script(ctx))
