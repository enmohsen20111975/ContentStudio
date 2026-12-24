/**
 * remotion-reel-props.ts — Pure helpers that build Remotion reel props
 * from REAL radar cache + predictions DB data. Zero fake data (Rule 27).
 * 100% Arabic classification names (Rule 30).
 */
import fs from 'fs';
import path from 'path';

// ── Classification Arabic dictionary (matches buildRadarCarouselData.ts) ─
const CLASSIFICATION_AR: Record<string, string> = {
  EXPLOSIVE_VOLUME: 'انفجار حجمي', BREAKOUT_VOLUME: 'اختراق بزخم سيولة',
  ACCUMULATION: 'تجميع قوي', ACCUMULATION_CONFIRMED: 'تجميع مؤسسي مؤكد',
  INSTITUTIONAL_ACCUMULATION: 'تجميع مؤسسي', QUIET_ACCUMULATION: 'تجميع هادئ',
  PRE_SURGE: 'ما قبل الانطلاق', WEAK_UPTREND: 'صعود ضعيف',
  MAKER_ENTRY: 'دخول صانع سوق', SMART_MONEY_INFLOW: 'تدفق أموال ذكية',
  BUY_PRESSURE: 'ضغط شرائي قوي', LIQUIDITY_SWEEP: 'اختراق سيولة مؤسسية',
  NEAR_BREAKOUT: 'قرب الاختراق', BALANCED_MOMENTUM: 'زخم متوازن',
  CORRECTION_END: 'قرب نهاية التصحيح',
  DISTRIBUTION: 'توزيع', STEALTH_DISTRIBUTION: 'توزيع خفي',
  DISTRIBUTION_TRAP: 'فخ تصريف', FALLING_KNIFE: 'سقوط حر',
  EXHAUSTION: 'إنهاك', RALLY_FADE: 'تلاشي صعود', BULL_TRAP: 'فخ صعودي',
  SELL_PRESSURE: 'ضغط بيعي حاد', DIRTY_DISTRIBUTION: 'تصريف مشبوه',
  AT_PEAK: 'عند الذروة', NEAR_PEAK: 'قرب الذروة', NEUTRAL: 'محايد',
  CORRECTION: 'في تصحيح', DECLINING: 'في تراجع',
  INSUFFICIENT_DATA: 'بيانات غير كافية', UNCLASSIFIED: 'غير مصنف',
};

function clsAr(cls: string | null | undefined): string {
  if (!cls) return 'قيد المتابعة';
  const key = cls.toUpperCase();
  const mapped = CLASSIFICATION_AR[key];
  if (mapped) return mapped;
  // Unknown classifications must never be promoted to a positive marketing label.
  return 'غير مصنف';
}

const MARKET_NAMES_AR: Record<string, string> = {
  EGX: 'البورصة المصرية', TADAWUL: 'تداول السعودية', KSE: 'بورصة الكويت',
  QSE: 'بورصة قطر', US: 'السوق الأمريكي', CRYPTO: 'الكريبتو',
};

const ACTIVE_BUCKETS = new Set([
  'EXPLOSIVE_VOLUME', 'BREAKOUT_VOLUME', 'ACCUMULATION', 'ACCUMULATION_CONFIRMED',
  'INSTITUTIONAL_ACCUMULATION', 'QUIET_ACCUMULATION', 'PRE_SURGE', 'WEAK_UPTREND',
  'MAKER_ENTRY', 'SMART_MONEY_INFLOW', 'BUY_PRESSURE', 'LIQUIDITY_SWEEP',
  'NEAR_BREAKOUT', 'BALANCED_MOMENTUM', 'CORRECTION_END',
]);
const TRAP_BUCKETS = new Set([
  'DISTRIBUTION', 'STEALTH_DISTRIBUTION', 'DISTRIBUTION_TRAP', 'FALLING_KNIFE',
  'EXHAUSTION', 'RALLY_FADE', 'BULL_TRAP', 'SELL_PRESSURE', 'DIRTY_DISTRIBUTION',
]);
const NEAR_END_STAGES = new Set(['RANGE_BOTTOM', 'HEALTHY_PULLBACK']);

// ── Types (mirror remotion-studio/src/types.ts) ──────────────────────
export interface RadarStockReel {
  ticker: string; nameAr: string; price: number | null;
  changePct: number | null; score: number; tagAr: string;
}
export interface RadarPulseReelProps {
  marketCode: string; marketNameAr: string; filterTitle: string; dateStr: string;
  scannedCount: number; activeLiquidityCount: number; trapsCount: number;
  nearCorrectionEndCount: number; top5: RadarStockReel[];
  logoUrl?: string; audioUrl?: string;
}
export interface WinningTradeReelProps {
  marketCode: string; marketNameAr: string; ticker: string; nameAr: string;
  entryDate: string; exitDate: string; entryPrice: number; exitPrice: number;
  returnPct: number; holdingDays: number; statusLabelAr: string;
  logoUrl?: string; audioUrl?: string;
}

const LOGO_URL = '/logo-square.png';

// ── buildRadarReelPropsFromCache ─────────────────────────────────────
export function buildRadarReelPropsFromCache(market: string): RadarPulseReelProps | null {
  const cachePath = path.join(
    process.cwd(), 'vps-service', 'data', 'radar_cache', `radar_last_${market}.json`,
  );
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    const radar = raw.response || raw;
    const stocks: any[] = radar.all_scanned || radar.stocks || [];
    if (!stocks.length) return null;

    let active = 0, traps = 0, nearEnd = 0;
    for (const s of stocks) {
      const cls = String(s.classification || s.liquidity_bucket || '').toUpperCase();
      if (ACTIVE_BUCKETS.has(cls)) active++;
      if (TRAP_BUCKETS.has(cls)) traps++;
      const ctx = s.correction_context;
      if (ctx && typeof ctx === 'object') {
        const stage = String(ctx.correction_stage || '').toUpperCase();
        if (NEAR_END_STAGES.has(stage)) nearEnd++;
      }
    }

    // Marketing reels may feature only explicitly recognized active buckets.
    // Neutral, unknown, stale-schema and risk buckets are excluded.
    const eligible = stocks.filter(s => {
      const cls = String(s.classification || s.liquidity_bucket || '').toUpperCase();
      return ACTIVE_BUCKETS.has(cls);
    });
    eligible.sort((a, b) => (b.liquidity_score || -1) - (a.liquidity_score || -1));
    const top5: RadarStockReel[] = eligible.slice(0, 5).map(s => ({
      ticker: s.ticker || '',
      nameAr: s.name || s.ticker || '',
      price: s.current_price ?? null,
      changePct: s.change_percent ?? null,
      score: s.liquidity_score || 0,
      tagAr: clsAr(s.classification || s.liquidity_bucket),
    }));

    const dd = radar.decision_date || new Date().toISOString().slice(0, 10);
    return {
      marketCode: market,
      marketNameAr: MARKET_NAMES_AR[market] || market,
      filterTitle: 'رادار السيولة',
      dateStr: dd,
      scannedCount: radar.scanned_count || stocks.length,
      activeLiquidityCount: active,
      trapsCount: traps,
      nearCorrectionEndCount: nearEnd,
      top5,
      logoUrl: LOGO_URL,
    };
  } catch {
    return null;
  }
}

// ── buildWinningTradeReelProps ───────────────────────────────────────
export function buildWinningTradeReelProps(market: string): WinningTradeReelProps | null {
  let db: any = null;
  try {
    const { openDb } = require('@/lib/db-manager');
    db = openDb('predictions.db');
  } catch {
    return null;
  }
  if (!db) return null;
  try {
    const tableRow = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='predictions'").get();
    if (!tableRow) return null;
    // Latest winning closed trade for this market.
    const row = db.prepare(
      `SELECT ticker, market, entry_date, exit_date, entry_price, exit_price,
              actual_return, holding_days, status
       FROM predictions
       WHERE market = ? AND actual_return > 0
         AND status IN ('TARGET_HIT', 'TRAILING_PROFIT', 'PROFIT')
       ORDER BY exit_date DESC LIMIT 1`,
    ).get(market) as any;
    if (!row) return null;
    const statusMap: Record<string, string> = {
      TARGET_HIT: 'هدف محقق', TRAILING_PROFIT: 'جني أرباح متدرج', PROFIT: 'صفقة رابحة',
    };
    const entryPrice = Number(row.entry_price) || 0;
    const exitPrice = Number(row.exit_price) || 0;
    const returnPct = Number(row.actual_return) || (entryPrice > 0 ? ((exitPrice - entryPrice) / entryPrice) * 100 : 0);
    return {
      marketCode: market,
      marketNameAr: MARKET_NAMES_AR[market] || market,
      ticker: String(row.ticker || ''),
      nameAr: String(row.ticker || ''),
      entryDate: String(row.entry_date || ''),
      exitDate: String(row.exit_date || ''),
      entryPrice,
      exitPrice,
      returnPct,
      holdingDays: Number(row.holding_days) || 0,
      statusLabelAr: statusMap[String(row.status).toUpperCase()] || 'صفقة رابحة',
      logoUrl: LOGO_URL,
    };
  } catch {
    return null;
  } finally {
    try { db?.close(); } catch {}
  }
}

// ── buildReelSocialCaption ───────────────────────────────────────────
export function buildReelSocialCaption(
  template: 'RadarPulseReel' | 'WinningTradeReel' | 'TikTokRadarAdReel' | 'PromoAdReel',
  props: RadarPulseReelProps | WinningTradeReelProps | any,
): string {
  const lines: string[] = [];
  if (template === 'RadarPulseReel') {
    const p = props as RadarPulseReelProps;
    lines.push(`📊 ${p.filterTitle} — ${p.marketNameAr} | جلسة ${p.dateStr}`);
    if (p.scannedCount > 0) {
      lines.push(`فحصنا ${p.scannedCount} سهم: ${p.activeLiquidityCount} بسيولة نشطة وتجميع، ${p.trapsCount} تحت فخ تصريف، و${p.nearCorrectionEndCount} قرب نهاية تصحيح.`);
    }
    if (p.top5.length > 0) {
      lines.push('');
      lines.push('أقوى الأسهم اليوم:');
      for (let i = 0; i < Math.min(p.top5.length, 5); i++) {
        const s = p.top5[i];
        const chg = s.changePct != null ? ` (${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(1)}%)` : '';
        lines.push(`${i + 1}. ${s.ticker}${chg} — ${s.tagAr}`);
      }
    }
    lines.push('');
    lines.push('لا تتحرك مع القطيع.. راقب السيولة الذكية لحظياً 👇');
  } else if (template === 'TikTokRadarAdReel') {
    const p = props as any;
    lines.push(`🔥 ${p.hookTitle || 'رادار السيولة الذكية'} — ${p.marketNameAr}`);
    if (p.scannedCount > 0) {
      lines.push(`فحصنا ${p.scannedCount} سهم: ${p.activeCount} بسيولة نشطة، ${p.trapsCount} فخ تصريف.`);
    }
    if (p.top3 && p.top3.length > 0) {
      lines.push('');
      lines.push('أقوى الفرص:');
      for (let i = 0; i < Math.min(p.top3.length, 3); i++) {
        const s = p.top3[i];
        const chg = s.changePct != null ? ` (${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(1)}%)` : '';
        lines.push(`${i + 1}. ${s.ticker}${chg} — ${s.tagAr}`);
      }
    }
    lines.push('');
    lines.push('اكتشف أين تتدفق الأموال الذكية 👇');
  } else if (template === 'PromoAdReel') {
    const p = props as any;
    lines.push(`✨ ${p.headline || 'دليل الاستثمار'} — ${p.brandName || ''}`);
    if (p.subheadline) lines.push(p.subheadline);
    if (p.scenes && p.scenes.length > 0) {
      lines.push('');
      for (const s of p.scenes) {
        lines.push(`• ${s.headline}${s.subtext ? ` — ${s.subtext}` : ''}`);
      }
    }
    lines.push('');
    lines.push(`${p.ctaText || 'جرّب مجاناً'} 👇`);
  } else {
    const p = props as WinningTradeReelProps;
    lines.push(`🎯 توثيق صفقة رابحة — ${p.marketNameAr}`);
    lines.push(`${p.ticker}: دخول ${p.entryPrice.toFixed(2)} (${p.entryDate}) → إغلاق ${p.exitPrice.toFixed(2)} (${p.exitDate})`);
    lines.push(`العائد: +${p.returnPct.toFixed(1)}% خلال ${p.holdingDays} جلسة · ${p.statusLabelAr}`);
    lines.push('');
    lines.push('التوقعات الموثّقة بالتاريخ والأرقام 👇');
  }
  lines.push('🌐 https://invist.m2y.net');
  // Market-specific hashtags
  const tags: Record<string, string[]> = {
    EGX: ['#البورصة_المصرية', '#EGX', '#استثمار'],
    TADAWUL: ['#تداول_السعودية', '#Tadawul', '#استثمار'],
    KSE: ['#بورصة_الكويت', '#KSE', '#استثمار'],
    QSE: ['#بورصة_قطر', '#QSE', '#استثمار'],
    US: ['#WallStreet', '#Nasdaq', '#استثمار'],
    CRYPTO: ['#بيتكوين', '#كريبتو', '#استثمار'],
  };
  const mk = (props as any).marketCode || 'EGX';
  if (tags[mk]) lines.push(tags[mk].join(' '));
  return lines.join('\n');
}

// ── buildLessonReelProps — تحويل درس حقيقي كامل من أكاديمية GLMinvestment ──
// إلى مشاهد LessonReel (whiteboard) دون أي حذف أو اختصار لمحتوى الدرس.
// المصدر: academy-encyclopedia/lessons.ts (SSOT). يقرأ: العناوين، الأقسام،
// النصوص كاملة، الرسومات (diagram)، النقاط الرئيسية، والأسئلة (quiz).
import { LESSONS } from '@/modules/education/components/academy-encyclopedia/lessons';

export interface LessonSceneProp {
  heading: string;
  body: string;
  keyPoints?: string[];
  diagram?: { type: 'candle' | 'line' | 'bar' | 'pie'; data: unknown };
}
export interface LessonQuizQProp {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
export interface LessonReelCampaign {
  composition: 'LessonReel';
  brandName: string;
  logoUrl: string;
  lessonTitle: string;
  lessonSummary: string;
  lessonIcon: string;
  voiceoverText: string;        // سرد كامل بدون اختصار
  scenes: LessonSceneProp[];     // كل الأقسام بمحتواها الكامل
  quiz?: LessonQuizQProp[];      // الأسئلة (إن وُجدت)
  ctaText: string;
  ctaUrl: string;
  disclaimer: string;
  lessonId: string;
  lessonSlug: string;
}

export function buildLessonReelProps(lessonSlug: string): LessonReelCampaign | null {
  const lesson = LESSONS.find(l => l.slug === lessonSlug || l.id === lessonSlug);
  if (!lesson) return null;

  const sections = lesson.sections || [];
  // مشاهد كاملة من كل أقسام الدرس — بدون slice أو truncate.
  const scenes: LessonSceneProp[] = sections.map(s => ({
    heading: s.heading || lesson.title,
    body: s.body || '',
    keyPoints: s.keyPoints && s.keyPoints.length ? s.keyPoints : undefined,
    diagram: s.diagram ? { type: s.diagram.type, data: s.diagram.data } : undefined,
  }));

  // الأسئلة (إن وُجدت) — تُحوّل إلى مشهد اختبار في النهاية.
  const quiz: LessonQuizQProp[] | undefined =
    lesson.quiz && lesson.quiz.length
      ? lesson.quiz.map(q => ({
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        }))
      : undefined;

  // سرد صوتي كامل من محتوى الدرس الفعلي — كل قسم + نقاطه + الأسئلة.
  const parts: string[] = [];
  parts.push(`${lesson.title}.`);
  if (lesson.summary) parts.push(lesson.summary);
  for (const s of sections) {
    if (s.heading) parts.push(`${s.heading}.`);
    if (s.body) parts.push(s.body); // النص كامل بدون slice
    if (s.keyPoints && s.keyPoints.length) {
      parts.push('أهم النقاط: ' + s.keyPoints.join('، ') + '.');
    }
  }
  if (quiz && quiz.length) {
    parts.push('والآن اختيار سريع:');
    for (const q of quiz) {
      parts.push(`سؤال: ${q.question}`);
      parts.push(`الإجابة الصحيحة: ${q.options[q.correctIndex]}.`);
      if (q.explanation) parts.push(q.explanation);
    }
  }
  parts.push('تابع باقي الدروس على أكاديمية دليل الاستثمار.');

  return {
    composition: 'LessonReel',
    brandName: 'أكاديمية دليل الاستثمار',
    logoUrl: 'logo-square.png',
    lessonTitle: lesson.title,
    lessonSummary: lesson.summary || '',
    lessonIcon: lesson.icon || '📚',
    voiceoverText: parts.join(' '),
    scenes,
    quiz,
    ctaText: 'تابع الدروس',
    ctaUrl: 'invist.m2y.net',
    disclaimer: 'إخلاء مسؤولية: المحتوى تعليمي إرشادي فقط ولا يشكل توصية شراء أو بيع',
    lessonId: lesson.id,
    lessonSlug: lesson.slug,
  };
}

/** قائمة الدروس المتاحة للإنتاج (معرّف + عنوان) — لوحة اختيار الموضوع. */
export function listLessonAdOptions(): { slug: string; title: string; icon: string; level: string }[] {
  return LESSONS.map(l => ({ slug: l.slug, title: l.title, icon: l.icon || '📚', level: l.level || 'متوسط' }));
}

// ── buildTradingAnalysisReelProps — تحليل جلسة تداول حقيقي من رادار GLMinvestment ──
// بيانات فعلية فقط (entry/TP/stop/RR + momentum + volume + classification).
// لا اختراع لأسعار أو مؤشرات أو شموع غير موجودة.
export interface TradingAnalysisCampaign {
  composition: 'TradingAnalysisReel';
  brandName: string;
  logoUrl: string;
  marketCode: string;
  marketNameAr: string;
  dateStr: string;
  ticker: string;
  nameAr: string;
  currentPrice: number;
  changePct: number;
  prevClose: number;
  classification: string;
  classificationAr: string;
  liquidityScore: number;
  volumeRatio: number;
  atr20Pct: number;
  roc10d: number | null;
  roc30d: number | null;
  tradeLevels: {
    entry: number; tp1: number; tp1_pct: number; tp2: number; tp2_pct: number;
    stop_loss: number; stop_pct: number; rr: number; source: string;
  } | null;
  whoState: string;
  voiceoverText: string;
  ctaText: string;
  ctaUrl: string;
  disclaimer: string;
}


/** قائمة الأسهم المتاحة لتحليل التداول (لها مستويات دخول/خروج فعلية). */
export function listTradingAnalysisStocks(market = 'EGX'): { ticker: string; nameAr: string; classificationAr: string }[] {
  const cachePath = path.join(process.cwd(), 'vps-service', 'data', 'radar_cache', `radar_last_${market}.json`);
  if (!fs.existsSync(cachePath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    const radar = raw.response || raw;
    const stocks: any[] = radar.all_scanned || radar.stocks || [];
    return stocks
      .filter((s: any) => s.radar_trade_levels && typeof s.radar_trade_levels.entry_price === "number")
      .map((s: any) => ({
        ticker: String(s.ticker || ''),
        nameAr: String(s.name || s.ticker || ''),
        classificationAr: clsAr(s.classification || s.liquidity_bucket),
      }));
  } catch {
    return [];
  }
}

export function buildTradingAnalysisReelProps(ticker: string, market = 'EGX'): TradingAnalysisCampaign | null {
  const cachePath = path.join(process.cwd(), 'vps-service', 'data', 'radar_cache', `radar_last_${market}.json`);
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    const radar = raw.response || raw;
    const stocks: any[] = radar.all_scanned || radar.stocks || [];
    const s = stocks.find((x: any) => String(x.ticker).toUpperCase() === String(ticker).toUpperCase());
    if (!s) return null;

    const tl = s.radar_trade_levels;
    const tradeLevels = tl && typeof tl.entry_price === "number" ? {
      entry: Number(tl.entry_price), tp1: Number(tl.tp1), tp1_pct: Number(tl.tp1_pct),
      tp2: Number(tl.tp2), tp2_pct: Number(tl.tp2_pct),
      stop_loss: Number(tl.stop_loss), stop_pct: Number(tl.stop_pct),
      rr: Number(tl.rr), source: String(tl.source || 'DYNAMIC_RISK_MODEL'),
    } : null;

    const swing = s.swing_structure || {};
    const whoState = String(swing.who_state || swing.classification || '');
    const clsArVal = clsAr(s.classification || s.liquidity_bucket);

    const parts: string[] = [];
    parts.push(`تحليل جلسة تداول لسهم ${s.name || s.ticker} في ${MARKET_NAMES_AR[market] || market}.`);
    parts.push(`السعر الحالي ${Number(s.current_price || 0)} جنيه، بتغيّر ${Number(s.change_percent || 0).toFixed(2)} بالمئة.`);
    parts.push(`تصنيف الرادار: ${clsArVal}.`);
    parts.push(`نتيجة السيولة: ${Number(s.liquidity_score || 0)} من 100.`);
    parts.push(`نسبة الحجم: ${Number(s.volume_ratio || 0).toFixed(2)} ضعف المتوسط.`);
    parts.push(`التذبذب اليومي: ${Number(s.atr20_pct || 0).toFixed(1)} بالمئة.`);
    if (s.roc_30d != null) parts.push(`الزخم خلال 30 يوم: ${Number(s.roc_30d).toFixed(1)} بالمئة.`);
    if (tradeLevels) {
      parts.push(`مستويات التحليل: الدخول عند ${tradeLevels.entry}، الهدف الأول ${tradeLevels.tp1} بزيادة ${tradeLevels.tp1_pct} بالمئة، الهدف الثاني ${tradeLevels.tp2} بزيادة ${tradeLevels.tp2_pct} بالمئة، ووقف الخسارة عند ${tradeLevels.stop_loss} بنزول ${tradeLevels.stop_pct} بالمئة.`);
      parts.push(`نسبة العائد إلى المخاطرة: ${tradeLevels.rr} إلى 1.`);
    } else {
      parts.push('لا توجد مستويات دخول موثّقة لهذا السهم في الجلسة الحالية.');
    }
    if (whoState) parts.push(whoState);
    parts.push('هذا تحليل آلي إرشادي من رادار دليل الاستثمار، وليس توصية شراء أو بيع.');

    return {
      composition: 'TradingAnalysisReel',
      brandName: 'دليل الاستثمار',
      logoUrl: 'logo-square.png',
      marketCode: market,
      marketNameAr: MARKET_NAMES_AR[market] || market,
      dateStr: String(radar.decision_date || ''),
      ticker: String(s.ticker || ''),
      nameAr: String(s.name || s.ticker || ''),
      currentPrice: Number(s.current_price || 0),
      changePct: Number(s.change_percent || 0),
      prevClose: Number(s.prev_close || 0),
      classification: String(s.classification || s.liquidity_bucket || ''),
      classificationAr: clsArVal,
      liquidityScore: Number(s.liquidity_score || 0),
      volumeRatio: Number(s.volume_ratio || 0),
      atr20Pct: Number(s.atr20_pct || 0),
      roc10d: s.roc_10d != null ? Number(s.roc_10d) : null,
      roc30d: s.roc_30d != null ? Number(s.roc_30d) : null,
      tradeLevels,
      whoState,
      voiceoverText: parts.join(' '),
      ctaText: 'جرّب رادار دليل الاستثمار',
      ctaUrl: 'invist.m2y.net',
      disclaimer: 'إخلاء مسؤولية: تحليل آلي إرشادي فقط — مراجعة المخاطر مسؤولية المستثمر',
    };
  } catch {
    return null;
  }
}

// ── Smart Reports → Content Brief (Phase 3, 2026-12-18) ─────────────
/**
 * تقرير ذكي → سكربتات محتوى جاهزة للتحرير.
 * يجمع الإحصائيات الحقيقية من المنصة (رادار السيولة + صفقات موثقة) ويبني منها
 * سكربتات تعليق صوتي + كابشنات جاهزة للنسخ إلى محرر الإعلان (الخطوة 1).
 * القاعدة 27: كل رقم من البيانات الفعلية — ما لا تتوفر بياناته يذكر صراحةً
 * بأنه مفقود ولا يُخترع بديل له.
 */
export interface SmartBriefScript {
  type: string;          // 'opportunities' | 'verified_trade' | 'weekly_recap'
  titleAr: string;
  script: string;        // نص جاهز للصوت (voiceoverText)
  caption: string;       // نص بوست اجتماعي جاهز
  hasData: boolean;
  missingReason?: string;
}

export interface SmartBrief {
  market: string;
  marketNameAr: string;
  generatedAt: string;
  stats: {
    radar: { available: boolean; dateStr?: string; scannedCount?: number; activeLiquidityCount?: number; trapsCount?: number; nearCorrectionEndCount?: number; top5?: RadarStockReel[] };
    verifiedTrade: { available: boolean; ticker?: string; returnPct?: number; entryDate?: string; exitDate?: string; holdingDays?: number };
  };
  scripts: SmartBriefScript[];
}

export function buildSmartReportBrief(market: string): SmartBrief {
  const m = String(market || 'EGX').toUpperCase();
  const marketNameAr = MARKET_NAMES_AR[m] || m;
  const PLATFORM = 'invist.m2y.net';
  const scripts: SmartBriefScript[] = [];

  // ── 1) رادار السيولة → سكربت الفرص ──
  const radar = buildRadarReelPropsFromCache(m);
  if (radar && radar.top5.length > 0) {
    const featured = radar.top5.slice(0, 5);
    const stockText = featured.map((s, i) =>
      `السهم ${i + 1}: ${s.nameAr || s.ticker} (${s.ticker}) — درجة سيولة ${s.score}، التصنيف: ${s.tagAr}.`,
    ).join(' ');
    const script =
      `تقرير رادار السيولة في ${radar.marketNameAr} بتاريخ ${radar.dateStr}. ` +
      `تم فحص ${radar.scannedCount} سهم. ` +
      `عدد الأسهم ذات السيولة النشطة ${radar.activeLiquidityCount}، وعدد حالات التصريف أو الفخاخ ${radar.trapsCount}. ` +
      `${stockText} ` +
      `تابع رادار دليل الاستثمار على ${PLATFORM}. هذا محتوى تحليلي وليس توصية شراء أو بيع.`;
    const caption =
      `رادار السيولة — ${radar.marketNameAr} ${radar.dateStr}\n` +
      `فحصنا ${radar.scannedCount} سهم — السيولة النشطة: ${radar.activeLiquidityCount} — الفخاخ: ${radar.trapsCount}\n` +
      featured.map(s => `• ${s.ticker}: ${s.tagAr} (سيولة ${s.score})`).join('\n') +
      `\n\nالمنصة: https://${PLATFORM}\n#دليل_الاستثمار #رادار_السيولة`;
    scripts.push({ type: 'opportunities', titleAr: 'فرص الرادار اليوم', script, caption, hasData: true });
  } else {
    scripts.push({
      type: 'opportunities', titleAr: 'فرص الرادار اليوم', script: '', caption: '', hasData: false,
      missingReason: `لا توجد جلسة رادار حديثة لسوق ${m} (ملف radar_last_${m}.json غير موجود أو فارغ) — السكربت ممنوع إلا من بيانات فعلية`,
    });
  }

  // ── 2) صفقة موثقة → سكربت التوثيق ──
  const trade = buildWinningTradeReelProps(m);
  if (trade) {
    const script =
      `توثيق صفقة رابحة في ${trade.marketNameAr}. السهم ${trade.ticker}. ` +
      `سعر الدخول ${trade.entryPrice}، وسعر الخروج ${trade.exitPrice}. ` +
      `العائد المحقق ${trade.returnPct.toFixed(1)} بالمئة خلال ${trade.holdingDays} جلسة. ` +
      `تاريخ الدخول ${trade.entryDate}، وتاريخ الخروج ${trade.exitDate}. ${trade.statusLabelAr}. ` +
      `الأرقام من سجل الصفقات الفعلية في النظام. تابع دليل الاستثمار على ${PLATFORM}.`;
    const caption =
      `صفقة موثقة — ${trade.ticker} (${trade.marketNameAr})\n` +
      `دخول ${trade.entryPrice} → خروج ${trade.exitPrice} | عائد ${trade.returnPct >= 0 ? '+' : ''}${trade.returnPct.toFixed(1)}% خلال ${trade.holdingDays} جلسة\n` +
      `${trade.entryDate} → ${trade.exitDate}\n` +
      `من سجل الصفقات الفعلي — لا توقعات مفخخة\n\nhttps://${PLATFORM}\n#دليل_الاستثمار`;
    scripts.push({ type: 'verified_trade', titleAr: 'صفقة موثقة', script, caption, hasData: true });
  } else {
    scripts.push({
      type: 'verified_trade', titleAr: 'صفقة موثقة', script: '', caption: '', hasData: false,
      missingReason: `لا توجد صفقة مغلقة رابحة موثقة لسوق ${m} في قاعدة التوقعات — لن نعرض أي رقم غير موثق`,
    });
  }

  // ── 3) ملخص أسبوعي من بيانات الرادار (إن توفرت) ──
  if (radar && radar.top5.length > 0) {
    const top = radar.top5[0];
    const script =
      `ملخص أسبوعي لرادار السيولة في ${radar.marketNameAr}. ` +
      `أقوى سهم من حيث السيولة هذا الأسبوع: ${top.nameAr || top.ticker} بدرجة ${top.score} وتصنيف ${top.tagAr}. ` +
      `إجمالي الأسهم المفحوصة ${radar.scannedCount}. عدد الفرص النشطة ${radar.activeLiquidityCount}. ` +
      `تابع أقوى الفرص أولاً بكل تفاصيلها على ${PLATFORM}. هذا ملخص تحليلي وليس توصية.`;
    const caption =
      `الملخص الأسبوعي — ${radar.marketNameAr}\n` +
      `أقوى سيولة: ${top.ticker} (${top.tagAr} — ${top.score})\n` +
      `فرص نشطة: ${radar.activeLiquidityCount} من ${radar.scannedCount} سهم مفحوص\n\nhttps://${PLATFORM}\n#دليل_الاستثمار`;
    scripts.push({ type: 'weekly_recap', titleAr: 'الملخص الأسبوعي', script, caption, hasData: true });
  } else {
    scripts.push({
      type: 'weekly_recap', titleAr: 'الملخص الأسبوعي', script: '', caption: '', hasData: false,
      missingReason: 'يعتمد على بيانات الرادار — غير متوفرة لسوق ' + m,
    });
  }

  return {
    market: m,
    marketNameAr,
    generatedAt: new Date().toISOString(),
    stats: {
      radar: radar ? {
        available: true, dateStr: radar.dateStr, scannedCount: radar.scannedCount,
        activeLiquidityCount: radar.activeLiquidityCount, trapsCount: radar.trapsCount,
        nearCorrectionEndCount: radar.nearCorrectionEndCount, top5: radar.top5,
      } : { available: false },
      verifiedTrade: trade ? {
        available: true, ticker: trade.ticker, returnPct: trade.returnPct,
        entryDate: trade.entryDate, exitDate: trade.exitDate, holdingDays: trade.holdingDays,
      } : { available: false },
    },
    scripts,
  };
}
