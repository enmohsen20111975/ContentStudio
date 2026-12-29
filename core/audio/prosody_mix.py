r"""core/audio/prosody_mix.py — ديناميكية الصوت والمؤثرات (Wave 9C — المخرج 4).
================================================================================
مؤثرات صوتية ناعمة جداً مولّدة بـ FFmpeg `aevalsrc` (صفر تحميل ملفات!):
  chime — رنين قصير ناعم لجذب الانتباه قبل سؤال/معادلة (نبرة quiz_hook)
  alert_ping — تنبيه ناعم قبل «فخ الامتحان!» (نبرة urgent_tip)
  whoosh — انتقال خفيف بين المشاهد
ثم تركيب مسار الصوت النهائي: وقفات النبرة قبل/بعد كل مشهد + المؤثرات في
مقدمة المشهد + (اختياري) مزج موسيقى خلفية بـ Auto-Ducking ‑26dB تحت الصوت،
وتوحيد الخرج على ‑14 LUFS عبر loudnorm — كلها أوفلاين بلا GPU ولا شبكة.

ممنوع أي محرك صوت بديل صامت: غياب ffmpeg أو ملف صوتي = فشل صريح بالعربية.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
SFX_DIR = ROOT / "media" / "voices" / "sfx"

SFX_KINDS = ("chime", "alert_ping", "whoosh")

# تعبيرات aevalsrc الحرفية — ناعمة جداً (سعة ≤ 0.30) بأغلفة تلاشي أُسّي
_AEVALSRC = {
    "chime": ("0.22*(sin(2*PI*880*t)*exp(-9*t) + sin(2*PI*1318.5*t)*exp(-6*t))", 0.7),
    "alert_ping": ("0.25*sin(2*PI*660*t)*exp(-10*t)", 0.4),
    "whoosh": ("0.16*random(0)*min(1\\,t*10)*exp(-5*t)", 0.5),
}


class ProsodyError(RuntimeError):
    """فشل صريح برسالة عربية واضحة (Rule 27) — بلا صوت بديل صامت."""


def _run(cmd: List[str], timeout: int = 300) -> None:
    if not shutil.which(cmd[0]):
        raise ProsodyError(f"«{cmd[0]}» غير متاح في النظام — المزج الصوتي مرفوض بصدق")
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if p.returncode != 0:
        raise ProsodyError(f"فشل FFmpeg ({' '.join(cmd[:3])}…): {(p.stderr or '')[-300:]}")


def ffprobe_duration(path: Path) -> float:
    """المدة الحقيقية بالثواني عبر ffprobe — فشل صريح عند الغياب."""
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=60)
    if p.returncode != 0 or not p.stdout.strip():
        raise ProsodyError(f"تعذر قياس مدة «{path.name}» — ملف صوت غير صالح؟")
    return float(p.stdout.strip().splitlines()[0])


def generate_sfx(kind: str, out_path: Optional[Path] = None) -> Path:
    """توليد مؤثر ناعم واحد بـ aevalsrc — يعيد مسار WAV أحادي 44.1kHz."""
    kind = str(kind or "").strip()
    if kind not in SFX_KINDS:
        raise ProsodyError(f"مؤثر غير معروف «{kind or '—'}» — المتاح: {SFX_KINDS}")
    expr, dur = _AEVALSRC[kind]
    out = Path(out_path) if out_path else SFX_DIR / f"{kind}.wav"
    out.parent.mkdir(parents=True, exist_ok=True)
    _run(["ffmpeg", "-y", "-f", "lavfi",
          "-i", f"aevalsrc={expr}:d={dur}:s=44100",
          "-ac", "1", "-sample_fmt", "s16", str(out)])
    if not out.is_file() or out.stat().st_size < 200:
        raise ProsodyError(f"المؤثر «{kind}» لم يُنتج ملفاً صالحاً — فشل صريح")
    return out


def sfx_for_preset(tone: str) -> str:
    """وسم sfx_in من النبرة القياسية — فارغ إن لم تطلب النبرة مؤثراً."""
    from core.audio.tone_presets import get_preset  # noqa: PLC0415
    return str(get_preset(tone).sfx_in or "")


def build_voice_track(items: List[Dict[str, Any]], out_path: Path,
                      log: Optional[Any] = None) -> Dict[str, Any]:
    """تركيب مسار الصوت الكامل: لكل مشهد وقفة النبرة قبل/بعد + مؤثر sfx_in في
    المقدمة ثم ملف الصوت، وتوحيد النهائي على -14 LUFS.
    items: [{path, tone, pause_before_ms?, pause_after_ms?, sfx_in?}] — المسارات حقيقية."""
    if not items:
        raise ProsodyError("لا عناصر صوتية للتركيب — مسار فارغ مرفوض (Rule 27)")
    for it in items:
        if not Path(str(it.get("path") or "")).is_file():
            raise ProsodyError(f"ملف صوت المشهد غاب: «{it.get('path')}» — فشل صريح بلا صوت بديل")
    inputs: List[str] = []
    chains: List[str] = []
    mix_labels: List[str] = []
    cursor = 0.0
    timeline: List[Dict[str, Any]] = []
    idx = 0
    for it in items:
        pause_b = int(float(it.get("pause_before_ms") or 0))
        pause_a = int(float(it.get("pause_after_ms") or 0))
        tone = str(it.get("tone") or "")
        sfx = str(it.get("sfx_in") or sfx_for_preset(tone) or "")
        start = cursor + pause_b / 1000.0
        voice_start = start
        if sfx:
            sfx_path = generate_sfx(sfx, SFX_DIR / f"{sfx}.wav")
            sfx_dur = ffprobe_duration(sfx_path)
            voice_start = start + sfx_dur + 0.05
            inputs += ["-i", str(sfx_path)]
            chains.append(f"[{idx}:a]adelay={int(start * 1000)}:all=1[s{idx}]")
            mix_labels.append(f"[s{idx}]")
            idx += 1
            timeline.append({"kind": "sfx", "name": sfx, "start_sec": round(start, 3)})
        dur = ffprobe_duration(Path(str(it["path"])))
        inputs += ["-i", str(it["path"])]
        chains.append(f"[{idx}:a]adelay={int(voice_start * 1000)}:all=1[a{idx}]")
        mix_labels.append(f"[a{idx}]")
        idx += 1
        timeline.append({"kind": "voice", "tone": tone, "start_sec": round(voice_start, 3),
                         "duration_sec": round(dur, 3)})
        cursor = voice_start + dur + pause_a / 1000.0
    out_path.parent.mkdir(parents=True, exist_ok=True)
    graph = ";".join(chains) + ";" + "".join(mix_labels) + \
        f"amix=inputs={len(mix_labels)}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[out]"
    _run(["ffmpeg", "-y", *inputs, "-filter_complex", graph,
          "-map", "[out]", "-ar", "44100", "-ac", "1", "-b:a", "192k", str(out_path)])
    total = ffprobe_duration(out_path)
    return {"file": str(out_path), "duration_sec": round(total, 3),
            "inputs": idx, "timeline": timeline,
            "note_ar": "وقفات ومؤثرات مركّبة بـ FFmpeg aevalsrc/adelay + loudnorm ‑14 LUFS"}


def mix_with_ducking(voice_path: Path, music_path: Path, out_path: Path,
                     duck_db: int = 26) -> Dict[str, Any]:
    """مزج موسيقى خلفية بـ Auto-Ducking: تنخفض -26dB تلقائياً تحت الصوت
    (sidechaincompress) ثم توحيد النهائي -14 LUFS — أوفلاين بالكامل."""
    if not Path(voice_path).is_file() or not Path(music_path).is_file():
        raise ProsodyError("ملف الصوت أو الموسيقى غاب — المزج مرفوض بصدق")
    v_dur = ffprobe_duration(Path(voice_path))
    music_gain = 10 ** (-abs(int(duck_db)) / 20.0)      # -26dB → 0.05
    out_path.parent.mkdir(parents=True, exist_ok=True)
    graph = (
        "[0:a]asplit=2[voice][sc];"
        f"[1:a]atrim=0:{v_dur:.2f},volume={music_gain:.4f},"
        "afade=t=in:st=0:d=1.5,afade=t=out:st="
        f"{max(0.0, v_dur - 2.0):.2f}:d=2.0[mus];"
        "[mus][sc]sidechaincompress=threshold=0.02:ratio=10:attack=150:release=700[duck];"
        "[voice][duck]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[out]")
    _run(["ffmpeg", "-y", "-i", str(voice_path), "-stream_loop", "-1",
          "-i", str(music_path), "-filter_complex", graph, "-map", "[out]",
          "-t", f"{v_dur:.2f}", "-ar", "44100", "-ac", "1", "-b:a", "192k",
          str(out_path)])
    return {"file": str(out_path), "duration_sec": round(ffprobe_duration(out_path), 3),
            "duck_db": -abs(int(duck_db)),
            "note_ar": "موسيقى خلفية بـ Auto-Ducking ‑26dB تحت الصوت + ‑14 LUFS"}


if __name__ == "__main__":
    import sys
    kind = sys.argv[1] if len(sys.argv) > 1 else "chime"
    p = generate_sfx(kind)
    print(f"{kind} → {p} ({ffprobe_duration(p):.2f}s)")
