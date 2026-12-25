"""core/audio/captions.py — ترجمة كاريوكي كلمة بكلمة + SRT (0 VRAM).
================================================================================
مُخرَج Wave 3.2 — يحوّل السكريبت المنطوق إلى توقيتات بالملي ثانية لكل كلمة:

  Mode A — faster-whisper مثبّت: محاذاة كلمات حقيقية على CPU حصراً
  (device="cpu", compute_type="int8" — صفر VRAM بالتصميم).
  Mode B — الحتمي الأوفلاين (عند غياب faster-whisper): توزيع الكلمات العربية
  على مدة الصوت موزوناً بطول الكلمات مع وقفات علامات الترقيم — محاكاة معقولة
  معلَنة بصدق (mode: "deterministic" — Rule 27: لا ادعاء محاذاة حقيقية).

المخرجات في مجلد المشروع:
  captions_words.json → [{"word": "...", "startMs": 0, "endMs": 420}, ...]
  subtitles.srt      → ترجمة قابلة للتحميل بصيغة HH:MM:SS,mmm --> ...
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

MAX_WORDS_PER_SRT_LINE = 4
STRONG_PUNCT = re.compile(r"[.!?؟؛:]$")       # وقفة قوية تُنهي سطر SRT
SOFT_PUNCT = re.compile(r"[,،]$")             # وقفة ناعمة — وزن إضافي فقط
ARABIC_CHAR = re.compile(r"[\u0600-\u06FF\u0750-\u077F]")

# أوزان التوزيع الحتمي (بأحرف) + وقفات الترقيم (نسبة من متوسط الكلمة)
SOFT_PAUSE_WEIGHT = 2.0
STRONG_PAUSE_WEIGHT = 5.0


def whisper_available() -> bool:
    """faster-whisper مثبّت؟ (اختياري حصراً — بلا أي تحميل تلقائي)."""
    try:
        import faster_whisper  # noqa: F401, PLC0415
        return True
    except ImportError:
        return False


def split_words(script: str) -> List[str]:
    """يقطع السكريبت لكلمات مع الاحتفاظ بعلامات الترقيم ملحقة بالنهاية."""
    return [w for w in script.split() if w.strip()]


def _word_weight(word: str) -> float:
    """وزن الكلمة: عدد أحرفها الفعلية + وقفة الترقيم اللاحقة."""
    core = word.rstrip("،,.!?؟؛:\"«»()[]")
    weight = max(len(core), 1.0)
    if STRONG_PUNCT.search(word):
        weight += STRONG_PAUSE_WEIGHT
    elif SOFT_PUNCT.search(word):
        weight += SOFT_PAUSE_WEIGHT
    return weight


def deterministic_align(script: str, duration_sec: float) -> List[Dict[str, Any]]:
    """Mode B — توزيع حتمي موزون عبر المدة كاملة (بلا عشوائية — 100% قابل للتكرار).

    كل كلمة تأخذ حصة من المدة بنسبة وزنها (الطول + الترقيم)، مع فاصل صغير
    12ms بين الكلمات المتجاورة ليظهر «البوب» في الكاريوكي.
    """
    words = split_words(script)
    if not words or duration_sec <= 0:
        return []
    total_ms = int(duration_sec * 1000)
    weights = [_word_weight(w) for w in words]
    total_weight = sum(weights)
    gap_ms = 12 if len(words) > 1 else 0
    unit = max((total_ms - gap_ms * (len(words) - 1)) / total_weight, 8.0)

    out: List[Dict[str, Any]] = []
    cursor = 0
    for word, w in zip(words, weights):
        span = int(round(w * unit))
        start = cursor
        end = min(start + span, total_ms)
        out.append({"word": word, "startMs": start, "endMs": max(end, start + 60)})
        cursor = min(end + gap_ms, total_ms)
    out[-1]["endMs"] = total_ms  # آخر كلمة تغطي حتى نهاية الصوت بالضبط
    return out


def whisper_align(audio_path: Path, script: str, duration_sec: float) -> Dict[str, Any]:
    """Mode A — faster-whisper على CPU (int8) — توقيتات كلمات حقيقية من الصوت.

    يعيد {words, message_ar} — الكلمات هي نص الصوت الفعلي المقروء (لا اختلاق).
    أي فشل يعيد words=[] مع رسالة عربية والسقوط يكون حتمياً في المستدعي.
    """
    try:
        from faster_whisper import WhisperModel  # noqa: PLC0415
    except ImportError:
        return {"words": [], "message_ar": "faster-whisper غير مثبّت"}
    try:
        model = WhisperModel("small", device="cpu", compute_type="int8")
        segments, _info = model.transcribe(
            str(audio_path), language="ar", word_timestamps=True)
        words: List[Dict[str, Any]] = []
        for seg in segments:
            for w in (seg.words or []):
                token = (w.word or "").strip()
                if token:
                    words.append({
                        "word": token,
                        "startMs": int(round(w.start * 1000)),
                        "endMs": int(round(w.end * 1000)),
                    })
        return {"words": words, "message_ar": "محاذاة faster-whisper على CPU (0 VRAM)"}
    except Exception as exc:  # noqa: BLE001 — أي فشل يُعلن صادقاً ويسقط حتمياً
        return {"words": [], "message_ar": f"فشل faster-whisper: {type(exc).__name__}"}


def _fmt_srt_ts(ms: int) -> str:
    """مللي ثانية → HH:MM:SS,mmm بصيغة SRT القياسية."""
    ms = max(0, int(ms))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{milli:03d}"


def srt_lines(words: List[Dict[str, Any]], max_words: int = MAX_WORDS_PER_SRT_LINE) -> str:
    """يبني نص SRT: أسطر من 3–5 كلمات تُنهَى عند الترقيم القوي.

    المخرج بالصيغة القياسية حرفياً: ``00:00:00,000 --> 00:00:01,200``.
    """
    if not words:
        return ""
    cues: List[List[Dict[str, Any]]] = []
    current: List[Dict[str, Any]] = []
    for w in words:
        current.append(w)
        if len(current) >= max_words or STRONG_PUNCT.search(w["word"]):
            cues.append(current)
            current = []
    if current:
        cues.append(current)

    blocks: List[str] = []
    for i, cue in enumerate(cues, start=1):
        start = cue[0]["startMs"]
        end = cue[-1]["endMs"]
        text = " ".join(w["word"] for w in cue)
        blocks.append(f"{i}\n{_fmt_srt_ts(start)} --> {_fmt_srt_ts(end)}\n{text}")
    return "\n\n".join(blocks) + "\n"


def generate_captions(audio_path: Path, script: str, duration_sec: float,
                      out_dir: Path) -> Dict[str, Any]:
    """المنسّق الرئيسي — captions_words.json + subtitles.srt في مجلد المشروع.

    يفضّل faster-whisper (عند التثبيت) على CPU — وإلا فالتوزيع الحتمي الأوفلاين.
    بلا سكريبت ولا مدة → رسالة صادقة وملفات فارغة (لا انهيار ولا توقيت مختلق).
    """
    out_dir = Path(out_dir)
    words_json = out_dir / "captions_words.json"
    srt_file = out_dir / "subtitles.srt"
    result: Dict[str, Any] = {
        "ok": False, "mode": None, "words_count": 0,
        "words_file": None, "srt_file": None, "message_ar": None, "warnings": [],
    }
    if not split_words(script):
        result["message_ar"] = "لا سكريبت منطوق — لا ترجمة بدون نص حقيقي"
        return result
    duration = float(duration_sec or 0)
    if duration <= 0 and audio_path and Path(audio_path).exists():
        from core.audio.mastering import probe_duration  # noqa: PLC0415
        duration = probe_duration(Path(audio_path)) or 0.0
    if duration <= 0:
        result["message_ar"] = "لا يمكن تحديد مدة الصوت — لا ترجمة بلا مدة حقيقية"
        return result

    mode = "deterministic"
    message = "توزيع حتمي موزون بطول الكلمات والترقيم (أوفلاين — 0 VRAM)"
    if whisper_available() and audio_path and Path(audio_path).exists():
        wres = whisper_align(Path(audio_path), script, duration)
        if wres["words"]:
            mode = "whisper-cpu"
            message = wres["message_ar"]
            words = wres["words"]
        else:
            result["warnings"].append(
                f"فشل المحاذاة عبر faster-whisper ({wres['message_ar']}) — "
                "سقط التوزيع الحتمي الموزون (مُعلَن بصدق)")
            words = deterministic_align(script, duration)
    else:
        words = deterministic_align(script, duration)

    if not words:
        result["message_ar"] = result["message_ar"] or "فشل توليد توقيتات الكلمات"
        return result

    words_json.write_text(
        json.dumps(words, ensure_ascii=False, indent=2), encoding="utf-8")
    srt_file.write_text(srt_lines(words), encoding="utf-8")
    result.update({
        "ok": True, "mode": mode, "words_count": len(words),
        "words_file": str(words_json), "srt_file": str(srt_file),
        "message_ar": message,
    })
    return result
