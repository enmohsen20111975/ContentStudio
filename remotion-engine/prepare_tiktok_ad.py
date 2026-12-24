#!/usr/bin/env python3
"""Prepare real EGX Radar screenshot (Playwright) + Egyptian Arabic voiceover (edge-tts) + timed captions."""
import asyncio, json, math, subprocess, sys, os
from pathlib import Path
import edge_tts
from playwright.async_api import async_playwright

# ROOT is auto-detected from this file's location (remotion-studio/ → project root).
STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent
PUB = STUDIO / 'public'
PUB.mkdir(parents=True, exist_ok=True)

TRAP_BUCKETS = {'DISTRIBUTION', 'FALLING_KNIFE', 'STEALTH_DISTRIBUTION', 'EXHAUSTION', 'RALLY_FADE'}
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

def cls_ar(raw):
    k = str(raw or '').upper()
    return CLS_AR.get(k, 'سيولة مؤسسية نشطة')

def load_real_egx_radar():
    p = ROOT / 'vps-service/data/radar_cache/radar_last_EGX.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    stocks = d.get('all_scanned') or d.get('stocks') or []
    active = [s for s in stocks if str(s.get('classification') or '').upper() not in TRAP_BUCKETS and float(s.get('liquidity_score') or 0) >= 50]
    traps = [s for s in stocks if str(s.get('classification') or '').upper() in TRAP_BUCKETS]
    active.sort(key=lambda s: float(s.get('liquidity_score') or 0), reverse=True)
    top3 = []
    for s in active[:3]:
        top3.append({
            'ticker': str(s.get('ticker') or ''),
            'nameAr': str(s.get('name_ar') or s.get('name') or s.get('ticker') or ''),
            'price': s.get('current_price'),
            'changePct': s.get('change_percent'),
            'score': round(float(s.get('liquidity_score') or 60), 1),
            'tagAr': cls_ar(s.get('classification') or s.get('liquidity_bucket')),
        })
    return {
        'dateStr': str(d.get('decision_date') or '2026-12-16'),
        'scannedCount': len(stocks),
        'activeCount': len(active),
        'trapsCount': len(traps),
        'top3': top3,
    }

async def generate_voiceover(radar):
    t = radar['top3']
    names = '، و'.join([x['ticker'] for x in t]) if t else 'الأسهم القيادية'
    lines = [
        'ليه أغلب المتداولين بيدخلوا السهم بعد ما الطلوع يخلص؟',
        'رادار السيولة في دليل الاستثمار بيكشفلك حركة الأموال الذكية لحظة بلحظة.',
        f"في آخر جلسة للبورصة المصرية، رصدنا {radar['activeCount']} سهم فيهم سيولة نشطة، مقابل {radar['trapsCount']} سهم فخاخ تصريف.",
        f"ومن أقوى أسهم السيولة اليوم: {names}.",
        'ما تمشيش ورا الإشاعات.. شوف السيولة الحقيقية بنفسك دلوقتي على موقع دليل الاستثمار.',
    ]
    full_text = ' '.join(lines)
    mp3_path = PUB / 'voiceover.mp3'
    cues = []
    tts_ok = False
    for voice_name in ('ar-EG-ShakirNeural', 'ar-EG-SalmaNeural', 'ar-SA-HamedNeural'):
        try:
            communicate = edge_tts.Communicate(full_text, voice=voice_name, rate='+6%')
            with open(mp3_path, 'wb') as f:
                async for chunk in communicate.stream():
                    if chunk['type'] == 'audio':
                        f.write(chunk['data'])
                    elif chunk['type'] in ('SentenceBoundary', 'WordBoundary'):
                        start_s = chunk['offset'] / 10_000_000.0
                        dur_s = chunk['duration'] / 10_000_000.0
                        cues.append({'type': chunk['type'], 'start': round(start_s, 3), 'end': round(start_s + dur_s, 3), 'text': chunk['text']})
            if mp3_path.exists() and mp3_path.stat().st_size > 2000:
                tts_ok = True
                print(f"TTS ENGINE: edge-tts ({voice_name})", flush=True)
                break
        except Exception as e:
            print(f"edge-tts ({voice_name}) failed: {str(e)[:80]}", flush=True)
            cues.clear()

    if not tts_ok:
        from gtts import gTTS
        gTTS(text=full_text, lang='ar', slow=False).save(str(mp3_path))
        print("TTS ENGINE: gTTS (ar)", flush=True)

    # Group cues into clean 4-6 word Arabic subtitle chunks for TikTok readability
    word_cues = [c for c in cues if c['type'] == 'WordBoundary']
    sent_cues = [c for c in cues if c['type'] == 'SentenceBoundary']
    subtitles = []
    if word_cues:
        chunk_size = 5
        for i in range(0, len(word_cues), chunk_size):
            grp = word_cues[i:i+chunk_size]
            subtitles.append({
                'start': grp[0]['start'],
                'end': grp[-1]['end'],
                'text': ' '.join(g['text'] for g in grp),
            })
    elif sent_cues:
        subtitles = [{'start': c['start'], 'end': c['end'], 'text': c['text']} for c in sent_cues]

    # Probe exact duration via ffprobe/mp3 size fallback
    total_sec = subtitles[-1]['end'] + 1.2 if subtitles else 18.0
    try:
        out = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', str(mp3_path)], text=True).strip()
        total_sec = max(total_sec, float(out) + 1.0)
    except Exception:
        pass

    # If no word/sentence boundaries returned, build even captions from lines
    if not subtitles:
        step = (total_sec - 1.0) / len(lines)
        for idx, ln in enumerate(lines):
            subtitles.append({'start': round(idx * step, 2), 'end': round((idx + 1) * step, 2), 'text': ln})

    print(f"VOICEOVER OK: {mp3_path} | duration={total_sec:.2f}s | subtitles={len(subtitles)}", flush=True)
    return total_sec, subtitles

async def capture_real_radar_screenshot():
    shot_path = PUB / 'live-radar-screen.png'
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width': 1180, 'height': 920}, device_scale_factor=2, locale='ar-EG')
        page = await context.new_page()
        await page.goto('http://127.0.0.1:3000/#liquidity-radar', wait_until='domcontentloaded', timeout=25000)
        await page.wait_for_timeout(4500)
        # Try clicking radar nav tab if not already active
        try:
            btn = page.locator('button:has-text("رادار السيولة")').first
            if await btn.is_visible(timeout=2000):
                await btn.click()
                await page.wait_for_timeout(3500)
        except Exception:
            pass
        await page.screenshot(path=str(shot_path), full_page=False)
        await browser.close()
    print(f"SCREENSHOT OK: {shot_path} ({shot_path.stat().st_size} bytes)", flush=True)

async def main():
    radar = load_real_egx_radar()
    dur_sec, subtitles = await generate_voiceover(radar)
    await capture_real_radar_screenshot()
    props = {
        'marketCode': 'EGX',
        'marketNameAr': 'البورصة المصرية',
        'hookTitle': 'فين الفلوس الذكية داخلة اليوم؟',
        'dateStr': radar['dateStr'],
        'scannedCount': radar['scannedCount'],
        'activeCount': radar['activeCount'],
        'trapsCount': radar['trapsCount'],
        'top3': radar['top3'],
        'durationInFrames': max(360, int(math.ceil(dur_sec * 30))),
        'subtitles': subtitles,
    }
    out_props = Path('/tmp/tiktok_ad_props.json')
    out_props.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"PROPS READY: {out_props} | frames={props['durationInFrames']} ({dur_sec:.1f}s)", flush=True)

if __name__ == '__main__':
    asyncio.run(main())
