"""core/render/styles/browser_spotlight.py — الستايل «متصفح شرح تفاعلي» (Wave 7.5).
================================================================================
شرح «كأنك أمام المتصفح الحقيقي» داخل ريل 9:16:

  1) إيقاع خلفيات يتناوب بين المشاهد تلقائياً: داكن #0a0f0d ↔ ورق كريمي #f4f1ea
     ↔ زمردي غني #064e3b — ولون النص يتحول تلقائياً لأعلى تباين ممكن.
  2) عنوان علوي قصير بكلمة واحدة مضاءة داخل مستطيل Pill (زمردي أو كهرماني).
  3) موك-أب متصفح مركزي: شريط عنوان بعنوان نظيف صادق (browser_url يمرره الموجّه —
     invest.m2y.net أو m2y.net/simulators) + scene.image أو <video muted
     playsinline> مُزامَن حتمياً مع window.__timelines.main + مؤشر سهم ناعم ينبض.
  4) كاريوكي سطر واحد أسفل الشاشة: الكلمة النشطة داخل مستطيل Pill متزامن مع
     captions_words.json + توقيع براند صغير أسفل الشاشة.

أوفلاين 100% — بلا أي CDN أو روابط خارجية وألوان الهوية حصراً (دستور المادة 8).
"""
from __future__ import annotations

import json
from typing import Any, Dict, List

from core.render.styles._shared import TIMELINE_CONTRACT_JS, wrap_html

_BG_CLASSES = ("bs-bg-dark", "bs-bg-paper", "bs-bg-emerald")
_KAR_CLASSES = ("bs-kar-dark", "bs-kar-paper", "bs-kar-emerald")


def _pill_title(text: str, i: int) -> str:
    """عنوان بكلمة واحدة مضاءة في مستطيل Pill — الكلمة الأطول حتماً (بلا اختلاق)."""
    words: List[str] = [w for w in str(text).split() if w]
    if not words:
        return ""
    best = max(range(len(words)), key=lambda k: len(words[k])) if len(words) > 1 else 0
    if len(words[best]) < 3:
        best = 0
    pill_cls = "bs-pill-emerald" if i % 2 == 0 else "bs-pill-amber"
    words[best] = f'<span class="bs-pill {pill_cls}">{words[best]}</span>'
    return " ".join(words)


def _cursor_svg() -> str:
    return ('<svg class="bs-cursor" id="bs-cursor" viewBox="0 0 24 24" aria-hidden="true">'
            '<path d="M5.2 2.6 19.4 11l-6.1 1.3-2.7 5.9L5.2 2.6z" fill="#f59e0b" '
            'stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/></svg>')


def _scene_view(scene: Dict[str, Any], i: int, browser_url: str) -> str:
    vid = str(scene.get("video") or "")
    img = str(scene.get("image") or "")
    # عنوان نظيف صادق يمرره الموجّه لكل براند — والغائب يظهر localhost محايد (Rule 27)
    url = browser_url or "localhost"
    if vid:
        inner = (f'<video id="bs-vid-{i}" src="{vid}" muted playsinline preload="auto"></video>')
    elif img:
        inner = f'<img id="bs-img-{i}" src="{img}" alt="" />'
    else:
        inner = '<div class="bs-empty">لا وسائط مرفقة لهذا المشهد — بلا تزييف</div>'
    return (f'      <div class="bs-browser" id="bs-browser-{i}">\n'
            f'        <div class="bs-bar">'
            f'<svg viewBox="0 0 24 24" fill="none" stroke="#14b8a6" stroke-width="2.2" '
            f'stroke-linecap="round" width="18" height="18" aria-hidden="true">'
            f'<rect x="4" y="11" width="16" height="9" rx="2"/>'
            f'<path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
            f'<span class="bs-url">{url}</span></div>\n'
            f'        <div class="bs-view">{inner}{_cursor_svg()}</div>\n'
            f'      </div>')


CSS_TMPL = '''
  @font-face {{ font-family: CairoLocal; src: local('Cairo'), local('Cairo-Bold'), local('Cairo-Regular'); }}
  :root {{ --emerald: #10b981; --teal: #14b8a6; --amber: #f59e0b; --rose: #f43f5e;
    --dark: #0a0f0d; --paper: #f4f1ea; --rich: #064e3b; }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w}px; height: {h}px; background: var(--dark); overflow: hidden; }}
  body {{ font-family: CairoLocal, Cairo, 'Noto Naskh Arabic', sans-serif; }}
  .stage {{ position: relative; width: {w}px; height: {h}px; background: var(--dark); }}
  /* إيقاع الخلفيات المتناوب — لون النص يتبدل تلقائياً لأعلى تباين */
  .bs-scene {{ position: absolute; inset: 0; opacity: 0; display: flex; flex-direction: column;
    align-items: center; padding: 5% 6% 0; will-change: opacity; }}
  .bs-bg-dark {{ background:
    radial-gradient(circle at 50% 20%, rgba(16,185,129,.10) 0%, transparent 55%), var(--dark); }}
  .bs-bg-paper {{ background:
    radial-gradient(circle at 50% 15%, rgba(20,184,166,.10) 0%, transparent 50%), var(--paper); }}
  .bs-bg-emerald {{ background:
    radial-gradient(circle at 50% 18%, rgba(245,158,11,.10) 0%, transparent 52%), var(--rich); }}
  .bs-bg-dark .bs-title {{ color: #e7f2ec; }}
  .bs-bg-paper .bs-title {{ color: #0b1f18; }}
  .bs-bg-emerald .bs-title {{ color: #f0fdf7; }}
  /* العنوان العلوي + كلمة مضاءة في مستطيل Pill */
  .bs-title {{ direction: rtl; text-align: center; font-weight: 900;
    font-size: {title_px}px; line-height: 1.5; max-width: 94%; margin-bottom: 4%;
    will-change: opacity, transform; }}
  .bs-pill {{ display: inline-block; border-radius: 14px; padding: 0 0.35em;
    transform: rotate(-1.2deg); box-shadow: 0 8px 24px rgba(0,0,0,.25); }}
  .bs-bg-paper .bs-pill {{ box-shadow: 0 8px 24px rgba(6,78,59,.18); }}
  .bs-pill-emerald {{ background: var(--emerald); color: #062a20; }}
  .bs-pill-amber {{ background: var(--amber); color: #241a02; }}
  /* موك-أب المتصفح */
  .bs-browser {{ width: 84%; border-radius: 20px; overflow: hidden; background: #ffffff;
    border: 1px solid rgba(20,184,166,.38); box-shadow: 0 30px 70px rgba(0,0,0,.45);
    will-change: transform; }}
  .bs-bar {{ height: {bar_px}px; display: flex; align-items: center; gap: 10px;
    padding: 0 16px; background: #eef2ef; border-bottom: 1px solid #dfe7e2; direction: ltr; }}
  .bs-url {{ font-size: {url_px}px; font-weight: 700; color: #22352c; background: #ffffff;
    border: 1px solid #dfe7e2; border-radius: 999px; padding: 5px 18px; }}
  .bs-view {{ position: relative; aspect-ratio: 16 / 9; min-height: 220px; background: #0c1210; }}
  .bs-view img, .bs-view video {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .bs-empty {{ position: absolute; inset: 0; display: flex; align-items: center;
    justify-content: center; color: #5b6b62; font-size: 24px; direction: rtl; }}
  .bs-cursor {{ position: absolute; bottom: 12%; left: 8%; width: {cur_px}px;
    filter: drop-shadow(0 4px 8px rgba(0,0,0,.5)); will-change: transform; }}
  /* كاريوكي سطر واحد — الكلمة النشطة في مستطيل Pill متزامن مع الكلمات الحقيقية */
  .bs-karaoke {{ position: absolute; bottom: 8.5%; inset-inline: 4%; text-align: center;
    direction: rtl; font-size: {kar_px}px; font-weight: 900; z-index: 20;
    white-space: nowrap; overflow: hidden; }}
  .bs-karaoke .w {{ display: inline-block; padding: 2px 10px; border-radius: 12px; margin: 0 3px; }}
  .bs-kar-dark .w {{ color: #8fa8a0; }}
  .bs-kar-paper .w {{ color: #5b6b62; }}
  .bs-kar-emerald .w {{ color: #9fd9c4; }}
  .bs-karaoke .w.on {{ background: var(--amber); color: #241a02;
    box-shadow: 0 6px 18px rgba(245,158,11,.4); }}
  .bs-sign {{ position: absolute; bottom: 3%; inset-inline: 0; text-align: center;
    font-size: 24px; font-weight: 900; letter-spacing: 1px; color: #567a6d; z-index: 20; }}'''


def build_body(ctx: Dict[str, Any]) -> str:
    parts = []
    for i, (sc, t) in enumerate(zip(ctx["scenes"], ctx["timing"])):
        bg = _BG_CLASSES[i % len(_BG_CLASSES)]
        parts.append(
            f'  <section id="scene-{i}" class="bs-scene {bg}" data-start="{t["start"]:.2f}">\n'
            f'    <h2 class="bs-title" id="bs-title-{i}">{_pill_title(sc.get("text"), i)}</h2>\n'
            f'{_scene_view(sc, i, ctx["browser_url"])}\n'
            f'  </section>')
    body = "\n".join(parts)
    body += (f'\n  <div class="bs-karaoke {_KAR_CLASSES[0]}" id="karaoke"></div>\n'
             f'  <span class="bs-sign">{ctx["brand"]}</span>\n  {ctx["audio_html"]}')
    return body


def build_script(ctx: Dict[str, Any]) -> str:
    timing_json = json.dumps(ctx["timing"], ensure_ascii=False)
    return f'''
  var SCENES = {timing_json};
  var WORDS = {ctx["captions_json"]};
  var TOTAL = {ctx["total_sec"]:.2f};
  var sceneEls = document.querySelectorAll('.bs-scene');
  var kar = document.getElementById('karaoke');
  var KAR_CLASSES = {json.dumps(list(_KAR_CLASSES))};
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
    if (act < 0) {{ if (kar) kar.innerHTML = ''; return; }}
    var sc = SCENES[act];
    var lt = now - sc.start;
    var el = sceneEls[act];
    var e = easeOutCubic(Math.min(1, lt / 0.4));
    var title = el.querySelector('.bs-title');
    if (title) {{
      title.style.opacity = String(e);
      title.style.transform = 'translateY(' + ((1 - e) * 20).toFixed(2) + 'px)';
    }}
    var browser = el.querySelector('.bs-browser');
    if (browser) browser.style.transform = 'scale(' + (0.97 + 0.03 * e).toFixed(4) + ')';
    var cursor = el.querySelector('.bs-cursor');
    if (cursor) {{
      var pulse = 1 + 0.12 * Math.sin((lt / 1.2) * Math.PI * 2);
      cursor.style.transform = 'scale(' + pulse.toFixed(4) + ')';
    }}
    // كاريوكي Pill: نافذة 4 كلمات والكلمة النشطة داخل مستطيل كهرماني
    if (kar) {{
      var activeIdx = WORDS.findIndex(function (w) {{ return now >= w.start && now < w.end; }});
      if (activeIdx < 0) {{
        for (var j = WORDS.length - 1; j >= 0; j--) {{ if (now >= WORDS[j].start) {{ activeIdx = j; break; }} }}
      }}
      if (activeIdx >= 0) {{
        var winStart = Math.floor(activeIdx / 4) * 4;
        kar.innerHTML = WORDS.slice(winStart, winStart + 4).map(function (w) {{
          var hit = now >= w.start && now < w.end;
          return '<span class="w' + (hit ? ' on' : '') + '">' + w.text + '</span>';
        }}).join('');
        kar.className = 'bs-karaoke ' + KAR_CLASSES[act % 3];
      }} else kar.innerHTML = '';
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
    css = CSS_TMPL.format(
        w=w, h=ctx["height"], title_px=min(max(w // 16, 40), 68),
        bar_px=min(max(w // 24, 34), 52), url_px=min(max(w // 46, 16), 26),
        cur_px=min(max(w // 22, 26), 54), kar_px=min(max(w // 24, 30), 48))
    return wrap_html(ctx["title"], w, ctx["height"], ctx["total_sec"], css,
                     build_body(ctx), build_script(ctx))
