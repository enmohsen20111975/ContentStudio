#!/usr/bin/env python3
"""
produce_ad.py — Unified ad production pipeline.
================================================
Ties together: voiceover generation + props assembly + Remotion render.

الخط الجديد (مرجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §4ج):
  ① رندر صامت للمراجعة → تحرير scenes JSON يدوياً → ② TTS أخيراً → رندر نهائي واحد:

  python3 produce_ad.py --campaign configs/c.json --silent-first
  python3 produce_ad.py --campaign configs/c.json --silent-first --scenes configs/c.scenes.json
  python3 produce_ad.py --campaign configs/c.json --voice-last --voice ar-EG-ShakirNeural

الصوت إلزامي في الناتج النهائي فقط — لكنه الخطوة الأخيرة في العملية.

Usage (full pipeline — القديم، للتوافق مع build_ads.py):
  python3 produce_ad.py \
    --campaign configs/my_campaign.json \
    --voice ar-EG-ShakirNeural \
    --rate +6% \
    --format 9:16 \
    --out assets/rendered/my_ad.mp4

Or step-by-step:
  # 1. Generate voiceover only
  python3 produce_ad.py --voice-only --text "نص الإعلان" --voice ar-EG-ShakirNeural

  # 2. Render only (with existing voiceover)
  python3 produce_ad.py --render-only --composition PromoAdReel \
    --props configs/my_props.json --out assets/rendered/my_ad.mp4

Campaign JSON format (configs/*.json):
{
  "composition": "PromoAdReel",
  "brandName": "دليل الاستثمار",
  "headline": "اكتشف أين تتدفق الأموال الذكية",
  "subheadline": "رادار سيولة لحظي",
  "voiceoverText": "ليه أغلب المتداولين...",
  "scenes": [...],
  "ctaText": "جرّب مجاناً",
  "ctaUrl": "invist.m2y.net",
  "disclaimer": "..."
}
"""
import argparse, json, math, os, subprocess, sys
from pathlib import Path

STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent

# ── Format presets ────────────────────────────────────────────────────
FORMATS = {
    '9:16':  {'width': 1080, 'height': 1920, 'label': 'عمودي (Reels/TikTok/Shorts)'},
    '1:1':   {'width': 1080, 'height': 1080, 'label': 'مربع (Instagram Feed)'},
    '16:9':  {'width': 1920, 'height': 1080, 'label': 'أفقي (YouTube/Facebook)'},
}


def probe_duration(mp3_path: Path) -> float:
    """ffprobe مدة الملف الصوتي بالثواني (0 إذا غير صالح)."""
    try:
        out = subprocess.check_output(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
             '-of', 'default=noprint_wrappers=1:nokey=1', str(mp3_path)],
            text=True, timeout=10,
        ).strip()
        return max(float(out), 0.0)
    except Exception:
        return 0.0


def validate_voiceover(mp3_path: Path, duration_sec: float):
    """تحقق من وجود ملف الصوت وصلاحيته ومدته قبل الرندر. يُوقف بصوت عالٍ عند الفشل."""
    if not mp3_path.exists():
        raise RuntimeError(f"فشل الرندر: ملف التعليق الصوتي غير موجود — {mp3_path}")
    size = mp3_path.stat().st_size
    if size < 2000:
        raise RuntimeError(f"فشل الرندر: ملف التعليق الصوتي تالف أو فارغ ({size} bytes)")
    # أعد قياس المدى عبر ffprobe (أدق من boundary sum)
    real_dur = probe_duration(mp3_path)
    if real_dur < 1.0:
        raise RuntimeError(f"فشل الرندر: مدة التعليق الصوتي غير صالحة ({real_dur}s)")
    return real_dur


def run_voiceover(text: str, voice: str, rate: str, volume: str, out_dir: Path) -> dict:
    """Generate voiceover + subtitles."""
    sys.path.insert(0, str(STUDIO))
    from generate_voiceover import generate
    out_path = out_dir / 'voiceover.mp3'
    result = generate(text, voice, rate, volume, out_path)
    print(f"🎤 Voiceover: {result['engine']} | {result['duration_sec']}s | {len(result['subtitles'])} cues", flush=True)
    return result


def build_props(campaign: dict, voiceover_result: dict | None, duration_frames: int | None = None) -> dict:
    """Build Remotion props from campaign config + voiceover result.
    duration_frames: تجاوز صريح للمدة (يُستخدم في --silent-first من مجموع المشاهد)."""
    comp = campaign.get('composition', 'PromoAdReel')
    fps = 30
    dur_frames = 450  # default 15s
    if duration_frames is not None:
        dur_frames = duration_frames
    elif voiceover_result:
        dur_frames = max(int(math.ceil(voiceover_result['duration_sec'] * fps)), 150)

    if comp == 'PromoAdReel':
        # الموسيقى: تُمرَّر من إعدادات الحملة. لا ندّعي Audio Mixing غير منفذ.
        bg_music = campaign.get('bgMusicUrl')
        bg_vol = float(campaign.get('bgMusicVolume', 0.15)) if campaign.get('bgMusicVolume') is not None else 0.15
        if bg_music:
            music_path = STUDIO / 'public' / bg_music
            if not music_path.exists():
                bg_music = None  # الملف غير موجود فعلياً — لا ندّعي ما ليس منفذاً
        return {
            'brandName': campaign.get('brandName', 'دليل الاستثمار'),
            'logoUrl': 'logo-square.png',
            'headline': campaign.get('headline', ''),
            'subheadline': campaign.get('subheadline', ''),
            'scenes': campaign.get('scenes', []),
            'ctaText': campaign.get('ctaText', 'جرّب مجاناً'),
            'ctaUrl': campaign.get('ctaUrl', 'invist.m2y.net'),
            'disclaimer': campaign.get('disclaimer', ''),
            'voiceoverUrl': 'voiceover.mp3' if voiceover_result else None,
            'voiceoverDurationSec': voiceover_result['duration_sec'] if voiceover_result else None,
            'bgMusicUrl': bg_music,
            'bgMusicVolume': bg_vol,
            'subtitles': voiceover_result['subtitles'] if voiceover_result else [],
            'durationInFrames': dur_frames,
        }
    elif comp == 'TikTokRadarAdReel':
        return {
            'marketCode': campaign.get('marketCode', 'EGX'),
            'marketNameAr': campaign.get('marketNameAr', 'البورصة المصرية'),
            'hookTitle': campaign.get('headline', ''),
            'dateStr': campaign.get('dateStr', ''),
            'scannedCount': campaign.get('scannedCount', 0),
            'activeCount': campaign.get('activeCount', 0),
            'trapsCount': campaign.get('trapsCount', 0),
            'top3': campaign.get('top3', []),
            'durationInFrames': dur_frames,
            'subtitles': voiceover_result['subtitles'] if voiceover_result else [],
        }
    elif comp == 'LessonReel':
        # مشاهد تعليمية كاملة (whiteboard) + voiceover + subtitles.
        return {
            'brandName': campaign.get('brandName', 'أكاديمية دليل الاستثمار'),
            'logoUrl': campaign.get('logoUrl', 'logo-square.png'),
            'lessonTitle': campaign.get('lessonTitle', ''),
            'lessonSummary': campaign.get('lessonSummary', ''),
            'lessonIcon': campaign.get('lessonIcon', '📚'),
            'scenes': campaign.get('scenes', []),
            'quiz': campaign.get('quiz'),
            'ctaText': campaign.get('ctaText', 'تابع الدروس'),
            'ctaUrl': campaign.get('ctaUrl', 'invist.m2y.net'),
            'disclaimer': campaign.get('disclaimer', ''),
            'voiceoverUrl': 'voiceover.mp3' if voiceover_result else None,
            'voiceoverDurationSec': voiceover_result['duration_sec'] if voiceover_result else None,
            'subtitles': voiceover_result['subtitles'] if voiceover_result else [],
            'durationInFrames': dur_frames,
        }
    elif comp == 'TradingAnalysisReel':
        # بيانات رادار فعلية + voiceover + subtitles (لا اختراع لشموع/أسعار).
        props = {k: v for k, v in campaign.items() if k not in ('composition', 'voiceoverText')}
        props['voiceoverUrl'] = 'voiceover.mp3' if voiceover_result else None
        props['voiceoverDurationSec'] = voiceover_result['duration_sec'] if voiceover_result else None
        props['subtitles'] = voiceover_result['subtitles'] if voiceover_result else []
        props['durationInFrames'] = dur_frames
        return props
    elif comp == 'SceneReel':
        # المشاهد الموحدة (نمط CapCut) — بنية {scenes, settings}.
        return {
            'scenes': campaign.get('scenes', []),
            'settings': campaign.get('settings'),
            'voiceoverUrl': 'voiceover.mp3' if voiceover_result else None,
            'voiceoverDurationSec': voiceover_result['duration_sec'] if voiceover_result else None,
            'subtitles': voiceover_result['subtitles'] if voiceover_result else [],
            'durationInFrames': dur_frames,
        }
    else:
        # Pass-through for RadarPulseReel / WinningTradeReel
        return campaign.get('props', campaign)


def render(composition: str, props_path: Path, out_path: Path, fmt: str = '9:16'):
    """Run Remotion render via render-reel.mjs."""
    fmt_info = FORMATS.get(fmt, FORMATS['9:16'])
    # render-reel.mjs uses npx remotion render which accepts width/height via CLI
    concurrency = max(1, os.cpu_count() // 2)
    cmd = [
        sys.executable.replace('python', 'node') if False else 'node',
        str(STUDIO / 'render-reel.mjs'),
        '--composition', composition,
        '--props', str(props_path),
        '--out', str(out_path),
    ]
    # The width/height are set in Root.tsx; for multi-format we need a separate approach.
    # For now, the default is 1080×1920 (9:16). Multi-format requires per-format compositions.
    print(f"🎬 Rendering {composition} → {out_path} ({fmt})", flush=True)
    result = subprocess.run(cmd, cwd=str(STUDIO), timeout=1800, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stdout, flush=True)
        print(result.stderr, file=sys.stderr, flush=True)
        raise RuntimeError(f"Render failed (exit {result.returncode})")
    print(result.stdout, flush=True)
    print(f"✅ Render complete: {out_path} ({out_path.stat().st_size} bytes)", flush=True)


def produce(campaign_path: Path, voice: str, rate: str, volume: str, fmt: str, out_path: Path):
    """Full pipeline: campaign JSON → voiceover → props → render.
    التعليق الصوتي إلزامي — لا يُنتج إعلان صامت."""
    campaign = json.loads(campaign_path.read_text(encoding='utf-8'))
    comp = campaign.get('composition', 'PromoAdReel')

    # 1. التعليق الصوتي إلزامي — لا نص يعني لا إعلان.
    vo_text = campaign.get('voiceoverText', '').strip()
    if not vo_text:
        raise RuntimeError('فشل الرندر: الحملة لا تحتوي على نص تعليق صوتي — التعليق الصوتي إلزامي')

    vo_out = out_path.parent / f'{out_path.stem}_vo'
    vo_out.mkdir(parents=True, exist_ok=True)
    try:
        vo_result = run_voiceover(vo_text, voice, rate, volume, vo_out)
    except Exception as e:
        # فشل TTS → أوقف الرندر وأظهر الخطأ بوضوح. لا تكمل بصمت.
        raise RuntimeError(f'فشل توليد التعليق الصوتي ({voice}): {str(e)[:200]} — تم إيقاف الرندر')

    # تحقق من وجود ملف الصوت وصلاحيته ومدته قبل الرندر.
    vo_mp3 = Path(vo_result['mp3_path'])
    real_dur = validate_voiceover(vo_mp3, vo_result['duration_sec'])
    vo_result['duration_sec'] = real_dur
    print(f"✅ Voiceover validated: {real_dur:.2f}s | {vo_mp3.stat().st_size} bytes", flush=True)

    # انسخ الصوت إلى studio public/ ليعبر عنه Remotion staticFile
    import shutil
    pub_vo = STUDIO / 'public' / 'voiceover.mp3'
    shutil.copy2(vo_mp3, pub_vo)
    # تحقق من وجود ملف الموسيقى فعلياً عند تفعيلها (يتم داخل build_props)

    # 2. Build props
    props = build_props(campaign, vo_result)
    props_path = out_path.parent / f'{out_path.stem}_props.json'
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"📋 Props: {props_path}", flush=True)

    # 3. Render
    try:
        render(comp, props_path, out_path, fmt)
    finally:
        # تنظيف voiceover من public/ (محفوظ في assets)
        try: pub_vo.unlink()
        except: pass

    # 4. تحقق من الملف الناتج
    if not out_path.exists() or out_path.stat().st_size < 5000:
        raise RuntimeError(f'فشل الرندر: الملف الناتج غير موجود أو تالف — {out_path}')

    print(f"\n{'='*60}", flush=True)
    print(f"✅ AD PRODUCED: {out_path}", flush=True)
    print(f"   Composition: {comp}", flush=True)
    print(f"   Format: {fmt} ({FORMATS[fmt]['label']})", flush=True)
    print(f"   Voice: {vo_result['engine']} ({real_dur:.2f}s)", flush=True)
    print(f"   Size: {out_path.stat().st_size // 1024} KB", flush=True)
    print(f"{'='*60}", flush=True)


def compute_silent_duration_frames(campaign: dict, fps: int = 30) -> int:
    """المدة الصامتة = مجموع durationSec للمشاهد × fps (نفس معادلة
    totalDurationSec في scene.schema.ts — يجب أن تبقى متطابقة).
    المشهد الناقص المدة = 3 ثوانٍ. حد أدنى 150 إطاراً (5 ثوانٍ)."""
    scenes = campaign.get('scenes') or []
    total_sec = sum(max(float(s.get('durationSec', 3) or 3), 0.1) for s in scenes if isinstance(s, dict))
    if total_sec <= 0:
        total_sec = 15.0  # لا مشاهد ذات مدد → افتراضي 15 ثانية (بدون ادعاء دقة)
    return max(int(math.ceil(total_sec * fps)), 150)


def ensure_screenshots(campaign: dict, scenes_path: Path | None = None, force: bool = False) -> None:
    """④ v4 — مشاهد اللقطة الحية: التقاط صفحات المنصة بـ Playwright قبل الرندر.
    - المسار من ملف المشاهد مسار داخلي فقط (منع SSRF من التصميم).
    - Rule 27: أي فشل التقاط يوقف الرندر — لا صورة بديلة وهمية أبداً.
    - إن وُجد ملف مشاهد خارجي تُحدَّث فيه حقول image (نمط التحرير CapCut)."""
    scenes = campaign.get('scenes') or []
    targets = [s for s in scenes if isinstance(s, dict) and s.get('type') == 'screenshot']
    if not targets:
        return
    from capture_screens import capture_all, validate_capture_path, write_back
    for sc in targets:
        cap = sc.get('capture') or {}
        err = validate_capture_path(str(cap.get('path') or ''))
        if err:
            raise RuntimeError(f'مشهد اللقطة «{sc.get("id")}»: {err}')
    base_url = os.environ.get('SCREEN_BASE_URL', 'http://127.0.0.1:3000')
    print(f'⚙ مشاهد لقطة حية: {len(targets)} — بدء الالتقاط من {base_url} ...', flush=True)
    ok, failed = capture_all(targets, base_url, force=force)
    if failed:
        raise RuntimeError(
            f'فشل التقاط مشاهد اللقطات الحية: {", ".join(failed)} — الرندر موقوف (لا بديل وهمي Rule 27)'
        )
    if scenes_path and scenes_path.exists():
        write_back(scenes_path, targets)
    print(f'✓ اللقطات الحية جاهزة ({ok}).', flush=True)


def produce_silent_first(campaign_path: Path, fmt: str, out_path: Path,
                         scenes_path: Path | None = None, force_screens: bool = False):
    """① رندر صامت للمراجعة — بدون تعليق صوتي، قبل كتابة النص الصوتي.
    المدة من مجموع مدد المشاهد. props تُكتب بجانب المخرجات لتُحرَّر
    يدوياً في Remotion Studio (نمط CapCut) قبل خطوة الصوت الأخيرة."""
    campaign = json.loads(campaign_path.read_text(encoding='utf-8'))
    comp = campaign.get('composition', 'PromoAdReel')

    # ملف مشاهد خارجي (ناتج التحرير اليدوي) يستبدل مشاهد الحملة.
    if scenes_path:
        scenes_doc = json.loads(scenes_path.read_text(encoding='utf-8'))
        campaign['scenes'] = scenes_doc.get('scenes', scenes_doc)

    ensure_screenshots(campaign, scenes_path, force=force_screens)

    dur_frames = compute_silent_duration_frames(campaign)
    props = build_props(campaign, None, duration_frames=dur_frames)
    props_path = out_path.parent / f'{out_path.stem}_props.json'
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"📋 Props (مراجعة صامتة): {props_path}", flush=True)

    render(comp, props_path, out_path, fmt)

    if not out_path.exists() or out_path.stat().st_size < 5000:
        raise RuntimeError(f'فشل الرندر: الملف الناتج غير موجود أو تالف — {out_path}')

    print(f"\n{'='*60}", flush=True)
    print(f"✅ مراجعة صامتة (بلا صوت): {out_path}", flush=True)
    print(f"   المدة: {dur_frames / 30:.1f} ثانية — الصوت سيُضاف في --voice-last", flush=True)
    print(f"   حرّر المشاهد في Remotion Studio ثم نفّذ --voice-last للرندر النهائي", flush=True)
    print(f"{'='*60}", flush=True)


def produce_voice_last(campaign_path: Path, voice: str, rate: str, volume: str,
                       fmt: str, out_path: Path, scenes_path: Path | None = None,
                       force_screens: bool = False):
    """③ TTS أخيراً → رندر نهائي واحد. المدة تُحتسب من مدة الصوت
    الفعلية (ffprobe): durationInFrames = ceil(duration × 30)."""
    import shutil
    campaign = json.loads(campaign_path.read_text(encoding='utf-8'))
    comp = campaign.get('composition', 'PromoAdReel')

    if scenes_path:
        scenes_doc = json.loads(scenes_path.read_text(encoding='utf-8'))
        campaign['scenes'] = scenes_doc.get('scenes', scenes_doc)

    ensure_screenshots(campaign, scenes_path, force=force_screens)

    # التعليق الصوتي إلزامي في الرندر النهائي — لا نص يعني لا إعلان نهائي.
    vo_text = campaign.get('voiceoverText', '').strip()
    if not vo_text:
        raise RuntimeError('فشل الرندر النهائي: الحملة لا تحتوي على نص تعليق صوتي — التعليق الصوتي إلزامي في الرندر النهائي')

    vo_out = out_path.parent / f'{out_path.stem}_vo'
    vo_out.mkdir(parents=True, exist_ok=True)
    try:
        vo_result = run_voiceover(vo_text, voice, rate, volume, vo_out)
    except Exception as e:
        raise RuntimeError(f'فشل توليد التعليق الصوتي ({voice}): {str(e)[:200]} — تم إيقاف الرندر')

    vo_mp3 = Path(vo_result['mp3_path'])
    real_dur = validate_voiceover(vo_mp3, vo_result['duration_sec'])
    vo_result['duration_sec'] = real_dur
    print(f"✅ Voiceover validated: {real_dur:.2f}s | {vo_mp3.stat().st_size} bytes", flush=True)

    pub_vo = STUDIO / 'public' / 'voiceover.mp3'
    shutil.copy2(vo_mp3, pub_vo)

    # المدة من الصوت الفعلي — ceil(duration × 30) (§1 من وثيقة الاقتراض).
    dur_frames = max(int(math.ceil(real_dur * 30)), 150)
    props = build_props(campaign, vo_result, duration_frames=dur_frames)
    props_path = out_path.parent / f'{out_path.stem}_props.json'
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"📋 Props (نهائي): {props_path}", flush=True)

    try:
        render(comp, props_path, out_path, fmt)
    finally:
        try: pub_vo.unlink()
        except: pass

    if not out_path.exists() or out_path.stat().st_size < 5000:
        raise RuntimeError(f'فشل الرندر: الملف الناتج غير موجود أو تالف — {out_path}')

    print(f"\n{'='*60}", flush=True)
    print(f"✅ AD PRODUCED (رندر نهائي واحد): {out_path}", flush=True)
    print(f"   Composition: {comp}", flush=True)
    print(f"   Format: {fmt} ({FORMATS[fmt]['label']})", flush=True)
    print(f"   Voice: {vo_result['engine']} ({real_dur:.2f}s)", flush=True)
    print(f"   Size: {out_path.stat().st_size // 1024} KB", flush=True)
    print(f"{'='*60}", flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Unified ad production pipeline')
    parser.add_argument('--campaign', help='Campaign JSON path')
    parser.add_argument('--voice', default='ar-EG-ShakirNeural', help='Voice ID')
    parser.add_argument('--rate', default='+0%', help='Speech rate')
    parser.add_argument('--volume', default='+0%', help='Volume adjustment')
    parser.add_argument('--format', default='9:16', choices=list(FORMATS.keys()), help='Output format')
    parser.add_argument('--out', default='assets/rendered/ad.mp4', help='Output MP4 path')
    # Step-by-step modes
    parser.add_argument('--voice-only', action='store_true', help='Generate voiceover only')
    parser.add_argument('--render-only', action='store_true', help='Render only (skip voiceover)')
    # الخط الجديد (Borrowing List §4ج): صامت أولاً ← تحرير يدوي ← صوت أخيراً
    parser.add_argument('--silent-first', action='store_true',
                        help='رندر صامت للمراجعة (بدون صوت) — المدة من مجموع مدد المشاهد')
    parser.add_argument('--voice-last', action='store_true',
                        help='TTS أخيراً → رندر نهائي واحد — المدة من مدة الصوت الفعلية')
    parser.add_argument('--scenes', help='ملف مشاهد خارجي (ناتج التحرير) يستبدل مشاهد الحملة')
    parser.add_argument('--force-screens', action='store_true',
                        help='إعادة التقاط اللقطات الحية حتى لو وُجدت (مشاهد screenshot)')
    parser.add_argument('--text', help='Voiceover text (for --voice-only)')
    parser.add_argument('--composition', default='PromoAdReel', help='Composition ID')
    parser.add_argument('--props', help='Props JSON path (for --render-only)')
    args = parser.parse_args()

    out_path = (STUDIO / args.out).resolve() if not Path(args.out).is_absolute() else Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    scenes_path = Path(args.scenes) if args.scenes else None

    if args.voice_only:
        if not args.text:
            parser.error('--text required for --voice-only')
        result = run_voiceover(args.text, args.voice, args.rate, args.volume, out_path.parent)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif args.render_only:
        if not args.props:
            parser.error('--props required for --render-only')
        render(args.composition, Path(args.props), out_path, args.format)
    elif args.silent_first:
        if not args.campaign:
            parser.error('--campaign required for --silent-first')
        produce_silent_first(Path(args.campaign), args.format, out_path, scenes_path,
                             force_screens=args.force_screens)
    elif args.voice_last:
        if not args.campaign:
            parser.error('--campaign required for --voice-last')
        produce_voice_last(Path(args.campaign), args.voice, args.rate, args.volume,
                           args.format, out_path, scenes_path, force_screens=args.force_screens)
    elif args.campaign:
        produce(Path(args.campaign), args.voice, args.rate, args.volume, args.format, out_path)
    else:
        parser.error('Either --campaign or --voice-only/--render-only required')
