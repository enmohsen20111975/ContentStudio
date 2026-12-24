/**
 * colors.ts — لوحات الألوان الجاهزة (7 لوحات).
 * ============================================================
 * مُقتبس البنية من editor-pro-max (MIT) — الألوان مُكيَّفة لهوية
 * المنصة (أساس داكن + تركيز تركوازي/ذهبي، بلا هيمنة زرقاء).
 */

export interface Palette {
  bg: string;        // الخلفية الأساسية
  surface: string;   // سطح البطاقات
  text: string;      // النص الأساسي
  textMuted: string; // النص الثانوي
  accent: string;    // لون التركيز الأساسي
  accentAlt: string; // لون التركيز البديل (تدرجات/أشرطة)
}

export const PALETTES: Record<string, Palette> = {
  dark: {
    bg: '#060d18',
    surface: '#0f172a',
    text: '#f8fafc',
    textMuted: '#94a3b8',
    accent: '#2dd4bf',
    accentAlt: '#14b8a6',
  },
  light: {
    bg: '#fafaf9',
    surface: '#f0fdfa',
    text: '#0f172a',
    textMuted: '#64748b',
    accent: '#0d9488',
    accentAlt: '#0f766e',
  },
  gold: {
    bg: '#1c1917',
    surface: '#292524',
    text: '#fef3c7',
    textMuted: '#d6d3d1',
    accent: '#f59e0b',
    accentAlt: '#d97706',
  },
  emerald: {
    bg: '#022c22',
    surface: '#064e3b',
    text: '#ecfdf5',
    textMuted: '#a7f3d0',
    accent: '#34d399',
    accentAlt: '#10b981',
  },
  crimson: {
    bg: '#180a0c',
    surface: '#2a1215',
    text: '#fef2f2',
    textMuted: '#fca5a5',
    accent: '#f43f5e',
    accentAlt: '#e11d48',
  },
  neon: {
    bg: '#000000',
    surface: '#111111',
    text: '#ffffff',
    textMuted: '#888888',
    accent: '#00ff88',
    accentAlt: '#22d3ee',
  },
  parchment: {
    bg: '#f5f0e6',
    surface: '#ede4d3',
    text: '#292524',
    textMuted: '#78716c',
    accent: '#b45309',
    accentAlt: '#92400e',
  },
};

/** لوحة داكنة افتراضية — مطابقة لألوان PromoAdReel الحالية. */
export const DEFAULT_PALETTE: Palette = PALETTES.dark;

/** يدمج لوحة مع تجاوزات اختيارية من props المشهد. */
export function resolvePalette(name?: string, overrides?: Partial<Palette>): Palette {
  const base = (name && PALETTES[name]) || DEFAULT_PALETTE;
  return { ...base, ...(overrides || {}) };
}
