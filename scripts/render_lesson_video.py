#!/usr/bin/env python3
"""render_lesson_video.py — سكريبت أتمتة خط الدروس (Wave 9C — المخرج 6).
================================================================================
إنتاج درس واحد أو دفعة دروس من سطر الأوامر بصفر توكنز:
  python scripts/render_lesson_video.py \
      --source m2y_education --lesson school/physics/ohm-law-circuits \
      --lang both --voice edge-tts --aspect 16:9

الخط الصادق: فهرسة الدرس → Storyboard → تطبيع tts_text (فك قوائم + تنظيف
LaTeX) → صوت لكل مشهد بنبرته (habibi-eg محلي GPU أو edge-tts — بلا تحويل
صامت) → مؤثرات ووقفات + Auto-Ducking بـ ffmpeg النظام → (اختياري) تصوير حركة
المحاكي إن رُبط → رندر GenericAdReel عبر Remotion → نسخة نهائية داخل
media/export/ مع ملفات الفصول الثلاثة (chapters.json / vtt / youtube).

--dry-run: بناء كامل + خطة تقديرية بلا GPU وبلا متصفح (مؤسوم estimated=true).
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from core.audio.prosody_mix import (build_voice_track, ffprobe_duration,  # noqa: E402
                                    mix_with_ducking)
from core.audio.tone_presets import get_preset  # noqa: E402
from core.brands.identity import identity_from_source  # noqa: E402
from core.lessons.chapters_export import export_chapters  # noqa: E402
from core.lessons.catalog import find_lesson, list_catalog  # noqa: E402
from core.lessons.storyboard_builder import (build_storyboard,  # noqa: E402
                                             lesson_storyboard_to_editor_project)
from core.lessons.tts_normalizer import normalize_for_tts  # noqa: E402
from core.harvester import sources as src_reg  # noqa: E402

REMOTION_DIR = ROOT / "remotion-engine"
EXPORT_DIR = ROOT / "media" / "export"
FPS = 30


def eprint(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def _stage_assets(doc: dict, identity, staging: Path, slug: str) -> None:
    """نسخ اللوجو الحقيقي إلى public/studio/<slug>/ وتصحيح src لعناصر الصور —
    يضمن ظهور الهوية داخل الرندر بلا شبكة (الرابط /api/backend يعمل في الواجهة فقط)."""
    logo_path = str(getattr(identity, "logo_path", "") or "")
    if not logo_path or not Path(logo_path).is_file():
        return
    dst_dir = staging / "studio" / slug
    dst_dir.mkdir(parents=True, exist_ok=True)
    dst = dst_dir / f"logo{Path(logo_path).suffix.lower()}"
    shutil.copy2(logo_path, dst)
    rel = f"studio/{slug}/{dst.name}"
    fixed = 0
    for sc in doc.get("scenes") or []:
        for el in sc.get("elements") or []:
            if isinstance(el, dict) and el.get("type") == "image" \
                    and str(el.get("src") or "").startswith("/api/"):
                el["src"] = rel
                fixed += 1
    eprint(f"  — staged اللوجو ({fixed} عنصراً) → {rel}")


def _generate_tts(spec: dict, venv_python: Path) -> list:
    """صوت لكل مشهد بنبرته عبر generate_voiceover.py --scenes-tones (بلا بديل صامت)."""
    if not venv_python.is_file():
        raise SystemExit(f"بيئة الصوت غير موجودة: {venv_python} — استخدم --venv-python "
                         "أو --dry-run (فشل صريح بلا تحويل لمحرك آخر)")
    spec_path = ROOT / "outputs" / "tmp_scenes_tones.json"
    spec_path.parent.mkdir(parents=True, exist_ok=True)
    spec_path.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    proc = subprocess.run(
        [str(venv_python), "generate_voiceover.py", "--scenes-tones", str(spec_path)],
        cwd=str(REMOTION_DIR), capture_output=True, text=True, timeout=7200)
    if proc.returncode != 0:
        tail = ((proc.stderr or "") + (proc.stdout or ""))[-400:]
        raise SystemExit(f"فشل توليد الصوت بنبرات المشاهد (exit {proc.returncode}): {tail}")
    for line in reversed((proc.stdout or "").splitlines()):
        line = line.strip()
        if line.startswith("{"):
            data = json.loads(line)
            if data.get("scenes"):
                return data["scenes"]
    raise SystemExit("فشل صادق: لا JSON نتائج من generate_voiceover.py")


def _render_video(props_path: Path, out_mp4: Path) -> None:
    """رندر GenericAdReel عبر render-reel.mjs — يحتاج remotion-engine/node_modules."""
    if not (REMOTION_DIR / "render-reel.mjs").is_file():
        raise SystemExit("render-reel.mjs غير موجود — مستودع ناقص؟")
    if not (REMOTION_DIR / "node_modules").is_dir():
        raise SystemExit("remotion-engine/node_modules غائب — ثبّت التبعيات أولاً (بصدق)")
    proc = subprocess.Popen(
        ["node", "render-reel.mjs", "--composition", "GenericAdReel",
         "--props", str(props_path), "--out", str(out_mp4)],
        cwd=str(REMOTION_DIR), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, bufsize=1)
    for line in (proc.stdout or []):
        print(f"    [remotion] {line.rstrip()[:200]}", flush=True)
    code = proc.wait(timeout=3900)
    if code != 0 or not out_mp4.is_file() or out_mp4.stat().st_size < 1000:
        raise SystemExit(f"فشل الرندر (exit {code}) — راجع سجل Remotion أعلاه")


def process_lesson(args, source: dict, lesson_id: str) -> dict:
    """الخط الكامل لدرس واحد — يعيد ملخصاً صادقاً."""
    meta = find_lesson(source, lesson_id)
    sb = build_storyboard(source, meta, lang=args.lang, aspect=args.aspect,
                          simulator_route=args.simulator_route, voice=args.voice)
    slug = lesson_id.rstrip("/").split("/")[-1].lower()
    eprint(f"▶ «{sb.title}» — {len(sb.scenes)} مشهد | صوت: {sb.voice} | لغة: {sb.lang}")

    # 1) تطبيع إلزامي لكل نص نطق (فك قوائم + LaTeX → كلام) — الشاشة تفضل رموزها
    changed = 0
    for sc in sb.scenes:
        fixed = normalize_for_tts(sc.tts_text, "en" if sc.lang == "en" else "ar")
        if fixed != sc.tts_text:
            changed += 1
        sc.tts_text = fixed
        if sc.kind == "worked-example":
            for st in sc.steps:
                st["tts_text"] = normalize_for_tts(
                    st["tts_text"], "en" if sc.lang == "en" else "ar")
    eprint(f"  1) تطبيع النطق: {changed}/{len(sb.scenes)} مشهداً نُقّح (list/LaTeX/وحدات)")

    # 2) ملفات الفصول — تقديرية في dry-run وحقيقية بعد الرندر
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    chapters = export_chapters(sb, out_dir, f"{slug}.mp4")
    tag = "تقديرية (estimated)" if chapters["estimated"] else "حقيقية"
    eprint(f"  2) الفصول ({tag}): {chapters['chapters_count']} فصلاً — "
           f"{chapters['total_duration_sec']}s → {Path(chapters['json']).name}")

    # 3) مستند المحرر + staging اللوجو
    identity = identity_from_source(source)
    project = lesson_storyboard_to_editor_project(sb, identity)
    doc = project["editor_doc"]
    work = ROOT / "outputs" / f"lesson_{slug}"
    work.mkdir(parents=True, exist_ok=True)
    (work / "storyboard.json").write_text(
        json.dumps(sb.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
    if args.dry_run:
        eprint("  3) --dry-run: storyboard.json + فصول تقديرية مكتوبة — بلا صوت/متصفح/رندر")
        for sc in sb.scenes[:8]:
            eprint(f"     · [{sc.kind}] {sc.tone_preset} — {sc.tts_text[:60]}")
        return {"slug": slug, "dry_run": True, "scenes": len(sb.scenes),
                "chapters": chapters}

    # 4) صوت لكل مشهد بنبرته — المحرك صراحةً والموسيقى اختيارية
    spec = {"voice": sb.voice, "out_dir": str(work / "scenes_tones"),
            "scenes": [{"id": sc.id, "text": sc.tts_text, "tone": sc.tone_preset}
                       for sc in sb.scenes]}
    eprint(f"  4) توليد الصوت ({sb.voice}) لـ {len(spec['scenes'])} مشهداً…")
    tts_results = _generate_tts(spec, Path(args.venv_python))
    by_id = {str(r["id"]): r for r in tts_results}
    items = []
    for sc in sb.scenes:
        res = by_id.get(sc.id) or {}
        preset = get_preset(sc.tone_preset)
        items.append({"path": res["mp3_path"], "tone": sc.tone_preset,
                      "pause_before_ms": preset.pause_before_ms,
                      "pause_after_ms": preset.pause_after_ms,
                      "sfx_in": preset.sfx_in})
    voice_file = work / "voice_track.mp3"
    track = build_voice_track(items, voice_file)
    if args.music:
        track = mix_with_ducking(voice_file, Path(args.music), work / "voice_ducked.mp3")
        voice_file = Path(track["file"])
    eprint(f"  5) المسار الصوتي: {track['duration_sec']}s — وقفات + مؤثرات "
           f"+ ‑14 LUFS" + (f" + Ducking ‑26dB" if args.music else ""))

    # 6) حركة المحاكي الحي (اختياري) — إطارات + ffmpeg النظام
    if args.simulator_route:
        from core.capture.live_motion_recorder import record_motion  # noqa: PLC0415
        sim = record_motion(source, work / "simulator", route=args.simulator_route)
        sim_mp4 = (work / "simulator" / "simulator_motion.mp4")
        if sim_mp4.is_file():
            shutil.copy2(sim_mp4, out_dir / f"{slug}.simulator.mp4")
            eprint(f"  6) حركة المحاكي: {sim['frames']} إطاراً → {slug}.simulator.mp4")
        else:
            eprint("  6) حركة المحاكي: بلا فيديو (ffmpeg النظام غائب؟) — بصدق")

    # 7) مزامنة مشاهد المستند مع المسار الصوتي الحقيقي + staging اللوجو
    voice_entries = [t for t in track["timeline"] if t["kind"] == "voice"]
    total = track["duration_sec"]
    for i, sc_doc in enumerate(doc["scenes"]):
        if i < len(voice_entries):
            start = voice_entries[i]["start_sec"]
            end = voice_entries[i + 1]["start_sec"] if i + 1 < len(voice_entries) else total
            sc_doc["durationInFrames"] = max(30, int(round((end - start) * FPS)))
    _stage_assets(doc, identity, REMOTION_DIR / "public", slug)
    stage_voice = REMOTION_DIR / "public" / "studio" / slug
    stage_voice.mkdir(parents=True, exist_ok=True)
    shutil.copy2(voice_file, stage_voice / "voiceover.mp3")
    props = {"scenes": doc["scenes"], "subtitles": [],
             "durationInFrames": sum(int(s["durationInFrames"]) for s in doc["scenes"]),
             "voiceoverUrl": f"studio/{slug}/voiceover.mp3",
             "bgMusicVolume": 0.0}
    props_path = work / "render-props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")

    # 8) الرندر + الفصول الحقيقية بجوار الـ MP4
    eprint("  7) رندر Remotion (GenericAdReel)…")
    render_mp4 = work / "render.mp4"
    _render_video(props_path, render_mp4)
    final = out_dir / f"{slug}.mp4"
    shutil.copy2(render_mp4, final)
    real_dur = ffprobe_duration(final)
    chapters = export_chapters(sb, out_dir, final.name, video_duration_sec=real_dur)
    eprint(f"  8) النهائي: {final.name} ({real_dur:.2f}s) + فصول حقيقية "
           f"({chapters['chapters_count']} فصلاً) في {out_dir}")
    return {"slug": slug, "dry_run": False, "video": str(final),
            "duration_sec": round(real_dur, 2), "chapters": chapters}


def main() -> None:
    ap = argparse.ArgumentParser(description="خط إنتاج فيديوهات الدروس (Wave 9C)")
    ap.add_argument("--source", required=True, help="معرّف المصدر من سجل مشاريعي")
    ap.add_argument("--lesson", default="", help="معرّف درس واحد (section/group/slug)")
    ap.add_argument("--batch-filter", default="", help="بادئة دفعة دروس (مثل school/physics)")
    ap.add_argument("--max-lessons", type=int, default=5)
    ap.add_argument("--lang", default="ar", choices=["ar", "en", "both"])
    ap.add_argument("--voice", default="", choices=["", "habibi-eg", "edge-tts"])
    ap.add_argument("--aspect", default="16:9", choices=["16:9", "9:16", "1:1"])
    ap.add_argument("--simulator-route", default="", help="مسار محاكي حي (اختياري)")
    ap.add_argument("--music", default="", help="موسيقى خلفية (Ducking ‑26dB)")
    ap.add_argument("--out-dir", default="media/export")
    ap.add_argument("--sources-file", default="", help="ملف سجل المصادر (افتراضي config)")
    ap.add_argument("--venv-python", default=str(ROOT / ".venv-gpu" / "bin" / "python"))
    ap.add_argument("--dry-run", action="store_true", help="خطة كاملة بلا GPU/متصفح")
    args = ap.parse_args()
    if not args.lesson and not args.batch_filter:
        raise SystemExit("حدّد --lesson أو --batch-filter (لا يوجد ما يُنتَج — Rule 27)")
    src_path = Path(args.sources_file) if args.sources_file else None
    source = src_reg.get_source(args.source, src_path)
    if args.lesson:
        ids = [args.lesson]
    else:                                # دفعة: تسطيح الفهرس ثم فلترة بالبادئة
        cat = list_catalog(source)
        ids = [les["lesson_id"] for sec in cat["sections"] for grp in sec["groups"]
               for les in grp["lessons"]
               if les["lesson_id"].startswith(args.batch_filter)][: max(0, args.max_lessons)]
    if not ids:
        raise SystemExit(f"لا دروس تطابق «{args.batch_filter}» في فهرس المصدر — بصدق")
    eprint(f"المصدر: {args.source} | الدروس: {len(ids)} | lang={args.lang} "
           f"voice={args.voice or 'افتراضي اللغة'} | dry-run={args.dry_run}")
    done = 0
    for lid in ids:
        try:
            process_lesson(args, source, lid)
            done += 1
        except SystemExit as exc:
            eprint(f"✗ فشل صادق في «{lid}»: {exc}")
            if not args.lesson:      # الدفعة تكمل — والفشل موثق لا مُخفّى
                continue
            raise
    eprint(f"اكتمل: {done}/{len(ids)} درساً داخل {Path(args.out_dir).resolve()}")


if __name__ == "__main__":
    main()
