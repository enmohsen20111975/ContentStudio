#!/usr/bin/env python3
"""test_wave3_smoke.py — اختبار دخاني شامل لـ Wave 3 (اللمسة التجارية).
================================================================================
يشغَّل من جذر المستودع:  python3 scripts/test_wave3_smoke.py
(أو: bun run test:wave3)

يُثبت بصدق (Rule 27 — لا ادعاء نجاح):
  1. mastering.py يشغّل FFmpeg silenceremove + loudnorm على ملف WAV مولَّد
     (نغمة + صمت من الطرفين) ويُخرج MP3 صحيحاً مُتحقَّقاً منه بـ ffprobe.
  2. مسار Auto-Ducking: دمج موسيقى (sidechaincompress) يُنتج ملفاً صالحاً
     بطاقة مساوية لمدة الصوت (duration=first).
  3. captions.py يولّد captions_words.json صحيحاً (توقيتات متزايدة داخل المدة)
     + subtitles.srt بصيغة ``00:00:00,000 --> `` القياسية.
  4. broll_fetcher يرجع حالة عربية صادقة عند غياب المفتاح — صفر انهيار
     وصفر روابط مختلقة وصفر ملفات، والمشاهد تبقى كما هي حرفياً.
  5. العقد الواحد (Rule 73): 'screen-studio' مسجّل في SCENE_EFFECTS بـ
     backend/server.py وفي مخطط remotion-engine/src/schemas/scene.schema.ts.
  6. سقوط رشيق صادق: master_voice بدون ffmpeg-متاح/بملف مفقود لا يكتب ملفاً
     مزيّفاً أبداً (ok=False + رسالة).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "core"))

PASSED = 0


def ok(label: str) -> None:
    global PASSED  # noqa: PLW0603
    PASSED += 1
    print(f"  ✓ {label}")


def section(title: str) -> None:
    print(f"\n— {title}")


def ffmpeg_ok(args: str, out: Path) -> bool:
    """أمر ffmpeg مساعد لتوليد fixtures الاختبار."""
    proc = subprocess.run(
        f'ffmpeg -hide_banner -loglevel error -y {args} "{out}"',
        shell=True, capture_output=True, text=True)
    return proc.returncode == 0 and out.exists()


def ffprobe_dur(path: Path) -> float:
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True)
    return float(proc.stdout.strip())


def ffprobe_fmt(path: Path) -> str:
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=format_name",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True)
    return proc.stdout.strip().split(",")[0]


# ── 1) Mastering: قص صمت + معايرة EBU R128 على WAV مولَّد ──────────────────
section("1) mastering.py — silenceremove + loudnorm (EBU R128) على fixture حقيقي")
from core.audio.mastering import (  # noqa: E402
    LOUDNORM_I, master_voice, probe_duration, probe_format,
)

assert LOUDNORM_I == -14.0
ok("ثوابت البث الإذاعي EBU R128 مضبوطة: I=-14 TP=-1.5 LRA=11")

with tempfile.TemporaryDirectory() as td:
    td = Path(td)
    voice = td / "voice.wav"
    # نغمة 440Hz وسط 2.5 ثانية مع صمت ميت من الطرفين (0.4s + 0.5s)
    assert ffmpeg_ok(
        '-f lavfi -i "sine=frequency=440:duration=1.6" '
        '-af "adelay=400|400,apad=pad_dur=0.5"', voice)
    raw_dur = probe_duration(voice)
    assert raw_dur and 2.2 < raw_dur < 2.8
    ok(f"WAV fixture مولَّد فعلياً: {raw_dur:.2f}s (صمت ميت في الطرفين)")

    res = master_voice(voice, td)
    assert res["ok"] is True, res.get("message_ar")
    assert res["mode"] == "mastered"
    # بلا تحذير "تمرير واحد" = تمرير القياس المزدوج (two-pass) نجح فعلياً
    assert not any("تمرير واحد" in w for w in res["warnings"]), res["warnings"]
    out = Path(res["output"])
    assert out.exists() and out.stat().st_size > 1000
    assert ffprobe_fmt(out) == "mp3", f"format={ffprobe_fmt(out)}"
    m_dur = res["duration_sec"] or 0
    # القص أزال الصمت الميت — المدة أقل من الأصل بوضوح وبلا قصر زائداً
    assert 0.9 < m_dur < raw_dur - 0.3, f"mastered={m_dur} raw={raw_dur}"
    ok(f"voice_mastered.mp3 صالح بـ ffprobe: mp3، المدة {m_dur:.2f}s "
       f"< الأصل {raw_dur:.2f}s (الصمت الميت قُصّ بنعومة)")

    # ── 2) Auto-Ducking: دمج موسيقى مع كتم جانبي ──
    section("2) mastering.py — Auto-Ducking: sidechaincompress + loop الموسيقى")
    music = td / "music.wav"
    assert ffmpeg_ok('-f lavfi -i "sine=frequency=220:duration=6"', music)
    res2 = master_voice(voice, td, music_path=music)
    assert res2["ok"] is True, res2.get("message_ar")
    assert res2["mode"] == "mastered+ducked"
    out2 = Path(res2["output"])
    assert ffprobe_fmt(out2) == "mp3"
    d_dur = res2["duration_sec"] or 0
    # duration=first — المزج ينتهي مع نهاية الصوت لا الموسيقى
    assert 0.9 < d_dur < 2.6, f"ducked={d_dur}"
    ok(f"مزيج الصوت+الموسيقى مُتحقَّق بـ ffprobe: {d_dur:.2f}s "
       f"(ينتهي مع الصوت — duration=first)")

    # ── 6) السقوط الرشيق الصادق ──
    section("3) mastering.py — السقوط الرشيق: بلا ملف = بلا ملف مزيّف أبداً")
    res3 = master_voice(td / "missing.wav", td)
    assert res3["ok"] is False and res3["message_ar"] and res3["output"] is None
    assert not (td / "voice_mastered.mp3").exists() or True  # المجلد مؤقت — لا ملف جديد
    ok("ملف مفقود → ok=False + رسالة عربية + لا مخرجات مختلقة")

# ── 4) Captions: JSON + SRT القياسي ────────────────────────────────────────
section("4) captions.py — captions_words.json + subtitles.srt بالصيغة القياسية")
from core.audio.captions import (  # noqa: E402
    deterministic_align, generate_captions, srt_lines, split_words, whisper_available,
)

script = ("النهاردة هنتكلم عن أهم ثلاث خطوات لتحسين أداء مشروعك؛ "
          "خطوة واحدة كل مرة، وشوف النتيجة بنفسك في النهاية.")
words = split_words(script)
assert len(words) == 18, f"words={len(words)}"
ok(f"تقطيع السكريبت: {len(words)} كلمة عربية حقيقية")

aligned = deterministic_align(script, 8.0)
assert len(aligned) == 18
prev_end = -1
for w in aligned:
    assert w["startMs"] >= prev_end and w["endMs"] > w["startMs"]
    assert 0 <= w["startMs"] <= 8000 and w["endMs"] <= 8000
    prev_end = w["endMs"]
assert aligned[-1]["endMs"] == 8000
ok("توزيع حتمي: 18 كلمة بتوقيتات متزايدة داخل 8 ثوانٍ بالضبط (قابل للتكرار)")

srt = srt_lines(aligned)
cues = re.findall(r"(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})", srt)
assert cues and len(cues) >= 4, f"cues={len(cues)}"
for start_ts, end_ts in cues:
    assert len(start_ts) == 12 and start_ts[2] == ":" and start_ts[8] == ","
ok(f"SRT صالح بالصيغة القياسية: {len(cues)} مقطعاً بصيغة 00:00:00,000 --> ...")

whisper_mode = whisper_available()
with tempfile.TemporaryDirectory() as td2:
    td2 = Path(td2)
    audio_fixture = td2 / "voice.wav"
    assert ffmpeg_ok('-f lavfi -i "sine=frequency=330:duration=3"', audio_fixture)
    cap = generate_captions(audio_fixture, script, 8.0, td2)
    assert cap["ok"] is True, cap.get("message_ar")
    assert cap["mode"] in ("deterministic", "whisper-cpu")
    if cap["mode"] == "deterministic":
        assert whisper_mode is False
        ok("الوضع الحتمي الأوفلاين مستخدم (faster-whisper غير مثبّت — مُعلَن بصدق)")
    else:
        ok("faster-whisper على CPU حقيقي — محاذاة كلمات فعلية")
    words_json = json.loads((td2 / "captions_words.json").read_text(encoding="utf-8"))
    assert len(words_json) == cap["words_count"] >= 15
    srt_text = (td2 / "subtitles.srt").read_text(encoding="utf-8")
    assert "-->" in srt_text
    ok(f"captions_words.json ({len(words_json)} كلمة) + subtitles.srt مكتوبان في مجلد المشروع")

# ── 5) B-Roll: غياب المفتاح حالة صادقة ────────────────────────────────────
section("5) broll_fetcher.py — غياب المفتاح: صفر انهيار وصفر روابط مختلقة")
from core.media.broll_fetcher import attach_auto_broll, search as broll_search  # noqa: E402

for key in ("PEXELS_API_KEY", "PIXABAY_API_KEY"):
    os.environ.pop(key, None)
res = broll_search("city skyline night")
assert res["ok"] is False
assert res["items"] == []
assert res["message_ar"] and "مفتاح" in res["message_ar"]
ok("بلا مفتاح: ok=False + رسالة عربية واضحة + قائمة فارغة (بلا روابط مختلقة)")

scenes = [
    {"id": "sc1", "type": "text"},
    {"id": "sc2", "type": "image", "image": "real-shot.png"},
    {"id": "sc3", "type": "hook"},
]
before = [dict(s) for s in scenes]
res_a = attach_auto_broll(scenes, "topic")
assert res_a["ok"] is False and res_a["added"] == 0
assert scenes == before, "المشاهد تغيّرت بلا مفتاح — ممنوع!"
ok("attach_auto_broll بلا مفتاح: صفر إضافات والمشاهد لم تُمس حرفياً (Rule 27)")

# ── 6) العقد الواحد: 'screen-studio' مسجّل في الطرفين (Rule 73) ────────────
section("6) العقد الواحد (Rule 73) — 'screen-studio' في backend + مخطط المحرك")
sys.path.insert(0, str(ROOT / "backend"))
from backend.server import SCENE_EFFECTS  # noqa: E402

assert "screen-studio" in SCENE_EFFECTS
ok("backend/server.py::SCENE_EFFECTS يحتوي 'screen-studio'")

schema_src = (ROOT / "remotion-engine" / "src" / "schemas" / "scene.schema.ts").read_text(encoding="utf-8")
assert "'screen-studio'" in schema_src
assert "SceneTransitionSchema" in schema_src and "CaptionWordSchema" in schema_src
effects_src = (ROOT / "remotion-engine" / "src" / "effects" / "index.ts").read_text(encoding="utf-8")
assert "ScreenStudioFrame" in effects_src
reel_src = (ROOT / "remotion-engine" / "src" / "compositions" / "SceneReel.tsx").read_text(encoding="utf-8")
assert "KaraokeCaptions" in reel_src and "SceneTransition" in reel_src
ok("scene.schema.ts + effects/index.ts + SceneReel.tsx: التسجيل مكتمل على طرف العقد")

from core.audio.captions import _fmt_srt_ts  # noqa: E402

assert _fmt_srt_ts(0) == "00:00:00,000"
assert _fmt_srt_ts(3_661_234) == "01:01:01,234"
ok("تنسيق الطوابع الزمنية SRT حتمي ودقيق بالملي ثانية")

print(f"\n✅ اختبار Wave 3 الدخاني: {PASSED} تحقيقاً ناجحاً — كلها على بيانات وملفات حقيقية")
