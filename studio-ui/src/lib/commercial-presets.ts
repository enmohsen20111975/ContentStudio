/**
 * commercial-presets.ts — تعريفات قوالب اللمسة التجارية (Wave 3 — مُخرَج 3.5).
 * ============================================================================
 * المصدر الوحيد (Rule 28) لتعريفات القوالب الثلاثة وخيارات اللمسة التجارية —
 * تُستهلك من StudioBar وDailyFactoryHub عبر مكوّنات CommercialPresets.tsx.
 * كل القوالب بنقرة واحدة — صفر كتابة يدوية (100% Graphical UX).
 */

/** خيارات اللمسة التجارية — تُرسل حرفياً لـ backend (RenderOptions). */
export interface StudioOptions {
  karaoke: boolean;        // كاريوكي الكلمات
  mastering: boolean;      // هندسة الصوت الإذاعية
  screenStudio: boolean;   // إطار Screen-Studio على مشاهد اللقطات
  broll: boolean;          // B-Roll تلقائي (يشتغل فقط بمفتاح API — حالة صادقة)
  transition: 'fade' | 'slide' | 'wipe' | 'none';
  llmMode: LlmMode;        // Wave 5 — مبدّل سرعة العقل (النموذج المحلي)
}

export type LlmMode = 'fast' | 'quality' | 'deterministic';

/** أوضاع العقل (Wave 5) — القيم من الاختبارات الفعلية على كارت المالك (Agent.md). */
export const LLM_MODES: Array<{
  id: LlmMode; label_ar: string; icon_ar: string; hint_ar: string;
}> = [
  { id: 'fast', label_ar: 'سريع', icon_ar: '⚡', hint_ar: '~5 ثوانٍ · Qwen 7B · بث حي' },
  { id: 'quality', label_ar: 'جودة عالية', icon_ar: '🧠', hint_ar: 'GPT-OSS 20B · عامية مصرية · بث حي' },
  { id: 'deterministic', label_ar: 'حتمي فوري', icon_ar: '⚙️', hint_ar: '0 ثانية · 0 VRAM · بلا LLM' },
];

export const DEFAULT_OPTIONS: StudioOptions = {
  karaoke: true,
  mastering: true,
  screenStudio: false,
  broll: false,
  transition: 'fade',
  llmMode: 'fast',
};

export interface CommercialPreset {
  id: 'saas_ad' | 'numbers_reel' | 'technical_16x9';
  label_ar: string;
  icon_ar: string;
  description_ar: string;
  /** المقاس الذي يضبطه القالب (اختياري — يترك الحالي عند undefined). */
  aspect?: '9:16' | '16:9' | '1:1';
  opts: Partial<StudioOptions>;
}

export const COMMERCIAL_PRESETS: CommercialPreset[] = [
  {
    id: 'saas_ad',
    label_ar: 'إعلان منتج SaaS',
    icon_ar: '🚀',
    description_ar: 'إطار Screen-Studio + كاريوكي + صوت إذاعي — إطلاق ومنتجات',
    aspect: '9:16',
    opts: { screenStudio: true, karaoke: true, mastering: true, broll: false, transition: 'fade' },
  },
  {
    id: 'numbers_reel',
    label_ar: 'ريلز أرقام وترند',
    icon_ar: '📈',
    description_ar: '9:16 + كاريوكي Hormozi + رسوم بيانية + B-Roll اختياري',
    aspect: '9:16',
    opts: { screenStudio: false, karaoke: true, mastering: true, broll: true, transition: 'slide' },
  },
  {
    id: 'technical_16x9',
    label_ar: 'شرح علمي/هندسي 16:9',
    icon_ar: '🎓',
    description_ar: '16:9 + سبورة/شرح + ترجمة نظيفة + صوت إذاعي',
    aspect: '16:9',
    opts: { screenStudio: false, karaoke: false, mastering: true, broll: false, transition: 'wipe' },
  },
];

export const TRANSITION_OPTIONS: { id: StudioOptions['transition']; label_ar: string }[] = [
  { id: 'fade', label_ar: 'تلاشٍ' },
  { id: 'slide', label_ar: 'انزلاق' },
  { id: 'wipe', label_ar: 'مسح' },
  { id: 'none', label_ar: 'بدون' },
];
