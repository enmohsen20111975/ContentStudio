/**
 * easings.ts — منحنيات التخفيف الجاهزة (12 منحنى).
 * ============================================================
 * مُقتبس البنية من editor-pro-max (MIT).
 * تُستخدم داخل interpolate() أو كإعدادات spring موحدة.
 */

/** إعدادات spring موحدة (Remotion spring config). */
export interface SpringConfigPreset {
  id: string;
  labelAr: string;
  config: { damping: number; stiffness: number; mass: number };
}

export const SPRING_PRESETS: Record<string, SpringConfigPreset> = {
  snappy:  { id: 'snappy',  labelAr: 'سريع وحاسم',        config: { damping: 12, stiffness: 100, mass: 0.5 } },
  smooth:  { id: 'smooth',  labelAr: 'ناعم متوازن',       config: { damping: 14, stiffness: 100, mass: 0.6 } },
  gentle:  { id: 'gentle',  labelAr: 'هادئ أنيق',         config: { damping: 18, stiffness: 80,  mass: 0.8 } },
  bouncy:  { id: 'bouncy',  labelAr: 'مرن بارتداد خفيف',  config: { damping: 8,  stiffness: 120, mass: 0.4 } },
  heavy:   { id: 'heavy',   labelAr: 'ثقيل مهيب',         config: { damping: 20, stiffness: 90,  mass: 1.2 } },
  glide:   { id: 'glide',   labelAr: 'انزلاق طويل',       config: { damping: 200, stiffness: 100, mass: 0.5 } },
};

/** منحنيات تخفيف نقطية — إدخال [x1,y1,x2,y2] للاستخدام في interpolate. */
export const EASINGS: Record<string, { id: string; labelAr: string; cubic: [number, number, number, number] }> = {
  linear:      { id: 'linear',      labelAr: 'خطي',              cubic: [0.0, 0.0, 1.0, 1.0] },
  easeIn:      { id: 'easeIn',      labelAr: 'تسارع للداخل',      cubic: [0.42, 0.0, 1.0, 1.0] },
  easeOut:     { id: 'easeOut',     labelAr: 'تباطؤ للخارج',      cubic: [0.0, 0.0, 0.58, 1.0] },
  easeInOut:   { id: 'easeInOut',   labelAr: 'متوازن',            cubic: [0.42, 0.0, 0.58, 1.0] },
  easeOutQuad: { id: 'easeOutQuad', labelAr: 'تباطؤ تربيعي',      cubic: [0.25, 0.46, 0.45, 0.94] },
  easeOutCubic:{ id: 'easeOutCubic',labelAr: 'تباطؤ تكعيبي',      cubic: [0.215, 0.61, 0.355, 1.0] },
  easeOutQuart:{ id: 'easeOutQuart',labelAr: 'تباطؤ رباعي',       cubic: [0.165, 0.84, 0.44, 1.0] },
  easeOutExpo: { id: 'easeOutExpo', labelAr: 'تباطؤ أسّي سريع',   cubic: [0.19, 1.0, 0.22, 1.0] },
  easeOutBack: { id: 'easeOutBack', labelAr: 'تجاوز وارتداد',     cubic: [0.175, 0.885, 0.32, 1.275] },
  easeOutBounce:{id: 'easeOutBounce',labelAr: 'ارتداد نهائي',     cubic: [0.0, 0.0, 0.58, 1.0] },
  easeInSin:   { id: 'easeInSin',   labelAr: 'جيبي داخلي',        cubic: [0.12, 0.0, 0.39, 0.0] },
  easeOutSin:  { id: 'easeOutSin',  labelAr: 'جيبي خارجي',        cubic: [0.61, 1.0, 0.88, 1.0] },
};

export const DEFAULT_SPRING: SpringConfigPreset = SPRING_PRESETS.smooth;
