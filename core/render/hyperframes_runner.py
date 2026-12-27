"""core/render/hyperframes_runner.py — محرك HyperFrames HTML/GSAP (Wave 4 — 4.4).
================================================================================
موصّل الريندر الثاني بجوار Remotion: يبني تركيبة HTML+CSS+JS ذاتية الاكتفاء
(RTL عربي بخط Cairo، حركة CSS/GSAP-style مضبوطة على Style DNA، كاريوكي من
captions_words.json، صوت mastered مضمّن) داخل مجلد مشروع، ثم يرندرها عبر:

    ./node_modules/.bin/hyperframes render <comp_dir> ...

مع PUPPETEER_EXECUTABLE_PATH/CHROME_PATH = chrome-headless-shell المحلي الموجود
فعلياً (صفر تحميل متصفح — دستور المادة 4). كل فشل: hyperframes lint + رسالة
عربية صادقة (Rule 27) — لا MP4 وهمي أبداً.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
HYPERFRAMES_BIN = ROOT / "node_modules" / ".bin" / "hyperframes"

ASPECT_SIZES = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
    "1:1": (1080, 1080),
}
SCENE_ACCENTS = ("emerald", "teal", "amber", "rose")  # هوية الاستوديو حصراً


def local_chromium_env() -> Dict[str, str]:
    """متغيرات المتصفح المحلي — النسخة الوحيدة في core/media/studio_library.py."""
    from core.media.studio_library import local_chromium_env as _lce  # noqa: PLC0415

    return _lce()


def resolve_style_dna(style_dna: Optional[Dict[str, Any]], aspect: str) -> Dict[str, Any]:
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


def _scene_html(scene: Dict[str, Any], index: int, accent: str, delay_sec: float) -> str:
    """مشهد واحد: بطاقة نص RTL بحركة دخول متدرجة + صورة/لقطة اختيارية."""
    kind = str(scene.get("kind") or "text")
    text = str(scene.get("text") or "")
    subtext = str(scene.get("subtext") or "")
    image = str(scene.get("image") or "")
    big = "font-size:76px;" if kind in ("hook", "cta") else "font-size:54px;"
    img_html = (
        f'<div class="scene-img"><img src="{image}" alt="" /></div>' if image else ""
    )
    sub_html = f'<p class="scene-sub">{subtext}</p>' if subtext else ""
    return f'''
  <section id="scene-{index}" class="scene scene-{index} accent-{accent}" data-start="{delay_sec:.2f}">
    {img_html}
    <div id="scene-card-{index}" class="scene-card">
      <span class="scene-kind">{kind}</span>
      <h2 id="scene-text-{index}" class="scene-text" style="{big}">{text}</h2>
      {sub_html}
    </div>
  </section>'''


def build_hyperframes_html(spec: Dict[str, Any]) -> str:
    """يبني index.html ذاتي الاكتفاء (بلا أي CDN خارجي — أصول متاحة محلياً).

    الحركة: CSS keyframes بتوقيت Style DNA (سرعة القطع/الإيقاع) + كاريوكي
    كلمة بكلمة عبر JS داخلي من captions_words.json الحقيقي + الصوت المُعايَر.
    النص العربي RTL بخط Cairo (يفضل الخط المثبت محلياً إن وجد)."""
    dna = resolve_style_dna(spec.get("style_dna"), str(spec.get("aspect") or "9:16"))
    scenes: List[Dict[str, Any]] = list(spec.get("scenes") or [])
    captions: List[Dict[str, Any]] = list(spec.get("captions_words") or [])
    audio_rel = str(spec.get("audio_rel") or "")
    brand = str(spec.get("brand_name_ar") or "ContentStudio")
    cta = str(spec.get("cta_ar") or "")
    title = str(spec.get("title_ar") or "إعلان")
    total_sec = spec.get("duration_sec")
    if not total_sec:
        total_sec = round(sum(float(s.get("duration_sec") or dna["avg_cut_sec"]) for s in scenes), 2) or 8.0
    delay = 0.0
    sections = []
    for i, scene in enumerate(scenes):
        sections.append(_scene_html(scene, i, SCENE_ACCENTS[i % len(SCENE_ACCENTS)], delay))
        delay += float(scene.get("duration_sec") or dna["avg_cut_sec"])
    scenes_json = json.dumps(
        [{"start": sum(float(s.get("duration_sec") or dna["avg_cut_sec"]) for s in scenes[:i]),
          "dur": float(s.get("duration_sec") or dna["avg_cut_sec"])}
         for i, s in enumerate(scenes)], ensure_ascii=False)
    norm_captions = []
    for w in captions:
        st = float(w.get("start") if w.get("start") is not None else float(w.get("startMs") or 0) / 1000.0)
        en = float(w.get("end") if w.get("end") is not None else float(w.get("endMs") or 0) / 1000.0)
        txt = str(w.get("text") or w.get("word") or "").strip()
        if txt:
            norm_captions.append({"text": txt, "start": round(st, 3), "end": round(max(en, st + 0.1), 3)})
    captions_json = json.dumps(norm_captions, ensure_ascii=False)
    audio_html = f'<audio id="vo" src="{audio_rel}" preload="auto"></audio>' if audio_rel else ""
    w_px, h_px = dna["width"], dna["height"]
    return f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>{title}</title>
<style>
  @font-face {{ font-family: CairoLocal; src: local('Cairo'), local('Cairo-Regular'); }}
  :root {{
    --bg: #0a0f0d; --card: #101a15; --ink: #e7f2ec; --soft: #8fa8a0;
    --emerald: #10b981; --teal: #14b8a6; --amber: #f59e0b; --rose: #f43f5e;
    --cut: {dna['avg_cut_sec']}s; --dur: {float(total_sec):.2f}s;
  }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w_px}px; height: {h_px}px; background: var(--bg); overflow: hidden; }}
  body {{ font-family: CairoLocal, Cairo, 'Noto Naskh Arabic', sans-serif; color: var(--ink); }}
  .stage {{ position: relative; width: {w_px}px; height: {h_px}px; background: radial-gradient(circle at 50% 25%, #11241d 0%, var(--bg) 72%); }}
  .scene {{ position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; padding: 8% 10%;
    opacity: 0; transform: translateY(26px) scale(0.985); }}
  .accent-emerald .scene-kind {{ background: var(--emerald); }}
  .accent-teal .scene-kind {{ background: var(--teal); }}
  .accent-amber .scene-kind {{ background: var(--amber); }}
  .accent-rose .scene-kind {{ background: var(--rose); }}
  .scene-kind {{ color: #06120d; font-weight: 900; font-size: 22px; padding: 4px 16px;
    border-radius: 999px; margin-bottom: 22px; letter-spacing: 1px; }}
  .scene-card {{ background: var(--card); border: 1px solid #1e2c26; border-radius: 28px;
    padding: 6% 7%; text-align: center; box-shadow: 0 24px 70px rgba(0,0,0,.45); }}
  .scene-text {{ line-height: 1.45; font-weight: 900; }}
  .scene-sub {{ margin-top: 18px; font-size: 30px; color: var(--soft); line-height: 1.6; }}
  .scene-img img {{ max-width: 88%; max-height: 42%; border-radius: 18px; margin-bottom: 20px;
    border: 1px solid #1e2c26; }}
  .karaoke {{ position: absolute; bottom: 7%; right: 4%; left: 4%; text-align: center;
    font-size: 46px; font-weight: 900; direction: rtl; }}
  .karaoke .w {{ color: var(--soft); }}
  .karaoke .w.hit {{ color: var(--amber); text-shadow: 0 0 22px rgba(245,158,11,.45); }}
  .brand {{ position: absolute; top: 5%; inset-inline-start: 7%; font-size: 26px;
    font-weight: 900; color: var(--teal); }}
  .cta {{ position: absolute; bottom: 16%; inset-inline: 0; text-align: center;
    font-size: 34px; font-weight: 900; color: var(--emerald); }}
</style>
</head>
<body>
<div id="main" class="stage" data-composition-id="main" data-width="{w_px}" data-height="{h_px}" data-duration="{float(total_sec):.2f}" data-fps="30">
  <span id="brand-badge" class="brand">{brand}</span>
  {"".join(sections)}
  {f'<div id="cta-bar" class="cta">{cta}</div>' if cta else ''}
  <div class="karaoke" id="karaoke"></div>
  {audio_html}
</div>
<script>
  var SCENES = {scenes_json};
  var WORDS = {captions_json};
  var TOTAL = {float(total_sec):.2f};
  var scenes = document.querySelectorAll('.scene');
  function easeOutCubic(x) {{ return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3); }}
  function renderAt(t) {{
    var now = Math.max(0, Math.min(TOTAL, Number(t) || 0));
    SCENES.forEach(function (sc, i) {{
      var el = scenes[i];
      if (!el) return;
      var on = now >= sc.start && (now < sc.start + sc.dur || (i === SCENES.length - 1 && now <= TOTAL));
      if (!on) {{
        el.style.opacity = '0';
        el.style.transform = 'translateY(26px) scale(0.985)';
        return;
      }}
      var p = easeOutCubic((now - sc.start) / Math.min(0.45, Math.max(0.15, sc.dur * 0.25)));
      el.style.opacity = String(p);
      el.style.transform = 'translateY(' + ((1 - p) * 26).toFixed(2) + 'px) scale(' + (0.985 + p * 0.015).toFixed(4) + ')';
    }});
    var kar = document.getElementById('karaoke');
    if (kar && WORDS.length) {{
      var activeIdx = WORDS.findIndex(function (w) {{ return now >= w.start && now < w.end; }});
      if (activeIdx < 0) {{
        for (var j = WORDS.length - 1; j >= 0; j--) {{
          if (now >= WORDS[j].start) {{ activeIdx = j; break; }}
        }}
      }}
      if (activeIdx >= 0) {{
        var winStart = Math.floor(activeIdx / 4) * 4;
        var chunk = WORDS.slice(winStart, winStart + 4);
        kar.innerHTML = chunk.map(function (w) {{
          var hit = now >= w.start && now < w.end;
          return '<span class="w' + (hit ? ' hit' : '') + '">' + w.text + ' </span>';
        }}).join('');
      }} else {{
        kar.innerHTML = '';
      }}
    }}
  }}
  var __curTime = 0;
  window.__timelines = window.__timelines || {{}};
  window.__timelines.main = {{
    pause: function () {{ return this; }},
    duration: function () {{ return TOTAL; }},
    time: function (v) {{ if (arguments.length) {{ __curTime = Number(v) || 0; renderAt(__curTime); return this; }} return __curTime; }},
    seek: function (t) {{ __curTime = Number(t) || 0; renderAt(__curTime); return this; }},
  }};
  renderAt(0);
</script>
</body>
</html>'''


def write_composition(spec: Dict[str, Any], comp_dir: Path) -> Path:
    """يكتب تركيبة hyperframes داخل مجلد المخرجات ويعيد مسار index.html.
    صور المشاهد الموجودة فعلياً تُنسخ إلى assets/ داخل التركيبة (مسار نسبي) —
    والغير موجود يُسقط بأمانة (بلا روابط مختلقة — Rule 27)."""
    comp_dir.mkdir(parents=True, exist_ok=True)
    assets_dir = comp_dir / "assets"
    staged_scenes: List[Dict[str, Any]] = []
    for scene in list(spec.get("scenes") or []):
        scene = dict(scene)
        img = str(scene.get("image") or "")
        if img:
            src = Path(img)
            if not src.is_absolute():
                for base in (ROOT / "remotion-engine" / "public", ROOT / "outputs"):
                    cand = base / img
                    if cand.is_file():
                        src = cand
                        break
            if src.is_file():
                assets_dir.mkdir(parents=True, exist_ok=True)
                dst = assets_dir / src.name
                if not dst.exists():
                    shutil.copy2(src, dst)
                scene["image"] = f"assets/{src.name}"
            else:
                scene["image"] = ""
        staged_scenes.append(scene)
    spec = {**spec, "scenes": staged_scenes}
    html = build_hyperframes_html(spec)
    (comp_dir / "index.html").write_text(html, encoding="utf-8")
    comp_meta = {
        "engine": "hyperframes-html-gsap",
        "aspect": spec.get("aspect"),
        "style_dna_source": resolve_style_dna(spec.get("style_dna"), str(spec.get("aspect") or "9:16"))["source"],
        "scenes_count": len(spec.get("scenes") or []),
        "captions_words": len(spec.get("captions_words") or []),
        "audio_rel": spec.get("audio_rel"),
        "title_ar": spec.get("title_ar"),
        "written_at_iso": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    (comp_dir / "composition.json").write_text(
        json.dumps(comp_meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return comp_dir / "index.html"


def run_hyperframes_lint(comp_dir: Path) -> Optional[str]:
    """hyperframes lint تشخيصياً — نص القيود أو None عند عدم توفر CLI."""
    if not HYPERFRAMES_BIN.is_file():
        return None
    try:
        proc = subprocess.run([str(HYPERFRAMES_BIN), "lint", "index.html"], cwd=str(comp_dir),
                              capture_output=True, text=True, timeout=120,
                              env={**__import__("os").environ, **local_chromium_env()})
        return ((proc.stdout or "") + (proc.stderr or "")).strip()[:1500] or None
    except (subprocess.SubprocessError, OSError):
        return None


def render_hyperframes(spec: Dict[str, Any], pdir: Path, job_log=None) -> Dict[str, Any]:
    """رندر كامل: تركيبة → hyperframes render → MP4 + نسخة إلى media/export.

    - صفر تحميل متصفح: PUPPETEER_EXECUTABLE_PATH/CHROME_PATH المحلي إلزاميًا.
    - فشل: hyperframes lint + رسالة عربية صادقة (لا MP4 وهمي — Rule 27).
    - سقوط التوثيق: إن لم يكن hyperframes مثبتاً، يفشل برسالة تثبيت واضحة."""
    if not HYPERFRAMES_BIN.is_file():
        raise RuntimeError(
            "hyperframes CLI غير مثبت (node_modules/.bin/hyperframes مفقود) — "
            "شغّل bun install أولاً أو استخدم محرك Remotion من الواجهة")
    comp_dir = pdir / "hyperframes"
    index = write_composition(spec, comp_dir)
    if job_log:
        job_log(f"تركيبة HyperFrames جاهزة ({spec.get('aspect')}) — بدء الرندر بمتصفح محلي…", 72)
    out_mp4 = pdir / "render-hyperframes.mp4"
    cmd = [str(HYPERFRAMES_BIN), "render", str(comp_dir),
           "--output", str(out_mp4), "--fps", "30", "--quality", "standard"]
    proc = subprocess.run(cmd, cwd=str(comp_dir), capture_output=True, text=True, timeout=3600,
                          env={**__import__("os").environ, **local_chromium_env()})
    ok = proc.returncode == 0 and out_mp4.exists() and out_mp4.stat().st_size > 50_000
    if not ok:
        lint = run_hyperframes_lint(comp_dir)
        tail = ((proc.stderr or "") + (proc.stdout or ""))[-600:]
        raise RuntimeError(
            f"فشل رندر HyperFrames (exit {proc.returncode}): {tail}"
            + (f" | lint: {lint}" if lint else ""))
    # نسخة النشر النهائية إلى media/export (مكتبة الوسائط الموحّدة)
    export_dir = ROOT / "media" / "export"
    export_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(out_mp4, export_dir / f"{pdir.name}_{out_mp4.name}")
    return {
        "mp4": str(out_mp4.relative_to(pdir)),
        "size_bytes": out_mp4.stat().st_size,
        "composition_dir": str(comp_dir.relative_to(pdir)),
        "engine": "hyperframes-html-gsap",
        "chromium": local_chromium_env().get("PUPPETEER_EXECUTABLE_PATH", "system"),
    }


if __name__ == "__main__":
    demo = {
        "aspect": "9:16", "title_ar": "عرض تجريبي",
        "brand_name_ar": "ContentStudio", "cta_ar": "",
        "scenes": [{"text": "مشهد تجريبي", "kind": "hook", "duration_sec": 2.0}],
        "captions_words": [], "audio_rel": "", "style_dna": {},
    }
    out = ROOT / "outputs" / "_hyperframes_demo" / time.strftime("%Y%m%d%H%M%S")
    print(json.dumps({"index": str(write_composition(demo, out))}, ensure_ascii=False))
