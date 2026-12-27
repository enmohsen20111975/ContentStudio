"""core/marketing/thumbnail_gen.py — مولّد الأغلفة التجارية (Wave 4 — المخرج 4.3).
================================================================================
يولّد thumbnail.png احترافي لكل عنصر إنتاج:
  - 1080×1920 (ريلز) / 1280×720 (يوتيوب) / 1080×1080 (سوشيال مربع).
المسار الأساسي: ffmpeg frame grab سريع من الفيديو المُنتَج (0 VRAM) مع طبقة
تدرّج هوية الاستوديو — والمسار الاحتياطي render-still.mjs عند توفر props
(نفس محرك Remotion). كل فشل رسالة عربية صادقة (Rule 27) — بلا صورة وهمية.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any, Dict, Optional

ROOT = Path(__file__).resolve().parent.parent.parent
THUMB_SIZES = {
    "9:16": (1080, 1920),
    "16:9": (1280, 720),
    "1:1": (1080, 1080),
}


def _probe_duration(mp4: Path) -> float:
    try:
        out = subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(mp4)],
            text=True, timeout=15)
        return max(float(out.strip() or 0), 0.0)
    except (subprocess.SubprocessError, ValueError):
        return 0.0


def _ffmpeg_grab(mp4: Path, out_png: Path, size: tuple[int, int], at_sec: float) -> bool:
    """لقطة إطار حقيقية بتدرّج هوية (emerald→teal شفاف) — ffmpeg فقط، 0 VRAM."""
    w, h = size
    grad = f"drawbox=x=0:y=ih-{int(h * 0.38)}:w=iw:h={int(h * 0.38)}:color=black@0.35:t=fill"
    cmd = [
        "ffmpeg", "-y", "-ss", f"{at_sec:.2f}", "-i", str(mp4), "-frames:v", "1",
        "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,"
               f"crop={w}:{h},{grad}",
        "-q:v", "2", str(out_png),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    except (subprocess.SubprocessError, FileNotFoundError):
        return False
    return proc.returncode == 0 and out_png.exists() and out_png.stat().st_size > 10_000


def _remotion_still(props_path: Path, out_png: Path, composition: str, frame: int) -> bool:
    """مسار احتياطي: render-still.mjs من نفس محرك Remotion (يحتاج props جاهزة)."""
    if not props_path.is_file():
        return False
    try:
        proc = subprocess.run(
            ["node", "render-still.mjs", "--composition", composition,
             "--props", str(props_path), "--frame", str(max(frame, 0)),
             "--out", str(out_png)],
            cwd=str(ROOT / "remotion-engine"), capture_output=True, text=True, timeout=300)
    except (subprocess.SubprocessError, FileNotFoundError):
        return False
    return proc.returncode == 0 and out_png.exists() and out_png.stat().st_size > 10_000


def generate_thumbnail(pdir: Path, aspect: str = "9:16",
                       mp4_name: str = "render.mp4", title_ar: str = "",
                       job_log=None) -> Dict[str, Any]:
    """غلاف PNG حقيقي في مجلد المشروع — ffmpeg أولاً ثم render-still احتياطاً."""
    pdir = Path(pdir)
    size = THUMB_SIZES.get(aspect, THUMB_SIZES["9:16"])
    mp4 = pdir / mp4_name
    if not mp4.is_file():
        raise ValueError(f"لا فيديو لاستخراج الغلاف منه: {mp4.name} في {pdir.name}")
    out_png = pdir / "thumbnail.png"
    duration = _probe_duration(mp4)
    at_sec = min(max(duration * 0.12, 0.4), max(duration - 0.3, 0.5)) if duration > 1.0 else 0.5
    if job_log:
        job_log(f"توليد الغلاف {size[0]}×{size[1]} من إطار ثانية {at_sec:.1f}…", 88)
    if _ffmpeg_grab(mp4, out_png, size, at_sec):
        mode = "ffmpeg-frame-grab"
    else:
        props = pdir / "render-props.json"
        comp = "SceneReel" if aspect == "9:16" else "LectureVideo16x9"
        if not _remotion_still(props, out_png, comp, 0):
            raise RuntimeError(
                "فشل توليد الغلاف: ffmpeg وتطبيق render-still كلاهما غير متاحين — "
                "لا غلاف وهمي؛ راجع ffmpeg ثم أعد المحاولة")
        mode = "remotion-still"
    return {
        "ok": True,
        "file": out_png.name,
        "mode": mode,
        "size": list(size),
        "url_rel": f"{pdir.name}/thumbnail.png",
        "bytes": out_png.stat().st_size,
        "title_ar": title_ar,
    }


def kit_thumbnail_entry(kit: Dict[str, Any], pdir: Path) -> Optional[Dict[str, Any]]:
    """معلومة الغلاف كما تُخزن داخل publish_kit.json."""
    f = pdir / "thumbnail.png"
    if not f.is_file():
        return None
    return {"file": "thumbnail.png", "bytes": f.stat().st_size,
            "size": kit.get("thumbnail_size") or [1080, 1920]}


if __name__ == "__main__":
    print(json.dumps({"sizes": {k: list(v) for k, v in THUMB_SIZES.items()}},
                     ensure_ascii=False, indent=2))
