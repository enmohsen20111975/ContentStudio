/**
 * fonts.ts — مكتبة الخطوط الجاهزة (5 مجموعات).
 * ============================================================
 * مُقتبس البنية من editor-pro-max (MIT) — الخطوط مُكيَّفة للمحتوى العربي.
 * كل الخطوط مفتوحة (OFL) وتُحمَّل من assets/fonts عند الرندر المحلي.
 */

export interface FontPreset {
  id: string;
  labelAr: string;
  stack: string;
  weightTitle: number;
  weightBody: number;
}

export const FONTS: Record<string, FontPreset> = {
  cairo: {
    id: 'cairo',
    labelAr: 'القاهرة (العناوين القوية)',
    stack: "'Cairo','Noto Sans Arabic',system-ui,sans-serif",
    weightTitle: 900,
    weightBody: 500,
  },
  tajawal: {
    id: 'tajawal',
    labelAr: 'تجوّل (النصوص المتحركة)',
    stack: "'Tajawal','Cairo',system-ui,sans-serif",
    weightTitle: 800,
    weightBody: 400,
  },
  amiri: {
    id: 'amiri',
    labelAr: 'أميري (الاقتباسات والدروس)',
    stack: "'Amiri','Cairo',serif",
    weightTitle: 700,
    weightBody: 400,
  },
  noto: {
    id: 'noto',
    labelAr: 'نوتو العربي (المتوازن)',
    stack: "'Noto Sans Arabic','Cairo',system-ui,sans-serif",
    weightTitle: 700,
    weightBody: 400,
  },
  system: {
    id: 'system',
    labelAr: 'النظام (احتياطي آمن)',
    stack: 'system-ui,sans-serif',
    weightTitle: 700,
    weightBody: 400,
  },
};

export const DEFAULT_FONT: FontPreset = FONTS.cairo;
