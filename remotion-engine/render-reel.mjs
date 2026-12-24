#!/usr/bin/env node
/**
 * render-reel.mjs — CLI renderer for Remotion reels (ContentStudio Wave 1).
 *
 * Usage:
 *   node render-reel.mjs --composition RadarPulseReel --props ./props.json --out ./output.mp4
 *   node render-reel.mjs --composition LectureVideo16x9 --props ./props.json --out ./lesson.mp4
 *
 * Runs `npx remotion render` with h264 + yuv420p (TikTok/Instagram/Telegram compatible).
 *
 * Wave 1 (ContentStudio):
 *  - Supports the new horizontal/square compositions (LectureVideo16x9,
 *    EngineeringExplain16x9, WhiteboardLesson16x9, SquarePost1x1) by composition ID —
 *    dimensions come from the registered composition in src/Root.tsx.
 *  - Optional --width/--height pass-through to the Remotion CLI (overrides the
 *    composition dimensions at render time when explicitly provided).
 *  - Optional --concurrency override; defaults to half the CPU cores.
 *  - 60-minute timeout (long lessons) instead of the previous 3 minutes.
 */
import { spawn } from 'child_process';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { cpus } from 'os';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { composition: null, props: null, out: null, width: null, height: null, concurrency: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--composition') opts.composition = args[++i];
    else if (args[i] === '--props') opts.props = args[++i];
    else if (args[i] === '--out') opts.out = args[++i];
    else if (args[i] === '--width') opts.width = Number(args[++i]);
    else if (args[i] === '--height') opts.height = Number(args[++i]);
    else if (args[i] === '--concurrency') opts.concurrency = Number(args[++i]);
  }
  if (!opts.composition || !opts.props || !opts.out) {
    console.error('Usage: node render-reel.mjs --composition <SceneReel|LectureVideo16x9|EngineeringExplain16x9|WhiteboardLesson16x9|SquarePost1x1|...> --props <jsonPath> --out <mp4Path> [--width N] [--height N] [--concurrency N]');
    process.exit(1);
  }
  return opts;
}

const { composition, props, out, width, height, concurrency: concurrencyArg } = parseArgs();
const propsPath = resolve(__dirname, props);
const outPath = resolve(__dirname, out);

if (!existsSync(propsPath)) {
  console.error(`Props file not found: ${propsPath}`);
  process.exit(1);
}

// Validate props JSON
try {
  JSON.parse(readFileSync(propsPath, 'utf-8'));
} catch (e) {
  console.error(`Invalid props JSON: ${e.message}`);
  process.exit(1);
}

const concurrency = concurrencyArg && concurrencyArg > 0
  ? Math.floor(concurrencyArg)
  : Math.max(1, Math.floor(cpus().length / 2));

// مقاسات التركيبات المسجّلة في Root.tsx — للتحقق المبكر من --width/--height (اتساق، ليس إلزاماً)
const KNOWN_DIMENSIONS = {
  SceneReel: [1080, 1920],
  RadarPulseReel: [1080, 1920],
  WinningTradeReel: [1080, 1920],
  TikTokRadarAdReel: [1080, 1920],
  PromoAdReel: [1080, 1920],
  LessonReel: [1080, 1920],
  TradingAnalysisReel: [1080, 1920],
  GenericAdReel: [1080, 1920],
  LectureVideo16x9: [1920, 1080],
  EngineeringExplain16x9: [1920, 1080],
  WhiteboardLesson16x9: [1920, 1080],
  SquarePost1x1: [1080, 1080],
};

const overrides = [];
if (width && width > 0) overrides.push(`--width=${Math.floor(width)}`);
if (height && height > 0) overrides.push(`--height=${Math.floor(height)}`);
if (overrides.length && KNOWN_DIMENSIONS[composition]) {
  const [w, h] = KNOWN_DIMENSIONS[composition];
  const passedW = width && width > 0 ? Math.floor(width) : w;
  const passedH = height && height > 0 ? Math.floor(height) : h;
  if (passedW !== w || passedH !== h) {
    console.warn(`⚠️  Note: overriding ${composition} dimensions ${w}×${h} → ${passedW}×${passedH}. ` +
      'المقاس الأصلي للتركيبة مسجّل في Root.tsx — التجاوز مسؤوليتك (النسبة قد تتغير).');
  }
}

// اكتشاف Chrome Headless Shell المحلي في جذر المونوريبو لمنع أي إعادة تحميل غير مرغوبة
function findLocalChrome() {
  const bases = [
    resolve(__dirname, '../node_modules/.remotion/chrome-headless-shell'),
    resolve(__dirname, 'node_modules/.remotion/chrome-headless-shell'),
  ];
  for (const base of bases) {
    if (!existsSync(base)) continue;
    for (const ver of readdirSync(base)) {
      const candidate = resolve(base, ver, 'linux64/chrome-headless-shell-linux64/chrome-headless-shell');
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const localChrome = findLocalChrome();
if (localChrome) {
  overrides.push(`--browser-executable=${localChrome}`);
}

const localRemotionBin = [
  resolve(__dirname, '../node_modules/.bin/remotion'),
  resolve(__dirname, 'node_modules/.bin/remotion'),
].find((p) => existsSync(p));

const cmd = localRemotionBin
  ? [
      localRemotionBin, 'render',
      'src/index.ts', composition,
      outPath,
      `--props=${propsPath}`,
      `--concurrency=${concurrency}`,
      '--codec=h264',
      '--pixel-format=yuv420p',
      ...overrides,
    ]
  : [
      'npx', 'remotion', 'render',
      'src/index.ts', composition,
      outPath,
      `--props=${propsPath}`,
      `--concurrency=${concurrency}`,
      '--codec=h264',
      '--pixel-format=yuv420p',
      ...overrides,
    ];

console.log(`🎬 Rendering ${composition} → ${outPath}`);
console.log(`   Command: ${cmd.join(' ')}`);
console.log(`   Props: ${propsPath}`);

const RENDER_TIMEOUT_MS = 60 * 60 * 1000; // دروس طويلة — ساعة كحد أقصى

const child = spawn(cmd[0], cmd.slice(1), {
  cwd: __dirname,
  stdio: 'inherit',
  env: process.env,
});

const watchdog = setTimeout(() => {
  console.error(`❌ Render timed out after ${RENDER_TIMEOUT_MS / 1000}s — killing process`);
  child.kill('SIGKILL');
}, RENDER_TIMEOUT_MS);

child.on('exit', (code) => {
  clearTimeout(watchdog);
  if (code === 0) {
    console.log(`✅ Render complete: ${outPath}`);
    process.exit(0);
  }
  console.error(`❌ Render failed (exit ${code})`);
  process.exit(code ?? 1);
});

child.on('error', (err) => {
  clearTimeout(watchdog);
  console.error(`❌ Render failed to start: ${err.message}`);
  process.exit(1);
});
