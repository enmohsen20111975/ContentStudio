#!/usr/bin/env node
/**
 * render-reel.mjs — CLI renderer for Remotion reels.
 * Usage:
 *   node render-reel.mjs --composition RadarPulseReel --props ./props.json --out ./output.mp4
 *
 * Runs `npx remotion render` with h264 + yuv420p (TikTok/Instagram/Telegram compatible).
 */
import { execSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { cpus } from 'os';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { composition: null, props: null, out: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--composition') opts.composition = args[++i];
    else if (args[i] === '--props') opts.props = args[++i];
    else if (args[i] === '--out') opts.out = args[++i];
  }
  if (!opts.composition || !opts.props || !opts.out) {
    console.error('Usage: node render-reel.mjs --composition <RadarPulseReel|WinningTradeReel> --props <jsonPath> --out <mp4Path>');
    process.exit(1);
  }
  return opts;
}

const { composition, props, out } = parseArgs();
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

const concurrency = Math.max(1, Math.floor(cpus().length / 2));
const cmd = [
  'npx remotion render',
  `src/index.ts ${composition}`,
  `"${outPath}"`,
  `--props="${propsPath}"`,
  `--concurrency=${concurrency}`,
  '--codec=h264',
  '--pixel-format=yuv420p',
].join(' ');

console.log(`🎬 Rendering ${composition} → ${outPath}`);
console.log(`   Command: ${cmd}`);
console.log(`   Props: ${propsPath}`);

try {
  execSync(cmd, { cwd: __dirname, stdio: 'inherit', timeout: 180000 });
  console.log(`✅ Render complete: ${outPath}`);
} catch (e) {
  console.error(`❌ Render failed: ${e.message}`);
  process.exit(e.status || 1);
}
