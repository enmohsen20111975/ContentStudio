/**
 * index.ts — سجل التأثيرات (registry): ربط اسم التأثير بالمكوّن.
 * ============================================================
 * الاسم (id) لاتيني مستقر يُستخدم في scenes JSON — التسمية والوصف
 * عربي 100% (Rule 30). كل مكوّن standalone ويعمل مع hooks القياسية.
 *
 * مراجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §4ب
 */
import type { ComponentType } from 'react';
import type { SceneEffect, SceneType } from '../schemas/scene.schema';

import { LineChartEffect } from './LineChartEffect';
import { AreaChartEffect } from './AreaChartEffect';
import { DonutChartEffect } from './DonutChartEffect';
import { StatCounterEffect } from './StatCounterEffect';
import { ComparisonChartEffect } from './ComparisonChartEffect';
import { ProgressBarsEffect } from './ProgressBarsEffect';
import { KenBurnsEffect } from './KenBurnsEffect';
import { ParallaxPanEffect } from './ParallaxPanEffect';
import { ZoomPulseEffect } from './ZoomPulseEffect';
import { TypewriterSubtitleEffect } from './TypewriterSubtitleEffect';
import { TextHighlightEffect } from './TextHighlightEffect';
import { AnimatedListEffect } from './AnimatedListEffect';
import { GlitchTextEffect } from './GlitchTextEffect';
import { CameraShakeEffect } from './CameraShakeEffect';
import { CrossDissolveEffect } from './CrossDissolveEffect';
import { ClockWipeEffect } from './ClockWipeEffect';
import { SlideWipeEffect } from './SlideWipeEffect';
import { LowerThirdEffect } from './LowerThirdEffect';
import { EndCardEffect } from './EndCardEffect';
import { SubscribeReminderEffect } from './SubscribeReminderEffect';
import { QuoteCardEffect } from './QuoteCardEffect';
import { WhiteboardRevealEffect } from './WhiteboardRevealEffect';
import { ScreenshotFrameEffect } from './ScreenshotFrameEffect';
import { ScreenStudioFrame } from './ScreenStudioFrame';

export type EffectCategory = 'chart' | 'image' | 'text' | 'motion' | 'transition' | 'brand' | 'whiteboard';

export interface EffectMeta {
  /** معرف التأثير المستقر في scenes JSON — يطابق SceneEffectSchema حرفياً. */
  id: SceneEffect;
  /** التسمية العربية (عرض العميل فقط — Rule 30). */
  labelAr: string;
  /** الوصف العربي المختصر. */
  descriptionAr: string;
  category: EffectCategory;
  component: ComponentType<Record<string, unknown>>;
}

export const EFFECTS_REGISTRY: EffectMeta[] = [
  { id: 'line-chart', labelAr: 'رسم خط البيانات', descriptionAr: 'خط متحرك يُرسم نقطة بنقطة مع نقاط بيانات', category: 'chart', component: LineChartEffect },
  { id: 'area-chart', labelAr: 'رسم المساحة', descriptionAr: 'مساحة ممتلئة تحت الخط تتكشف من اليسار', category: 'chart', component: AreaChartEffect },
  { id: 'donut-chart', labelAr: 'الرسم الحلقي', descriptionAr: 'شرائح دائرية متتابعة مع قيمة مركزية', category: 'chart', component: DonutChartEffect },
  { id: 'stat-counter', labelAr: 'عداد الأرقام', descriptionAr: 'رقم يتصاعد بتنسيق آلاف مع شارة تغيّر', category: 'chart', component: StatCounterEffect },
  { id: 'comparison-chart', labelAr: 'مقارنة قبل/بعد', descriptionAr: 'عمودان متحركان لمقارنة قيمتين', category: 'chart', component: ComparisonChartEffect },
  { id: 'progress-bars', labelAr: 'أشرطة التقدّم', descriptionAr: 'أشرطة أفقية تمتلئ بتتابع', category: 'chart', component: ProgressBarsEffect },
  { id: 'ken-burns', labelAr: 'تقريب سينمائي', descriptionAr: 'تقريب وانزياح بطيء على الصورة', category: 'image', component: KenBurnsEffect },
  { id: 'parallax-pan', labelAr: 'انزياح بارالاكس', descriptionAr: 'تمرير أفقي/رأسي عبر الصورة', category: 'image', component: ParallaxPanEffect },
  { id: 'zoom-pulse', labelAr: 'نبض التقريب', descriptionAr: 'نبض دوري هادئ على الصورة', category: 'image', component: ZoomPulseEffect },
  { id: 'typewriter-subtitle', labelAr: 'آلة الكاتبة', descriptionAr: 'نص يُكتب حرفاً بحرف مع مؤشر وميض', category: 'text', component: TypewriterSubtitleEffect },
  { id: 'text-highlight', labelAr: 'إبراز الكلمات', descriptionAr: 'كلمة كلمة بخلفية متوهجة متتابعة', category: 'text', component: TextHighlightEffect },
  { id: 'animated-list', labelAr: 'قائمة متحركة', descriptionAr: 'عناصر تدخل الواحد تلو الآخر', category: 'text', component: AnimatedListEffect },
  { id: 'glitch-text', labelAr: 'نص مشوّش', descriptionAr: 'تشويش رقمي بانحراف لوني', category: 'text', component: GlitchTextEffect },
  { id: 'camera-shake', labelAr: 'اهتزاز الكاميرا', descriptionAr: 'اهتزاز متضائل للتأكيد على لحظة حاسمة', category: 'motion', component: CameraShakeEffect },
  { id: 'cross-dissolve', labelAr: 'تلاشي متقاطع', descriptionAr: 'انتقال ناعم بين مشهدين', category: 'transition', component: CrossDissolveEffect },
  { id: 'clock-wipe', labelAr: 'مسح الساعة', descriptionAr: 'كشف دائري بزاوية كاملة', category: 'transition', component: ClockWipeEffect },
  { id: 'slide-wipe', labelAr: 'مسح انزلاقي', descriptionAr: 'اللوحة القديمة تنزلق لتكشف الجديدة', category: 'transition', component: SlideWipeEffect },
  { id: 'lower-third', labelAr: 'شريط التعريف', descriptionAr: 'شريط سفلي للاسم والدور', category: 'brand', component: LowerThirdEffect },
  { id: 'end-card', labelAr: 'بطاقة النهاية', descriptionAr: 'شكر + دعوة للإجراء + هوية المنصة', category: 'brand', component: EndCardEffect },
  { id: 'subscribe-reminder', labelAr: 'تذكير المتابعة', descriptionAr: 'شارة متابعة منزلقة في الزاوية', category: 'brand', component: SubscribeReminderEffect },
  { id: 'quote-card', labelAr: 'بطاقة اقتباس', descriptionAr: 'اقتباس متلاشٍ مع المصدر', category: 'brand', component: QuoteCardEffect },
  { id: 'whiteboard-reveal', labelAr: 'السبورة التعليمية', descriptionAr: 'رسم SVG بالترتيب ثم امتلاء باللون (أسلوب الدروس)', category: 'whiteboard', component: WhiteboardRevealEffect },
  { id: 'screenshot-frame', labelAr: 'اللقطة الحية', descriptionAr: 'لقطة حقيقية من صفحة المنصة داخل إطار جهاز — شوف المنصة بنفسك', category: 'image', component: ScreenshotFrameEffect },
  { id: 'screen-studio', labelAr: 'إطار Screen-Studio', descriptionAr: 'لقطة/فيديو مشروعك داخل نافذة استوديو سينمائية مع زوم تتبع النقر (Wave 3)', category: 'image', component: ScreenStudioFrame },
];

/** فهرس سريع بالمعرف — أي اسم غير معروف يرجع undefined (لا تخمين). */
export const EFFECTS_BY_ID: Readonly<Record<SceneEffect, EffectMeta>> =
  Object.fromEntries(EFFECTS_REGISTRY.map((e) => [e.id, e])) as Readonly<Record<SceneEffect, EffectMeta>>;

/** التأثير الافتراضي لكل نوع مشهد — المصدر الوحيد scene.schema.ts (مُستورد لمنع الانحراف). */
import { DEFAULT_EFFECT_BY_TYPE } from '../schemas/scene.schema';
export { DEFAULT_EFFECT_BY_TYPE };

/** يرجع المكوّن المطلوب: التأثير الصريح أو الافتراضي للنوع — ولا يخمن أبداً. */
export function resolveEffectComponent(effect: string | undefined, type: SceneType): EffectMeta | undefined {
  if (effect) return EFFECTS_BY_ID[effect as SceneEffect];
  const fallback = DEFAULT_EFFECT_BY_TYPE[type];
  return EFFECTS_BY_ID[fallback];
}

/** ملخص عددي للاستخدام في الواجهة (بأسماء فئات عربية). */
export const EFFECT_CATEGORY_LABELS_AR: Record<EffectCategory, string> = {
  chart: 'رسوم بيانية',
  image: 'صور ولقطات',
  text: 'نصوص',
  motion: 'حركة',
  transition: 'انتقالات',
  brand: 'هوية وتواصل',
  whiteboard: 'السبورة التعليمية',
};

export const EFFECTS_COUNT_BY_CATEGORY: Record<EffectCategory, number> = EFFECTS_REGISTRY.reduce(
  (acc, e) => { acc[e.category] += 1; return acc; },
  { chart: 0, image: 0, text: 0, motion: 0, transition: 0, brand: 0, whiteboard: 0 } as Record<EffectCategory, number>,
);
