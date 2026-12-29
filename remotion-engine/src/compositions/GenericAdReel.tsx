/**
 * GenericAdReel.tsx — محرر إعلان حر (Generic Ad Composition).
 * ============================================================
 * بدل تصميم ثابت لكل إعلان، هذه التركيبة تقرأ قائمة مشاهد (scenes)،
 * وكل مشهد يقرأ قائمة عناصر مستقلة (نص/صورة/رسم يدوي) بمواضع وأحجام وألوان حرّة.
 * المحرر (AdEditor) هو مصدر الحقيقة للبيانات؛ هذه التركيبة تعرضها فقط.
 *
 * القواعد:
 *  - لا بيانات مختلقة: كل ما يظهر هنا يأتي من props صراحةً.
 *  - الترتيب: عناصر المشهد تُرسم بترتيب المصفوفة (الأخير فوق الكل — z-order).
 *  - الصوت: voiceoverUrl يُحقن من خط الإنتاج عند رندر الفيديو (لا يُتخيل هنا).
 *    الموقف الجديد (ترتيب خط الإنتاج 2026-12-18): المسودة تُرندر بلا صوت أولاً،
 *    الصوت آخر خطوة بعد اعتماد السكربت.
 *  - الترجمة متزامنة مع الصوت عبر subtitles.
 *  - Whiteboard: المشهد قد يكون "لوح أبيض" (خلفية ورق) والعناصر ترسم تدريجياً
 *    (typewriter للنص / draw لمسارات SVG اليدوية — مستوحى من rough.js).
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import { buildSketchPaths } from '../lib/sketchShapes';
import type { SubtitleCue } from '../types';
import { TikTokSubtitleOverlay } from '../elements/TikTokSubtitleOverlay';
import { DataWidgetRenderer } from '../elements/DataWidgetElements';
import { isDataWidgetElement, type AdDataWidgetElement } from '../elements/data-element-types';
import { BlurMediaBackdrop, mediaTransform } from '../components/SceneVisualLayer';
import { EditorEffectLayer } from '../components/EditorEffectLayer';

// ── Element types ────────────────────────────────────────────────────
export type AdElementEntrance =
  | 'none'
  | 'fade'
  | 'rise'
  | 'pop'
  // CapCut-style additions (2026-12-18):
  | 'slide-left'
  | 'slide-right'
  | 'zoom-in'
  | 'zoom-out'
  | 'blur-in'
  // whiteboard:
  | 'typewriter'
  | 'draw';

export interface AdTextElement {
  type: 'text';
  text: string;
  x: number;
  y: number;
  /** عرض الالتفاف (px) — النص يلتف داخله */
  width?: number;
  fontSize: number;
  fontWeight?: number;      // 400..900
  color?: string;
  fontFamily?: string;      // 'Cairo' | 'Tajawal' | 'Amiri' | 'system-ui'
  align?: 'right' | 'center' | 'left';
  lineHeight?: number;
  /** خلفية صندوق (badge/شارة/زر CTA) — بدونها النص شفاف الخلفية */
  bg?: string;
  padding?: number;
  radius?: number;
  opacity?: number;         // 0..1
  rotation?: number;        // degrees
  entrance?: AdElementEntrance;
  /** تأخير ظهور العنصر داخل المشهد (فريمات) */
  delay?: number;
  /** عدد فريمات الظهور بعد التأخير — للقص من خط الزمن (افتراضي: حتى نهاية المشهد) */
  visibleFrames?: number;
  shadow?: boolean;
  /** Wave 8 — حدود سوداء واضحة حول الحروف (-webkit-text-stroke) للوضوح فوق الصور */
  stroke?: boolean;
}

export interface AdImageElement {
  type: 'image';
  src: string;              // اسم ملف في public/ (staticFile) أو URL كامل
  x: number;
  y: number;
  width: number;
  height: number;
  fit?: 'cover' | 'contain';
  radius?: number;
  borderColor?: string;
  borderWidth?: number;
  opacity?: number;
  rotation?: number;
  /** شارة مصدر فوق الصورة (تتبع البيانات: "جلسة 2026-12-17") */
  badge?: string;
  entrance?: AdElementEntrance;
  delay?: number;
  shadow?: boolean;
  // ── Wave 8 — وسائط وحركة (اختياري بالكامل — توافق خلفي 100%) ──
  /** نوع الوسيط: image (افتراضي) أو video مرفوع من المحرر */
  mediaKind?: 'image' | 'video';
  /** حركة حتمية على الوسيط — نفس رياضيات SceneVisualLayer (Rule 28) */
  motion?: 'none' | 'ken-burns-in' | 'ken-burns-out' | 'pan-left' | 'pan-right';
  /** معامل الزوم 1..1.8 (شريط المحرر 100%–180%) */
  zoom?: number;
}

// عناصر البيانات البصرية (Wave 2) معرّفة في ../elements/data-element-types.ts —
// تُدمج هنا في اتحاد العناصر وتُرسم عبر DataWidgetRenderer (موديول مستقل §4E).
export type AdElement = AdTextElement | AdImageElement | AdSketchElement | AdDataWidgetElement;

/**
 * عنصر رسم يدوي (whiteboard) — مسارات SVG مرسومة تدريجياً.
 * الافتتاح الافتراضي 'draw' — يُرسم كل مسار تلو الآخر.
 */
export interface AdSketchElement {
  type: 'sketch';
  /** شكل الرسمة المبدئي — يحدد مسارات SVG الجاهزة */
  shape: 'arrow' | 'circle' | 'underline' | 'check' | 'star' | 'box' | 'chart-up' | 'chart-down' | 'x-mark' | 'spark' | 'bracket';
  x: number;
  y: number;
  width: number;
  height: number;
  /** لون القلم */
  color?: string;
  strokeWidth?: number;
  /** بذرة الاهتزاز اليدوي — نفس البذرة = نفس الشكل دائماً (حتمية الرندر) */
  seed?: number;
  /** مدة رسم كل مسار (فريمات) */
  drawDuration?: number;
  /** شفافية الرسمة (0..1) — تُطبق على SVG كاملاً */
  opacity?: number;
  entrance?: AdElementEntrance;
  delay?: number;
}

export interface AdScene {
  id: string;
  /** لون الخلفية الأساسي (بداية التدرج) */
  background: string;
  /** نهاية التدرج — فارغ = لون صافٍ */
  backgroundGradient?: string;
  durationInFrames: number;
  elements: AdElement[];
  /** لوح أبيض (whiteboard): خلفية ورق + شبكة خفيفة — العناصر ترسم تدريجياً */
  whiteboard?: boolean;
  /** انتقال دخول المشهد (CapCut-ستايل preset) — الافتراضي 'fade' (السلوك السابق).
   *  Wave 8: أضيف slide-left / slide-right / wipe */
  transition?: 'none' | 'fade' | 'slide' | 'zoom' | 'slide-left' | 'slide-right' | 'wipe';
  /** مدة انتقال الدخول بالثواني (غيابها = 8 فريمات كما كان حرفياً — توافق خلفي) */
  transitionSec?: number;
  // ── Wave 8 — حقول اختيارية بالكامل (غيابها = السلوك القديم حرفياً) ──
  /** نص النطق الخاص بالمشهد (مولّد الصوت عبر /api/pipeline/editor-tts) */
  narration?: string;
  /** النص الرئيسي للمشهد (تقرأه طبقة المؤثر عند الحاجة) */
  text?: string;
  /** نص ثانوي يعرضه طبقة المؤثر عند الحاجة */
  subtext?: string;
  /** مؤثر من السجل (الـ 25 في effects/index.ts) — يُرسم فوق الخلفية وتحت العناصر */
  effect?: string;
  /** بيانات حقيقية للتأثيرات الرسومية (Rule 27 — بلا اختراع أرقام) */
  data?: { label: string; value: number; color?: string }[];
  /** صورة المشهد لطبقة المؤثر/الخلفية المموّهة (اسم ملف public/ أو URL) */
  image?: string;
  /** خلفية المشهد الحديثة: solid | gradient | blur-media من نفس الصورة */
  bgStyle?: { type?: 'solid' | 'gradient' | 'blur-media'; color?: string; color2?: string };
  /** Wave 9B — نبرة الصوت للمشهد (نبرة مصنع الدروس القياسية) — اختيارية بالكامل:
   *  غيابها = السلوك القديم حرفياً؛ تُستخدم لتمرير النبرة إلى توليد الصوت المتزامن */
  tone?: string;
}

// type alias (وليس interface) — ليُرضي قيد Record<string, unknown> في <Composition> في Remotion 4.0.550
export type GenericAdReelProps = {
  scenes: AdScene[];
  subtitles: SubtitleCue[];
  durationInFrames: number;
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  bgMusicUrl?: string;
  bgMusicVolume?: number;
  /** تلاشٍ دخول الموسيقى (ثواني) — CapCut-style */
  bgMusicFadeInSec?: number;
  /** تلاشٍ خروج الموسيقى (ثواني) */
  bgMusicFadeOutSec?: number;
  width?: number;           // 1080 (مطابق لتركيب Root)
  height?: number;          // 1920
}

const DEFAULT_FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";

/** يحل مسار الصورة: اسم ملف بسيط → staticFile، أو URL كامل كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

/** حركة دخول العنصر — تعتمد على فريم المشهد المحلي (داخل Sequence). */
function useEntrance(entrance: AdElementEntrance | undefined, delay?: number) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = Math.max(0, frame - (delay || 0));
  if (!entrance || entrance === 'none') {
    return { opacity: 1 as number, transform: 'none' };
  }
  if (entrance === 'fade') {
    const opacity = interpolate(f, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: 'none' };
  }
  if (entrance === 'rise') {
    const opacity = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const y = interpolate(f, [0, 12], [46, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: `translateY(${y}px)` };
  }
  if (entrance === 'slide-left') {
    const opacity = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const x = interpolate(f, [0, 14], [140, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: `translateX(${x}px)` };
  }
  if (entrance === 'slide-right') {
    const opacity = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const x = interpolate(f, [0, 14], [-140, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: `translateX(${x}px)` };
  }
  if (entrance === 'zoom-in') {
    const opacity = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(f, [0, 16], [1.35, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: `scale(${scale})` };
  }
  if (entrance === 'zoom-out') {
    const opacity = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const scale = interpolate(f, [0, 16], [0.62, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: `scale(${scale})` };
  }
  if (entrance === 'blur-in') {
    const opacity = interpolate(f, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const blur = interpolate(f, [0, 12], [18, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: 'none', filter: `blur(${blur}px)` };
  }
  // typewriter و draw يُتحقق لهما داخل مكونات العناصر نفسها (نص/رسمة) —
  // هنا سلوك احتياطي مطابق لـ fade.
  if (entrance === 'typewriter' || entrance === 'draw') {
    const opacity = interpolate(f, [0, 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity, transform: 'none' };
  }
  // pop
  const scale = spring({ frame: f, fps, config: { damping: 12 } });
  return { opacity: Math.min(1, scale * 1.2), transform: `scale(${0.86 + scale * 0.14})` };
}

// ── Text element ─────────────────────────────────────────────────────
const TextElementView: React.FC<{ el: AdTextElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const { opacity, transform } = useEntrance(
    el.entrance === 'typewriter' ? 'none' : el.entrance,
    el.delay,
  );
  const align = el.align || 'right';
  // قص من خط الزمن: العنصر يختفي بعد delay + visibleFrames (تريم الحافة اليمنى في المحرر)
  const trimmedHidden = el.visibleFrames != null
    && frame >= (el.delay || 0) + el.visibleFrames;

  // typewriter: الكشف حرفاً بحرف — يستخدم مع whiteboard لكنه يعمل في أي مشهد
  let visibleText = el.text;
  if (el.entrance === 'typewriter') {
    const f = Math.max(0, frame - (el.delay || 0));
    const charsPerFrame = 0.6; // حرف كل ~1.7 فريم (30 فريم/ث ≈ 17 حرف/ث)
    const shown = Math.max(0, Math.floor(f * charsPerFrame));
    visibleText = el.text.slice(0, shown);
  }

  const caretVisible = el.entrance === 'typewriter'
    && visibleText.length < el.text.length
    && Math.floor(frame / 8) % 2 === 0;

  return (
    <div style={{
      position: 'absolute', left: el.x, top: el.y,
      width: el.width || undefined,
      opacity: trimmedHidden ? 0 : opacity * (el.opacity ?? 1),
      transform: el.rotation ? `${transform} rotate(${el.rotation}deg)` : transform,
      textAlign: align,
      direction: 'rtl',
      fontFamily: el.fontFamily || DEFAULT_FONT,
      fontSize: el.fontSize,
      fontWeight: el.fontWeight || 700,
      color: el.color || '#ffffff',
      lineHeight: el.lineHeight || 1.4,
      whiteSpace: 'pre-wrap',
      background: el.bg || undefined,
      padding: el.bg ? (el.padding ?? 22) : undefined,
      borderRadius: el.bg ? (el.radius ?? 18) : undefined,
      boxShadow: el.bg && el.shadow !== false
        ? '0 10px 34px rgba(0,0,0,0.45)' : (el.shadow ? '0 6px 26px rgba(0,0,0,0.55)' : undefined),
      textShadow: el.bg ? undefined : (el.shadow !== false || el.stroke
        ? '0 4px 18px rgba(0,0,0,0.6)' : undefined),
      // Wave 8 — حدود سوداء واضحة حول الحروف (نمط ريلز الفيروسي) فوق أي صورة
      ...(el.stroke ? { WebkitTextStroke: `${Math.max(2, Math.round(el.fontSize / 22))}px #0a0f0d`, paintOrder: 'stroke' as const } : {}),
    }}>
      {visibleText}
      {caretVisible && <span style={{ opacity: 0.65 }}>|</span>}
    </div>
  );
};

// ── Image element (Wave 8: يدعم الفيديو المرفوع + حركة حتمية ken-burns/pan) ──
const ImageElementView: React.FC<{ el: AdImageElement; sceneFrames: number }> = ({ el, sceneFrames }) => {
  const { opacity, transform } = useEntrance(el.entrance, el.delay);
  const frame = useCurrentFrame();
  const badgeOpacity = interpolate(frame - (el.delay || 0), [12, 24], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const src = resolveImg(el.src);
  // حركة حتمية على الوسيط — نفس رياضيات طبقة المشهد الموحد (SceneVisualLayer)
  const motionT = mediaTransform(
    el.motion && el.motion !== 'none' ? el.motion : undefined,
    el.zoom,
    sceneFrames > 0 ? frame / sceneFrames : 0,
  );
  const isVideo = el.mediaKind === 'video';
  return (
    <div style={{
      position: 'absolute', left: el.x, top: el.y,
      width: el.width, height: el.height,
      opacity: opacity * (el.opacity ?? 1),
      transform: el.rotation ? `${transform} rotate(${el.rotation}deg)` : transform,
      borderRadius: el.radius ?? 18,
      overflow: 'hidden',
      border: el.borderWidth ? `${el.borderWidth}px solid ${el.borderColor || '#ffffff33'}` : undefined,
      boxShadow: el.shadow !== false ? '0 12px 44px rgba(0,0,0,0.5)' : undefined,
      background: 'rgba(255,255,255,0.04)',
    }}>
      {src && isVideo ? (
        // فيديو مرفوع من المحرر — مكتوم دائماً (التعليق الصوتي هو مصدر الصوت)
        <OffthreadVideo src={src} muted style={{
          width: '100%', height: '100%',
          objectFit: el.fit || 'cover', display: 'block', transform: motionT,
        }} />
      ) : src ? (
        <Img src={src} style={{
          width: '100%', height: '100%',
          objectFit: el.fit || 'cover', display: 'block', transform: motionT,
        }} />
      ) : (
        // placeholder شفاف للمعاينة فقط — الرندر الفعلي يتحقق من وجود الملف
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ color: '#ffffff55', fontSize: 20, fontFamily: DEFAULT_FONT }}>صورة غير محددة</span>
        </AbsoluteFill>
      )}
      {el.badge && (
        <div style={{
          position: 'absolute', top: 12, left: 12,
          opacity: badgeOpacity,
          background: 'rgba(0,0,0,0.72)', borderRadius: 10, padding: '8px 16px',
        }}>
          <span style={{ fontSize: 20, fontWeight: 700, color: '#2dd4bf', fontFamily: DEFAULT_FONT }}>
            {el.badge}
          </span>
        </div>
      )}
    </div>
  );
};

// ── Scene view ───────────────────────────────────────────────────────
// ── Sketch element (whiteboard رسم يدوي) ─────────────────────────────
const SketchElementView: React.FC<{ el: AdSketchElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const paths = React.useMemo(
    () => buildSketchPaths(el.shape, el.x, el.y, el.width, el.height, el.seed ?? 7),
    [el.shape, el.x, el.y, el.width, el.height, el.seed],
  );
  const drawDur = Math.max(4, Math.floor(el.drawDuration ?? 16));
  const color = el.color || '#0f172a';
  const strokeWidth = Math.max(2, el.strokeWidth ?? 6);

  // رسم تتابعي: كل مسار يبدأ بعد انتهاء سابقه
  let cursor = Math.max(0, el.delay || 0);
  const segments = paths.map((d) => {
    const start = cursor;
    cursor += drawDur;
    return { d, start };
  });

  return (
    <svg
      width={1080}
      height={1920}
      style={{
        position: 'absolute', left: 0, top: 0,
        opacity: el.opacity ?? 1,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      {segments.map(({ d, start }, i) => {
        const f = Math.max(0, frame - start);
        const t = interpolate(f, [0, drawDur], [1, 0], {
          extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
        });
        // stroke-dashoffset: 1 = مخفي بالكامل، 0 = مرسوم بالكامل
        return (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={t}
          />
        );
      })}
    </svg>
  );
};

/** خلفية لوح أبيض (whiteboard): ورق فاتح + شبكة خفيفة */
const WhiteboardBackdrop: React.FC = () => (
  <AbsoluteFill style={{ background: '#f6f3ea' }}>
    <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0, opacity: 0.5 }}>
      {Array.from({ length: Math.ceil(1080 / 90) + 1 }, (_, i) => (
        <line key={`v${i}`} x1={i * 90} y1={0} x2={i * 90} y2={1920} stroke="#0f172a11" strokeWidth={1.5} />
      ))}
      {Array.from({ length: Math.ceil(1920 / 90) + 1 }, (_, i) => (
        <line key={`h${i}`} x1={0} y1={i * 90} x2={1080} y2={i * 90} stroke="#0f172a11" strokeWidth={1.5} />
      ))}
    </svg>
    {/* حافة اللوح */}
    <AbsoluteFill style={{
      border: '14px solid #d8d2c2',
      borderRadius: 28,
      margin: 18,
      pointerEvents: 'none',
    }} />
  </AbsoluteFill>
);

const SceneView: React.FC<{ scene: AdScene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // انتقال دخول المشهد — preset نظيف داخل نطاق فريمات المشهد نفسه
  // (لا يغيّر حساب المدة إطلاقاً — الرندر النهائي مطابق للمعاينة)
  const transition = scene.transition || 'fade';
  // Wave 8 — transitionSec يحدد مدة الانتقال (الغياب = 8 فريمات كما كان حرفياً)
  const T_DUR = scene.transitionSec ? Math.max(1, Math.round(scene.transitionSec * fps)) : 8;
  let sceneOpacity = 1;
  let sceneTransform = 'none';
  if (transition === 'fade') {
    sceneOpacity = interpolate(frame, [0, T_DUR - 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  } else if (transition === 'slide' || transition === 'slide-right') {
    sceneOpacity = interpolate(frame, [0, T_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const x = interpolate(frame, [0, T_DUR], [110, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    sceneTransform = `translateX(${x}px)`;
  } else if (transition === 'slide-left') {
    sceneOpacity = interpolate(frame, [0, T_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const x = interpolate(frame, [0, T_DUR], [-110, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    sceneTransform = `translateX(${x}px)`;
  } else if (transition === 'zoom') {
    sceneOpacity = interpolate(frame, [0, T_DUR], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const s = interpolate(frame, [0, T_DUR], [1.14, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    sceneTransform = `scale(${s})`;
  }
  // Wave 8 — wipe: كشف من اليمين لليسار (اتجاه القراءة العربية) — نفس رياضيات SceneReel
  const wipeInset = transition === 'wipe'
    ? `inset(0 0 0 ${interpolate(frame, [0, T_DUR], [100, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}%)`
    : undefined;
  return (
    <AbsoluteFill style={{ opacity: sceneOpacity, transform: sceneTransform, clipPath: wipeInset }}>
      {scene.whiteboard ? (
        <WhiteboardBackdrop />
      ) : scene.bgStyle ? (
        // Wave 8 — خلفية حديثة: solid/gradient/blur-media من نفس صورة المشهد
        scene.bgStyle.type === 'blur-media' ? (
          <BlurMediaBackdrop src={scene.image || (scene.elements.find((el) => el.type === 'image') as AdImageElement | undefined)?.src} />
        ) : scene.bgStyle.type === 'gradient' ? (
          <AbsoluteFill style={{ background: `linear-gradient(135deg, ${scene.bgStyle.color || scene.background}, ${scene.bgStyle.color2 || scene.backgroundGradient || '#064e3b'})` }} />
        ) : (
          <AbsoluteFill style={{ background: scene.bgStyle.color || scene.background }} />
        )
      ) : (
        <AbsoluteFill style={{
          background: scene.backgroundGradient
            ? `linear-gradient(135deg, ${scene.background}, ${scene.backgroundGradient})`
            : scene.background,
        }} />
      )}
      {/* Wave 8 — طبقة المؤثر المختار من الـ 25 (فوق الخلفية وتحت العناصر) */}
      {scene.effect ? <EditorEffectLayer scene={scene} /> : null}
      {scene.elements.map((el, i) =>
        el.type === 'text'
          ? <TextElementView key={i} el={el as AdTextElement} />
          : el.type === 'sketch'
            ? <SketchElementView key={i} el={el as AdSketchElement} />
            : isDataWidgetElement(el)
              ? <DataWidgetRenderer key={i} el={el} />
              : <ImageElementView key={i} el={el as AdImageElement} sceneFrames={Math.max(1, Math.floor(scene.durationInFrames || 90))} />)}
    </AbsoluteFill>
  );
};

// ── طبقة الكابشن (ستايل TikTok/Reels) في موديول مستقل: TikTokSubtitleOverlay ──

// ── Main Composition ─────────────────────────────────────────────────
export const GenericAdReel: React.FC<GenericAdReelProps> = (props) => {
  const scenes = props.scenes && props.scenes.length ? props.scenes : [];
  const musicVol = Math.max(0, Math.min(0.25, Number(props.bgMusicVolume) || 0.15));
  const { fps } = useVideoConfig();
  // تلاشٍ دخول/خروج للموسيقى (CapCut-style) — على مستوى مستوى الصوت المركّب
  const musicFadeVolume = (f: number) => {
    const inF = Math.max(0, Math.round((props.bgMusicFadeInSec ?? 0) * fps));
    const outF = Math.max(0, Math.round((props.bgMusicFadeOutSec ?? 0) * fps));
    const total = Math.max(1, Math.floor(props.durationInFrames || 1));
    let v = 1;
    if (inF > 0 && f < inF) v = Math.min(v, f / inF);
    if (outF > 0 && f > total - outF) v = Math.min(v, Math.max(0, (total - f) / outF));
    return musicVol * v;
  };

  // خط زمني: كل مشهد بمدته الخاصة (المحرر يحددها) — بلا نسب مئوية ثابتة.
  let offset = 0;
  const timed = scenes.map((scene) => {
    const dur = Math.max(1, Math.floor(scene.durationInFrames || 90));
    const entry = { scene, from: offset, dur };
    offset += dur;
    return entry;
  });

  return (
    <AbsoluteFill style={{ background: '#060d18' }}>
      {/* التعليق الصوتي: يُحقن من خط الإنتاج عند رندر الفيديو */}
      {props.voiceoverUrl && <Audio src={resolveImg(props.voiceoverUrl)} />}
      {props.bgMusicUrl && <Audio src={resolveImg(props.bgMusicUrl)} volume={musicFadeVolume} />}

      {timed.map(({ scene, from, dur }) => (
        <Sequence key={scene.id} from={from} durationInFrames={dur} name={scene.id}>
          <SceneView scene={scene} />
        </Sequence>
      ))}

      <TikTokSubtitleOverlay subtitles={props.subtitles || []} accentColor="#2dd4bf" textColor="#f8fafc" />

      {/* حماية: لو لا توجد مشاهد، نص شفاف بدل فريم أسود فارغ (معاينة الاستوديو فقط) */}
      {scenes.length === 0 && (
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <span style={{ color: '#94a3b8', fontSize: 40, fontFamily: DEFAULT_FONT }}>
            أضف مشهداً من المحرر
          </span>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
