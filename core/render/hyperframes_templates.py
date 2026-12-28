"""core/render/hyperframes_templates.py — قوالب إعلانية بمستوى الوكالات (Wave 5).
================================================================================
الطبقة البصرية الوحيدة لتركيب HyperFrames HTML/GSAP-style — يستهلكها
`hyperframes_runner.build_hyperframes_html` حصراً (Rule 28 — بلا نسخة ثانية):

  1) Kinetic Typography: ظهور الكلمات متدرجاً + شريط تقدم علوي متوهج +
     شبكة خلفية ديناميكية بألوان الهوية (emerald/teal/amber/rose حصراً).
  2) إطار Screen-Studio للقطات الحية: نافذة macOS أنيقة بظل عميق ومنظور
     خفيف وزوم تدريجي سينمائي (Ken Burns / Focus Zoom).
  3) كاريوكي هرموزي عالي التباين: الكلمة النشطة تتوهج وتكبر بسلاسة متزامنة
     بدقة مع captions_words.json.
  4) Beat Sync: عند توفر ضربات حقيقية من `hyperframes beats` تنبض الخلفية
     وتُحاذى نبضات الـ accent مع أقرب ضربة موسيقية.

أوفلاين 100%: بلا أي CDN أو روابط خارجية — كل الحركة JS داخلي حتمي عبر
`window.__timelines.main` (pause/duration/time/seek) المتوافق مع hyperframes render.

Wave 7.5 — هذا القالب هو ستايل «agency_kinetic» الأول من حزمة الستايلات المصرية
الأربعة الرسمية (core/render/styles/__init__.py — VISUAL_STYLES): التوجيه الرسمي
يحدث في hyperframes_runner.build_hyperframes_html عبر resolve_style()، والتوقيت
والعقد الحتمي موحّدان في core/render/styles/_shared.py (Rule 28 — بلا نسخ ثانية).
"""
from __future__ import annotations

import json
from typing import Any, Dict, List, Sequence

from core.render.styles._shared import (  # noqa: F401 — إعادة تصدير التوافق
    TIMELINE_CONTRACT_JS, normalize_captions_words, wrap_html)

ACCENTS = ("emerald", "teal", "amber", "rose")  # هوية الاستوديو حصراً


# ── CSS: ألوان الهوية + الشبكة + الإطارات + الكاريوكي + النبض ───────────────

def build_stage_css(dna: Dict[str, Any], has_beats: bool) -> str:
    w, h = dna["width"], dna["height"]
    return f'''
  @font-face {{ font-family: CairoLocal; src: local('Cairo'), local('Cairo-Regular'); }}
  :root {{
    --bg: #0a0f0d; --card: #101a15; --ink: #e7f2ec; --soft: #8fa8a0;
    --emerald: #10b981; --teal: #14b8a6; --amber: #f59e0b; --rose: #f43f5e;
    --cut: {dna['avg_cut_sec']}s; --dur: {dna['total_sec']:.2f}s; --pulse: 0;
  }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w}px; height: {h}px; background: var(--bg); overflow: hidden; }}
  body {{ font-family: CairoLocal, Cairo, 'Noto Naskh Arabic', sans-serif; color: var(--ink); }}
  /* شبكة خلفية ديناميكية بتوهج هوية */
  .stage {{ position: relative; width: {w}px; height: {h}px;
    background:
      radial-gradient(circle at 50% 25%, rgba(16,185,129,.10) 0%, transparent 55%),
      linear-gradient(rgba(20,184,166,.05) 1px, transparent 1px) 0 0 / 100% {max(h // 14, 40)}px,
      linear-gradient(90deg, rgba(16,185,129,.05) 1px, transparent 1px) 0 0 / {max(w // 12, 40)}px 100%,
      var(--bg);
    transition: box-shadow .12s; }}
  .stage.on-beat {{ box-shadow: inset 0 0 {max(w // 6, 80)}px rgba(245,158,11,.22); }}
  /* شريط تقدم علوي متوهج */
  .progress {{ position: absolute; top: 0; right: 0; left: 0; height: 8px;
    background: #17231e; z-index: 30; }}
  .progress i {{ display: block; height: 100%; width: 0%;
    background: linear-gradient(90deg, var(--emerald), var(--teal) 55%, var(--amber));
    box-shadow: 0 0 18px rgba(245,158,11,.55); border-radius: 0 0 4px 4px; }}
  /* مشاهد + تايبوغرافي حركي */
  .scene {{ position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; padding: 9% 10%;
    opacity: 0; will-change: opacity, transform; }}
  .accent-emerald .scene-kind {{ background: var(--emerald); }}
  .accent-teal .scene-kind {{ background: var(--teal); }}
  .accent-amber .scene-kind {{ background: var(--amber); }}
  .accent-rose .scene-kind {{ background: var(--rose); }}
  .scene-kind {{ color: #06120d; font-weight: 900; font-size: 22px; padding: 4px 18px;
    border-radius: 999px; margin-bottom: 22px; letter-spacing: 1px; }}
  .scene-card {{ background: rgba(16,26,21,.86); border: 1px solid #1e2c26;
    border-radius: 30px; padding: 6% 7%; text-align: center;
    box-shadow: 0 26px 80px rgba(0,0,0,.5); }}
  .scene-text {{ line-height: 1.45; font-weight: 900;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 0 .28em; }}
  .scene-text .kw {{ display: inline-block; opacity: 0; transform: translateY(18px) scale(.96);
    will-change: opacity, transform; }}
  .scene-sub {{ margin-top: 18px; font-size: 30px; color: var(--soft); line-height: 1.6; }}
  /* إطار Screen-Studio للقطات الحية — نافذة macOS أنيقة + زوم سينمائي */
  .screen-studio {{ width: 84%; border-radius: 22px; background: #0c1210;
    border: 1px solid #22302a; box-shadow: 0 40px 90px rgba(0,0,0,.62),
      0 0 0 1px rgba(20,184,166,.14); margin-bottom: 26px; overflow: hidden;
    perspective: 1400px; transform: rotateX(2.2deg); }}
  .screen-studio .titlebar {{ height: 44px; display: flex; align-items: center;
    gap: 9px; padding: 0 18px; background: #0f1713; border-bottom: 1px solid #1d2925; }}
  .screen-studio .dot {{ width: 15px; height: 15px; border-radius: 50%; }}
  .screen-studio .dot:nth-child(1) {{ background: var(--rose); }}
  .screen-studio .dot:nth-child(2) {{ background: var(--amber); }}
  .screen-studio .dot:nth-child(3) {{ background: var(--emerald); }}
  .screen-studio .titlebar b {{ color: var(--soft); font-size: 17px; font-weight: 700;
    margin-inline-start: 8px; }}
  .screen-studio .viewport {{ overflow: hidden; }}
  .screen-studio img, .screen-studio video {{ width: 100%; display: block;
    transform-origin: 50% 45%; will-change: transform; }}
  /* كاريوكي هرموزي عالي التباين */
  .karaoke {{ position: absolute; bottom: 7%; right: 4%; left: 4%; text-align: center;
    font-size: 48px; font-weight: 900; direction: rtl; z-index: 20; }}
  .karaoke .w {{ color: var(--soft); display: inline-block; transition: none; }}
  .karaoke .w.hit {{ color: var(--amber); text-shadow: 0 0 26px rgba(245,158,11,.5);
    transform: scale(1.12); transform-origin: 50% 70%; }}
  .brand {{ position: absolute; top: 4.5%; inset-inline-start: 7%; font-size: 26px;
    font-weight: 900; color: var(--teal); z-index: 20; }}
  .cta {{ position: absolute; bottom: 16%; inset-inline: 0; text-align: center;
    font-size: 36px; font-weight: 900; color: var(--emerald); opacity: 0;
    text-shadow: 0 0 30px rgba(16,185,129,.35); }}
  /* Wave 6 — عدّاد الاختبار (quiz_countdown) + تباين الوجع (pain_contrast) */
  .count-badge {{ display: inline-flex; align-items: center; justify-content: center;
    min-width: 132px; height: 132px; border-radius: 50%; border: 5px solid var(--amber);
    background: rgba(245,158,11,.12); font-size: 62px; font-weight: 900; color: var(--amber);
    text-shadow: 0 0 26px rgba(245,158,11,.45); margin-bottom: 24px;
    box-shadow: 0 0 40px rgba(245,158,11,.18); }}
  .pain-pair {{ display: flex; gap: 22px; justify-content: center; margin-bottom: 20px;
    flex-wrap: wrap; }}
  .pain-wrong {{ border: 2px solid var(--rose); color: var(--rose); border-radius: 14px;
    padding: 10px 24px; font-weight: 900; text-decoration: line-through; opacity: .92;
    background: rgba(244,63,94,.08); }}
  .pain-right {{ border: 2px solid var(--emerald); color: var(--emerald); border-radius: 14px;
    padding: 10px 24px; font-weight: 900; background: rgba(16,185,129,.10);
    text-shadow: 0 0 20px rgba(16,185,129,.4); }}'''


# ── HTML: مشاهد kinetic + إطار screen-studio ────────────────────────────────

def _kinetic_words(text: str) -> str:
    words = [w for w in str(text).split() if w]
    return "".join(f'<span class="kw">{w}</span> ' for w in words)


def build_scene_html(scene: Dict[str, Any], index: int, accent: str, delay_sec: float) -> str:
    kind = str(scene.get("kind") or "text")
    text = str(scene.get("text") or "")
    subtext = str(scene.get("subtext") or "")
    image = str(scene.get("image") or "")
    video = str(scene.get("video") or "")
    big = "font-size:78px;" if kind in ("hook", "cta") else "font-size:56px;"
    # Wave 7 — فيديو Walkthrough داخل إطار Screen-Studio (مزامَن مع timeline — بلا صوت)
    if video:
        img_html = (
            f'<div class="screen-studio"><div class="titlebar">'
            f'<span class="dot"></span><span class="dot"></span><span class="dot"></span>'
            f'<b>Live Walkthrough</b></div>'
            f'<div class="viewport"><video id="ss-vid-{index}" src="{video}" '
            f'muted playsinline preload="auto"></video></div></div>'
        )
    elif image:
        img_html = (
            f'<div class="screen-studio"><div class="titlebar">'
            f'<span class="dot"></span><span class="dot"></span><span class="dot"></span>'
            f'<b>Live Capture</b></div>'
            f'<div class="viewport"><img id="ss-img-{index}" src="{image}" alt="" /></div></div>'
        )
    else:
        img_html = ""
    # Wave 6 — أنواع بصرية جديدة بألوان الهوية حصراً (أوفلاين 100%):
    extras = ""
    if kind == "quiz_countdown" and str(scene.get("count_value") or ""):
        extras = f'<div class="count-badge" id="count-badge-{index}">{scene["count_value"]}</div>'
    elif kind == "pain_contrast" and (scene.get("wrong_ar") or scene.get("right_ar")):
        wrong = str(scene.get("wrong_ar") or "الطريقة الغلط")
        right = str(scene.get("right_ar") or "الطريقة الصح")
        extras = (f'<div class="pain-pair" id="pain-pair-{index}">'
                  f'<span class="pain-wrong">{wrong}</span>'
                  f'<span class="pain-right">{right}</span></div>')
    sub_html = f'<p class="scene-sub">{subtext}</p>' if subtext else ""
    return f'''
  <section id="scene-{index}" class="scene scene-{index} accent-{accent}" data-start="{delay_sec:.2f}">
    {img_html}
    {extras}
    <div id="scene-card-{index}" class="scene-card">
      <span class="scene-kind">{kind}</span>
      <h2 id="scene-text-{index}" class="scene-text" style="{big}">{_kinetic_words(text)}</h2>
      {sub_html}
    </div>
  </section>'''


# ── JS: timeline حتمي عبر window.__timelines.main (أوفلاين بالكامل) ─────────

def build_timeline_js(scenes: Sequence[Dict[str, Any]], words_json: str,
                      beats: List[float], total_sec: float) -> str:
    scenes_json = json.dumps(
        [{"start": sc["start"], "dur": sc["dur"]} for sc in scenes], ensure_ascii=False)
    beats_json = json.dumps([round(b, 3) for b in beats])
    return f'''
  var SCENES = {scenes_json};
  var WORDS = {words_json};
  var BEATS = {beats_json};
  var TOTAL = {total_sec:.2f};
  var scenes = document.querySelectorAll('.scene');
  var stage = document.getElementById('main');
  var progressBar = document.querySelector('.progress i');
  var ctaBar = document.getElementById('cta-bar');
  var ssImgs = document.querySelectorAll('.screen-studio img');
  function easeOutCubic(x) {{ x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }}
  function nearestBeat(t) {{
    for (var i = BEATS.length - 1; i >= 0; i--) {{ if (t >= BEATS[i]) return BEATS[i]; }}
    return null;
  }}
  function renderAt(t) {{
    var now = Math.max(0, Math.min(TOTAL, Number(t) || 0));
    SCENES.forEach(function (sc, i) {{
      var el = scenes[i];
      if (!el) return;
      var on = now >= sc.start && (now < sc.start + sc.dur || (i === SCENES.length - 1 && now <= TOTAL));
      if (!on) {{ el.style.opacity = '0'; return; }}
      var p = easeOutCubic((now - sc.start) / Math.min(0.45, Math.max(0.15, sc.dur * 0.25)));
      el.style.opacity = String(p);
      el.style.transform = 'translateY(' + ((1 - p) * 24).toFixed(2) + 'px) scale(' + (0.99 + p * 0.01).toFixed(4) + ')';
      // Kinetic Typography: ظهور الكلمات متدرجاً داخل المشهد
      var spans = el.querySelectorAll('.kw');
      spans.forEach(function (sp, wi) {{
        var wp = easeOutCubic((now - sc.start - wi * 0.06) / 0.28);
        sp.style.opacity = String(wp);
        sp.style.transform = 'translateY(' + ((1 - wp) * 16).toFixed(2) + 'px) scale(' + (0.96 + wp * 0.04).toFixed(4) + ')';
      }});
    }});
    // Zoom سينمائي (Ken Burns / Focus Zoom) على لقطات Screen-Studio
    ssImgs.forEach(function (img) {{
      var z = 1 + 0.08 * easeOutCubic(now / Math.max(TOTAL, 0.1));
      img.style.transform = 'scale(' + z.toFixed(4) + ')';
    }});
    // Wave 7 — مزامنة فيديو Walkthrough مع المشهد (muted + currentTime حتمي)
    SCENES.forEach(function (sc, i) {{
      var el = scenes[i];
      if (!el) return;
      var vd = el.querySelector('video');
      if (!vd) return;
      var on = now >= sc.start && now < sc.start + sc.dur;
      if (!on) {{ try {{ vd.pause(); }} catch (e) {{}} return; }}
      var lt = now - sc.start;
      if (vd.readyState >= 1 && vd.duration && lt > vd.duration - 0.05) lt = Math.max(0, vd.duration - 0.05);
      if (Math.abs(vd.currentTime - lt) > 0.034) {{
        try {{ vd.pause(); vd.currentTime = lt; }} catch (e) {{}}
      }}
    }});
    // كاريوكي هرموزي: نافذة 4 كلمات + توهج وتكبير للكلمة النشطة
    var kar = document.getElementById('karaoke');
    if (kar && WORDS.length) {{
      var activeIdx = WORDS.findIndex(function (w) {{ return now >= w.start && now < w.end; }});
      if (activeIdx < 0) {{
        for (var j = WORDS.length - 1; j >= 0; j--) {{ if (now >= WORDS[j].start) {{ activeIdx = j; break; }} }}
      }}
      if (activeIdx >= 0) {{
        var winStart = Math.floor(activeIdx / 4) * 4;
        kar.innerHTML = WORDS.slice(winStart, winStart + 4).map(function (w) {{
          var hit = now >= w.start && now < w.end;
          return '<span class="w' + (hit ? ' hit' : '') + '">' + w.text + ' </span>';
        }}).join('');
      }} else kar.innerHTML = '';
    }}
    // Beat Sync: نبض الخلفية والـ accent مع أقرب ضربة حقيقية
    var beat = nearestBeat(now);
    if (beat !== null && now - beat < 0.16) stage.classList.add('on-beat');
    else stage.classList.remove('on-beat');
    // شريط التقدم + ظهور CTA في المشهد الأخير
    if (progressBar) progressBar.style.width = (100 * now / TOTAL).toFixed(2) + '%';
    if (ctaBar) {{
      var last = SCENES[SCENES.length - 1] || {{}};
      var cp = easeOutCubic((now - (last.start || 0)) / 0.5);
      ctaBar.style.opacity = String(cp);
    }}
  }}{TIMELINE_CONTRACT_JS}'''


def scene_word_timings(scene_text: str, start: float, dur: float) -> List[Dict[str, float]]:
    """أزمنة ظهور كلمات المشهد (kinetic stagger 60ms) — من نص المشهد نفسه."""
    n = max(len([w for w in str(scene_text).split() if w]), 1)
    step = min(0.06, max(dur / (n + 2), 0.02))
    return [{"start": round(start + i * step, 3)} for i in range(n)]


# ── Wave 7.5 — تجميع ستايل agency_kinetic من السياق الموحّد (ctx) ───────────

def build_kinetic_html(ctx: Dict[str, Any]) -> str:
    """يبني ستايل «agency_kinetic» كاملاً من سياق prepare_ctx الموحّد — نفس
    التركيبة الأصلية (شريط تقدم متوهج + شارة البراند + مشاهد kinetic + CTA +
    كاريوكي هرموزي + صوت) بعقد window.__timelines.main الحتمي."""
    dna = dict(ctx["dna"])
    dna["total_sec"] = ctx["total_sec"]
    scenes: List[Dict[str, Any]] = ctx["scenes"]
    timing: List[Dict[str, Any]] = ctx["timing"]
    sections = "".join(
        build_scene_html(sc, i, ACCENTS[i % len(ACCENTS)], t["start"])
        for i, (sc, t) in enumerate(zip(scenes, timing)))
    body = f'''
  <div class="progress"><i></i></div>
  <span id="brand-badge" class="brand">{ctx["brand"]}</span>
  {sections}
  {f'<div id="cta-bar" class="cta">{ctx["cta"]}</div>' if ctx["cta"] else ''}
  <div class="karaoke" id="karaoke"></div>
  {ctx["audio_html"]}'''
    return wrap_html(ctx["title"], ctx["width"], ctx["height"], ctx["total_sec"],
                     build_stage_css(dna, bool(ctx["beats"])), body,
                     build_timeline_js(timing, ctx["captions_json"], ctx["beats"],
                                       ctx["total_sec"]))
