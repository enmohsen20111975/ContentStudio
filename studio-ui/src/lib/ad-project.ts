/**
 * ad-project.ts — مصدر الحقيقة الواحد لأنواع مستند المحرر ومساعده (Rule 28).
 * ============================================================================
 * الأنواع نفسها تُعاد تصديرها من محرك الرندر (remotion-engine/src) — لا تعريف
 * مزدوج إطلاقاً: AdScene/AdElement/GenericAdReelProps من GenericAdReel،
 * وأنواع ويدجت البيانات من elements/data-element-types، وSketchShape من
 * lib/sketchShapes. هذه الوحدة تضيف فقط ما يخص الواجهة: مستند المشروع
 * AdProjectDoc + الثوابت + المساعدات (إنشاء عناصر/مشاهد، بناء props المعاينة).
 */
import type {
  GenericAdReelProps,
  AdElement,
  AdElementEntrance,
  AdImageElement,
  AdScene,
  AdSketchElement,
  AdTextElement,
} from '../../../remotion-engine/src/compositions/GenericAdReel';
import type { SubtitleCue } from '../../../remotion-engine/src/types';
import {
  DATA_WIDGET_LABELS_AR,
  isDataWidgetElement,
  type AdDataWidgetElement,
  type AdDataWidgetType,
  type AdPodcastSpeaker,
} from '../../../remotion-engine/src/elements/data-element-types';
import {
  buildSketchPaths,
  SKETCH_SHAPES,
  type SketchShape,
} from '../../../remotion-engine/src/lib/sketchShapes';

export type {
  AdElement,
  AdElementEntrance,
  AdImageElement,
  AdScene,
  AdSketchElement,
  AdTextElement,
  AdDataWidgetElement,
  AdDataWidgetType,
  AdPodcastSpeaker,
  GenericAdReelProps,
  SubtitleCue,
  SketchShape,
};
export { DATA_WIDGET_LABELS_AR, isDataWidgetElement, buildSketchPaths, SKETCH_SHAPES };

/** لوحة الرسم الرأسية الموحدة — كل المعاينات تُبنى فوقها (1080×1920@30). */
export const AD_CANVAS = { width: 1080, height: 1920, fps: 30 } as const;

/** حركة الدخول المدعومة — نفس قائمة المحرك بالترتيب. */
export const ENTRANCES: { value: AdElementEntrance; label: string }[] = [
  { value: 'none', label: 'بدون حركة' },
  { value: 'fade', label: 'ظهور تدريجي' },
  { value: 'rise', label: 'صعود' },
  { value: 'pop', label: 'نبضة' },
  { value: 'slide-left', label: 'انزلاق يسار' },
  { value: 'slide-right', label: 'انزلاق يمين' },
  { value: 'zoom-in', label: 'تكبير' },
  { value: 'zoom-out', label: 'تصغير' },
  { value: 'blur-in', label: 'وضوح تدريجي' },
  { value: 'typewriter', label: 'آلة كاتبة (لوح أبيض)' },
  { value: 'draw', label: 'رسم تدريجي (لوح أبيض)' },
];

export const FONT_FAMILIES: { value: string; label: string }[] = [
  { value: "'Cairo','Noto Sans Arabic',system-ui,sans-serif", label: 'Cairo' },
  { value: "'Tajawal','Cairo',system-ui,sans-serif", label: 'Tajawal' },
  { value: "'Amiri','Cairo',serif", label: 'Amiri' },
  { value: 'system-ui,sans-serif', label: 'النظام' },
];

/** خيارات أشكال الرسم اليدوي — نفس قائمة المحرك (اسم الواجهة المعتمد). */
export const SKETCH_SHAPE_OPTIONS: { value: SketchShape; label: string }[] = SKETCH_SHAPES;

// ── مستند المشروع (الحالة الجارية في المحرر) ─────────────────────────────

export interface AdProjectMusic {
  src: string;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}

/** حزمة النشر من خط الإنتاج — نصوص تحريرية فقط (Rule 27). */
export interface AdSocialKit {
  title?: string;
  caption?: string;
  hashtags?: string;
  pinned_comment?: string;
  format?: string;
  market?: string;
}

export interface AdProjectDoc {
  /** اسم المشروع — يظهر في الرأس وحزمة النشر */
  name: string;
  /** محرك التعليق الصوتي المعتمد */
  voice: string;
  /** نص التعليق الصوتي (مصدر الخطوة 3) */
  voiceoverText: string;
  /** موسيقى خلفية — src محلي (/public/..) أو رابط */
  music: AdProjectMusic | null;
  scenes: AdScene[];
  socialKit?: AdSocialKit;
  /** معرّف مشروع خط الإنتاج الحقيقي إن وُجد (ربط بالمخرجات) */
  projectId?: string;
  /** مقاس الاستوديو المستهدف للمعاينة — الرندر النهائي عبر خط الإنتاج */
  aspect?: string;
  /** Wave 8 — صوت المحرر المتزامن (studio/<pid>/voiceover.mp3 من editor-tts) */
  voiceoverUrl?: string;
}

// ── مساعدات الإنشاء ──────────────────────────────────────────────────────

let sceneCounter = 0;
/** معرّف حتمي فريد للواجهة (طابع زمني + عدّاد — بلا Math.random لضمان ثبات الاختبارات). */
export function newId(prefix: string): string {
  sceneCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${sceneCounter.toString(36)}`;
}

export function createTextElement(partial: Partial<AdTextElement> = {}): AdTextElement {
  return {
    type: 'text',
    text: 'نص جديد',
    x: 80,
    y: 400,
    width: 920,
    fontSize: 56,
    fontWeight: 800,
    color: '#f8fafc',
    align: 'center',
    entrance: 'rise',
    ...partial,
  };
}

export function createImageElement(partial: Partial<AdImageElement> = {}): AdImageElement {
  return {
    type: 'image',
    src: '',
    x: 190,
    y: 500,
    width: 700,
    height: 700,
    fit: 'contain',
    radius: 24,
    entrance: 'pop',
    ...partial,
  };
}

export function createSketchElement(partial: Partial<AdSketchElement> = {}): AdSketchElement {
  return {
    type: 'sketch',
    shape: 'arrow',
    x: 240,
    y: 600,
    width: 420,
    height: 220,
    color: '#0f172a',
    strokeWidth: 6,
    seed: 7,
    drawDuration: 16,
    entrance: 'draw',
    ...partial,
  };
}

export function createScene(partial: Partial<AdScene> & { elements?: AdScene['elements'] } = {}): AdScene {
  return {
    id: newId('sc'),
    background: '#0b1220',
    backgroundGradient: '#122033',
    durationInFrames: 90,
    elements: [],
    ...partial,
  };
}

/** مشهد لوح أبيض جاهز: خلفية ورق + عنوان آلة كاتبة + خط تحته يدوي. */
export function createWhiteboardScene({ heading }: { heading?: string } = {}): AdScene {
  const text = heading && heading.trim() ? heading.trim() : 'الدرس: اكتب فكرة الدرس هنا';
  return createScene({
    whiteboard: true,
    background: '#f8f7f2',
    backgroundGradient: undefined,
    durationInFrames: 120,
    elements: [
      createTextElement({
        text,
        x: 100, y: 280, width: 880,
        fontSize: 58, fontWeight: 900, align: 'right',
        color: '#0f172a', entrance: 'typewriter',
      }),
      createSketchElement({
        shape: 'underline', x: 560, y: 460, width: 420, height: 90,
        color: '#0f766e', drawDuration: 20, delay: 40,
      }),
    ],
  });
}

// ── مساعدات المستند ──────────────────────────────────────────────────────

/** مجموع فريمات المستند — نفس معادلة خط الإنتاج (durationInFrames لكل مشهد). */
export function docTotalFrames(doc: AdProjectDoc): number {
  return doc.scenes.reduce((sum, s) => sum + Math.max(1, Math.floor(s.durationInFrames || 90)), 0);
}

/** يبني نص السكربت من نصوص عناصر المشاهد بالترتيب (مصدر الصوت الافتراضي). */
export function buildScriptFromScenes(doc: AdProjectDoc): string {
  const lines: string[] = [];
  for (const scene of doc.scenes) {
    for (const el of scene.elements) {
      if (el.type === 'text' && el.text.trim()) lines.push(el.text.trim());
    }
  }
  return lines.join('\n');
}

/** يحوّل أي إدخال غير موثوق إلى مستند صالح — لا تعديل لمحتوى النصوص (Rule 27). */
export function normalizeAdProjectDoc(input: unknown): AdProjectDoc {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  const scenes: AdScene[] = rawScenes.map((s) => {
    const sr = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    const rawEls = Array.isArray(sr.elements) ? sr.elements : [];
    const elements: AdElement[] = rawEls
      .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
      .map((e) => e as unknown as AdElement);
    return {
      id: typeof sr.id === 'string' && sr.id ? sr.id : newId('sc'),
      background: typeof sr.background === 'string' ? sr.background : '#0b1220',
      backgroundGradient:
        typeof sr.backgroundGradient === 'string' ? sr.backgroundGradient : undefined,
      durationInFrames: Math.max(
        10,
        Math.floor(Number(sr.durationInFrames) || 90),
      ),
      elements,
      whiteboard: sr.whiteboard === true ? true : undefined,
      transition:
        sr.transition === 'none' || sr.transition === 'slide' || sr.transition === 'zoom'
          || sr.transition === 'slide-left' || sr.transition === 'slide-right' || sr.transition === 'wipe'
          ? sr.transition
          : 'fade',
      // ── Wave 8 — الحقول الاختيارية الجديدة (توافق خلفي 100% — غيابها كما هو) ──
      transitionSec: Number(sr.transitionSec) > 0 ? Number(sr.transitionSec) : undefined,
      narration: typeof sr.narration === 'string' ? sr.narration : undefined,
      text: typeof sr.text === 'string' ? sr.text : undefined,
      subtext: typeof sr.subtext === 'string' ? sr.subtext : undefined,
      effect: typeof sr.effect === 'string' && sr.effect ? sr.effect : undefined,
      data: Array.isArray(sr.data)
        ? (sr.data as unknown as AdScene['data'])
        : undefined,
      image: typeof sr.image === 'string' ? sr.image : undefined,
      bgStyle: (sr.bgStyle && typeof sr.bgStyle === 'object' ? sr.bgStyle : undefined) as AdScene['bgStyle'],
      // ── Wave 9B — نبرة مصنع الدروس (اختيارية بالكامل — غيابها كما هو) ──
      tone: typeof sr.tone === 'string' && sr.tone ? sr.tone : undefined,
    };
  });
  const musicRaw = (raw.music && typeof raw.music === 'object' ? raw.music : null) as
    | { src?: unknown; volume?: unknown; fadeInSec?: unknown; fadeOutSec?: unknown }
    | null;
  const social = (raw.socialKit && typeof raw.socialKit === 'object' ? raw.socialKit : undefined) as
    | AdSocialKit
    | undefined;
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'مشروع بدون عنوان',
    voice: typeof raw.voice === 'string' && raw.voice ? raw.voice : 'habibi-eg',
    voiceoverText: typeof raw.voiceoverText === 'string' ? raw.voiceoverText : '',
    music:
      musicRaw && typeof musicRaw.src === 'string' && musicRaw.src
        ? {
            src: musicRaw.src,
            volume: Number(musicRaw.volume) >= 0 ? Number(musicRaw.volume) : 0.15,
            fadeInSec: Number(musicRaw.fadeInSec) >= 0 ? Number(musicRaw.fadeInSec) : 0,
            fadeOutSec: Number(musicRaw.fadeOutSec) >= 0 ? Number(musicRaw.fadeOutSec) : 0,
          }
        : null,
    scenes,
    socialKit: social,
    projectId: typeof raw.projectId === 'string' ? raw.projectId : undefined,
    aspect: typeof raw.aspect === 'string' ? raw.aspect : undefined,
    voiceoverUrl: typeof raw.voiceoverUrl === 'string' && raw.voiceoverUrl ? raw.voiceoverUrl : undefined,
  };
}

/**
 * يحل مصدر الوسيط للمعاينة داخل Next: اسم ملف بسيط (يُقرأ من public/ المحرك)
 * → /public/<name> عبر بروكسي الواجهة؛ المسارات المطلقة والروابط تبقى كما هي.
 */
function resolvePreviewSrc(src: string | undefined): string {
  if (!src) return '';
  if (
    src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:') ||
    src.startsWith('/api/') || src.startsWith('/public/') || src.startsWith('/studio-assets/')
  ) {
    return src;
  }
  return `/public/${src.replace(/^\/+/, '')}`;
}

/** يبني props المعاينة GenericAdReel من مستند المشروع (نفس عقود المحرك). */
export function buildGenericAdProps(
  doc: AdProjectDoc,
  opts?: { subtitles?: SubtitleCue[] },
): GenericAdReelProps {
  return {
    scenes: doc.scenes.map((s) => ({
      ...s,
      elements: s.elements.map((el) =>
        el.type === 'image' ? { ...el, src: resolvePreviewSrc(el.src) } : el,
      ),
    })),
    subtitles: opts?.subtitles ?? [],
    durationInFrames: Math.max(30, docTotalFrames(doc)),
    bgMusicUrl: doc.music ? resolvePreviewSrc(doc.music.src) : undefined,
    bgMusicVolume: doc.music?.volume,
    bgMusicFadeInSec: doc.music?.fadeInSec,
    bgMusicFadeOutSec: doc.music?.fadeOutSec,
    // Wave 8 — صوت المحرر المتزامن في المعاينة الحية (نفس مصدر الرندر)
    voiceoverUrl: doc.voiceoverUrl ? resolvePreviewSrc(doc.voiceoverUrl) : undefined,
  };
}
