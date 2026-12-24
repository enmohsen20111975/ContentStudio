#!/usr/bin/env python3
"""
build_ads.py — One-command ad-material factory (v1).
=====================================================
Generalizes prepare_tiktok_ad.py (EGX-only, one-off) into a multi-market,
multi-material production line that feeds Remotion from REAL platform data.

Data source: vps-service/data/radar_cache/radar_last_{MARKET}.json — written
by the live radar pipeline (MarketScheduler SWR cache). Rule 27: if the cache
is missing or stale beyond --max-age days, that market is SKIPPED with a
clear reason — nothing is fabricated.

Borrowed pattern (open source): MoneyPrinterTurbo (harry0703/MoneyPrinterTurbo)
— staged pipeline (brief → voiceover → props → render → verify), mandatory
voiceover, timed subtitles. Rendering itself stays on the existing GLM
Remotion compositions (TikTokRadarAdReel / PromoAdReel) via produce_ad.py.

Usage (on the laptop, from repo root):
  python3 remotion-studio/build_ads.py --market EGX,TADAWUL --materials video,still
  python3 remotion-studio/build_ads.py --market EGX --materials video --format 9:16
  python3 remotion-studio/build_ads.py --market EGX --include-promo

Outputs:
  remotion-studio/configs/auto/<date>/*.campaign.json  (reusable campaign briefs)
  remotion-studio/assets/rendered/auto/<date>/<MARKET>/*.mp4|*.png
  remotion-studio/assets/rendered/auto/<date>/manifest.json (honest log)
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path

STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent

# ── Market metadata (matches marketing_content_engine.MARKET_CONFIG scope) ──
MARKET_META = {
    'EGX':     {'nameAr': 'البورصة المصرية'},
    'TADAWUL': {'nameAr': 'السوق السعودي (تداول)'},
    'KSE':     {'nameAr': 'بورصة الكويت'},
    'QSE':     {'nameAr': 'بورصة قطر'},
    'US':      {'nameAr': 'السوق الأمريكي'},
}

RADAR_CACHE_DIR = ROOT / 'vps-service' / 'data' / 'radar_cache'

# Same trap buckets / Arabic tags as prepare_tiktok_ad.py (single source of truth).
TRAP_BUCKETS = {'DISTRIBUTION', 'FALLING_KNIFE', 'STEALTH_DISTRIBUTION',
                'EXHAUSTION', 'RALLY_FADE'}
CLS_AR = {
    'LIQUIDITY_SWEEP': 'اختراق سيولة مؤسسية',
    'ACCUMULATION_CONFIRMED': 'تجميع مؤسسي مؤكد',
    'INSTITUTIONAL_ACCUMULATION': 'تجميع مؤسسي',
    'EXPLOSIVE_VOLUME': 'انفجار حجمي',
    'ACCUMULATION': 'تجميع قوي',
    'PRE_SURGE': 'ما قبل الانطلاق',
    'QUIET_ACCUMULATION': 'تجميع هادئ',
    'WEAK_UPTREND': 'صعود تدريجي',
}


class RadarUnavailable(Exception):
    """Market skipped for a stated reason (Rule 27 — no fabricated data)."""


def cls_ar(raw: str) -> str:
    k = str(raw or '').upper()
    return CLS_AR.get(k, 'سيولة مؤسسية نشطة')


def load_real_radar(market: str, max_age_days: int) -> dict:
    """Read the live radar cache for a market and compute honest funnel numbers.
    Raises RadarUnavailable with a human-readable reason if unusable."""
    market = market.upper()
    if market not in MARKET_META:
        raise RadarUnavailable(f"Unsupported market '{market}'. Supported: {sorted(MARKET_META)}")
    p = RADAR_CACHE_DIR / f'radar_last_{market}.json'
    if not p.exists():
        raise RadarUnavailable(f"radar cache missing: {p.name} (run the radar pipeline first)")
    try:
        d = json.loads(p.read_text(encoding='utf-8'))
    except Exception as exc:
        raise RadarUnavailable(f"radar cache unreadable: {exc}")

    date_str = str(d.get('decision_date') or '')[:10]
    if not date_str:
        raise RadarUnavailable("radar cache has no decision_date — refusing to guess (Rule 27)")
    try:
        decision = datetime.strptime(date_str, '%Y-%m-%d').date()
    except ValueError:
        raise RadarUnavailable(f"decision_date unparseable: '{date_str}'")
    age_days = (date.today() - decision).days
    if age_days > max_age_days:
        raise RadarUnavailable(
            f"radar cache stale: decision_date={date_str} (age {age_days}d > max {max_age_days}d)")

    stocks = d.get('all_scanned') or d.get('stocks') or []
    active = [s for s in stocks
              if str(s.get('classification') or '').upper() not in TRAP_BUCKETS
              and float(s.get('liquidity_score') or 0) >= 50]
    traps = [s for s in stocks if str(s.get('classification') or '').upper() in TRAP_BUCKETS]
    active.sort(key=lambda s: float(s.get('liquidity_score') or 0), reverse=True)

    def item(s):
        return {
            'ticker': str(s.get('ticker') or ''),
            'nameAr': str(s.get('name_ar') or s.get('name') or s.get('ticker') or ''),
            'price': s.get('current_price'),
            'changePct': s.get('change_percent'),
            'score': round(float(s.get('liquidity_score') or 60), 1),
            'tagAr': cls_ar(s.get('classification') or s.get('liquidity_bucket')),
        }

    return {
        'dateStr': date_str,
        'scannedCount': len(stocks),
        'activeCount': len(active),
        'trapsCount': len(traps),
        'top3': [item(s) for s in active[:3]],
        'top5': [item(s) for s in active[:5]],
    }


def radar_voiceover_text(market: str, radar: dict) -> str:
    name_ar = MARKET_META[market]['nameAr']
    top = radar['top3']
    names = '، و'.join(x['ticker'] for x in top) if top else 'الأسهم القيادية'
    lines = [
        'ليه أغلب المتداولين بيدخلوا السهم بعد ما الطلوع يخلص؟',
        'رادار السيولة في دليل الاستثمار بيكشفلك حركة الأموال الذكية لحظة بلحظة.',
        f"في آخر جلسة لـ{name_ar}، رصدنا {radar['activeCount']} سهم فيهم سيولة نشطة، "
        f"مقابل {radar['trapsCount']} سهم فخاخ تصريف.",
        f"ومن أقوى أسهم السيولة اليوم: {names}.",
        'ما تمشيش ورا الإشاعات.. شوف السيولة الحقيقية بنفسك على موقع دليل الاستثمار.',
    ]
    return ' '.join(lines)


def build_radar_campaign(market: str, radar: dict) -> dict:
    """Campaign brief for TikTokRadarAdReel (props shape = prepare_tiktok_ad.py)."""
    return {
        'composition': 'TikTokRadarAdReel',
        'marketCode': market,
        'marketNameAr': MARKET_META[market]['nameAr'],
        'headline': 'فين الفلوس الذكية داخلة اليوم؟',
        'dateStr': radar['dateStr'],
        'scannedCount': radar['scannedCount'],
        'activeCount': radar['activeCount'],
        'trapsCount': radar['trapsCount'],
        'top3': radar['top3'],
        'voiceoverText': radar_voiceover_text(market, radar),
    }


def build_radar_still_props(market: str, radar: dict) -> dict:
    """Still-frame props for TikTokRadarAdReel (shape = Root.tsx defaultProps)."""
    return {
        'marketCode': market,
        'marketNameAr': MARKET_META[market]['nameAr'],
        'hookTitle': 'فين الفلوس الذكية داخلة اليوم؟',
        'dateStr': radar['dateStr'],
        'scannedCount': radar['scannedCount'],
        'activeCount': radar['activeCount'],
        'trapsCount': radar['trapsCount'],
        'top3': radar['top3'],
        'durationInFrames': 570,
        'subtitles': [],
    }


def build_promo_campaign() -> dict:
    """Brand promo (no market numbers — feature claims only, zero Rule-27 risk)."""
    return {
        'composition': 'PromoAdReel',
        'brandName': 'دليل الاستثمار',
        'headline': 'اكتشف أين تتدفق الأموال الذكية',
        'subheadline': 'رادار سيولة لحظي للأسواق العربية',
        'scenes': [
            {'headline': 'رادار السيولة', 'subtext': 'تتبع حركة الأموال لحظة بلحظة'},
            {'headline': 'تحليل احترافي', 'subtext': 'تحليل متكامل لكل سهم'},
            {'headline': 'تنبيهات ذكية', 'subtext': 'قبل الاختراق وقبل الفخاخ'},
        ],
        'ctaText': 'جرّب مجاناً الآن',
        'ctaUrl': 'invest.m2y.net',
        'disclaimer': 'إخلاء مسؤولية: المحتوى إرشادي فقط',
        'voiceoverText': (
            'دليل الاستثمار بيجمعلك السوق كله في مكان واحد: '
            'رادار سيولة لحظي، تحليل احترافي لكل سهم، وتنبيهات قبل الحركة. '
            'جرّبه مجاناً الآن على invest.m2y.net.'
        ),
    }


def build_promo_still_props() -> dict:
    """Still-frame props for PromoAdReel (shape = Root.tsx defaultProps)."""
    return {
        'brandName': 'دليل الاستثمار',
        'logoUrl': 'logo-square.png',
        'headline': 'اكتشف أين تتدفق الأموال الذكية',
        'subheadline': 'رادار سيولة لحظي للأسواق العربية',
        'scenes': [
            {'headline': 'رادار السيولة', 'subtext': 'تتبع حركة الأموال لحظة بلحظة'},
            {'headline': 'تحليل احترافي', 'subtext': 'تحليل متكامل لكل سهم'},
            {'headline': 'تنبيهات ذكية', 'subtext': 'قبل الاختراق وقبل الفخاخ'},
        ],
        'ctaText': 'جرّب مجاناً الآن',
        'ctaUrl': 'invest.m2y.net',
        'disclaimer': 'إخلاء مسؤولية: المحتوى إرشادي فقط',
        'voiceoverUrl': None,
        'subtitles': [],
        'durationInFrames': 450,
    }


def produce_video(campaign_path: Path, out_path: Path, voice: str, rate: str,
                  fmt: str) -> None:
    """Reuse produce_ad.py end-to-end (voiceover mandatory → props → render → verify)."""
    sys.path.insert(0, str(STUDIO))
    from produce_ad import produce  # noqa: E402 — deliberate local import
    out_path.parent.mkdir(parents=True, exist_ok=True)
    produce(campaign_path, voice, rate, '+0%', fmt, out_path)


def produce_still(composition: str, props: dict, out_path: Path, frame: int) -> None:
    """Still PNG via the existing render-still.mjs CLI."""
    props_path = out_path.parent / (out_path.stem + '_still_props.json')
    out_path.parent.mkdir(parents=True, exist_ok=True)
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding='utf-8')
    cmd = [
        'node', str(STUDIO / 'render-still.mjs'),
        '--composition', composition,
        '--props', str(props_path),
        '--frame', str(frame),
        '--out', str(out_path),
    ]
    subprocess.run(cmd, cwd=str(STUDIO), timeout=300, check=True,
                   capture_output=True, text=True)


def main() -> int:
    parser = argparse.ArgumentParser(description='One-command ad-material factory (v1)')
    parser.add_argument('--market', default='EGX',
                        help='Comma list: EGX,TADAWUL,KSE,QSE,US (default: EGX)')
    parser.add_argument('--materials', default='video,still',
                        help='Comma list from: video,still (default: both)')
    parser.add_argument('--format', default='9:16', choices=['9:16', '1:1', '16:9'],
                        help='Video format preset (default 9:16)')
    parser.add_argument('--include-promo', action='store_true',
                        help='Also render the brand promo (video + still)')
    parser.add_argument('--voice', default='ar-EG-ShakirNeural')
    parser.add_argument('--rate', default='+6%')
    parser.add_argument('--max-age', type=int, default=4,
                        help='Max radar-cache age in days before a market is skipped')
    parser.add_argument('--still-frame', type=int, default=30,
                        help='Frame index for radar stills (default 30)')
    args = parser.parse_args()

    markets = [m.strip().upper() for m in args.market.split(',') if m.strip()]
    materials = [m.strip().lower() for m in args.materials.split(',') if m.strip()]
    for m in materials:
        if m not in ('video', 'still'):
            parser.error(f"unknown material '{m}' (allowed: video,still)")

    today = date.today().isoformat()
    out_root = STUDIO / 'assets' / 'rendered' / 'auto' / today
    cfg_root = STUDIO / 'configs' / 'auto' / today
    cfg_root.mkdir(parents=True, exist_ok=True)

    manifest = {'date': today, 'produced': [], 'skipped': [], 'failed': []}

    for market in markets:
        try:
            radar = load_real_radar(market, args.max_age)
        except RadarUnavailable as exc:
            print(f"⏭️  {market}: SKIPPED — {exc}", flush=True)
            manifest['skipped'].append({'market': market, 'reason': str(exc)})
            continue

        out_dir = out_root / market
        out_dir.mkdir(parents=True, exist_ok=True)

        if 'video' in materials:
            campaign = build_radar_campaign(market, radar)
            campaign_path = cfg_root / f'{market}_radar.campaign.json'
            campaign_path.write_text(json.dumps(campaign, ensure_ascii=False, indent=2),
                                     encoding='utf-8')
            try:
                produce_video(campaign_path, out_dir / f'{market}_radar_reel.mp4',
                              args.voice, args.rate, args.format)
                manifest['produced'].append(
                    {'market': market, 'material': 'video',
                     'path': str((out_dir / f'{market}_radar_reel.mp4').relative_to(STUDIO))})
            except Exception as exc:
                print(f"❌ {market} video: {type(exc).__name__}: {str(exc)[:200]}", flush=True)
                manifest['failed'].append({'market': market, 'material': 'video',
                                           'error': str(exc)[:500]})

        if 'still' in materials:
            try:
                still_path = out_dir / f'{market}_radar_card.png'
                produce_still('TikTokRadarAdReel', build_radar_still_props(market, radar),
                              still_path, args.still_frame)
                manifest['produced'].append(
                    {'market': market, 'material': 'still',
                     'path': str(still_path.relative_to(STUDIO))})
            except Exception as exc:
                print(f"❌ {market} still: {type(exc).__name__}: {str(exc)[:200]}", flush=True)
                manifest['failed'].append({'market': market, 'material': 'still',
                                           'error': str(exc)[:500]})

    if args.include_promo:
        campaign = build_promo_campaign()
        campaign_path = cfg_root / 'PROMO.campaign.json'
        campaign_path.write_text(json.dumps(campaign, ensure_ascii=False, indent=2),
                                 encoding='utf-8')
        out_dir = out_root / 'PROMO'
        out_dir.mkdir(parents=True, exist_ok=True)
        if 'video' in materials:
            try:
                produce_video(campaign_path, out_dir / 'promo_reel.mp4',
                              args.voice, args.rate, args.format)
                manifest['produced'].append(
                    {'market': 'PROMO', 'material': 'video',
                     'path': str((out_dir / 'promo_reel.mp4').relative_to(STUDIO))})
            except Exception as exc:
                print(f"❌ PROMO video: {type(exc).__name__}: {str(exc)[:200]}", flush=True)
                manifest['failed'].append({'market': 'PROMO', 'material': 'video',
                                           'error': str(exc)[:500]})
        if 'still' in materials:
            try:
                still_path = out_dir / 'promo_card.png'
                produce_still('PromoAdReel', build_promo_still_props(), still_path, 60)
                manifest['produced'].append(
                    {'market': 'PROMO', 'material': 'still',
                     'path': str(still_path.relative_to(STUDIO))})
            except Exception as exc:
                print(f"❌ PROMO still: {type(exc).__name__}: {str(exc)[:200]}", flush=True)
                manifest['failed'].append({'market': 'PROMO', 'material': 'still',
                                           'error': str(exc)[:500]})

    manifest_path = out_root / 'manifest.json'
    out_root.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2),
                             encoding='utf-8')

    print(f"\n{'=' * 60}", flush=True)
    print(f"📦 PRODUCED: {len(manifest['produced'])} | "
          f"SKIPPED: {len(manifest['skipped'])} | FAILED: {len(manifest['failed'])}", flush=True)
    for item in manifest['produced']:
        print(f"   ✅ {item['market']} {item['material']} → {item['path']}", flush=True)
    for item in manifest['skipped']:
        print(f"   ⏭️  {item['market']}: {item['reason']}", flush=True)
    print(f"🧾 Manifest: {manifest_path}", flush=True)
    print(f"{'=' * 60}", flush=True)

    return 0 if manifest['produced'] else 1


if __name__ == '__main__':
    sys.exit(main())
