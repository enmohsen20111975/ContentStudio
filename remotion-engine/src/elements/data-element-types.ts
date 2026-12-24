/**
 * data-element-types.ts — أنواع عناصر البيانات البصرية (Wave 2 — المحرك البصري).
 * الأنواع الموحّدة للعناصر الأربعة الجديدة: شارت شموع، معركة السيولة، بطاقة سهم،
 * شارة بودكاست — كل عنصر يحمل x/y/width/height + entrance/delay/visibleFrames/
 * opacity (توافق كامل مع السحب والتحجيم وخط الزمن في AdEditor).
 * القواعد: Rule 27 (غياب البيانات حالة صريحة — لا اختلاق) + Rule 30 (ألوان
 * emerald/teal/amber/rose فقط) + حتمية 100% (بلا Math.random).
 */
import type { AdElementEntrance } from '../compositions/GenericAdReel';

/** الخصائص المشتركة لكل عناصر البيانات — توافق كامل مع سحب/تحجيم/خط الزمن. */
export interface AdDataWidgetBase {
  x: number;
  y: number;
  width: number;
  height: number;
  entrance?: AdElementEntrance;
  /** تأخير الظهور داخل المشهد (فريمات) */
  delay?: number;
  /** عدد فريمات الظهور بعد التأخير (القص من خط الزمن) */
  visibleFrames?: number;
  /** شفافية 0..1 */
  opacity?: number;
}

/** شمعة OHLCV حقيقية — كما تأتي من Fact Pack (بدون أي اختلاق). */
export interface AdCandle {
  date?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** مستويات فنية تُرسم تدريجياً على الشارت (كلها اختيارية — القيمة الحقيقية فقط). */
export type AdCandleLevelKind = 'support' | 'resistance' | 'target' | 'stop' | 'entry' | 'exit';
export type AdCandleLevels = Partial<Record<AdCandleLevelKind, number>>;

/** شارت شموع يابانية متحرك — emerald للصعود وrose للهبوط + مستويات + فوليوم. */
export interface AdCandlestickChartElement extends AdDataWidgetBase {
  type: 'data-candlestick';
  title: string;
  ticker?: string;
  /** نسبة التغير الحقيقية من المصدر (عرض فقط) */
  changePct?: number | null;
  /** فارغة = حالة صريحة «لا توجد شموع» — ممنوع اختلاق شمعة (Rule 27) */
  candles: AdCandle[];
  levels?: AdCandleLevels;
  /** ملاحظة صادقة من المصدر (مثال: تاريخ الدخول/الخروج لصفقة رابحة) */
  note?: string;
}

/** صف تدفق مستثمرين — كما ورد من docs/daily_investor_flows.json. */
export interface AdFlowRow {
  nationality?: string | null;      // egyptian | arab | foreign
  investor_type?: string | null;    // individuals | institutions
  net_value?: number | null;
  buy_value?: number | null;
  sell_value?: number | null;
}
/** معركة السيولة: أعمدة مقارنة المصريين/العرب/الأجانب (أفراد ومؤسسات). */
export interface AdInvestorFlowElement extends AdDataWidgetBase {
  type: 'data-investor-flow';
  title: string;
  dataAsOf?: string | null;
  turnover?: number | null;
  currency?: string;
  flows: AdFlowRow[];
}

/** بطاقة سهم فينتك داكنة: الاسم، الرمز، السعر، التغير، درجة السيولة، القطاع/R:R. */
export interface AdStockCardElement extends AdDataWidgetBase {
  type: 'data-stock-card';
  nameAr: string;
  ticker: string;
  price?: number | null;
  changePct?: number | null;
  /** درجة السيولة 0..100 — شريط تقدم (غيابها يخفي الشريط — Rule 27) */
  liquidityScore?: number | null;
  sector?: string | null;
  rrRatio?: number | null;
}

/** إحداثيات نقرة حقيقية مسجّلة من Playwright بإحداثيات viewport (عقد Wave 5A). */
export interface AdWalkthroughCursor {
  x: number;
  y: number;
}

/** خطوة جولة مسجّلة — مرآة entry في walkthrough_manifest.json (قراءة فقط من المسجّل). */
export interface AdWalkthroughStep {
  index?: number;
  action?: 'goto' | 'click' | 'scroll' | 'wait';
  /** مسار اللقطة: walkthroughs/<rid>/step_NN.png (داخل public/) أو URL كامل */
  image?: string;
  /** إحداثيات النقر داخل viewport التسجيل — null للخطوات بلا نقرة ناجحة */
  cursor?: AdWalkthroughCursor | null;
  /** حلقة نقر نابضة — true فقط لنقرة ناجحة فعلية (المسجّل يكتبها بصدق) */
  click_ripple?: boolean;
  /** معامل زوم الخطوة (1..3) — null/الغياب = defaultZoom */
  zoom?: number | null;
  /** مدة الخطوة بالثواني كما قاستها الوصفة */
  duration_sec?: number;
  /** كابشن الخطوة بالعربية (يُعرض أسفل الشاشة) */
  caption_ar?: string;
}

/** الجولة الحية (Wave 5B — نمط Screen-Studio «Zoom Follows the Click»): لقطات
 *  المنصة المسجّلة داخل إطار جهاز فخم + كاميرا زوم/بان spring نحو cursor ثم
 *  عودة بنعومة. حتمي 100% (بلا Math.random). عقد Wave 5A: الخطوات من
 *  walkthrough_manifest.json — بلا خطوات = حالة صريحة ظاهرة (Rule 27). */
export interface AdWalkthroughElement extends AdDataWidgetBase {
  type: 'data-walkthrough';
  title?: string;
  recipeId?: string;
  /** viewport التسجيل (390×844 موبايل) — لحساب موضع النقر النسبي على اللقطة */
  viewport?: { width?: number | null; height?: number | null };
  /** خطوات الجولة بالترتيب — Rule 27: فارغة = حالة «بلا خطوات» ظاهرة */
  steps: AdWalkthroughStep[];
  /** معامل الزوم الافتراضي عند غياب zoom في الخطوة (الرندر يعتمد 1.55) */
  defaultZoom?: number;
}

export type AdPodcastSpeaker = 'host_m' | 'host_f';

/** شارة حوار البودكاست: مذيع/مذيعة + موجة صوتية تُبرز المتحدث الحالي. */
export interface AdPodcastBadgeElement extends AdDataWidgetBase {
  type: 'data-podcast-badge';
  speaker: AdPodcastSpeaker;
  labelM?: string;   // افتراضي: مذيع
  labelF?: string;   // افتراضي: مذيعة
}
/** الاتحاد الكامل لعناصر البيانات (Wave 2 + جولة Wave 5B). */
export type AdDataWidgetElement =
  | AdCandlestickChartElement
  | AdInvestorFlowElement
  | AdStockCardElement
  | AdPodcastBadgeElement
  | AdWalkthroughElement;

export type AdDataWidgetType = AdDataWidgetElement['type'];

export const DATA_WIDGET_TYPES: AdDataWidgetType[] = ['data-candlestick', 'data-investor-flow', 'data-stock-card', 'data-podcast-badge', 'data-walkthrough'];

/** حارس نوع لعناصر البيانات — يُستخدم في الرندر والتطبيع وخط الزمن. */
export function isDataWidgetElement(el: unknown): el is AdDataWidgetElement {
  return Boolean(el && typeof el === 'object'
    && DATA_WIDGET_TYPES.includes((el as { type?: unknown }).type as AdDataWidgetType));
}

/** تسمية عربية موحدة (مصدر واحد — قوائم العناصر وخط الزمن والمفتش). */
export const DATA_WIDGET_LABELS_AR: Record<AdDataWidgetType, string> = {
  'data-candlestick': 'شارت شموع',
  'data-investor-flow': 'تدفقات المستثمرين',
  'data-stock-card': 'بطاقة سهم',
  'data-podcast-badge': 'شارة بودكاست',
  'data-walkthrough': 'جولة حية (زوم بالنقر)',
};
/** الوضع الصوتي للمشروع (Wave 2) — يُخزن في AdProjectDoc. */
export type AdVoiceMode = 'solo_male' | 'solo_female' | 'podcast';
export const VOICE_MODES: AdVoiceMode[] = ['solo_male', 'solo_female', 'podcast'];
