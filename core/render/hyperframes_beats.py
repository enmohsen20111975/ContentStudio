"""core/render/hyperframes_beats.py — استخراج ضربات الموسيقى (Wave 5 — المخرج 5.3).
================================================================================
يشغّل `./node_modules/.bin/hyperframes beats <music_path>` عبر المتصفح المحلي
الواجب (صفر تحميل Chromium — دستور المادة 4) ويُرجع طوابع زمنية حقيقية:

  {"beats_sec": [0.0, 0.48, 0.96, ...], "bpm": 125.0,
   "source": "hyperframes-beats" | "empty", "note_ar": "..."}

القواعد:
- كاش بجانب ملف الموسيقى (`<stem>_beats.json`) — لا إعادة تحليل لنفس الملف.
- غياب الملف أو فشل الاستخراج = قائمة فارغة + رسالة عربية صادقة (Rule 27) —
  القوالب تعمل بلا مزامنة ضربات ولا يُكسر الريندر أبداً.
"""
from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent.parent
HYPERFRAMES_BIN = ROOT / "node_modules" / ".bin" / "hyperframes"


def local_chromium_env() -> Dict[str, str]:
    """متغيرات المتصفح المحلي — النسخة الوحيدة في core/media/studio_library.py."""
    from core.media.studio_library import local_chromium_env as _lce  # noqa: PLC0415

    return _lce()


def _cache_path(music: Path) -> Path:
    return music.parent / f"{music.stem}_beats.json"


def _read_cache(music: Path) -> Dict[str, Any]:
    f = _cache_path(music)
    if not f.is_file():
        return {}
    try:
        data = json.loads(f.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "beats_sec" in data:
            return data
    except (OSError, json.JSONDecodeError):
        pass
    return {}


def run_hyperframes_beats(music_path: Path | str, force: bool = False) -> Dict[str, Any]:
    """ضربات حقيقية من hyperframes beats مع كاش — وسقوط صادق إلى قائمة فارغة.

    يُستدعى بمسار ملف موسيقى فعلي من media/music؛ كل فشل يُوثَّق في note_ar
    ولا يرفع استثناءً (مزامنة الضربات تحسين اختياري لا أساس للريندر)."""
    music = Path(music_path)
    empty: Dict[str, Any] = {"beats_sec": [], "bpm": None, "source": "empty", "note_ar": ""}
    if not music.is_file():
        return {**empty, "note_ar": "ملف الموسيقى غير موجود — القوالب بلا مزامنة ضربات"}
    if not force:
        cached = _read_cache(music)
        if cached:
            return {**cached, "source": "cache", "note_ar": ""}
    if not HYPERFRAMES_BIN.is_file():
        return {**empty, "note_ar": "hyperframes CLI غير مثبت (node_modules/.bin/hyperframes مفقود)"}
    try:
        proc = subprocess.run(
            [str(HYPERFRAMES_BIN), "beats", str(music)],
            capture_output=True, text=True, timeout=120,
            env={**__import__("os").environ, **local_chromium_env()},
            cwd=str(ROOT))
    except (subprocess.SubprocessError, OSError) as exc:
        return {**empty, "note_ar": f"فشل تشغيل hyperframes beats فعلياً: {type(exc).__name__}"}
    out = (proc.stdout or "") + (proc.stderr or "")
    parsed: Dict[str, Any] = {}
    if "{" in out:
        try:
            parsed = json.loads(out[out.find("{"):out.rfind("}") + 1])
        except json.JSONDecodeError:
            parsed = {}
    beats_raw = parsed.get("beats") or parsed.get("beats_sec") or parsed.get("beats_sec_list")
    beats: List[float] = []
    if isinstance(beats_raw, list):
        for b in beats_raw:
            try:
                v = float(b if not isinstance(b, dict) else (b.get("t") or b.get("time") or b.get("sec")))
                if v >= 0:
                    beats.append(round(v, 3))
            except (TypeError, ValueError):
                continue
        beats.sort()
    if proc.returncode != 0 or not beats:
        return {**empty,
                "note_ar": f"hyperframes beats لم يُرجع ضربات صالحة (exit {proc.returncode}) — قوالب بلا مزامنة"}
    result: Dict[str, Any] = {
        "beats_sec": beats[:2000],
        "bpm": parsed.get("bpm") or parsed.get("tempo"),
        "source": "hyperframes-beats",
        "note_ar": "",
        "analyzed_at_iso": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "music": music.name,
    }
    try:
        _cache_path(music).write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass  # الكاش تحسين فقط — النتيجة صالحة بلا كتابة
    return result


if __name__ == "__main__":
    import sys

    target = sys.argv[1] if len(sys.argv) > 1 else "media/music"
    print(json.dumps({"target": target, "bin_exists": HYPERFRAMES_BIN.is_file()}, ensure_ascii=False))
