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


def build_hyperframes_html(spec: Dict[str, Any]) -> str:
    """يبني index.html ذاتي الاكتفاء (أوفلاين 100% — بلا أي CDN خارجي).

    Wave 5 — الطبقة البصرية في hyperframes_templates.py حصراً (Rule 28):
      Kinetic Typography + إطار Screen-Studio + كاريوكي هرموزي + Beat Sync
      + شريط تقدم متوهج + شبكة خلفية — كلها بتوقيت Style DNA وضربات الموسيقى
      الحقيقية (beats_sec من hyperframes beats)، عبر window.__timelines.main
      الحتمي المتوافق مع hyperframes render. النص العربي RTL بخط Cairo."""
    from core.render import hyperframes_templates as tpl  # noqa: PLC0415

    dna = resolve_style_dna(spec.get("style_dna"), str(spec.get("aspect") or "9:16"))
    scenes: List[Dict[str, Any]] = list(spec.get("scenes") or [])
    beats: List[float] = [round(float(b), 3) for b in (spec.get("beats_sec") or [])]
    audio_rel = str(spec.get("audio_rel") or "")
    brand = str(spec.get("brand_name_ar") or "ContentStudio")
    cta = str(spec.get("cta_ar") or "")
    title = str(spec.get("title_ar") or "إعلان")
    total_sec = spec.get("duration_sec")
    if not total_sec:
        total_sec = round(sum(float(s.get("duration_sec") or dna["avg_cut_sec"]) for s in scenes), 2) or 8.0

    delay = 0.0
    timing: List[Dict[str, Any]] = []
    sections = []
    for i, scene in enumerate(scenes):
        d = float(scene.get("duration_sec") or dna["avg_cut_sec"])
        sections.append(tpl.build_scene_html(scene, i, SCENE_ACCENTS[i % len(SCENE_ACCENTS)], delay))
        timing.append({"start": round(delay, 2), "dur": round(d, 2)})
        delay += d

    norm_captions = tpl.normalize_captions_words(list(spec.get("captions_words") or []))
    captions_json = json.dumps(norm_captions, ensure_ascii=False)
    audio_html = (
        f'<audio id="vo" src="{audio_rel}" data-start="0" data-duration="{float(total_sec):.2f}" preload="auto"></audio>'
        if audio_rel else ""
    )
    w_px, h_px = dna["width"], dna["height"]
    dna["total_sec"] = float(total_sec)
    return f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>{title}</title>
<style>{tpl.build_stage_css(dna, bool(beats))}
</style>
</head>
<body>
<div id="main" class="stage" data-composition-id="main" data-width="{w_px}" data-height="{h_px}" data-duration="{float(total_sec):.2f}" data-fps="30">
  <div class="progress"><i></i></div>
  <span id="brand-badge" class="brand">{brand}</span>
  {"".join(sections)}
  {f'<div id="cta-bar" class="cta">{cta}</div>' if cta else ''}
  <div class="karaoke" id="karaoke"></div>
  {audio_html}
</div>
<script>{tpl.build_timeline_js(timing, captions_json, beats, float(total_sec))}
</script>
</body>
</html>'''


def _stage_media_asset(scene: Dict[str, Any], key: str, assets_dir: Path) -> None:
    """نسخ أصل مشهد (image أو video) إلى assets/ داخل التركيبة بمسار نسبي —
    والغير موجود يُسقط بأمانة (بلا روابط مختلقة — Rule 27)."""
    raw = str(scene.get(key) or "")
    if not raw:
        return
    src = Path(raw)
    if not src.is_absolute():
        for base in (ROOT / "remotion-engine" / "public", ROOT / "outputs"):
            cand = base / raw
            if cand.is_file():
                src = cand
                break
    if src.is_file():
        assets_dir.mkdir(parents=True, exist_ok=True)
        dst = assets_dir / src.name
        if not dst.exists():
            shutil.copy2(src, dst)
        scene[key] = f"assets/{src.name}"
    else:
        scene[key] = ""


def write_composition(spec: Dict[str, Any], comp_dir: Path) -> Path:
    """يكتب تركيبة hyperframes داخل مجلد المخرجات ويعيد مسار index.html.
    صور المشاهد الموجودة فعلياً تُنسخ إلى assets/ داخل التركيبة (مسار نسبي) —
    والغير موجود يُسقط بأمانة (بلا روابط مختلقة — Rule 27)."""
    comp_dir.mkdir(parents=True, exist_ok=True)
    assets_dir = comp_dir / "assets"
    staged_scenes: List[Dict[str, Any]] = []
    for scene in list(spec.get("scenes") or []):
        scene = dict(scene)
        for key in ("image", "video"):  # Wave 7 — فيديو Walkthrough يُنسخ مثل الصورة
            _stage_media_asset(scene, key, assets_dir)
        staged_scenes.append(scene)
    staged_audio = str(spec.get("audio_rel") or "")
    if staged_audio:
        a_src = Path(staged_audio)
        if not a_src.is_absolute():
            for base in (comp_dir, comp_dir.parent, ROOT / "outputs", ROOT):
                cand = (base / staged_audio).resolve()
                if cand.is_file():
                    a_src = cand
                    break
        if a_src.is_file():
            assets_dir.mkdir(parents=True, exist_ok=True)
            a_dst = assets_dir / a_src.name
            if not a_dst.exists():
                shutil.copy2(a_src, a_dst)
            staged_audio = f"assets/{a_src.name}"
    spec = {**spec, "scenes": staged_scenes, "audio_rel": staged_audio}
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


def render_hyperframes(spec: Dict[str, Any], pdir: Path, job_log=None,
                       job=None) -> Dict[str, Any]:
    """رندر كامل: تركيبة → lint → hyperframes render → MP4 + نسخة إلى media/export.

    - صفر تحميل متصفح: PUPPETEER_EXECUTABLE_PATH/CHROME_PATH المحلي إلزاميًا.
    - Wave 5: hyperframes lint قبل الرندر + عملية render كـ Popen مراقَب تُبث
      أسطرها (تقدم الفريمات) للكونسول الحي عبر job.emit(kind="stdout") مع
      إلغاء فوري (job.cancel_event) + إنهاء العملية.
    - فشل: lint + رسالة عربية صادقة (لا MP4 وهمي — Rule 27)."""
    if not HYPERFRAMES_BIN.is_file():
        raise RuntimeError(
            "hyperframes CLI غير مثبت (node_modules/.bin/hyperframes مفقود) — "
            "شغّل bun install أولاً أو استخدم محرك Remotion من الواجهة")
    comp_dir = pdir / "hyperframes"
    index = write_composition(spec, comp_dir)
    if job_log:
        job_log(f"تركيبة HyperFrames جاهزة ({spec.get('aspect')}) — lint ثم الرندر بمتصفح محلي…", 72)
    lint = run_hyperframes_lint(comp_dir)
    if lint and job:
        job.emit("rendering", f"hyperframes lint: {lint[:300]}", None, {"log": True}, kind="stdout")
    out_mp4 = pdir / "render-hyperframes.mp4"
    cmd = [str(HYPERFRAMES_BIN), "render", str(comp_dir),
           "--output", str(out_mp4), "--fps", "30", "--quality", "standard"]
    proc = subprocess.Popen(cmd, cwd=str(comp_dir), stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1,
                            env={**__import__("os").environ, **local_chromium_env()})
    if job:
        job.register_process(proc)
    render_lines: List[str] = []
    assert proc.stdout is not None
    for line in proc.stdout:
        s = line.rstrip()
        if not s:
            continue
        render_lines.append(s)
        if job:
            job.emit("rendering", s[:280], None, {"log": True}, kind="stdout")
        elif job_log:
            job_log(s[:280], 75)
        if job and job.cancel_event.is_set():
            proc.terminate()
            break
    code = proc.wait(timeout=3900)
    if job:
        job.unregister_process(proc)
    if job and job.cancel_event.is_set():
        raise RuntimeError("أُلغي رندر HyperFrames بإيقاف فوري — نُهيت العملية وسيُفرَّغ الـ VRAM")
    ok = code == 0 and out_mp4.exists() and out_mp4.stat().st_size > 50_000
    if not ok:
        tail = "\n".join(render_lines[-8:])[-600:]
        raise RuntimeError(
            f"فشل رندر HyperFrames (exit {code}): {tail}"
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
