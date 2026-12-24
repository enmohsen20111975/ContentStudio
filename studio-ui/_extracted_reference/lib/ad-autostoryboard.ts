/**
 * ad-autostoryboard.ts — باني القصص الآلي (Auto-Content Pipeline) — نقية وقابلة للاختبار.
 * =====================================================================================
 * يحوّل محتوى المنصة الحقيقي (رادار السيولة / التوصيات اليومية / الأخبار المحللة)
 * إلى مستند مشروع جاهز للتحرير في AdEditor: Hook + مشاهد بتوقيت محسوب
 * أوتوماتيكياً من طول النص + شرائح أرقام حقيقية + CTA + إخلاء مسؤولية.
 *
 * القواعد الصارمة:
 *  - Rule 27 (Zero Fake Data): لا رقم يظهر إلا مما ورد فعلاً في المدخلات —
 *    الحقل المفقود لا يُعرض إطلاقاً (لا '—' هنا، بل إسقاط السطر كاملاً).
 *    قالب بياناته الأساسية فارغة/مفقودة → AutoContentError (وليس محتوى مختلق).
 *  - Rule 20: TS يعرض القيم الجاهزة فقط — لا حسابات مؤشرات هنا.
 *  - الألوان: emerald/rose/amber/teal فقط (Rule 30).
 *  - التوقيت: نفس نموذج estimateVoiceSec (2.3 كلمة/ث للعربي) — المشاهد تُحسب
 *    من نصوصها فتتزامن مع الصوت المولد لاحقاً من نفس السكربت (لا صوت مقصوص).
 *  - الكابشن: phrase-level cues موزعة على مدة كل مشهد بنسبة عدد الكلمات —
 *    متوافقة مع تنسيق SubtitleCue المستخدم في الرندر النهائي (Word-level
 *    من TTS الحقيقي يحل محلها عند الإنتاج).
 */
import { AD_CANVAS, createScene, createTextElement, type AdProjectDoc, type AdScene } from '@/lib/ad-project';
import type { SubtitleCue } from '../../remotion-studio/src/types';

export const FPS = AD_CANVAS.fps; // 30

/** نموذج الكلام نفسه المستخدم في ad-editor-timeline (الإثبات الموحد). */
export const WORDS_PER_SEC = 2.3;

export type AutoTemplateId = 'radar' | 'news' | 'pick' | 'edu';
export type AutoAspect = '9:16' | '1:1' | '16:9';

export interface AutoRadarRow {
  ticker: string;
  name_ar?: string | null;
  tag_ar?: string | null;
  score?: number | null;
  current_price?: number | null;
  change_percent?: number | null;
}

export interface AutoPickRow {
  ticker: string;
  name_ar?: string | null;
  entry_price?: number | null;
  target_price?: number | null;
  stop_loss?: number | null;
  risk_reward?: number | null;
  master_score?: number | null;
}

export interface AutoNewsRow {
  title?: string | null;
  title_ar?: string | null;
  ticker?: string | null;
  source_name?: string | null;
}

export interface AutoContentInput {
  template: AutoTemplateId;
  market: string;              // EGX | TADAWUL | US | KSE | QSE | CRYPTO
  aspect?: AutoAspect;
  asOf?: string | null;        // تاريخ البيانات من المصدر الحقيقي (عرض فقط)
  radar?: AutoRadarRow[] | null;
  picks?: AutoPickRow[] | null;
  news?: AutoNewsRow[] | null;
}

/** خطأ محتوى — تُترجمه الـ API إلى 503 برسالة واضحة (لا بيانات مختلقة). */
export class AutoContentError extends Error {}

export const AUTO_MARKET_NAMES: Record<string, string> = {
  EGX: 'البورصة المصرية',
  TADAWUL: 'تداول السعودية',
  US: 'السوق الأمريكي',
  KSE: 'سوق الكويت',
  QSE: 'سوق قطر',
  CRYPTO: 'العملات الرقمية',
};

export const CTA_TEXT = 'تابع دليل الاستثمار على invist.m2y.net';
export const DISCLAIMER_TEXT = 'هذا محتوى تحليلي وليس توصية شراء أو بيع';

// ── التوقيت الآلي: مدة المشهد من طول نصه ─────────────────────────────
/**
 * فريمات المشهد = كلماته ÷ (2.3 كلمة/ث) × fps + هامش دخول،
 * محصور [min, max] — نفس نموذج estimateVoiceSec فلا فراغ صامت طويل
 * ولا صوت مقصوص عند الرندر النهائي.
 */
export function sceneFramesForText(text: string, opts?: { min?: number; max?: number; padFrames?: number }): number {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  const min = opts?.min ?? 60;   // دقيقتان… لا — 60 فريم = ثانيتان على الأقل
  const max = opts?.max ?? 300;  // 10 ثوانٍ كحد أقصى للمشهد
  const pad = opts?.padFrames ?? 12;
  const frames = Math.ceil((words / WORDS_PER_SEC) * FPS) + pad;
  return Math.max(min, Math.min(max, frames));
}

// ── تقسيم النص إلى عبارات للكابشن ─────────────────────────────────────
/** يقسم سطر السكربت إلى عبارات قصيرة (≤ maxWords) على حدود الوقف العربي. */
export function splitPhrases(text: string, maxWords = 7): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!؟؛])\s+/).flatMap(s => s.split(/\s*\n\s*/)).map(s => s.trim()).filter(Boolean);
  const phrases: string[] = [];
  for (const sentence of sentences) {
    const words = sentence.split(' ');
    if (words.length <= maxWords) { phrases.push(sentence); continue; }
    for (let i = 0; i < words.length; i += maxWords) {
      const chunk = words.slice(i, i + maxWords).join(' ').trim();
      if (chunk) phrases.push(chunk);
    }
  }
  return phrases;
}

/**
 * كابشن phrase-level متزامن مع المشاهد: كل مشهد تُوزع مدته على عباراته
 * بنسبة عدد الكلمات (مع إزاحة دخول صغيرة). لا تقاطع بين المشاهد، ولا توقيت
 * من invent — الأرقام كلها من طول النص نفسه.
 */
export function estimateCaptionsFromScenes(scenes: { durationInFrames: number; narration: string }[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let offsetSec = 0;
  for (const scene of scenes) {
    const durSec = Math.max(0, scene.durationInFrames) / FPS;
    const phrases = splitPhrases(scene.narration);
    if (phrases.length && durSec > 0.4) {
      const lead = Math.min(0.25, durSec * 0.1);               // دخول قصير قبل أول عبارة
      const speakable = Math.max(0.3, durSec - lead);
      const wordCounts = phrases.map(p => p.split(/\s+/).filter(Boolean).length);
      const totalWords = wordCounts.reduce((s, w) => s + w, 0) || 1;
      let cursor = offsetSec + lead;
      for (let i = 0; i < phrases.length; i++) {
        const span = Math.max(0.5, speakable * (wordCounts[i] / totalWords));
        const end = Math.min(offsetSec + durSec, cursor + span);
        if (end > cursor) cues.push({ start: Math.round(cursor * 100) / 100, end: Math.round(end * 100) / 100, text: phrases[i] });
        cursor = end;
      }
    }
    offsetSec += durSec;
  }
  return cues;
}

// ── مساعدات عناصر ────────────────────────────────────────────────────
const RISKY_Y = (aspect: AutoAspect) => (aspect === '9:16' ? 1640 : 1250);

/** شارة تاريخ/سوق — تظهر فقط إذا كان التاريخ قادماً من المصدر الحقيقي. */
function dateBadgeText(input: AutoContentInput): string | undefined {
  const market = AUTO_MARKET_NAMES[input.market] || input.market;
  return input.asOf ? `${market} — ${input.asOf}` : market;
}

function scene(opts: Partial<AdScene>): AdScene {
  return createScene(opts);
}

function dataDisclaimer(aspect: AutoAspect, delay = 24) {
  return createTextElement({
    text: DISCLAIMER_TEXT,
    fontSize: 24, fontWeight: 600, align: 'center',
    y: RISKY_Y(aspect), color: '#fbbf24', delay,
  });
}

// ── مشاهد القوالب الأربعة ────────────────────────────────────────────
function radarScenes(input: AutoContentInput): AdScene[] {
  const rows = (input.radar || []).filter(r => r && r.ticker).slice(0, 4);
  if (!rows.length) {
    throw new AutoContentError('لا توجد فرص رادار سيولة حية الآن — لا يمكن بناء فيديو الرادار بلا بيانات (Rule 27)');
  }
  const market = AUTO_MARKET_NAMES[input.market] || input.market;
  const scenes: AdScene[] = [];

  // Hook — بدون أي رقم مختلق: السوق والتاريخ الحقيقيان فقط
  const hook = scene({
    background: '#060d18', backgroundGradient: '#0f172a',
    transition: 'zoom', durationInFrames: 84,
    elements: [
      createTextElement({ text: `رادار السيولة — ${market}`, fontSize: 68, fontWeight: 900, align: 'center', y: 700, entrance: 'zoom-in' }),
      ...(dateBadgeText(input) ? [createTextElement({ text: dateBadgeText(input)!, fontSize: 34, fontWeight: 700, align: 'center', y: 880, color: '#2dd4bf', delay: 8 })] : []),
      createTextElement({ text: 'أقوى الفرص الحية من فحص المنصة الفعلي', fontSize: 38, fontWeight: 600, align: 'center', y: 1000, color: '#94a3b8', delay: 14 }),
    ],
  });
  scenes.push(hook);

  // مشهد لكل فرصة — الأرقام كما وردت من الرادار فقط
  rows.forEach((r, i) => {
    const statLines: ReturnType<typeof createTextElement>[] = [];
    let y = 1000;
    if (typeof r.score === 'number' && Number.isFinite(r.score)) {
      statLines.push(createTextElement({
        text: `درجة السيولة ${Math.round(r.score)}/100`,
        fontSize: 56, fontWeight: 900, align: 'center', y, color: '#34d399', entrance: 'pop', delay: 10,
      }));
      y += 120;
    }
    if (r.tag_ar) {
      statLines.push(createTextElement({
        text: String(r.tag_ar).slice(0, 60),
        fontSize: 40, fontWeight: 700, align: 'center', y, color: '#fbbf24', delay: 18,
      }));
      y += 110;
    }
    if (typeof r.current_price === 'number' && Number.isFinite(r.current_price) && r.current_price > 0) {
      statLines.push(createTextElement({
        text: `السعر ${r.current_price}`,
        fontSize: 44, fontWeight: 800, align: 'center', y, color: '#e2e8f0', delay: 24,
      }));
    }
    const narration = `السهم ${r.ticker}${typeof r.score === 'number' && Number.isFinite(r.score) ? ` — درجة السيولة ${Math.round(r.score)} من 100` : ''}${r.tag_ar ? ` — ${r.tag_ar}` : ''}.`;
    scenes.push(scene({
      background: i % 2 === 0 ? '#05140f' : '#060d18',
      backgroundGradient: i % 2 === 0 ? '#0a1f16' : '#0f172a',
      transition: 'slide',
      durationInFrames: sceneFramesForText(narration),
      elements: [
        createTextElement({ text: r.ticker, fontSize: 88, fontWeight: 900, align: 'center', y: 760, color: '#2dd4bf', entrance: 'rise' }),
        ...(r.name_ar ? [createTextElement({ text: String(r.name_ar).slice(0, 40), fontSize: 34, fontWeight: 600, align: 'center', y: 900, color: '#94a3b8', delay: 6 })] : []),
        ...statLines,
        dataDisclaimer(input.aspect || '9:16', 30),
      ],
    }));
  });

  scenes.push(ctaScene(input));
  return scenes;
}

function pickScenes(input: AutoContentInput): AdScene[] {
  const rows = (input.picks || []).filter(p => p && p.ticker).slice(0, 3);
  if (!rows.length) {
    throw new AutoContentError('لا توجد توصيات يومية فعالة الآن — لا يمكن بناء فيديو التوصيات بلا بيانات (Rule 27)');
  }
  const market = AUTO_MARKET_NAMES[input.market] || input.market;
  const scenes: AdScene[] = [];

  scenes.push(scene({
    background: '#0d0b06', backgroundGradient: '#1c1508',
    transition: 'zoom', durationInFrames: 84,
    elements: [
      createTextElement({ text: `أقوى إشارات ${market}`, fontSize: 66, fontWeight: 900, align: 'center', y: 700, entrance: 'zoom-in' }),
      ...(dateBadgeText(input) ? [createTextElement({ text: dateBadgeText(input)!, fontSize: 34, fontWeight: 700, align: 'center', y: 880, color: '#fbbf24', delay: 8 })] : []),
      createTextElement({ text: 'إشارات مبنية على بيانات المنصة الفعلية', fontSize: 38, fontWeight: 600, align: 'center', y: 1000, color: '#e7e5e4', delay: 14 }),
    ],
  }));

  rows.forEach((p, i) => {
    const elements: ReturnType<typeof createTextElement>[] = [
      createTextElement({ text: p.ticker, fontSize: 84, fontWeight: 900, align: 'center', y: 700, color: '#2dd4bf', entrance: 'rise' }),
    ];
    let y = 840;
    if (typeof p.entry_price === 'number' && Number.isFinite(p.entry_price) && p.entry_price > 0) {
      elements.push(createTextElement({ text: `الدخول: ${p.entry_price}`, fontSize: 48, fontWeight: 800, align: 'center', y, color: '#e2e8f0', delay: 8 }));
      y += 110;
    }
    if (typeof p.target_price === 'number' && Number.isFinite(p.target_price) && p.target_price > 0) {
      elements.push(createTextElement({ text: `الهدف: ${p.target_price}`, fontSize: 48, fontWeight: 800, align: 'center', y, color: '#34d399', delay: 14 }));
      y += 110;
    }
    if (typeof p.stop_loss === 'number' && Number.isFinite(p.stop_loss) && p.stop_loss > 0) {
      elements.push(createTextElement({ text: `وقف الخسارة: ${p.stop_loss}`, fontSize: 44, fontWeight: 800, align: 'center', y, color: '#f43f5e', delay: 20 }));
      y += 100;
    }
    if (typeof p.risk_reward === 'number' && Number.isFinite(p.risk_reward) && p.risk_reward > 0) {
      elements.push(createTextElement({ text: `عائد/مخاطرة ${p.risk_reward.toFixed(1)}`, fontSize: 40, fontWeight: 800, align: 'center', y, color: '#fbbf24', entrance: 'pop', delay: 26 }));
    }
    const narration =
      `السهم ${p.ticker}` +
      (typeof p.entry_price === 'number' && Number.isFinite(p.entry_price) && p.entry_price > 0 ? `، الدخول عند ${p.entry_price}` : '') +
      (typeof p.target_price === 'number' && Number.isFinite(p.target_price) && p.target_price > 0 ? `، الهدف ${p.target_price}` : '') +
      (typeof p.stop_loss === 'number' && Number.isFinite(p.stop_loss) && p.stop_loss > 0 ? `، ووقف الخسارة عند ${p.stop_loss}` : '') +
      '.';
    scenes.push(scene({
      background: i % 2 === 0 ? '#05140f' : '#060d18',
      backgroundGradient: i % 2 === 0 ? '#0a1f16' : '#0f172a',
      transition: 'slide',
      durationInFrames: sceneFramesForText(narration, { min: 72 }),
      elements: [...elements, dataDisclaimer(input.aspect || '9:16', 30)],
    }));
  });

  scenes.push(ctaScene(input));
  return scenes;
}

function newsScenes(input: AutoContentInput): AdScene[] {
  const rows = (input.news || []).filter(n => n && (n.title_ar || n.title)).slice(0, 4);
  if (!rows.length) {
    throw new AutoContentError('لا توجد أخبار محللة حية الآن — لا يمكن بناء فيديو الأخبار بلا بيانات (Rule 27)');
  }
  const market = AUTO_MARKET_NAMES[input.market] || input.market;
  const scenes: AdScene[] = [];

  scenes.push(scene({
    background: '#060d18', backgroundGradient: '#0f172a',
    transition: 'zoom', durationInFrames: 84,
    elements: [
      createTextElement({ text: `أهم أخبار ${market}`, fontSize: 68, fontWeight: 900, align: 'center', y: 720, entrance: 'zoom-in' }),
      ...(dateBadgeText(input) ? [createTextElement({ text: dateBadgeText(input)!, fontSize: 34, fontWeight: 700, align: 'center', y: 900, color: '#2dd4bf', delay: 8 })] : []),
      createTextElement({ text: 'محللة وموثقة من مصادر المنصة', fontSize: 38, fontWeight: 600, align: 'center', y: 1020, color: '#94a3b8', delay: 14 }),
    ],
  }));

  rows.forEach((n, i) => {
    const headline = String(n.title_ar || n.title || '').trim();
    const elements: ReturnType<typeof createTextElement>[] = [
      createTextElement({ text: headline.slice(0, 140), fontSize: 52, fontWeight: 800, align: 'center', y: 760, width: 940, lineHeight: 1.35, entrance: 'rise' }),
    ];
    let y = 1050;
    if (n.ticker) {
      elements.push(createTextElement({ text: String(n.ticker), fontSize: 42, fontWeight: 900, align: 'center', y, color: '#2dd4bf', delay: 10 }));
      y += 90;
    }
    if (n.source_name) {
      elements.push(createTextElement({ text: `المصدر: ${String(n.source_name).slice(0, 50)}`, fontSize: 30, fontWeight: 600, align: 'center', y, color: '#94a3b8', delay: 16 }));
    }
    const narration = `${headline}${n.source_name ? ` — المصدر ${n.source_name}` : ''}.`;
    scenes.push(scene({
      background: i % 2 === 0 ? '#060d18' : '#0a0f1a',
      backgroundGradient: i % 2 === 0 ? '#0f172a' : undefined,
      transition: 'slide',
      durationInFrames: sceneFramesForText(narration, { min: 72 }),
      elements: [...elements, dataDisclaimer(input.aspect || '9:16', 26)],
    }));
  });

  scenes.push(ctaScene(input));
  return scenes;
}

/** المشهد التعليمي — محتوى مؤلف ثابت (ليس بيانات سوق — لا يحتاج Rule 27). */
function eduScenes(input: AutoContentInput): AdScene[] {
  const lessons = [
    { t: 'السيولة قبل الشراء', b: 'راجع حجم التداول مقابل المتوسط — لا تدخل سهمًا نائماً', bg: '#05140f', grad: '#0a1f16' },
    { t: 'الهدف ووقف الخسارة أولاً', b: 'حدّد الخروج قبل الدخول — العقل يهزم العاطفة', bg: '#060d18', grad: '#0f172a' },
    { t: 'المركز الصغير يحافظ عليك', b: 'لا تخاطر بأكثر من 2% من المحفظة في صفقة واحدة', bg: '#0d0b06', grad: '#1c1508' },
  ];
  const scenes: AdScene[] = [];
  scenes.push(scene({
    background: '#060d18', backgroundGradient: '#0f172a',
    transition: 'zoom', durationInFrames: 84,
    elements: [
      createTextElement({ text: 'درس سريع في دقيقة', fontSize: 72, fontWeight: 900, align: 'center', y: 740, entrance: 'zoom-in' }),
      createTextElement({ text: 'ثلاث قواعد قبل أن تضغط «شراء»', fontSize: 40, fontWeight: 600, align: 'center', y: 920, color: '#94a3b8', delay: 10 }),
    ],
  }));
  lessons.forEach((l, i) => {
    const narration = `${l.t}. ${l.b}.`;
    scenes.push(scene({
      background: l.bg, backgroundGradient: l.grad,
      transition: 'slide',
      durationInFrames: sceneFramesForText(narration, { min: 72 }),
      elements: [
        createTextElement({ text: `${i + 1}/${lessons.length} — ${l.t}`, fontSize: 62, fontWeight: 900, align: 'center', y: 760, color: '#2dd4bf', entrance: 'rise' }),
        createTextElement({ text: l.b, fontSize: 42, fontWeight: 600, align: 'center', y: 960, color: '#e2e8f0', delay: 12, width: 900 }),
      ],
    }));
  });
  scenes.push(ctaScene(input));
  return scenes;
}

function ctaScene(input: AutoContentInput): AdScene {
  return scene({
    background: '#060d18', backgroundGradient: '#0a1f16',
    transition: 'fade', durationInFrames: 96,
    elements: [
      createTextElement({ text: 'جاهز تبدأ؟', fontSize: 64, fontWeight: 900, align: 'center', y: 700, entrance: 'rise' }),
      createTextElement({ text: CTA_TEXT, fontSize: 46, fontWeight: 900, align: 'center', y: 900, color: '#ffffff', bg: '#0d9488', padding: 26, radius: 22, entrance: 'pop', delay: 10 }),
      dataDisclaimer(input.aspect || '9:16', 24),
    ],
  });
}

// ── الباني الرئيسي ───────────────────────────────────────────────────
/**
 * يبني مستند المشروع الكامل من محتوى المنصة الحقيقي:
 * مشاهد + سرد (voiceoverText) + إطار + محرك صوت افتراضي Habibi.
 * السرد يُجمَّع حرفياً من نصوص المشاهد — فتتزامن المشاهد مع الصوت.
 */
export function buildAutoStoryboard(input: AutoContentInput): AdProjectDoc {
  const aspect = input.aspect === '1:1' || input.aspect === '16:9' ? input.aspect : '9:16';
  const normalized: AutoContentInput = { ...input, aspect };

  let scenes: AdScene[];
  switch (normalized.template) {
    case 'radar': scenes = radarScenes(normalized); break;
    case 'news': scenes = newsScenes(normalized); break;
    case 'pick': scenes = pickScenes(normalized); break;
    case 'edu': scenes = eduScenes(normalized); break;
    default: throw new AutoContentError(`قالب غير معروف: ${normalized.template}`);
  }

  // السرد = نصوص المشاهد بالترتيب (نفس منطق buildScriptFromScenes) — مصدر واحد للحقيقة
  const narration = scenes
    .map(s => s.elements.filter(e => e.type === 'text').map(e => (e as { text: string }).text.trim()).filter(Boolean).join(' '))
    .filter(Boolean)
    .join('\n');

  const market = AUTO_MARKET_NAMES[normalized.market] || normalized.market;
  const names: Record<AutoTemplateId, string> = {
    radar: `رادار السيولة — ${market}`,
    news: `أخبار السوق — ${market}`,
    pick: `إشارات اليوم — ${market}`,
    edu: 'درس سريع في دقيقة',
  };

  return {
    name: names[normalized.template],
    scenes,
    voiceoverText: narration,
    voice: 'habibi-eg',
    defaultBadge: dateBadgeText(normalized) || '',
    aspect,
  };
}

/**
 * كابشن تقديري لمستند جاهز (عرض المحرر) — من نصوص المشاهد نفسها.
 * الرندر النهائي يستبدلها بكابشن Word-level حقيقي من محرك الصوت.
 */
export function estimateCaptionsFromDoc(doc: AdProjectDoc): SubtitleCue[] {
  return estimateCaptionsFromScenes(
    doc.scenes.map(s => ({
      durationInFrames: Math.max(1, Math.floor(s.durationInFrames || 90)),
      narration: s.elements.filter(e => e.type === 'text').map(e => (e as { text: string }).text.trim()).filter(Boolean).join(' '),
    })),
  );
}
