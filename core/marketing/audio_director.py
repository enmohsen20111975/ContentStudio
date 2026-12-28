"""core/marketing/audio_director.py — توقيت الصوت أولاً بالميللي ثانية (Wave 6 — 6.2).
================================================================================
بدل تخمين مدد المشاهد قبل الصوت، الترتيب معكوس: الصوت يُولَّد أولاً لكل مشهد،
والمدد الفعلية (بالميللي ثانية عبر ffprobe) هي التي تحدد توقيت المشاهد:

  1) مقطع صوتي لكل مشهد من tts_text عبر Habibi-TTS CUDA (أو edge_tts بالاختيار)
     في out_dir/scene_audio/sc_<i>.wav — عملية مراقَبة مسجّلة في الـ Job
     (بث stdout لحظي + إلغاء فوري).
  2) قياس المدة الفعلية لكل مشهد بالميللي ثانية وتحديث scene["duration_sec"]
     مع وقفة نَفَس طبيعية 0.20s بين المشاهد.
  3) دمج FFmpeg concat ثم core/audio/mastering.py (قص صمت خفيف + -14 LUFS +
     Auto-Ducking مع الموسيقى إن وُجدت) — والسقوط للصوت الخام موثّق بصرة.
  4) captions_words.json + subtitles.srt متطابقان مع توقيت كل مشهد
     (توزيع حتمي لكل مشهد على مدته الفعلية ثم إزاحة مجمّعة — بلا whisper وبلا عشوائية).
  5) مشاهد live_product_demo تُربط بأحدث لقطة حية موجودة فعلاً للبراند —
     وغيابها يُوثَّق بصراحة (لا لقطات وهمية).
"""
from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from core.audio import captions as cap_mod
from core.audio.mastering import ffmpeg_available, master_voice, probe_duration
from core.audio.captions import deterministic_align, srt_lines

ROOT = Path(__file__).resolve().parent.parent.parent
BREATH_SEC = 0.20  # وقفة نَفَس طبيعية بين المشاهد
REF_TEXT_MAX = 400  # حد نص العينة المرجعية (الحقة المنطوقة في المقطع)


def ref_text_for(ref_audio: str) -> str:
    """نص العينة المرجعية من <stem>.txt بجانب ملف الصوت (Wave 7 — 7.2).

    المالك يضع media/voices/<name>.mp3 + <name>.txt فيه الجملة المنطوقة
    فعلاً في العينة — فيتجنب Habibi-TTS استدعاء Whisper (أسرع وأدق).
    بلا ملف نص ← نص فارغ بصراحة (بلا تخمين)."""
    if not ref_audio:
        return ""
    txt = Path(ref_audio).with_suffix(".txt")
    if not txt.is_file():
        return ""
    try:
        return txt.read_text(encoding="utf-8").strip()[:REF_TEXT_MAX]
    except OSError:
        return ""


def _venv_python() -> Path:
    from core.vram_baton import load_config  # noqa: PLC0415
    # ممنوع .resolve() هنا — يفك symlink .venv-gpu/bin/python إلى /usr/bin/python3 ويكسر البيئة!
    return ROOT / load_config()["tts"]["venv_python"]


def _run_tts_scene(text: str, out_wav: Path, voice: str, ref_audio: str,
                   job: Any, warn: List[str]) -> bool:
    """توليد صوت مشهد واحد عبر سكربت generate_voiceover.py المحلي — بلا تخمين."""
    venv = _venv_python()
    if not venv.exists():
        raise RuntimeError(
            f"بيئة الصوت غير موجودة: {venv} — ثبّت .venv-gpu أولاً "
            "(لا تحويل تلقائي لمحرك آخر — صوت المالك المعتمد فقط)")
    out_wav = out_wav.resolve()
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [str(venv), "generate_voiceover.py", "--text", text, "--voice", voice,
           "--out", str(out_wav)]
    if ref_audio:
        cmd += ["--ref-audio", str(Path(ref_audio).resolve())]
        ref_text = ref_text_for(ref_audio)  # Wave 7 — نص العينة بجانب الصوت يوفّر Whisper
        if ref_text:
            cmd += ["--ref-text", ref_text]
    proc = subprocess.Popen(cmd, cwd=str(ROOT / "remotion-engine"), stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    if job:
        job.register_process(proc)
    lines: List[str] = []
    assert proc.stdout is not None
    for line in proc.stdout:
        s = line.rstrip()
        if not s:
            continue
        lines.append(s)
        if job:
            job.emit("tts", s[:240], None, {"log": True}, kind="stdout")
        if job and job.cancel_event.is_set():
            proc.terminate()
            break
    code = proc.wait(timeout=600)
    if job:
        job.unregister_process(proc)
    if job and job.cancel_event.is_set():
        raise RuntimeError("أُلغي توليد الصوت بإيقاف فوري — نُهيت العملية")
    if code != 0 or not out_wav.exists() or out_wav.stat().st_size < 1000:
        warn.append(f"فشل مشهد صوتي (exit {code}): {chr(10).join(lines[-3:])[-300:]}")
        return False
    return True


def resolve_live_demo_image(brand_id: str) -> str:
    """Wave 7 — عبر ensure_live_demo_asset (تصوير حي تلقائي عند الحاجة)،
    ويعيد الصورة فقط — بصراحة فارغ إن لا أصل حي (بلا تزييف)."""
    try:
        from core.marketing.live_demo_resolver import ensure_live_demo_asset  # noqa: PLC0415
        res = ensure_live_demo_asset(brand_id)
    except Exception:  # noqa: BLE001 — أي فشل يعود للاعتياب السلبي الصادق
        return ""
    if res.get("kind") == "image" and res.get("path"):
        return str(res["path"])
    return ""


def _concat_wavs(scene_files: List[Path], dst: Path) -> bool:
    """دمج المقاطع عبر FFmpeg concat demuxer — ملف قائمة مؤقت دقيق."""
    if not ffmpeg_available():
        return False
    lst = dst.parent / "concat_list.txt"
    lst.write_text("\n".join(f"file '{f}'" for f in scene_files), encoding="utf-8")
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0",
         "-i", str(lst), "-c", "copy", str(dst)],
        capture_output=True, text=True, timeout=600)
    lst.unlink(missing_ok=True)
    return proc.returncode == 0 and dst.exists() and dst.stat().st_size > 1000


def synthesize_scene_aligned_audio(scenes: List[Dict[str, Any]], *, voice_engine: str,
                                   ref_voice_path: str, out_dir: Path,
                                   music_path: Optional[Path] = None,
                                   job: Any = None) -> Dict[str, Any]:
    """المخرج 6.2 الكامل: صوت لكل مشهد → مدد حقيقية بالميللي ثانية → دمج ومعايرة
    → ترجمات متطابقة مع توقيت المشاهد. يعدّل scene["duration_sec"] في المكان."""
    out_dir = Path(out_dir)
    scene_audio_dir = out_dir / "scene_audio"
    scene_audio_dir.mkdir(parents=True, exist_ok=True)
    warnings: List[str] = []
    voice = "habibi-eg" if voice_engine == "habibi_clone" else "ar-EG-ShakirNeural"
    scene_files: List[Path] = []
    scene_meta: List[Dict[str, Any]] = []
    synced_scenes: List[Dict[str, Any]] = []  # مرجع كل مشهد نجح صوته — للترجمات المتطابقة
    total = 0.0

    for i, sc in enumerate(scenes, start=1):
        if job:
            job.emit("tts", f"توليد صوت المشهد {i}/{len(scenes)} ({sc.get('visual_type')})…",
                     66 + i, None, kind="stage")
        wav = scene_audio_dir / f"sc_{i}.wav"
        ok = _run_tts_scene(str(sc.get("tts_text") or "").strip(), wav, voice,
                            ref_voice_path, job, warnings)
        if not ok:
            continue
        dur = probe_duration(wav)
        if dur is None:
            warnings.append(f"تعذر قياس مدة المشهد {i} — تُركت مدته كما هي")
            continue
        scene_files.append(wav)
        scene_meta.append({
            "index": i, "file": f"scene_audio/sc_{i}.wav",
            "duration_sec": round(dur, 3), "start_sec": round(total, 3),
        })
        synced_scenes.append(sc)
        sc["duration_sec"] = round(dur + BREATH_SEC, 3)  # المشهد يعرض بنَفَس بعده
        total += dur + BREATH_SEC
        sc["_audio_start_sec"] = round(total - dur - BREATH_SEC, 3)

    if not scene_files:
        raise RuntimeError("لم يُولَّد أي مقطع صوتي فعلي — لا صوت ولا توقيت (لا ملف مزيّف)")

    # الدمج + المعايرة الإذاعية (-14 LUFS + Auto-Ducking مع الموسيقى)
    concat_raw = out_dir / "scene_audio" / "concat_raw.wav"
    final_audio = out_dir / "voice_mastered.mp3"
    mastered_note = "raw-concat"
    if _concat_wavs(scene_files, concat_raw):
        mres = master_voice(concat_raw, out_dir, music_path if (music_path and Path(music_path).exists()) else None)
        if mres.get("ok"):
            mastered_note = str(mres.get("mode") or "mastered")
        else:
            warnings.append(mres.get("message_ar") or "فشلت المعايرة الإذاعية — سُلّم الصوت المدمج الخام (موثّق)")
            final_audio = concat_raw
    else:
        warnings.append("فشل دمج FFmpeg concat — سُلّم صوت أول مشهد فقط كتشخيص صادق")
        final_audio = scene_files[0]

    total_duration = probe_duration(final_audio) or round(total, 3)

    # ترجمات متطابقة مع توقيت المشاهد: توزيع حتمي داخل كل مشهد ثم إزاحة مجمّعة
    all_words: List[Dict[str, Any]] = []
    narration_parts: List[str] = []
    for meta, sc in zip(scene_meta, synced_scenes):
        offset_ms = int(float(meta["start_sec"]) * 1000)
        words = deterministic_align(str(sc.get("tts_text") or ""), float(meta["duration_sec"]))
        for w in words:
            all_words.append({"word": w["word"], "startMs": w["startMs"] + offset_ms,
                              "endMs": min(w["endMs"] + offset_ms, int(total_duration * 1000))})
        narration_parts.append(str(sc.get("tts_text") or ""))
    narration = " ".join(narration_parts)
    srt_path = out_dir / "subtitles.srt"
    words_path = out_dir / "captions_words.json"
    if all_words:
        words_path.write_text(json.dumps(all_words, ensure_ascii=False), encoding="utf-8")
        srt_path.write_text(srt_lines(all_words), encoding="utf-8")

    if job:
        job.emit("tts", f"الصوت المتزامن جاهز: {len(scene_files)} مشهد · "
                 f"{total_duration:.2f}s · معايرة: {mastered_note}", 72, None, kind="stage")
    return {
        "ok": True,
        "total_duration_sec": round(float(total_duration), 3),
        "scenes_audio": scene_meta,
        "final_audio": str(final_audio),
        "mastering_mode": mastered_note,
        "captions_words_count": len(all_words),
        "srt_file": str(srt_path) if all_words else "",
        "words_file": str(words_path) if all_words else "",
        "narration": narration,
        "warnings": warnings,
    }


if __name__ == "__main__":
    print(json.dumps({"breath_sec": BREATH_SEC, "ffmpeg": ffmpeg_available()}, ensure_ascii=False))
