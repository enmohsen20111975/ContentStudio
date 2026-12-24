#!/usr/bin/env node
/**
 * render-still.mjs — CLI still-image renderer for Remotion (PNG).
 * ================================================================
 * ينتج صورة/تصميم/جرافيك من فريم واحد من أي تركيب Remotion.
 * يستخدم `npx remotion still` بدلاً من `render`. الإخراج PNG شفاف/مع خلفية.
 *
 * Usage:
 *   node render-still.mjs --composition PromoAdReel --props ./props.json --frame 30 --out ./output.png
 *
 * المنطقة الآمنة والجودة مطابقة للفيديو (1080×1920 أو حسب التركيب).
 */
import { execSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { cpus } from 'os';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { composition: null, props: null, frame: 0, out: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--composition') opts.composition = args[++i];
    else if (args[i] === '--props') opts.props = args[++i];
    else if (args[i] === '--frame') opts.frame = parseInt(args[++i], 10) || 0;
    else if (args[i] === '--out') opts.out = args[++i];
  }
  if (!opts.composition || !opts.props || !opts.out) {
    console.error('Usage: node render-still.mjs --composition <id> --props <jsonPath> --frame <N> --out <pngPath>');
    process.exit(1);
  }
  return opts;
}

const { composition, props, frame, out } = parseArgs();
const propsPath = resolve(__dirname, props);
const outPath = resolve(__dirname, out);

if (!existsSync(propsPath)) {
  console.error(`Props file not found: ${propsPath}`);
  process.exit(1);
}
try {
  JSON.parse(readFileSync(propsPath, 'utf-8'));
} catch (e) {
  console.error(`Invalid props JSON: ${e.message}`);
  process.exit(1);
}

const cmd = [
  'npx remotion still',
  `src/index.ts ${composition}`,
  `"${outPath}"`,
  `--props="${propsPath}"`,
  `--frame=${frame}`,
  '--image-format=png',
].join(' ');

console.log(`🖼️ Rendering still ${composition} frame ${frame} → ${outPath}`);

try {
  execSync(cmd, { cwd: __dirname, stdio: 'inherit', timeout: 120000 });
  console.log(`✅ Still complete: ${outPath}`);
} catch (e) {
  console.error(`❌ Still render failed: ${e.message}`);
  process.exit(e.status || 1);
}
