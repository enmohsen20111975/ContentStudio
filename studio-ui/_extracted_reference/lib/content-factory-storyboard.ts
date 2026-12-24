/**
 * content-factory-storyboard.ts — باني القصة الغني (Wave 2 — جسر Wave 1).
 * =====================================================================
 * يحوّل عقد ScriptPackage القادم من /api/content-factory/generate إلى
 * مستند AdProjectDoc غني جاهز للمعاينة والتحرير اليدوي والرندر:
 * عناصر بيانات متحركة (شارت شموع/تدفقات/بطاقة سهم/شارة بودكاست) + مشاهد
 * خطّاف ومؤشرات وسبورة تعليمية وCTA من OFFICIAL_LINKS.
 *
 * القواعد:
 *  - Rule 27: الأرقام والشموع والتدفقات من visual_data حصراً — العنصر بلا
 *    بيانات حقيقية يتحول لمشهد نصي بالمنطوق فقط (لا اختلاق ولا أرقام افتراضية).
 *  - Rule 28: التوقيت والكابشن من ad-autostoryboard (sceneFramesForText +
 *    estimateCaptionsFromScenes) — بلا تكرار لنموذج الكلام.
 *  - المناطق الآمنة TikTok/Reels: أعلى >= 140px، أسفل <= 1540px، جوانب >= 48px.
 *  - الألوان: emerald/teal/amber/rose فقط (Rule 30).
 */
import {
  AD_CANVAS, createScene, createTextElement,
  type AdProjectDoc, type AdScene, type AdElement,
} from '@/lib/ad-project';
import { sceneFramesForText, estimateCaptionsFromScenes, AUTO_MARKET_NAMES, CTA_TEXT, DISCLAIMER_TEXT } from '@/lib/ad-autostoryboard';
import { OFFICIAL_LINKS } from '@/modules/publishing/lib/official-links';
import type { SubtitleCue } from '../../remotion-studio/src/types';
import type {
  AdCandle, AdFlowRow, AdCandleLevels, AdDataWidgetElement, AdPodcastSpeaker, AdDataWidgetType,
} from '../../remotion-studio/src/elements/data-element-types';
import type { AdSocialKit } from './ad-data-widgets';

// ── عقد Wave 1 (مرآة script_writer.py — قراءة فقط) ───────────────────
export interface ScriptVisualData {
  indices?: unknown;
  investor_flows?: unknown;
  chart?: unknown;
  stock?: unknown;
}

export interface ScriptPackageScene {
  id?: string;
  kind: string;
  speaker?: string;
  spoken_text: string;
  spoken_text_tts?: string;
  estimated_sec?: number;
  visual_data?: ScriptVisualData | null;
}

export interface ScriptPackage {
  format: string;
  market: string;
  voice_mode: string;
  script_source?: string;
  fallback_reason?: string | null;
  data_as_of?: string | null;
  hook?: string;
  scenes: ScriptPackageScene[];
  social_kit?: unknown;
}

export interface RichStoryboardResult {
  doc: AdProjectDoc;
  subtitles: SubtitleCue[];
  socialKit: AdSocialKit | undefined;
  /** Wave 4: حوار البودكاست لكل مشهد (podcast فقط) — للرندر عبر --dialogue-json (عقد Wave 3). */
  dialogueScenes?: { speaker: AdPodcastSpeaker; text: string }[];
}

/** توقيت مشهد مقاس فعلياً من محرك الصوت (Wave 3 — scene_timings). */
export interface SceneTimingEntry {
  index?: number; id?: string; duration_sec?: number; durationSec?: number;
}

/** Wave 4 — يضبط durationInFrames من scene_timings المقاسة (Wave 3) قبل رندر
 *  Remotion. نقية: تعيد { doc, subtitles } جديدين — المشهد بلا توقيت صالح يبقى
 *  كما هو، والكابشن يُقص على المدة الكلية الجديدة. المطابقة: index رقمي صريح
 *  (خارج النطاق = يُتجاهل) ← id نصي ← الموضع (عقد Wave 3: timings بترتيب المشاهد). */
export function applySceneTimings(
  doc: AdProjectDoc,
  timings: SceneTimingEntry[],
  subtitles?: SubtitleCue[],
): { doc: AdProjectDoc; subtitles: SubtitleCue[] } {
  const framesByIndex = new Map<number, number>();
  const list = Array.isArray(timings) ? timings : [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const sec = num(t.duration_sec ?? t.durationSec);
    if (sec === null || sec <= 0) continue;
    const hasIdx = typeof t.index === 'number' && Number.isInteger(t.index);
    const idIdx = typeof t.id === 'string' && t.id ? doc.scenes.findIndex(s => s.id === t.id) : -1;
    const target = hasIdx
      ? (t.index >= 0 && t.index < doc.scenes.length ? t.index : -1)
      : idIdx >= 0 ? idIdx : (i < doc.scenes.length ? i : -1);
    if (target >= 0) framesByIndex.set(target, Math.max(10, Math.min(3600, Math.ceil(sec * AD_CANVAS.fps))));
  }
  if (!framesByIndex.size) return { doc, subtitles: subtitles || [] };
  const scenes = doc.scenes.map((s, i) => {
    const frames = framesByIndex.get(i);
    return frames ? { ...s, durationInFrames: frames } : s;
  });
  const totalSec = scenes.reduce((a, s) => a + s.durationInFrames, 0) / AD_CANVAS.fps;
  const clued = (subtitles || [])
    .map(c => ({ ...c, end: Math.min(c.end, totalSec) }))
    .filter(c => c.end > c.start && c.start < totalSec);
  return { doc: { ...doc, scenes }, subtitles: clued };
}

/** خطأ بناء — يُترجمه المستدعي لرسالة واضحة (لا محتوى مختلق). */
export class StoryboardError extends Error {}

// ── ثوابت العرض ──────────────────────────────────────────────────────
const SAFE = { top: 140, bottom: 1540, side: 48 } as const;
const CANVAS_W = 1080;
const PROGRAM_NAMES_AR: Record<string, string> = {
  daily_recap: 'جلسة اليوم', radar_charts: 'رادار الفرص',
  winning_proof: 'أدلة الرابحين', academy_capsule: 'كبسولة الأكاديمية',
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const str = (v: unknown, max = 120): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
};
const clampY = (y: number): number => Math.min(SAFE.bottom - 160, Math.max(SAFE.top, y));
const fmtPct = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const pctColor = (v: number): string => (v >= 0 ? '#34d399' : '#f43f5e');

// ── مستخرجات دفاعية من visual_data (لا اختلاق) ───────────────────────
function extractIndices(vd?: ScriptVisualData | null): { name: string; value: number | null; pct: number | null }[] {
  const arr = (vd?.indices && Array.isArray(vd.indices) ? vd.indices : []) as Record<string, unknown>[];
  return arr.slice(0, 4).map(r => ({ name: str(r.name_ar ?? r.name) || str(r.symbol) || 'مؤشر', value: num(r.value ?? r.current_value), pct: num(r.change_pct ?? r.changePercent) }))
    .filter(r => r.value !== null || r.pct !== null);
}

function extractFlows(vd?: ScriptVisualData | null): { flows: AdFlowRow[]; dataAsOf: string | null; turnover: number | null; currency: string | null } | null {
  const fl = (vd?.investor_flows && typeof vd.investor_flows === 'object' ? vd.investor_flows : null) as Record<string, unknown> | null;
  if (!fl) return null;
  const rows = (Array.isArray(fl.flows) ? fl.flows : []) as Record<string, unknown>[];
  const flows: AdFlowRow[] = rows.map(f => ({
    nationality: str(f.nationality, 20), investor_type: str(f.investor_type, 20),
    net_value: num(f.net_value), buy_value: num(f.buy_value), sell_value: num(f.sell_value),
  }));
  if (!flows.length) return null;
  return { flows, dataAsOf: str(fl.data_as_of, 40), turnover: num(fl.turnover), currency: str(fl.currency, 10) };
}

function extractChart(vd?: ScriptVisualData | null): {
  title: string; ticker: string | null; candles: AdCandle[]; levels: AdCandleLevels; note: string | null;
} | null {
  const ch = (vd?.chart && typeof vd.chart === 'object' ? vd.chart : null) as Record<string, unknown> | null;
  if (!ch) return null;
  const raw = (Array.isArray(ch.candles) ? ch.candles : []) as Record<string, unknown>[];
  const candles: AdCandle[] = raw.slice(0, 300).map((c): AdCandle | null => {
    const o = num(c.open ?? c.o); const h = num(c.high ?? c.h);
    const l = num(c.low ?? c.l); const cl = num(c.close ?? c.c);
    if (o === null || h === null || l === null || cl === null) return null;
    if (h < l || h < Math.max(o, cl) || l > Math.min(o, cl)) return null;
    const vol = num(c.volume ?? c.v);
    return { date: str(c.date, 10) ?? undefined, open: o, high: h, low: l, close: cl, volume: vol != null && vol > 0 ? vol : undefined };
  }).filter((c): c is AdCandle => c !== null);
  if (!candles.length) return null; // Rule 27 — لا شموع حقيقية → لا شارت مختلق
  const levels: AdCandleLevels = {};
  (['support', 'resistance', 'target', 'stop', 'entry', 'exit'] as const).forEach(k => {
    const v = num(ch[k]);
    if (v !== null) levels[k] = v;
  });
  const entry = str(ch.entry_date, 10); const exit = str(ch.exit_date, 10);
  const note = entry && exit ? `دخول ${entry} → خروج ${exit}` : null;
  return { title: str(ch.name_ar) || str(ch.ticker) || 'شارت', ticker: str(ch.ticker, 20), candles, levels, note };
}

function extractStock(vd?: ScriptVisualData | null): {
  nameAr: string; ticker: string; price: number | null; changePct: number | null;
  liquidityScore: number | null; sector: string | null; rrRatio: number | null;
} | null {
  const st = (vd?.stock && typeof vd.stock === 'object' ? vd.stock : null) as Record<string, unknown> | null;
  if (!st) return null;
  const nameAr = str(st.name_ar) || str(st.name);
  const ticker = str(st.ticker ?? st.symbol, 20);
  if (!nameAr && !ticker) return null;
  return {
    nameAr: nameAr || 'سهم', ticker: ticker || '—',
    price: num(st.price ?? st.current_price), changePct: num(st.change_pct ?? st.change_percent),
    liquidityScore: num(st.liquidity_score ?? st.score), sector: str(st.sector, 40),
    rrRatio: num(st.rr_ratio ?? st.risk_reward),
  };
}

// ── مساعدات المشاهد ──────────────────────────────────────────────────
function sceneFor(spoken: string, opts?: Partial<AdScene>): AdScene {
  return createScene({ durationInFrames: sceneFramesForText(spoken), ...opts });
}

function textEl(text: string, opts?: Parameters<typeof createTextElement>[0]): AdElement {
  return createTextElement({ text, fontSize: 40, fontWeight: 800, align: 'center', y: clampY(700), ...opts });
}

/** مشهد نصي خالص بالمنطوق فقط — السقاطة الآمنة لأي مشهد بلا visual_data صالح. */
function spokenScene(sc: ScriptPackageScene, sp: ScriptPackage, opts?: Partial<AdScene>): AdScene {
  const spoken = sc.spoken_text || '';
  const els: AdElement[] = [textEl(spoken.slice(0, 180), { y: clampY(760), width: 920, fontSize: 44, lineHeight: 1.5, entrance: 'rise' })];
  if (sp.voice_mode === 'podcast') {
    els.push(podcastBadge(sc.speaker, 180));
  }
  return sceneFor(spoken, { background: '#060d18', backgroundGradient: '#0f172a', elements: els, ...opts });
}

function podcastBadge(speaker: string | undefined, y: number): AdDataWidgetElement {
  return {
    type: 'data-podcast-badge',
    speaker: speaker === 'host_f' ? 'host_f' : 'host_m',
    x: 140, y: clampY(y), width: 800, height: 110,
    entrance: 'fade', delay: 4, opacity: 1,
  };
}

/** أنواع الويدجت التي تعرض عنوانها/اسمها داخلياً — عنوان نصي مكرر فوقها ممنوع
 *  (تداخل بصري رصدته المعاينة الحية: stock-card وcandlestick-chart يعرضان الاسم أصلاً). */
const SHOWS_TITLE_INSIDE: AdDataWidgetType[] = ['data-candlestick', 'data-stock-card'];

function widgetScene(
  sc: ScriptPackageScene, sp: ScriptPackage,
  widget: AdDataWidgetElement | null, headerText: string | null,
): AdScene {
  if (!widget) return spokenScene(sc, sp); // Rule 27 — بلا بيانات حقيقية: نص المنطوق فقط
  const els: AdElement[] = [];
  const podcast = sp.voice_mode === 'podcast';
  if (podcast) els.push(podcastBadge(sc.speaker, 150));
  // العنوان: لا مكرر فوق ويدجت يعرض اسمه داخلياً، ولا متداخل مع شارة البودكاست
  // (150..260) ولا مع أعلى الويدجت — ولو وُجد عنوان صالح فموضعه 280 مع الشارة وإلا 200.
  const headerY = podcast ? 280 : 200;
  const headerOverlaps = headerY + 56 > widget.y;
  if (headerText && !SHOWS_TITLE_INSIDE.includes(widget.type) && !headerOverlaps) {
    els.push(textEl(headerText, { y: clampY(headerY), fontSize: 36, fontWeight: 900, color: '#2dd4bf', entrance: 'zoom-in' }));
  }
  els.push(widget);
  return sceneFor(sc.spoken_text || '', {
    background: '#060d18', backgroundGradient: '#0f172a', transition: 'slide', elements: els,
  });
}

// ── بناة المشاهد لكل kind ────────────────────────────────────────────
function buildScene(sc: ScriptPackageScene, sp: ScriptPackage, idx: number): AdScene {
  const kind = str(sc.kind, 30) || 'cta';
  const vd = sc.visual_data || null;
  const podcast = sp.voice_mode === 'podcast';
  switch (kind) {
    case 'hook': {
      const program = PROGRAM_NAMES_AR[sp.format] || sp.format;
      const market = AUTO_MARKET_NAMES[sp.market] || sp.market;
      const els: AdElement[] = [];
      if (podcast) els.push(podcastBadge(sc.speaker, 150));
      els.push(textEl(`${program} — ${market}`, { y: clampY(podcast ? 320 : 480), fontSize: 38, fontWeight: 900, color: '#2dd4bf', bg: 'rgba(45,212,191,0.12)', padding: 16, radius: 14, entrance: 'zoom-in' }));
      els.push(textEl((sc.spoken_text || '').slice(0, 150), { y: clampY(podcast ? 560 : 760), fontSize: 54, fontWeight: 900, width: 940, lineHeight: 1.45, entrance: 'rise' }));
      return sceneFor(sc.spoken_text || '', { background: '#060d18', backgroundGradient: '#0f172a', transition: 'zoom', elements: els });
    }
    case 'indices': {
      const rows = extractIndices(vd);
      if (!rows.length) return spokenScene(sc, sp);
      const els: AdElement[] = [textEl('المؤشرات قفلت كده', { y: clampY(300), fontSize: 42, fontWeight: 900, color: '#2dd4bf', entrance: 'zoom-in' })];
      if (podcast) els.push(podcastBadge(sc.speaker, 150));
      rows.forEach((r, i) => {
        const pct = r.pct !== null ? `${fmtPct(r.pct)}` : '';
        const parts = [r.value !== null ? `${r.value}` : null, pct].filter(Boolean).join('  ');
        els.push(textEl(`${r.name}: ${parts}`, {
          y: clampY(470 + i * 150), fontSize: 46, fontWeight: 900,
          color: r.pct !== null ? pctColor(r.pct) : '#f8fafc', delay: 8 + i * 6, entrance: 'slide-left',
        }));
      });
      return sceneFor(sc.spoken_text || '', { background: '#060d18', backgroundGradient: '#0f172a', transition: 'slide', elements: els });
    }
    case 'investor_flow': {
      const fl = extractFlows(vd);
      if (!fl) return spokenScene(sc, sp);
      // إصلاح المعاينة الحية: ارتفاع 780 عند x:48/y:310 (توسيط بهوامش 48/48) —
      // الـ 6 صفوف كاملة (حتى «الأجانب مؤسسات») + إجمالي التداول وبيانات التاريخ بلا قص.
      const widget: AdDataWidgetElement = {
        type: 'data-investor-flow', title: 'معركة السيولة',
        dataAsOf: fl.dataAsOf, turnover: fl.turnover, currency: fl.currency ?? undefined, flows: fl.flows,
        x: 48, y: 310, width: CANVAS_W - 96, height: 780,
        entrance: 'rise', delay: 6, opacity: 1,
      };
      return widgetScene(sc, sp, widget, null);
    }
    case 'candlestick_chart':
    case 'winning_chart': {
      const ch = extractChart(vd);
      if (!ch) return spokenScene(sc, sp);
      const widget: AdDataWidgetElement = {
        type: 'data-candlestick', title: ch.title, ticker: ch.ticker ?? undefined,
        candles: ch.candles, levels: Object.keys(ch.levels).length ? ch.levels : undefined,
        note: ch.note ?? undefined,
        x: 64, y: clampY(340), width: CANVAS_W - 96, height: 820,
        entrance: 'fade', delay: 6, opacity: 1,
      };
      return widgetScene(sc, sp, widget, ch.title);
    }
    case 'stock_card': {
      const st = extractStock(vd);
      if (!st) return spokenScene(sc, sp);
      const widget: AdDataWidgetElement = {
        type: 'data-stock-card', nameAr: st.nameAr, ticker: st.ticker,
        price: st.price, changePct: st.changePct, liquidityScore: st.liquidityScore,
        sector: st.sector ?? undefined, rrRatio: st.rrRatio,
        x: 80, y: clampY(560), width: CANVAS_W - 160, height: 520,
        entrance: 'pop', delay: 6, opacity: 1,
      };
      return widgetScene(sc, sp, widget, st.nameAr);
    }
    case 'lesson_point': {
      const spoken = sc.spoken_text || '';
      return sceneFor(spoken, {
        background: '#f6f3ea', whiteboard: true, transition: 'slide',
        elements: [
          textEl('كبسولة تعليمية', { y: clampY(260), fontSize: 56, fontWeight: 900, color: '#0f172a', entrance: 'typewriter' }),
          textEl(spoken.slice(0, 200), { y: clampY(460), fontSize: 40, fontWeight: 700, color: '#0f172a', width: 900, lineHeight: 1.55, entrance: 'typewriter', delay: 10 }),
          {
            type: 'sketch', shape: 'underline', x: 320, y: clampY(980), width: 440, height: 90,
            color: '#0f172a', strokeWidth: 6, seed: 7 + idx, drawDuration: 16,
          } as AdElement,
        ],
      });
    }
    case 'cta': return ctaScene(sc, sp);
    default: return spokenScene(sc, sp); // kind غير معروف → نص المنطوق فقط
  }
}

function ctaScene(sc: ScriptPackageScene, sp: ScriptPackage): AdScene {
  const els: AdElement[] = [];
  if (sp.voice_mode === 'podcast') els.push(podcastBadge(sc.speaker, 150));
  els.push(...[
    textEl('جاهز تبدأ؟', { y: clampY(620), fontSize: 60, fontWeight: 900, entrance: 'rise' }),
    textEl(CTA_TEXT, { y: clampY(820), fontSize: 44, fontWeight: 900, color: '#ffffff', bg: '#0d9488', padding: 24, radius: 20, entrance: 'pop', delay: 8 }),
    textEl(`🌐 ${OFFICIAL_LINKS.website}`, { y: clampY(1000), fontSize: 34, fontWeight: 800, color: '#2dd4bf', entrance: 'fade', delay: 14 }),
    textEl(`🤖 بوت التحليل الذكي: ${OFFICIAL_LINKS.bot}`, { y: clampY(1080), fontSize: 30, fontWeight: 700, color: '#94a3b8', entrance: 'fade', delay: 18 }),
    textEl(DISCLAIMER_TEXT, { y: clampY(1360), fontSize: 26, fontWeight: 700, color: '#fbbf24', entrance: 'fade', delay: 24 }),
  ]);
  return sceneFor(sc.spoken_text || CTA_TEXT, { background: '#060d18', backgroundGradient: '#0a1f16', transition: 'fade', elements: els });
}
// ── الباني الرئيسي ───────────────────────────────────────────────────
/**
 * يبني { doc, subtitles, socialKit } من ScriptPackage — نقية وقابلة للاختبار.
 * voice_mode غير المعروف يعود لـ solo_male؛ doc.socialKit من social_kit فقط.
 */
export function buildRichStoryboardFromScriptPackage(
  sp: ScriptPackage,
  opts?: { aspect?: '9:16' | '1:1' | '16:9' },
): RichStoryboardResult {
  if (!sp || !Array.isArray(sp.scenes) || sp.scenes.length === 0) {
    throw new StoryboardError('ScriptPackage فارغ أو بلا مشاهد — لا يمكن بناء قصة (Rule 27)');
  }
  const voiceMode: AdProjectDoc['voice_mode'] =
    sp.voice_mode === 'podcast' ? 'podcast' : sp.voice_mode === 'solo_female' ? 'solo_female' : 'solo_male';
  const pkg: ScriptPackage = { ...sp, voice_mode: voiceMode };

  const scenes = pkg.scenes.map((sc, i) => buildScene(sc, pkg, i));
  if (!pkg.scenes.some(sc => (sc.kind || '') === 'cta')) {
    scenes.push(ctaScene({ kind: 'cta', spoken_text: CTA_TEXT }, pkg));
  }

  const voiceoverText = pkg.scenes.map(sc => str(sc.spoken_text_tts, 4000) || str(sc.spoken_text, 4000)).filter(Boolean).join('\n');
  // Wave 4 إصلاح الكابشن: المنطوق الفعلي (spoken_text) — مشاهد investor_flow/
  // candlestick_chart عنصرها الويدجت البصري فنصوص الشاشة وحدها لا تكفي.
  const spokenOf = (i: number, scene: AdScene): string =>
    str(pkg.scenes[i]?.spoken_text_tts, 4000) || str(pkg.scenes[i]?.spoken_text, 4000)
    || scene.elements.filter(e => e.type === 'text')
      .map(e => (e as { text: string }).text.trim()).filter(Boolean).join(' ');
  const subtitles = estimateCaptionsFromScenes(scenes.map((s, i) => ({
    durationInFrames: s.durationInFrames,
    narration: spokenOf(i, s),
  })));
  const dialogueScenes = voiceMode === 'podcast'
    ? scenes.map((s, i) => ({
        speaker: (pkg.scenes[i]?.speaker === 'host_f' ? 'host_f' : 'host_m') as AdPodcastSpeaker,
        text: spokenOf(i, s) || CTA_TEXT,
      })).filter(d => d.text.trim())
    : undefined;

  const socialKit = pkg.social_kit != null ? (normalizeKit(pkg.social_kit) ?? undefined) : undefined;
  const program = PROGRAM_NAMES_AR[pkg.format] || pkg.format;
  const market = AUTO_MARKET_NAMES[pkg.market] || pkg.market;

  const doc: AdProjectDoc = {
    name: `${program} — ${market}`.slice(0, 120),
    scenes,
    voiceoverText,
    voice: 'habibi-eg',
    voice_mode: voiceMode,
    defaultBadge: str(pkg.data_as_of, 80) ?? '',
    aspect: opts?.aspect === '1:1' || opts?.aspect === '16:9' ? opts.aspect : '9:16',
    ...(socialKit ? { socialKit } : {}),
  };
  return { doc, subtitles, socialKit, ...(dialogueScenes ? { dialogueScenes } : {}) };
}

/** تطبيع خفيف لحزمة النشر الواردة (بدون إعادة تنفيذ منطق Python — عرض فقط). */
function normalizeKit(raw: unknown): AdSocialKit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title, 200); const caption = str(r.caption, 4000);
  if (!title || !caption) return null;
  return {
    title, caption,
    hashtags: str(r.hashtags, 400) ?? '',
    pinned_comment: str(r.pinned_comment, 2000) ?? '',
    format: str(r.format, 40) ?? '', market: str(r.market, 20) ?? '',
  };
}
