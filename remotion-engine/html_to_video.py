#!/usr/bin/env python3
"""
html_to_video.py — لقطات HTML → فيديو MP4 حتمي (P5).
===========================================================
النمط مُقتبس من wx4766/html-to-video: رندر حتمي — سعي إلى كل إطار
(seek-to-t) عبر Playwright ثم لقطة شاشة، ثم ترميز الإطارات بـ ffmpeg.
لا GPU ولا بناء — يعمل على اللابتوب كما هو (Rule 10: أدوات مجانية).

المرجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §5 (P5) —
تكامل سلسلة اللقطات الموجودة (Playwright + بطاقات الرادار/الشموع) مع الفيديو.

الحتمية (جوهر النمط):
- Web Animations API: document.getAnimations() تجمّد كل حركات CSS/تحويلات
  DOM عند الزمن المطلوب (a.pause + a.currentTime = t) — نفس الإطار يعطي
  نفس البكسل دائماً.
- ساعة مرفوعة: performance.now/Date.now تُعاد توجيهها للزمن المجمّد حتى
  تكون حلقات requestAnimationFrame المبنية على الوقت حتمية أيضاً.

الاستخدام (على اللابتوب):
  python3 remotion-studio/html_to_video.py --html card.html \
      --width 1080 --height 1350 --duration 5 --fps 30 \
      --out assets/rendered/card_video.mp4
  # مع صوت (المدة النهائية = مدة الصوت الفعلية عبر ffprobe):
  python3 remotion-studio/html_to_video.py --html card.html --audio \
      assets/voiceovers/vo.mp3 --out assets/rendered/card_video.mp4

الملفات:
  الإطارات المؤقتة في assets/rendered/.tmp_frames_<stem>/ وتُحذف بعد
  الترميز (بقيّة عبر --keep-frames).
"""
from __future__ import annotations

import argparse
import math
import shutil
import subprocess
import sys
from pathlib import Path

STUDIO = Path(__file__).resolve().parent

# ساعة مرفوعة + تجميد حركات CSS/ألوان DOM عند زمن محدد — حتمية كاملة.
FREEZE_CLOCK_JS = """
(() => {
  const REAL = performance.now();
  let FROZEN_MS = 0;
  performance.now = () => REAL + FROZEN_MS;
  const realNow = Date.now;
  Date.now = () => realNow() + FROZEN_MS;
  window.__setFrozenMs = (ms) => { FROZEN_MS = ms; };
})();
"""


def probe_duration(media_path: Path) -> float:
    """ffprobe مدة الملف بالثواني (0 إذا غير صالح) — نفس منطق produce_ad.py."""
    try:
        out = subprocess.check_output(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
             '-of', 'default=noprint_wrappers=1:nokey=1', str(media_path)],
            text=True, timeout=10,
        ).strip()
        return max(float(out), 0.0)
    except Exception:
        return 0.0


def check_environment() -> None:
    """فشل مبكر برسائل عربية واضحة إذا كانت الأدوات ناقصة (لا تخمين)."""
    try:
        import playwright  # noqa: F401
    except ImportError:
        raise RuntimeError(
            "Playwright غير مثبت — نفّذ على اللابتوب: pip install playwright && playwright install chromium")
    if shutil.which('ffmpeg') is None:
        raise RuntimeError("ffmpeg غير متاح في PATH — الرندر يتطلب ffmpeg (مجاني ومفتوح)")


def render_frames(html_path: Path, frames_dir: Path, width: int, height: int,
                  fps: int, total_frames: int, selector: str | None) -> None:
    """سعي إلى كل إطار + لقطة شاشة — الحتمية عبر تجميد الأنيميشن والساعة."""
    from playwright.sync_api import sync_playwright

    html = html_path.read_text(encoding='utf-8')
    frames_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        page.set_content(html, wait_until="networkidle")
        page.add_init_script(FREEZE_CLOCK_JS)
        # إعادة تجميد الساعة بعد set_content (init script يعمل قبل DOM — نضمن التركيب).
        page.evaluate(FREEZE_CLOCK_JS)

        for frame_idx in range(total_frames):
            t_ms = frame_idx * 1000.0 / fps
            page.evaluate(
                """(tMs) => {
                    if (window.__setFrozenMs) window.__setFrozenMs(tMs);
                    document.getAnimations({ subtree: true }).forEach((a) => {
                        a.pause();
                        a.currentTime = tMs;
                    });
                }""",
                t_ms,
            )
            target = page.locator(selector) if selector else page
            out_png = frames_dir / f"frame_{frame_idx:05d}.png"
            if selector:
                target.first.screenshot(path=str(out_png), type="png")
            else:
                page.screenshot(path=str(out_png), type="png")
            if frame_idx % (fps * 2) == 0 or frame_idx == total_frames - 1:
                print(f"  ⏱ إطار {frame_idx + 1}/{total_frames} (t={t_ms / 1000:.2f}s)", flush=True)
        browser.close()


def encode_frames(frames_dir: Path, out_path: Path, fps: int, audio_path: Path | None) -> None:
    """ترميز الإطارات → MP4 (H.264) + دمج الصوت إن وُجد (بدون ادعاءات)."""
    cmd = [
        'ffmpeg', '-y', '-framerate', str(fps),
        '-i', str(frames_dir / 'frame_%05d.png'),
    ]
    if audio_path:
        cmd += ['-i', str(audio_path), '-c:a', 'aac', '-b:a', '160k', '-shortest']
    cmd += ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart',
            str(out_path)]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    if result.returncode != 0:
        print(result.stdout[-800:], flush=True)
        print(result.stderr[-800:], file=sys.stderr, flush=True)
        raise RuntimeError(f"فشل ترميز ffmpeg (exit {result.returncode})")


def render_html_to_video(html_path: Path, out_path: Path, width: int, height: int,
                         fps: int, duration_sec: float | None,
                         audio_path: Path | None, selector: str | None,
                         keep_frames: bool) -> Path:
    """الخط الكامل: HTML → إطارات لقطة → MP4. المدة من الصوت إن وُجد وإلا --duration."""
    check_environment()
    if not html_path.exists():
        raise RuntimeError(f"ملف HTML غير موجود — {html_path}")
    if audio_path is not None:
        if not audio_path.exists():
            raise RuntimeError(f"ملف الصوت غير موجود — {audio_path}")
        audio_dur = probe_duration(audio_path)
        if audio_dur < 1.0:
            raise RuntimeError(f"مدة الصوت غير صالحة ({audio_dur}s) — لا تخمين (Rule 27)")
        duration_sec = audio_dur
    if not duration_sec or duration_sec <= 0:
        raise RuntimeError("المدة مطلوبة: --duration بالثواني أو --audio (المدة من الصوت)")

    total_frames = max(int(math.ceil(duration_sec * fps)), 2)
    frames_dir = out_path.parent / f".tmp_frames_{out_path.stem}"
    print(f"🎬 HTML → فيديو: {html_path.name} — {total_frames} إطاراً "
          f"({duration_sec:.2f}s × {fps}fps) @ {width}×{height}", flush=True)

    try:
        render_frames(html_path, frames_dir, width, height, fps, total_frames, selector)
        encode_frames(frames_dir, out_path, fps, audio_path)
    finally:
        if not keep_frames:
            shutil.rmtree(frames_dir, ignore_errors=True)

    if not out_path.exists() or out_path.stat().st_size < 5000:
        raise RuntimeError(f"الملف الناتج غير موجود أو تالف — {out_path}")
    print(f"✅ الفيديو: {out_path} ({out_path.stat().st_size // 1024} KB)", flush=True)
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="لقطات HTML → فيديو MP4 حتمي (P5)")
    parser.add_argument('--html', required=True, help='ملف HTML (بطاقة رادار/شموع...)')
    parser.add_argument('--out', default='assets/rendered/html_video.mp4', help='مسار MP4 الناتج')
    parser.add_argument('--width', type=int, default=1080, help='عرض الشاشة')
    parser.add_argument('--height', type=int, default=1350, help='ارتفاع الشاشة')
    parser.add_argument('--fps', type=int, default=30, help='إطارات في الثانية')
    parser.add_argument('--duration', type=float, help='المدة بالثواني (إلزامية بدون --audio)')
    parser.add_argument('--audio', help='ملف صوتي لدمجه (المدة النهائية = مدته الفعلية)')
    parser.add_argument('--selector', help='محدّد CSS لعنصر محدد بدل كامل الصفحة')
    parser.add_argument('--keep-frames', action='store_true', help='إبقاء الإطارات المؤقتة')
    args = parser.parse_args()

    out_path = Path(args.out)
    if not out_path.is_absolute():
        out_path = STUDIO / out_path
    out_path.parent.mkdir(parents=True, exist_ok=True)
    audio_path = Path(args.audio) if args.audio else None

    try:
        render_html_to_video(
            html_path=Path(args.html), out_path=out_path,
            width=args.width, height=args.height, fps=args.fps,
            duration_sec=args.duration, audio_path=audio_path,
            selector=args.selector, keep_frames=args.keep_frames,
        )
        return 0
    except RuntimeError as e:
        print(f"❌ {e}", file=sys.stderr, flush=True)
        return 2


if __name__ == '__main__':
    sys.exit(main())
