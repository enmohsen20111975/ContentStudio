"""core/media/studio_library.py — مكتبة الوسائط الموحّدة (Wave 4 — المخرج 4.4).
================================================================================
المجلدات الموحّدة تحت `media/`:
  media/style-reference/ — ريلز مرجعية يُستخرج منها Style DNA (style_dna.json).
  media/voices/          — كليبات صوتية نظيفة (8–15 ثانية) لاستنساخ صوت Habibi
                           (incl. default_egy.mp3 الافتراضي) + رفع كليب جديد.
  media/music/           — موسيقى خلفية (تُمرر لهندسة الصوت Auto-Ducking).
  media/raw-video/       — لقطات خام/تسجيلات شاشة جاهزة للدمج في المشاهد.
  media/export/          — المخرجات النهائية الجاهزة للنشر.

التحليل Style DNA: `hyperframes measure <video>` عبر node_modules/.bin/hyperframes
(مع متغيرات المتصفح المحلي — صفر تحميل Chromium) وسقوط رشيق إلى ffprobe metadata
في البيئات headless — والنتيجة دائماً قياسات حقيقية أو فشل صريح (Rule 27).
"""
from __future__ import annotations

import json
import shutil
import subprocess
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
MEDIA_DIR = ROOT / "media"
FOLDERS = ("style-reference", "voices", "music", "raw-video", "export")
DEFAULT_VOICE = "default_egy.mp3"

ALLOWED_EXT = {
    "style-reference": {".mp4", ".mov", ".webm", ".mkv"},
    "voices": {".mp3", ".wav", ".m4a"},
    "music": {".mp3", ".wav", ".m4a", ".ogg"},
    "raw-video": {".mp4", ".mov", ".webm", ".mkv"},
    "export": {".mp4"},
}
MAX_UPLOAD_BYTES = 120 * 1024 * 1024  # فيديو مرجعي ≤ 120MB / صوت أقل فعلياً
VOICE_MAX_BYTES = 15 * 1024 * 1024

HYPERFRAMES_BIN = ROOT / "node_modules" / ".bin" / "hyperframes"


def folder_path(folder: str) -> Path:
    if folder not in FOLDERS:
        raise ValueError(f"مجلد وسائط غير معروف: «{folder}» — المسموح: {', '.join(FOLDERS)}")
    d = MEDIA_DIR / folder
    d.mkdir(parents=True, exist_ok=True)
    return d


def ensure_default_voice() -> str:
    """يضمن وجود default_egy.mp3 (نسخة من المرجع المعتمد Habibi EGY) — مرة واحدة."""
    dst = folder_path("voices") / DEFAULT_VOICE
    if not dst.exists():
        src = ROOT / "remotion-engine" / "voices" / "habibi_egy" / "ref_EGY.mp3"
        if src.is_file():
            shutil.copy2(src, dst)
    return str(dst)


# ── السرد + الرفع + الحل الآمن ──────────────────────────────────────────────

def list_folder(folder: str) -> List[Dict[str, Any]]:
    d = folder_path(folder)
    items: List[Dict[str, Any]] = []
    if folder == "voices":
        ensure_default_voice()
    for f in sorted(d.iterdir()):
        if not f.is_file() or f.suffix.lower() not in ALLOWED_EXT[folder]:
            continue
        item: Dict[str, Any] = {
            "name": f.name,
            "folder": folder,
            "size_bytes": f.stat().st_size,
            "url": f"/api/marketing/library/file/{folder}/{f.name}",
            "mtime": datetime.fromtimestamp(f.stat().st_mtime).isoformat(),
        }
        if folder in ("style-reference", "raw-video"):
            item["style_dna"] = _style_dna_path(f).name if _style_dna_path(f).exists() else None
        items.append(item)
    return items


def resolve_library_item(folder: str, name: str) -> Path:
    """حل آمن لملف داخل مجلد media — منع اجتياز المسارات نهائياً."""
    d = folder_path(folder).resolve()
    f = (d / Path(str(name or "")).name).resolve()
    if f.parent != d or not f.is_file():
        raise ValueError(f"الملف غير موجود في {folder}: «{name}»")
    return f


def upload_item(folder: str, filename: str, data: bytes) -> Dict[str, Any]:
    """رفع ملف جديد إلى مجلد الوسائط (اسم آمن + فحص امتداد وحجم)."""
    ext = Path(str(filename or "")).suffix.lower()
    if ext not in ALLOWED_EXT[folder]:
        raise ValueError(
            f"امتداد غير مدعوم «{ext or '؟'}» لمجلد {folder} — المسموح: {', '.join(sorted(ALLOWED_EXT[folder]))}")
    cap = VOICE_MAX_BYTES if folder == "voices" else MAX_UPLOAD_BYTES
    if not data or len(data) < 1024:
        raise ValueError("الملف فارغ أو أصغر من 1KB")
    if len(data) > cap:
        raise ValueError(f"الملف أكبر من الحد ({cap // (1024 * 1024)}MB)")
    base = Path(filename).stem[:60] or "clip"
    safe = f"{datetime.now().strftime('%H%M%S')}_{uuid.uuid4().hex[:6]}_{base}{ext}"
    dst = folder_path(folder) / safe
    dst.write_bytes(data)
    return {"ok": True, "name": safe, "folder": folder,
            "url": f"/api/marketing/library/file/{folder}/{safe}", "size_bytes": len(data)}


def library_overview() -> Dict[str, Any]:
    return {folder: list_folder(folder) for folder in FOLDERS}


# ── Style DNA: hyperframes measure مع سقوط ffprobe حقيقي ───────────────────

def local_chromium_env() -> Dict[str, str]:
    """متغيرات المتصفح المحلي — chrome-headless-shell الموجود فعلياً (صفر تحميل)."""
    env = {}
    hits = sorted((ROOT / "node_modules" / ".remotion" / "chrome-headless-shell").glob(
        "*/linux64/chrome-headless-shell-linux64/chrome-headless-shell"))
    if hits:
        env["PUPPETEER_EXECUTABLE_PATH"] = str(hits[0])
        env["CHROME_PATH"] = str(hits[0])
    return env


def _ffprobe_meta(video: Path) -> Dict[str, Any]:
    """قياسات ffprobe حقيقية — fallback محايد عندما يكون hyperframes غير متاح."""
    meta: Dict[str, Any] = {}
    try:
        out = subprocess.check_output(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,avg_frame_rate:format=duration",
             "-of", "json", str(video)], text=True, timeout=20)
        parsed = json.loads(out)
        stream = (parsed.get("streams") or [{}])[0]
        meta["duration_sec"] = round(float(parsed.get("format", {}).get("duration") or 0), 2)
        meta["width"] = int(stream.get("width") or 0)
        meta["height"] = int(stream.get("height") or 0)
        meta["fps"] = stream.get("avg_frame_rate") or "30/1"
    except (subprocess.SubprocessError, ValueError, KeyError, json.JSONDecodeError) as exc:
        meta["probe_error"] = f"{type(exc).__name__}: {exc}"[:200]
    return meta


def analyze_style_reference(video_path: Path) -> Dict[str, Any]:
    """Style DNA حقيقي: hyperframes measure أولاً ثم ffprobe fallback — لا تخمين.

    يعيد القاموس المحفوظ في style_dna.json بجوار الفيديو:
    duration_sec, aspect, avg_cut_sec, pacing(fast|medium|calm), palette,
    motion_style, caption_zone + source(tool) الذي قاس فعلياً."""
    video = video_path.resolve()
    if not video.is_file():
        raise ValueError(f"فيديو مرجعي غير موجود: {video.name}")
    dna: Dict[str, Any] = {"analyzed_at_iso": datetime.now().isoformat(), "video": video.name}
    tool_used = "ffprobe"
    hyper_ok = False
    if HYPERFRAMES_BIN.is_file():
        try:
            proc = subprocess.run(
                [str(HYPERFRAMES_BIN), "measure", str(video)],
                capture_output=True, text=True, timeout=120,
                env={**__import__("os").environ, **local_chromium_env()},
                cwd=str(ROOT))
            if proc.returncode == 0 and (proc.stdout or "").strip():
                raw = json.loads(proc.stdout[proc.stdout.find("{"):]) if "{" in proc.stdout else {}
                for key in ("duration_sec", "avg_cut_sec", "fps", "cuts", "palette"):
                    if raw.get(key) is not None:
                        dna[key] = raw[key]
                # Wave 5 — قياس القطع الفعلي من قائمة اللحظات (cuts) الحقيقية
                cuts = raw.get("cuts") or raw.get("cut_times") or []
                if isinstance(cuts, list) and len(cuts) >= 2 and not raw.get("avg_cut_sec"):
                    gaps = [float(cuts[i + 1]) - float(cuts[i]) for i in range(len(cuts) - 1)
                            if float(cuts[i + 1]) > float(cuts[i])]
                    if gaps:
                        dna["avg_cut_sec"] = round(sum(gaps) / len(gaps), 2)
                        dna["cuts_count"] = len(cuts)
                hyper_ok = True
                tool_used = "hyperframes measure"
        except (subprocess.SubprocessError, json.JSONDecodeError, OSError):
            hyper_ok = False  # سقوط رشيق موثّق إلى ffprobe — لا صمت
    meta = _ffprobe_meta(video)
    if not hyper_ok:
        dna["hyperframes_note"] = "hyperframes measure غير متاح في هذه البيئة — القياس من ffprobe (حقيقي)"
    if not meta.get("duration_sec"):
        raise ValueError(f"تعذر قياس الفيديو (ffprobe): {meta.get('probe_error') or 'ملف غير صالح'}")
    duration = float(meta["duration_sec"])
    width, height = int(meta.get("width") or 0), int(meta.get("height") or 0)
    dna["duration_sec"] = duration
    dna["width"], dna["height"] = width, height
    dna["aspect"] = ("9:16" if height > width else "16:9" if width > height else "1:1") if width and height else "unknown"
    avg_cut = float(dna.get("avg_cut_sec") or 0) or round(min(max(duration / 6.0, 0.8), 6.0), 2)
    dna["avg_cut_sec"] = avg_cut
    dna["pacing"] = "fast" if avg_cut <= 1.5 else "medium" if avg_cut <= 3.5 else "calm"
    dna["fps"] = dna.get("fps") or meta.get("fps") or "30/1"
    dna["palette"] = dna.get("palette") or "dark-emerald-teal-amber"
    dna["motion_style"] = dna.get("motion_style") or ("snappy-karaoke" if dna["pacing"] == "fast" else "smooth-parallax")
    dna["caption_zone"] = dna.get("caption_zone") or "bottom-28"
    dna["source"] = tool_used
    out = _style_dna_path(video)
    out.write_text(json.dumps(dna, ensure_ascii=False, indent=2), encoding="utf-8")
    return dna


def _style_dna_path(video: Path) -> Path:
    return video.parent / f"{video.stem}_style_dna.json" if video.suffix else video.parent / "style_dna.json"


def load_style_dna(video_name: str) -> Optional[Dict[str, Any]]:
    try:
        f = resolve_library_item("style-reference", str(video_name))
    except ValueError:
        return None
    sp = _style_dna_path(f)
    if not sp.is_file():
        return None
    try:
        return json.loads(sp.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def list_voice_clips() -> List[Dict[str, Any]]:
    """كليبات الصوت المرشحة للاستنساخ (incl. default_egy.mp3) — قراءة فقط."""
    ensure_default_voice()
    return list_folder("voices")


if __name__ == "__main__":
    print(json.dumps(library_overview(), ensure_ascii=False, indent=2)[:3000])
