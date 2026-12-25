/**
 * scene.schema.ts — مخطط المشهد الموحد (Zod) — أساس التحرير بنمط CapCut.
 * ============================================================
 * البنية مُقتبسة من editor-pro-max (MIT) — المخططات مُكيَّفة لمنتجنا:
 * المشهد الواحد يُعرِّف كل شيء (JSON فقط): النوع، التأثير، الصورة،
 * النص، البيانات الرسومية، والمدة. نقل/حذف/إضافة مشهد = تعديل JSON.
 *
 * مراجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §4أ
 */
import { z } from 'zod';

/** أنواع المشاهد المدعومة — عربية العرض، لاتينية المعرّف (مستقر في JSON). */
export const SceneTypeSchema = z.enum([
  'hook',        // الافتتاحية الجاذبة
  'chart',       // رسم بياني من بيانات حقيقية
  'proof',       // إثبات بالأرقام (عداد)
  'text',        // نص متحرك
  'image',       // لقطة شاشة/صورة حقيقية
  'screenshot',  // لقطة حية من صفحة المنصة (Playwright — "شوف المنصة بنفسك")
  'list',        // قائمة عناصر متحركة
  'comparison',  // مقارنة قبل/بعد
  'quote',       // اقتباس
  'cta',         // دعوة لاتخاذ إجراء
]);
export type SceneType = z.infer<typeof SceneTypeSchema>;

/** معرفات التأثيرات — تطابق مفاتيح سجل التأثيرات effects/index.ts حرفياً. */
export const SceneEffectSchema = z.enum([
  'line-chart', 'area-chart', 'donut-chart', 'stat-counter', 'comparison-chart',
  'progress-bars', 'ken-burns', 'parallax-pan', 'zoom-pulse',
  'typewriter-subtitle', 'text-highlight', 'animated-list', 'glitch-text',
  'camera-shake', 'cross-dissolve', 'clock-wipe', 'slide-wipe',
  'lower-third', 'end-card', 'subscribe-reminder', 'quote-card',
  'whiteboard-reveal', 'screenshot-frame', 'screen-studio',
]);
export type SceneEffect = z.infer<typeof SceneEffectSchema>;

/** انتقالات المشاهد السينمائية (Wave 3) — بلا تغيير رياضيات المدة الكلية. */
export const SceneTransitionSchema = z.enum(['none', 'fade', 'slide', 'wipe']);
export type SceneTransition = z.infer<typeof SceneTransitionSchema>;

/** كلمة كاريوكي بتوقيت بالملي ثانية — من captions_words.json حصراً (Rule 27). */
export const CaptionWordSchema = z.object({
  word: z.string().min(1).max(60),
  startMs: z.number().int().min(0),
  endMs: z.number().int().min(1),
});
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

/**
 * تركيز الزوم وإحداثيات النقر لإطار Screen-Studio (Wave 3).
 * x/y نسب 0..1 داخل الصورة، zoom معامل 1..3، clicks نقاط النقر الفعلية
 * القادمة من walkthrough_manifest.json (بإحداثيات نسبية + لحظة بالثواني).
 */
export const ScreenFocusSchema = z.object({
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
  zoom: z.number().min(1).max(3).optional(),
  clicks: z.array(z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    atSec: z.number().min(0).max(120),
  })).max(12).optional(),
}).strict().optional();
export type ScreenFocus = z.infer<typeof ScreenFocusSchema>;

/** نقطة بيانات للرسوم البيانية (قيم حقيقية فقط — Rule 27: لا بيانات وهمية في الإنتاج). */
export const DataPointSchema = z.object({
  label: z.string().min(1).max(40),
  value: z.number().finite(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
}).strict();

/** مسار رسم للسبورة التعليمية (whiteboard-reveal) — بصيغة SVG d. */
export const DrawingPathSchema = z.object({
  d: z.string().min(2).max(4000),
  fill: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  stroke: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** وزن المدة النسبية للمسار (1 افتراضياً). */
  weight: z.number().finite().positive().max(20).optional(),
}).strict();

/**
 * مواصفة لقطة حية من صفحة المنصة (نمط prepare_tiktok_ad.py المُعمّم — الاقتراض #6).
 * مسار فقط — ممنوع مضيف أو URL كامل (منع SSRF من التصميم؛ الأساس يُحدد عبر
 * متغير البيئة SCREEN_BASE_URL في capture_screens.py).
 */
export const CaptureSpecSchema = z.object({
  /** مسار الصفحة داخل المنصة — يبدأ بـ '/' حصراً ولا يبدأ بـ '//' (مثال: '/radar'). */
  path: z.string().regex(/^\/(?!\/)[^:]*$/).max(200),
  /** محدد CSS لالتقاط عنصر بعينه بدل الصفحة كاملة. */
  selector: z.string().max(120).optional(),
  /** حجم النافذة: جوال 390×844 (افتراضي) أو مكتبي 1440×900. */
  viewport: z.enum(['mobile', 'desktop']).optional(),
}).strict();
export type CaptureSpec = z.infer<typeof CaptureSpecSchema>;

/** المشهد الموحد — كل الحقول اختيارية عدا id/type (defaults في SceneReel). */
export const UnifiedSceneSchema = z.object({
  id: z.string().min(1).max(60),
  type: SceneTypeSchema,
  /** اسم التأثير من السجل — إن غاب يُستخدم التأثير الافتراضي للنوع. */
  effect: SceneEffectSchema.optional(),
  /** صورة: اسم ملف في public/ أو URL كامل (يُحل عبر staticFile). */
  image: z.string().max(500).optional(),
  /** شارة تتبع مصدر البيانات فوق الصورة (مثال: جلسة 2026-12-10). */
  imageBadge: z.string().max(120).optional(),
  /** النص الرئيسي للمشهد. */
  text: z.string().max(300).optional(),
  /** النص الثانوي/الشرح. */
  subtext: z.string().max(500).optional(),
  /** بيانات الرسم البياني (لمشاهد chart/proof/list/comparison). */
  data: z.array(DataPointSchema).max(20).optional(),
  /** مسارات رسم السبورة (للتأثير whiteboard-reveal فقط). */
  paths: z.array(DrawingPathSchema).max(40).optional(),
  /** تركيز الزوم/النقر لإطار Screen-Studio (walkthrough_manifest.json). */
  focus: ScreenFocusSchema,
  /** مواصفة اللقطة الحية (لنوع screenshot فقط — يملؤها capture_screens.py قبل الرندر). */
  capture: CaptureSpecSchema.optional(),
  /** مدة المشهد بالثواني (3 افتراضياً — تُحتسب المدة الكلية من مجموعها). */
  durationSec: z.number().finite().positive().max(60).optional(),
}).strict();
export type UnifiedScene = z.infer<typeof UnifiedSceneSchema>;

/** حاوية المشاهد — الملف الوحيد الذي يُحرَّر بنمط CapCut. */
export const ScenesScriptSchema = z.object({
  scenes: z.array(UnifiedSceneSchema).min(1).max(40),
}).strict();
export type ScenesScript = z.infer<typeof ScenesScriptSchema>;

/** إعدادات العرض المشتركة للحاوية (لوحة/خط/علامة تجارية). */
export const SceneReelSettingsSchema = z.object({
  brandName: z.string().max(80).optional(),
  logoUrl: z.string().max(300).optional(),
  palette: z.string().max(30).optional(),
  font: z.string().max(30).optional(),
  disclaimer: z.string().max(400).optional(),
  /** انتقال المشاهد السينمائي — none يحافظ على السلوك القديم حرفياً. */
  transition: SceneTransitionSchema.optional(),
}).strict();
export type SceneReelSettings = z.infer<typeof SceneReelSettingsSchema>;

/**
 * التحقق الآمن من ملف مشاهد خارجي — يرجع النتيجة والرسالة العربية بدل رمي استثناء.
 * يُستخدم من produce_ad.py عبر واجهة القيم (التحقق المزدوج Python/TS عمداً).
 */
export function validateScenesJson(raw: unknown): { ok: boolean; errorAr?: string; parsed?: ScenesScript } {
  const result = ScenesScriptSchema.safeParse(raw);
  if (result.success) return { ok: true, parsed: result.data };
  const first = result.error.issues[0];
  const path = first.path.length ? first.path.join('.') : 'الجذر';
  return { ok: false, errorAr: `ملف المشاهد غير صالح عند «${path}»: ${first.message}` };
}

/**
 * المدة الكلية بالثواني — مجموع durationSec للمشاهد (3 ثوانٍ افتراضياً للمشهد الناقص).
 * نفس المعادلة مُنفذة في produce_ad.py — يجب أن تبقى متطابقة.
 */
export function totalDurationSec(scenes: UnifiedScene[]): number {
  return scenes.reduce((sum, s) => sum + (s.durationSec ?? 3), 0);
}

/** التأثير الافتراضي لكل نوع مشهد (يُستخدم عند غياب effect). */
export const DEFAULT_EFFECT_BY_TYPE: Record<SceneType, SceneEffect> = {
  hook: 'typewriter-subtitle',
  chart: 'line-chart',
  proof: 'stat-counter',
  text: 'text-highlight',
  image: 'ken-burns',
  screenshot: 'screenshot-frame',
  list: 'animated-list',
  comparison: 'comparison-chart',
  quote: 'quote-card',
  cta: 'end-card',
};
