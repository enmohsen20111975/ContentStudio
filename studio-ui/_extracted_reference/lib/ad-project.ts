/**
 * ad-project.ts — نموذج بيانات مشروع الإعلان الحُر (Remotion Studio Phase 1).
 * =====================================================================
 * مصدر الحقيقة الوحيد لشكل البيانات بين:
 *   - المحرر (AdEditor.tsx)
 *   - API الحفظ (/api/admin/remotion-studio/projects)
 *   - مسار الرندر (/api/admin/remotion-studio/render → GenericAdReel)
 *
 * أنواع العناصر/المشاهد نفسها معرّفة في remotion-studio/src/compositions/GenericAdReel.tsx
 * (يمتصّها Remotion)، وهنا نعيد تصديرها ونضيف طبقة المشروع + التحقق + البناء.
 *
 * القواعد:
 *  - لا تُخترع قيم: كل الأرقام افتراضات صريحة أو من المستخدم.
 *  - التحقق يعيد قائمة مشاكل مفهومة (وليس رموز) لعرضها في الواجهة.
 */
import type {
  AdElement, AdScene, AdTextElement, AdImageElement, AdSketchElement, AdElementEntrance, GenericAdReelProps,
} from '../../remotion-studio/src/compositions/GenericAdReel';
import type { SketchShape } from '../../remotion-studio/src/lib/sketchShapes';
import { SKETCH_SHAPES as STUDIO_SKETCH_SHAPES } from '../../remotion-studio/src/lib/sketchShapes';
import type { AdDataWidgetElement, AdDataWidgetType, AdVoiceMode, AdPodcastSpeaker } from '../../remotion-studio/src/elements/data-element-types';
import type { AdSocialKit } from './ad-data-widgets';
import {
  normalizeDataWidgetElement, dataWidgetIssues, normalizeSocialKit, normalizeVoiceMode,
} from './ad-data-widgets';
import { isDataWidgetElement, DATA_WIDGET_LABELS_AR } from '../../remotion-studio/src/elements/data-element-types';

export type { AdElement, AdScene, AdTextElement, AdImageElement, AdSketchElement, AdElementEntrance, GenericAdReelProps };
export type { SketchShape };
export type { AdDataWidgetElement, AdDataWidgetType, AdVoiceMode, AdSocialKit, AdPodcastSpeaker };
export { normalizeDataWidgetElement, dataWidgetIssues, normalizeSocialKit, normalizeVoiceMode };
export { isDataWidgetElement, DATA_WIDGET_LABELS_AR };

export const SKETCH_SHAPE_OPTIONS = STUDIO_SKETCH_SHAPES;

// ── الأبعاد الثابتة للمرحلة 1 (عمودي 9:16) ──────────────────────────
export const AD_CANVAS = { width: 1080, height: 1920, fps: 30 } as const;

export const FONT_FAMILIES = [
  { value: "'Cairo','Noto Sans Arabic',system-ui,sans-serif", label: 'Cairo (افتراضي)' },
  { value: "'Tajawal',system-ui,sans-serif", label: 'Tajawal' },
  { value: "'Amiri',serif", label: 'Amiri' },
  { value: "system-ui,sans-serif", label: 'النظام (system-ui)' },
] as const;

export const ENTRANCES: { value: AdElementEntrance; label: string }[] = [
  { value: 'none', label: 'بدون حركة' },
  { value: 'fade', label: 'تلاشي' },
  { value: 'rise', label: 'صعود' },
  { value: 'pop', label: 'نبض' },
  { value: 'slide-left', label: 'انزلاق من اليمين' },
  { value: 'slide-right', label: 'انزلاق من اليسار' },
  { value: 'zoom-in', label: 'تكبير دخولي' },
  { value: 'zoom-out', label: 'تصغير دخولي' },
  { value: 'blur-in', label: 'وضوح تدريجي' },
  { value: 'typewriter', label: 'آلة كاتبة (whiteboard)' },
  { value: 'draw', label: 'رسم تدريجي (whiteboard)' },
];

// ── Project document ────────────────────────────────────────────────
/** مسار موسيقى/صوت خلفية — نفس قيود المسارات الآمنة (بلا traversal). */
export type AdAudioSrc = string;

export interface AdMusicTrack {
  /** مسار ملف الصوت: /uploads-editor/<name> أو /studio-assets/<name> أو اسم studio public أو http(s) */
  src: AdAudioSrc;
  /** مستوى الصوت 0..1 (افتراضي 0.15 — سقف التركيبة 0.25 لحماية التعليق الصوتي) */
  volume?: number;
  /** تلاشٍ دخول (ثواني 0..10) */
  fadeInSec?: number;
  /** تلاشٍ خروج (ثواني 0..10) */
  fadeOutSec?: number;
}

export interface AdProjectDoc {
  name: string;
  scenes: AdScene[];
  /** نص التعليق الصوتي للفيديو (إلزامي عند رندر MP4 — يولّده محرك الصوت المختار) */
  voiceoverText: string;
  /** محرك الصوت: 'habibi-eg' أو Edge — يُستخدم فقط عند الرندر، لا يُخزن مع كل مشهد */
  voice?: string;
  /** شارة مصدر افتراضية للصور (تتبع البيانات) */
  defaultBadge?: string;
  /** موسيقى خلفية واحدة (CapCut-style) — تُرندر مع الفيديو النهائي وتُسمع في المعاينة */
  music?: AdMusicTrack;
  /** إطار المعاينة: '9:16' (افتراضي) | '1:1' | '16:9' — للمعاينة والمناطق الآمنة فقط؛ الرندر النهائي 1080×1920 */
  aspect?: '9:16' | '1:1' | '16:9';
  /** الوضع الصوتي (Wave 2): مذيع منفرد / مذيعة منفردة / بودكاست حواري */
  voice_mode?: AdVoiceMode;
  /** حزمة النشر الاجتماعي القادمة من Content Factory (Wave 2 — اختيارية) */
  socialKit?: AdSocialKit;
}

/** مشروع محفوظ في قاعدة البيانات (AdProject). */
export interface AdProjectRecord {
  id: string;
  name: string;
  data: AdProjectDoc;
  createdAt: string;
  updatedAt: string;
}

// ── Factory helpers ─────────────────────────────────────────────────
let idCounter = 0;
function genId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function createTextElement(partial?: Partial<AdTextElement>): AdTextElement {
  return {
    type: 'text',
    text: 'نص جديد',
    x: 80, y: 200,
    width: 920,
    fontSize: 48, fontWeight: 800,
    color: '#f8fafc',
    fontFamily: FONT_FAMILIES[0].value,
    align: 'right',
    lineHeight: 1.4,
    entrance: 'rise',
    delay: 0,
    visibleFrames: undefined,
    ...partial,
  };
}

export function createImageElement(partial?: Partial<AdImageElement>): AdImageElement {
  return {
    type: 'image',
    src: '',
    x: 140, y: 560,
    width: 800, height: 600,
    fit: 'cover',
    radius: 20,
    entrance: 'fade',
    delay: 0,
    ...partial,
  };
}

export function createSketchElement(partial?: Partial<AdSketchElement>): AdSketchElement {
  return {
    type: 'sketch',
    shape: 'arrow',
    x: 140, y: 420,
    width: 400, height: 220,
    color: '#0f172a',
    strokeWidth: 6,
    seed: 7,
    drawDuration: 16,
    entrance: 'draw',
    delay: 0,
    ...partial,
  };
}

export function createScene(partial?: Partial<AdScene>): AdScene {
  return {
    id: genId('scene'),
    background: '#060d18',
    backgroundGradient: '#0f172a',
    durationInFrames: 90,
    elements: [],
    ...partial,
  };
}

export function createDefaultProject(): AdProjectDoc {
  return {
    name: 'إعلان جديد',
    scenes: [
      createScene({
        elements: [
          createTextElement({ text: 'اكتب العنوان الرئيسي هنا', y: 300, fontSize: 64, fontWeight: 900, align: 'center' }),
          createTextElement({ text: 'سطر فرعي قصير يوضح الفكرة', y: 480, fontSize: 36, fontWeight: 600, color: '#94a3b8', align: 'center', delay: 8 }),
        ],
      }),
    ],
    voiceoverText: '',
    voice: 'habibi-eg',
    defaultBadge: '',
    aspect: '9:16',
  };
}

// ── Normalization (دفاع عند قراءة بيانات مخزنة/مُرسلة) ───────────────
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function normalizeNumber(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeElement(raw: unknown): AdElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.type === 'string' && r.type.startsWith('data-')) {
    return normalizeDataWidgetElement(r); // عناصر البيانات (Wave 2) — null للنوع غير المعروف
  }
  if (r.type === 'text') {
    return createTextElement({
      text: String(r.text ?? ''),
      x: normalizeNumber(r.x, 80), y: normalizeNumber(r.y, 200),
      width: r.width != null ? normalizeNumber(r.width, 920) : undefined,
      fontSize: clamp(normalizeNumber(r.fontSize, 48), 8, 400),
      fontWeight: clamp(normalizeNumber(r.fontWeight, 800), 100, 900),
      color: r.color ? String(r.color) : '#f8fafc',
      fontFamily: r.fontFamily ? String(r.fontFamily) : FONT_FAMILIES[0].value,
      align: r.align === 'center' || r.align === 'left' ? r.align : 'right',
      lineHeight: r.lineHeight != null ? normalizeNumber(r.lineHeight, 1.4) : undefined,
      bg: r.bg ? String(r.bg) : undefined,
      padding: r.padding != null ? normalizeNumber(r.padding, 22) : undefined,
      radius: r.radius != null ? normalizeNumber(r.radius, 18) : undefined,
      opacity: r.opacity != null ? clamp(normalizeNumber(r.opacity, 1), 0, 1) : undefined,
      rotation: r.rotation != null ? normalizeNumber(r.rotation, 0) : undefined,
      entrance: ENTRANCES.some(e => e.value === r.entrance) ? (r.entrance as AdElementEntrance) : 'rise',
      delay: r.delay != null ? clamp(normalizeNumber(r.delay, 0), 0, 600) : 0,
      visibleFrames: r.visibleFrames != null ? clamp(Math.floor(normalizeNumber(r.visibleFrames, 60)), 6, 3600) : undefined,
      shadow: typeof r.shadow === 'boolean' ? r.shadow : undefined,
    });
  }
  if (r.type === 'sketch') {
    const validShapes: SketchShape[] = SKETCH_SHAPE_OPTIONS.map(s => s.value);
    const shape = validShapes.includes(r.shape as SketchShape) ? (r.shape as SketchShape) : 'arrow';
    return createSketchElement({
      shape,
      x: normalizeNumber(r.x, 140), y: normalizeNumber(r.y, 420),
      width: normalizeNumber(r.width, 400), height: normalizeNumber(r.height, 220),
      color: r.color ? String(r.color) : '#0f172a',
      strokeWidth: clamp(normalizeNumber(r.strokeWidth, 6), 2, 24),
      seed: clamp(Math.floor(normalizeNumber(r.seed, 7)), 1, 9999),
      drawDuration: clamp(Math.floor(normalizeNumber(r.drawDuration, 16)), 4, 120),
      opacity: r.opacity != null ? clamp(normalizeNumber(r.opacity, 1), 0, 1) : undefined,
      entrance: 'draw',
      delay: r.delay != null ? clamp(normalizeNumber(r.delay, 0), 0, 600) : 0,
    });
  }
  if (r.type === 'image') {
    return createImageElement({
      src: String(r.src ?? ''),
      x: normalizeNumber(r.x, 140), y: normalizeNumber(r.y, 560),
      width: normalizeNumber(r.width, 800), height: normalizeNumber(r.height, 600),
      fit: r.fit === 'contain' ? 'contain' : 'cover',
      radius: r.radius != null ? normalizeNumber(r.radius, 20) : undefined,
      borderColor: r.borderColor ? String(r.borderColor) : undefined,
      borderWidth: r.borderWidth != null ? normalizeNumber(r.borderWidth, 0) : undefined,
      opacity: r.opacity != null ? clamp(normalizeNumber(r.opacity, 1), 0, 1) : undefined,
      rotation: r.rotation != null ? normalizeNumber(r.rotation, 0) : undefined,
      badge: r.badge ? String(r.badge) : undefined,
      entrance: ENTRANCES.some(e => e.value === r.entrance) ? (r.entrance as AdElementEntrance) : 'fade',
      delay: r.delay != null ? clamp(normalizeNumber(r.delay, 0), 0, 600) : 0,
      shadow: typeof r.shadow === 'boolean' ? r.shadow : undefined,
    });
  }
  return null;
}

export function normalizeScene(raw: unknown): AdScene {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const elements = Array.isArray(r.elements)
    ? r.elements.map(normalizeElement).filter((e): e is AdElement => e !== null)
    : [];
  return {
    id: typeof r.id === 'string' && r.id ? r.id : genId('scene'),
    background: typeof r.background === 'string' && r.background ? r.background : '#060d18',
    backgroundGradient: typeof r.backgroundGradient === 'string' && r.backgroundGradient ? r.backgroundGradient : undefined,
    durationInFrames: clamp(Math.floor(normalizeNumber(r.durationInFrames, 90)), 10, 3600),
    elements,
    whiteboard: r.whiteboard === true ? true : undefined,
    // انتقال المشهد (CapCut-ستايل) — القيم المسموحة فقط، الافتراضي 'fade'
    transition: (r.transition === 'none' || r.transition === 'slide' || r.transition === 'zoom')
      ? r.transition
      : r.transition === 'fade' ? 'fade' : undefined,
  };
}

/** تطبيع مسار موسيقى/صوت — نفس قيود صور المحرر الأمنية لكن بامتدادات صوت. */
export function normalizeMusic(raw: unknown): AdMusicTrack | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const src = typeof r.src === 'string' ? r.src.trim() : '';
  if (!src) return undefined;
  return {
    src,
    volume: r.volume != null ? clamp(normalizeNumber(r.volume, 0.15), 0, 1) : undefined,
    fadeInSec: r.fadeInSec != null ? clamp(normalizeNumber(r.fadeInSec, 0), 0, 10) : undefined,
    fadeOutSec: r.fadeOutSec != null ? clamp(normalizeNumber(r.fadeOutSec, 0), 0, 10) : undefined,
  };
}

export function normalizeAdProjectDoc(raw: unknown): AdProjectDoc {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const scenes = Array.isArray(r.scenes)
    ? r.scenes.slice(0, 30).map(normalizeScene)
    : [];
  const aspect = r.aspect === '1:1' || r.aspect === '16:9' ? r.aspect
    : r.aspect === '9:16' ? '9:16' : undefined;
  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 120) : 'إعلان جديد',
    scenes,
    voiceoverText: typeof r.voiceoverText === 'string' ? r.voiceoverText.slice(0, 4000) : '',
    voice: typeof r.voice === 'string' && r.voice ? r.voice : 'habibi-eg',
    defaultBadge: typeof r.defaultBadge === 'string' ? r.defaultBadge.slice(0, 80) : '',
    music: normalizeMusic(r.music),
    aspect: aspect || '9:16',
    voice_mode: r.voice_mode !== undefined ? normalizeVoiceMode(r.voice_mode) : undefined,
    socialKit: r.socialKit !== undefined ? normalizeSocialKit(r.socialKit) : undefined,
  };
}

// ── Validation (قائمة مشاكل مفهومة — تُعرض كما هي في الواجهة) ────────
export interface AdProjectIssue {
  sceneIndex: number;   // -1 = مستوى المشروع
  message: string;
}

export function validateAdProject(doc: AdProjectDoc, opts?: { requireVoiceover?: boolean }): AdProjectIssue[] {
  const issues: AdProjectIssue[] = [];
  if (!doc.scenes.length) {
    issues.push({ sceneIndex: -1, message: 'لا توجد مشاهد — أضف مشهداً واحداً على الأقل' });
  }
  let offsetFrames = 0;
  doc.scenes.forEach((scene, i) => {
    offsetFrames += scene.durationInFrames;
    if (!scene.elements.length) {
      issues.push({ sceneIndex: i, message: `المشهد ${i + 1} فارغ — أضف عنصر نص أو صورة` });
    }
    scene.elements.forEach((el, j) => {
      const pos = `المشهد ${i + 1} / العنصر ${j + 1}`;
      if (el.type.startsWith('data-')) {
        dataWidgetIssues(el as AdDataWidgetElement).forEach(m => issues.push({ sceneIndex: i, message: `${pos}: ${m}` }));
        return;
      }
      if (el.type === 'text') {
        if (!el.text.trim()) issues.push({ sceneIndex: i, message: `${pos}: النص فارغ` });
        if (el.x < -500 || el.x > AD_CANVAS.width + 500 || el.y < -500 || el.y > AD_CANVAS.height + 500) {
          issues.push({ sceneIndex: i, message: `${pos}: الموضع خارج نطاق معقول (${Math.round(el.x)}, ${Math.round(el.y)})` });
        }
        if (el.visibleFrames != null && el.visibleFrames <= 0) {
          issues.push({ sceneIndex: i, message: `${pos}: مدة ظهور النص يجب أن تكون أكبر من صفر` });
        }
      } else if (el.type === 'sketch') {
        // رسمة يدوية — بلا مصدر خارجي، الأبعاد فقط
        if (el.width <= 0 || el.height <= 0) {
          issues.push({ sceneIndex: i, message: `${pos}: أبعاد الرسمة غير صالحة` });
        }
      } else if (el.type === 'image') {
        if (!el.src.trim()) {
          issues.push({ sceneIndex: i, message: `${pos}: الصورة بلا مصدر — اختر صورة من المكتبة أو أدخل رابطاً` });
        } else if (el.src.startsWith('/') && !el.src.startsWith('//')) {
          // مسار داخلي — قيد الأسماء موحّد مع مسار الرندر والمكتبة:
          // /uploads-editor/<name> أو /studio-assets/<name> أو اسم بسيط /<name>.ext
          // (حروف/أرقام/._- فقط، بلا ..، امتداد صور مسموح — لا traversal).
          // الوجود الفعلي للملف يُتحقق في مسار الرندر / المكتبة.
          const internal = el.src.match(/^\/(uploads-editor|studio-assets)\/([a-zA-Z0-9._-]+)$/);
          if (internal) {
            if (internal[2].includes('..') || !/\.(png|jpe?g|webp)$/i.test(internal[2])) {
              issues.push({ sceneIndex: i, message: `${pos}: مسار صورة داخلي غير صالح (${el.src})` });
            }
          } else if (!/^\/[a-zA-Z0-9._-]+\.(png|jpe?g|webp)$/i.test(el.src) || el.src.includes('..')) {
            issues.push({ sceneIndex: i, message: `${pos}: مسار صورة غير معروف (${el.src})` });
          }
        }
        if (el.width <= 0 || el.height <= 0) {
          issues.push({ sceneIndex: i, message: `${pos}: أبعاد الصورة غير صالحة` });
        }
        if (!el.badge && doc.defaultBadge) {
          el.badge = doc.defaultBadge; // تطبيق الشارة الافتراضية (تتبع المصدر)
        }
      }
    });
  });
  if (offsetFrames > 3600 * 2) {
    issues.push({ sceneIndex: -1, message: `المدة الكلية طويلة جداً (${Math.round(offsetFrames / AD_CANVAS.fps)} ثانية — الحد 120 ثانية)` });
  }
  if (opts?.requireVoiceover && !doc.voiceoverText.trim()) {
    issues.push({ sceneIndex: -1, message: 'نص التعليق الصوتي فارغ — التعليق الصوتي إلزامي لرندر الفيديو' });
  }
  if (doc.music) {
    const m = doc.music.src;
    if (m.startsWith('/') && !m.startsWith('//')) {
      const internal = m.match(/^\/(uploads-editor|studio-assets)\/([a-zA-Z0-9._-]+)$/);
      if (internal) {
        if (internal[2].includes('..') || !/\.(mp3|wav|m4a|ogg)$/i.test(internal[2])) {
          issues.push({ sceneIndex: -1, message: `مسار موسيقى داخلي غير صالح (${m})` });
        }
      } else if (!/^\/[a-zA-Z0-9._-]+\.(mp3|wav|m4a|ogg)$/i.test(m) || m.includes('..')) {
        issues.push({ sceneIndex: -1, message: `مسار موسيقى غير معروف (${m})` });
      }
    }
  }
  return issues;
}

// ── بناء props التركيبة من مستند المشروع ─────────────────────────────
export function buildGenericAdProps(doc: AdProjectDoc, extra?: {
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  subtitles?: GenericAdReelProps['subtitles'];
  /** مدة دنيا (فريمات) — تمدّ آخر مشهد لتغطية الصوت كاملاً بدل اقتطاعه */
  minDurationFrames?: number;
}): GenericAdReelProps {
  const scenes = doc.scenes.map(s => ({ ...s, elements: [...s.elements] }));
  const scenesSum = scenes.reduce((s, sc) => s + Math.max(1, Math.floor(sc.durationInFrames || 90)), 0);
  let durationInFrames = Math.max(30, scenesSum);
  const minDur = Math.max(0, Math.floor(extra?.minDurationFrames || 0));
  if (minDur > durationInFrames && scenes.length > 0) {
    const last = scenes[scenes.length - 1];
    last.durationInFrames += minDur - durationInFrames;
    durationInFrames = minDur;
  }
  return {
    scenes,
    subtitles: extra?.subtitles || [],
    durationInFrames,
    voiceoverUrl: extra?.voiceoverUrl,
    voiceoverDurationSec: extra?.voiceoverDurationSec,
    // موسيقى خلفية — من مستند المشروع (مصدر واحد)
    ...(doc.music ? {
      bgMusicUrl: doc.music.src,
      bgMusicVolume: doc.music.volume,
      bgMusicFadeInSec: doc.music.fadeInSec,
      bgMusicFadeOutSec: doc.music.fadeOutSec,
    } : {}),
  };
}

/** إجمالي مدة المشروع بالثواني. */
export function projectDurationSec(doc: AdProjectDoc): number {
  const frames = doc.scenes.reduce((s, sc) => s + Math.max(1, Math.floor(sc.durationInFrames || 90)), 0);
  return Math.round((frames / AD_CANVAS.fps) * 10) / 10;
}

// ── بناء السكربت المكتوب من المشاهد (الخطوة 1 في خط الإنتاج الجديد) ──
/**
 * يبني مسودة نص التعليق الصوتي من نصوص المشاهد الفعلية — بلا اختلاق.
 * الترتيب: العنوان الرئيسي أولاً، ثم نصوص المشاهد بالترتيب، ثم CTA إذا وُجد.
 * الناتج قابل للتحرير — المحرر هو من يقرر النص النهائي قبل توليد الصوت.
 */
export function buildScriptFromScenes(doc: AdProjectDoc): string {
  const lines: string[] = [];
  for (const scene of doc.scenes) {
    const texts = scene.elements
      .filter((el): el is AdTextElement => el.type === 'text')
      .map(el => el.text.trim())
      .filter(t => t.length > 0);
    if (texts.length) lines.push(texts.join('. ') + '.');
  }
  return lines.join('\n');
}

/** مشهد whiteboard جاهز (لوح أبيض + عنوان + رسمة يدوية). */
export function createWhiteboardScene(partial?: {
  heading?: string;
  shape?: SketchShape;
}): AdScene {
  return createScene({
    background: '#f6f3ea',
    whiteboard: true,
    elements: [
      createTextElement({
        text: partial?.heading || 'العنوان يُكتب هنا',
        x: 90, y: 260, width: 900, fontSize: 64, fontWeight: 900,
        color: '#0f172a', align: 'right', entrance: 'typewriter',
      }),
      createSketchElement({
        shape: partial?.shape || 'arrow',
        x: 120, y: 560, width: 420, height: 240,
        color: '#0f172a', strokeWidth: 7,
      }),
    ],
  });
}
