"""core/audio/mastering.py — هندسة الصوت الإذاعية بـ FFmpeg خالص (0 VRAM).
================================================================================
مُخرَج Wave 3.1 — معالج لاحق يُشغَّل تلقائياً بعد Habibi-TTS (وقابلاً للاستدعاء
عبر POST /api/pipeline/master-audio). كل شيء FFmpeg محلي — صفر VRAM:

  1) قص الصمت الميت من البداية/النهاية بنعومة (silenceremove) دون قصر حروف
     العربية (عتبة -45dB وصمت محفوظ 120/180ms قبل القص).
  2) معاير البث العالمي EBU R128 (loudnorm=I=-14:TP=-1.5:LRA=11) بتمريرين:
     تمرير قياس ثم تمرير تطبيق خطي — ولو فشل تحليل القياس، تمرير واحد صادق.
  3) دمج موسيقى خلفية (اختيارية) مع Auto-Ducking عبر sidechaincompress:
     الموسيقى تُكرَّر (loop) وتُخفَّض تلقائياً ~16–18dB عند كلام المذيع وترتفع
     بنعومة في الوقفات (attack/release زمنيان).

المخرجات داخل مجلد المشروع نفسه: voice_mastered.mp3 + duration_sec عبر ffprobe.
السقوط الرشيق الصادق (Rule 27): غياب ffmpeg أو فشل أمر = ok=False ورسالة عربية
واضحة — لا ملف مزيّف ولا صمت مختلق؛ خط الإنتاج يكمل بالصوت الخام كما هو.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, Optional

# ── ثوابت البث الإذاعي (EBU R128 للإعلانات التجارية) ─────────────────────────
LOUDNORM_I = -14.0     # LUFS المتكامل المستهدف
LOUDNORM_TP = -1.5     # الذروة الحقيقية القصوى (dBTP)
LOUDNORM_LRA = 11.0    # مدى الصوت اللحظي
TRIM_THRESHOLD = "-45dB"
TRIM_LEAD_KEEP = 0.12  # ثوانٍ صمت محفوظة قبل أول صوت (حماية حروف العربية)
TRIM_TAIL_KEEP = 0.18  # ثوانٍ صمت محفوظة بعد آخر صوت
DUCK_RATIO = 8         # نسبة الضغط (الموسيقى تحته)
DUCK_THRESHOLD = 0.03  # عتبة السلسلة الجانبية (صوت المذيع بعد المعايرة)
DUCK_ATTACK_MS = 20    # صعود الكتم السريع عند بدء الكلام
DUCK_RELEASE_MS = 350  # عودة ناعمة في الوقفات
MP3_QUALITY = ["-q:a", "2"]  # libmp3lame V2 ≈ 190kbps — جودة تجارية معقولة


def ffmpeg_available() -> bool:
    """ffmpeg وffprobe متاحان في PATH؟ (0 تحميل — فحص وجود فقط)."""
    return bool(shutil.which("ffmpeg")) and bool(shutil.which("ffprobe"))


def probe_duration(path: Path) -> Optional[float]:
    """مدة الملف الصوتي بالثواني عبر ffprobe — None عند الفشل (بلا تخمين)."""
    try:
        proc = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            capture_output=True, text=True, timeout=60)
        return float(proc.stdout.strip())
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return None


def probe_format(path: Path) -> Optional[str]:
    """اسم صيغة الحاوية عبر ffprobe (mp3/wav/…) — None عند الفشل."""
    try:
        proc = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=format_name",
             "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            capture_output=True, text=True, timeout=60)
        return proc.stdout.strip().split(",")[0] or None
    except (subprocess.TimeoutExpired, OSError):
        return None


def _trim_filter() -> str:
    """قص الصمت بنعومة: أول صمت ميت من البداية ثم النهاية (عكس + إعادة عكس)."""
    trim = (f"silenceremove=start_periods=1:start_threshold={TRIM_THRESHOLD}"
            f":start_silence={TRIM_LEAD_KEEP}")
    return f"{trim},areverse,{trim},areverse"


def _loudnorm_pass1(src: Path) -> Optional[Dict[str, float]]:
    """تمرير القياس EBU R128 — يرجع measured_I/TP/LRA/thresh/offset من ffmpeg."""
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-y", "-i", str(src),
           "-af", (f"{_trim_filter()},"
                   f"loudnorm=I={LOUDNORM_I}:TP={LOUDNORM_TP}:LRA={LOUDNORM_LRA}"
                   ":print_format=json"),
           "-f", "null", "-"]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    except (subprocess.TimeoutExpired, OSError):
        return None
    out = (proc.stderr or "")
    start = out.rfind("{")
    end = out.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        m = json.loads(out[start:end + 1])
        return {
            "I": float(m["input_i"]), "TP": float(m["input_tp"]),
            "LRA": float(m["input_lra"]), "thresh": float(m["input_thresh"]),
            "offset": float(m.get("target_offset", 0.0)),
        }
    except (KeyError, ValueError, json.JSONDecodeError):
        return None


def _encode(src_filter: str, src: Path, dst: Path, timeout: int = 900) -> bool:
    """ينفّذ ffmpeg بفلتر جاهز ويكتب MP3 — True عند النجاح والوجود الفعلي."""
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-y",
           "-i", str(src), "-af", src_filter,
           "-c:a", "libmp3lame", *MP3_QUALITY, "-ar", "44100", "-ac", "2",
           str(dst)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (subprocess.TimeoutExpired, OSError):
        return False
    return proc.returncode == 0 and dst.exists() and dst.stat().st_size > 1000


def trim_and_loudnorm(src: Path, dst: Path) -> Dict[str, Any]:
    """(1+2) قص الصمت + معايرة EBU R128 بتمريرين (قياس ثم تطبيق خطي).

    يعيد {ok, mode, filters, message_ar?} — الوضعان: two-pass أو single-pass.
    """
    measured = _loudnorm_pass1(src)
    if measured:
        ln = (f"loudnorm=I={LOUDNORM_I}:TP={LOUDNORM_TP}:LRA={LOUDNORM_LRA}"
              f":measured_I={measured['I']}:measured_TP={measured['TP']}"
              f":measured_LRA={measured['LRA']}:measured_thresh={measured['thresh']}"
              f":offset={measured['offset']}:linear=true")
        if _encode(f"{_trim_filter()},{ln}", src, dst):
            return {"ok": True, "mode": "two-pass", "filters": "silenceremove+loudnorm(linear)"}
    # سقوط رشيق صادق: تمرير واحد ديناميكي (أقل دقة — يُعلن كما هو)
    ln = f"loudnorm=I={LOUDNORM_I}:TP={LOUDNORM_TP}:LRA={LOUDNORM_LRA}"
    if _encode(f"{_trim_filter()},{ln}", src, dst):
        return {"ok": True, "mode": "single-pass", "filters": "silenceremove+loudnorm(dynamic)"}
    return {"ok": False, "mode": "failed",
            "message_ar": "فشل أمر ffmpeg في المعايرة الإذاعية (loudnorm) — راجع سجل الخلفية"}


def duck_mix(voice_mastered: Path, music: Path, dst: Path) -> Dict[str, Any]:
    """(3) دمج الموسيقى الخلفية مع Auto-Ducking — sidechaincompress (0 VRAM).

    الموسيقى تُكرَّر حتى طول الصوت (stream_loop) وتُضغط جانبياً بصوت المذيع
    المُعايَر: تخفيض ~16–18dB أثناء الكلام وعودة ناعمة (attack 20ms /
    release 350ms). المزج بلا تطبيع (normalize=0) لتحكم صريح في المستويات.
    """
    fc = (
        f"[1:a]volume=0.9[mus];"
        f"[mus][0:a]sidechaincompress=threshold={DUCK_THRESHOLD}:ratio={DUCK_RATIO}"
        f":attack={DUCK_ATTACK_MS}:release={DUCK_RELEASE_MS}:makeup=1[duck];"
        f"[0:a][duck]amix=inputs=2:duration=first:dropout_transition=3:normalize=0[out]"
    )
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-y",
           "-i", str(voice_mastered), "-stream_loop", "-1", "-i", str(music),
           "-filter_complex", fc, "-map", "[out]", "-shortest",
           "-c:a", "libmp3lame", *MP3_QUALITY, "-ar", "44100", "-ac", "2",
           str(dst)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1200)
    except (subprocess.TimeoutExpired, OSError):
        return {"ok": False, "message_ar": "فشل أمر ffmpeg في دمج الموسيقى (sidechaincompress)"}
    if proc.returncode == 0 and dst.exists() and dst.stat().st_size > 1000:
        return {"ok": True, "mode": "mastered+ducked",
                "filters": "sidechaincompress+amix(loop)"}
    tail = ((proc.stderr or "")[-300:]).strip()
    return {"ok": False, "message_ar": f"فشل دمج الموسيقى مع الكتم التلقائي: {tail}"}


def master_voice(voice_path: Path, out_dir: Path,
                 music_path: Optional[Path] = None) -> Dict[str, Any]:
    """المُنسّق الرئيسي — من voiceover.mp3 الخام إلى voice_mastered.mp3 إذاعي.

    الترتيب: قص صمت + loudnorm (تمريرين) ← ثم إن وُجدت موسيقى: دمج مع كتم
    تلقائي فوق النسخة المُعايَرة. المخرج النهائي دائماً voice_mastered.mp3.
    السقوط الرشيق: بلا ffmpeg أو فشل = ok=False + رسالة صادقة (لا ملف مزيّف).
    """
    voice_path = Path(voice_path)
    out_dir = Path(out_dir)
    result: Dict[str, Any] = {
        "ok": False, "output": None, "duration_sec": None, "mode": None,
        "warnings": [], "message_ar": None,
    }
    if not ffmpeg_available():
        result["message_ar"] = ("ffmpeg غير مثبّت على الجهاز — هندسة الصوت الإذاعية معطّلة "
                                "بأمان وسيُستخدم الصوت الخام كما هو (بلا فشل صامت)")
        return result
    if not voice_path.exists():
        result["message_ar"] = f"ملف الصوت المصدر غير موجود: {voice_path.name}"
        return result

    tmp = Path(tempfile.mkdtemp(prefix="cs_master_"))
    try:
        mastered_tmp = tmp / "voice_mastered.mp3"
        stage1 = trim_and_loudnorm(voice_path, mastered_tmp)
        if not stage1.get("ok"):
            result["message_ar"] = stage1.get("message_ar") or "فشل المعايرة الإذاعية"
            return result
        result["warnings"].extend(stage1.get("warnings", []))
        if stage1["mode"] == "single-pass":
            result["warnings"].append(
                "فشل تمرير القياس المزدوج — استُخدم loudnorm ديناميكي بتمرير واحد")

        final_src = mastered_tmp
        if music_path is not None:
            music_path = Path(music_path)
            if not music_path.exists():
                result["warnings"].append(
                    f"ملف الموسيقى غير موجود ({music_path.name}) — الكمّل بدون موسيقى")
            else:
                ducked_tmp = tmp / "voice_mastered_ducked.mp3"
                dres = duck_mix(mastered_tmp, music_path, ducked_tmp)
                if dres.get("ok"):
                    final_src = ducked_tmp
                else:  # الموسيقى اختيارية — لا تُسقط المعايرة الصادقة
                    result["warnings"].append(
                        dres.get("message_ar") or "فشل دمج الموسيقى — سيُسلَّم الصوت المُعايَر بدونها")

        dst = out_dir / "voice_mastered.mp3"
        shutil.copy2(final_src, dst)
        result.update({
            "ok": True,
            "output": str(dst),
            "duration_sec": probe_duration(dst),
            "mode": "mastered+ducked" if music_path and final_src.name == "voice_mastered_ducked.mp3" else "mastered",
        })
        return result
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
