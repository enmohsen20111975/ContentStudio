"""core/render/hyperframes_runner.py — محرك HyperFrames HTML/GSAP (Wave 4 — 4.4).
================================================================================
موصّل الريندر الثاني بجوار Remotion: يبني تركيبة HTML+CSS+JS ذاتية الاكتفاء
(RTL عربي بخط Cairo، حركة CSS/GSAP-style مضبوطة على Style DNA، كاريوكي من
captions_words.json، صوت mastered مضمّن) داخل مجلد مشروع، ثم يرندرها عبر:

    ./node_modules/.bin/hyperframes render <comp_dir> ...

مع PUPPETEER_EXECUTABLE_PATH/CHROME_PATH = chrome-headless-shell المحلي الموجود
فعلياً (صفر تحميل متصفح — دستور المادة 4). كل فشل: hyperframes lint + رسالة
عربية صادقة (Rule 27) — لا MP4 وهمي أبداً.

Wave 7.5 — build_hyperframes_html هي نقطة التوجيه الرسمية لحزمة الستايلات
المصرية الأربعة (core/render/styles — VISUAL_STYLES): الستايل يُختار من
spec["visual_style"] والافتراضي agency_kinetic، وكل الستايلات تستهلك السياق
الموحّد وعقد window.__timelines.main الحتمي من core/render/styles/_shared.py.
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

# Wave 7.5 — مصدر الحقيقة الوحيد للقياسات والـ DNA في core/render/styles/_shared.py
# (يُعاد تصديرهما هنا للتوافق الخلفي فقط — Rule 28 بلا نسخ ثانية)
from core.render.styles._shared import ASPECT_SIZES, resolve_style_dna  # noqa: E402, F401


def local_chromium_env() -> Dict[str, str]:
    """متغيرات المتصفح المحلي — النسخة الوحيدة في core/media/studio_library.py."""
    from core.media.studio_library import local_chromium_env as _lce  # noqa: PLC0415

    return _lce()


def build_hyperframes_html(spec: Dict[str, Any]) -> str:
    """يبني index.html ذاتي الاكتفاء (أوفلاين 100% — بلا أي CDN خارجي).

    Wave 7.5 — التوجيه الرسمي لحزمة الستايلات المصرية الأربعة عبر
    core/render.styles.resolve_style(): الستايل يُختار من spec["visual_style"]
    والافتراضي agency_kinetic. كل الستايلات تستهلك السياق الموحّد prepare_ctx
    وعقد window.__timelines.main الحتمي من _shared.py — متوافقة مع hyperframes
    lint/render، وبتوقيت Style DNA وضربات الموسيقى الحقيقية (beats_sec).
    النص العربي RTL بخط Cairo المحلي."""
    from core.render.styles import resolve_style  # noqa: PLC0415
    from core.render.styles._shared import prepare_ctx  # noqa: PLC0415

    ctx = prepare_ctx(spec)
    style_key, builder = resolve_style(spec.get("visual_style"))
    ctx["style"] = style_key
    return builder(ctx)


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
        "visual_style": str(spec.get("visual_style") or "agency_kinetic"),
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
