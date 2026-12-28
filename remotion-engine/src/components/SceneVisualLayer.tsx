/**
 * SceneVisualLayer.tsx — طبقات التخطيط الحر للمشهد (Wave 8 — CapCut-grade).
 * ============================================================
 * تطبيق حتمي 100% (interpolate فقط — بلا عشوائية) ومتطابق بين المعاينة
 * (@remotion/player) والريندر (MP4) لأن نفس المكونات تعمل في المسارين
 * عبر SceneReel وGenericAdReel:
 *  - SceneBackgroundLayer: bgStyle (لون صلب | تدرّج | مموّه blur(28px) من
 *    نفس صورة المشهد — لمنع الفراغ الميت مع الصور الأفقية).
 *  - SceneMediaLayer: الصورة/الفيديو (OffthreadVideo/Img) بالموضع والحجم
 *    النسبي (0..100%) وfit مع حركة حتمية (ken-burns / pan).
 *  - SceneTextLayer: النص بالموضع الدقيق وحجم الخط واللون وخلفية/حدود
 *    (-webkit-text-stroke عند stroke: true).
 *  - SceneTransitionIn: انتقال دخول حتمي داخل أول transitionSec من المشهد.
 *  - mediaTransform: مصدر وحيد لرياضيات حركة الوسائط (Rule 28).
 */
import React from 'react';
import {
  AbsoluteFill, Img, OffthreadVideo, interpolate, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import type {
  SceneBgStyle, SceneMediaLayout, SceneMediaMotion, SceneTextLayout, UnifiedScene,
} from '../schemas/scene.schema';

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** يحل مسار الوسيط: اسم ملف بسيط → staticFile، أو URL كامل كما هو. */
export function resolveMediaSrc(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

/**
 * رياضيات حركة الوسائط الحتمية — المصدر الوحيد (تستخدمه طبقة المشهد الموحد
 * وطبقة عناصر المحرر معاً). progress 0..1 خلال مدة المشهد.
 */
export function mediaTransform(motion: SceneMediaMotion | undefined, zoom: number | undefined, progress: number): string {
  const p = Math.min(1, Math.max(0, progress));
  const z = zoom ?? 1;
  if (motion === 'ken-burns-in') {
    return `scale(${interpolate(p, [0, 1], [1, 1.08 * z], CLAMP)})`;
  }
  if (motion === 'ken-burns-out') {
    return `scale(${interpolate(p, [0, 1], [1.08 * z, 1], CLAMP)})`;
  }
  if (motion === 'pan-left') {
    return `scale(${1.06 * z}) translateX(${interpolate(p, [0, 1], [2, -2], CLAMP)}%)`;
  }
  if (motion === 'pan-right') {
    return `scale(${1.06 * z}) translateX(${interpolate(p, [0, 1], [-2, 2], CLAMP)}%)`;
  }
  return z > 1 ? `scale(${z})` : 'none';
}

/** خلفية مموّهة من نفس صورة المشهد — blur(28px) + تعتيم هادئ (بلا فراغ ميت). */
export const BlurMediaBackdrop: React.FC<{ src?: string; overlayOpacity?: number }> = ({ src, overlayOpacity = 0.45 }) => {
  const resolved = resolveMediaSrc(src);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#0a0f0d' }}>
      {resolved ? (
        <Img
          src={resolved}
          style={{
            width: '100%', height: '100%', objectFit: 'cover',
            filter: 'blur(28px)', transform: 'scale(1.18)',
          }}
        />
      ) : null}
      <AbsoluteFill style={{ background: `rgba(10, 15, 13, ${overlayOpacity})` }} />
    </AbsoluteFill>
  );
};

/** طبقة الخلفية من bgStyle — غياب bgStyle يعني خلفية الحاوية القديمة كما هي. */
export const SceneBackgroundLayer: React.FC<{
  bgStyle: SceneBgStyle; mediaSrc?: string; fallbackBg: string;
}> = ({ bgStyle, mediaSrc, fallbackBg }) => {
  const type = bgStyle.type ?? 'solid';
  if (type === 'blur-media') return <BlurMediaBackdrop src={mediaSrc} />;
  if (type === 'gradient') {
    return <AbsoluteFill style={{ background: `linear-gradient(135deg, ${bgStyle.color ?? fallbackBg}, ${bgStyle.color2 ?? '#064e3b'})` }} />;
  }
  return <AbsoluteFill style={{ background: bgStyle.color ?? fallbackBg }} />;
};

/** طبقة الوسائط اليدوية — صورة أو فيديو بموضع/حجم نسبي + حركة حتمية. */
export const SceneMediaLayer: React.FC<{
  scene: Pick<UnifiedScene, 'image' | 'mediaKind'>;
  layout: SceneMediaLayout;
  /** مدة المشهد بالفريمات — لحساب progress الحركة الحتمية. */
  sceneFrames: number;
}> = ({ scene, layout, sceneFrames }) => {
  const frame = useCurrentFrame();
  const src = resolveMediaSrc(scene.image);
  if (!src) return null;
  const progress = sceneFrames > 0 ? frame / sceneFrames : 0;
  const transform = mediaTransform(layout.motion, layout.zoom, progress);
  const isVideo = scene.mediaKind === 'video';
  return (
    <div style={{
      position: 'absolute',
      left: `${layout.xPct ?? 0}%`,
      top: `${layout.yPct ?? 0}%`,
      width: `${layout.widthPct ?? 100}%`,
      height: `${layout.heightPct ?? 100}%`,
      overflow: 'hidden',
    }}>
      {isVideo ? (
        // فيديو مرفوع من المحرر — مكتوم (التعليق الصوتي هو المصدر الصوتي)
        <OffthreadVideo
          src={src}
          muted
          style={{ width: '100%', height: '100%', objectFit: layout.fit ?? 'cover', transform }}
        />
      ) : (
        <Img
          src={src}
          style={{ width: '100%', height: '100%', objectFit: layout.fit ?? 'cover', transform }}
        />
      )}
    </div>
  );
};

/** طبقة النص الحر — موضع دقيق بالنسخ + حجم ولون وخلفية/حدود سوداء واضحة. */
export const SceneTextLayer: React.FC<{
  text: string;
  subtext?: string;
  layout: SceneTextLayout;
  fontStack: string;
  fallbackColor: string;
}> = ({ text, subtext, layout, fontStack, fallbackColor }) => {
  const frame = useCurrentFrame();
  // دخول حتمي هادئ (fade + rise) داخل أول 10 فريمات — متطابق معاينة/ريندر
  const opacity = interpolate(frame, [0, 10], [0, 1], CLAMP);
  const rise = interpolate(frame, [0, 12], [24, 0], CLAMP);
  const strokeStyle = layout.stroke
    ? { WebkitTextStroke: '2.5px #0a0f0d', paintOrder: 'stroke' as const }
    : {};
  return (
    <div style={{
      position: 'absolute',
      left: `${layout.xPct ?? 6}%`,
      top: `${layout.yPct ?? 70}%`,
      width: `${layout.widthPct ?? 88}%`,
      textAlign: layout.align ?? 'center',
      direction: 'rtl',
      fontFamily: fontStack,
      opacity,
      transform: `translateY(${rise}px)`,
    }}>
      <div style={{
        fontSize: layout.fontSize ?? 64,
        fontWeight: 900,
        lineHeight: 1.35,
        color: layout.color ?? fallbackColor,
        background: layout.bgColor ?? undefined,
        padding: layout.bgColor ? '14px 30px' : undefined,
        borderRadius: layout.bgColor ? 18 : undefined,
        textShadow: layout.bgColor ? undefined : '0 2px 14px rgba(0,0,0,0.55)',
        ...strokeStyle,
      }}>
        {text}
      </div>
      {subtext ? (
        <div style={{
          fontSize: Math.round((layout.fontSize ?? 64) * 0.5),
          fontWeight: 600,
          marginTop: 12,
          color: layout.color ?? fallbackColor,
          opacity: 0.85,
          ...strokeStyle,
        }}>
          {subtext}
        </div>
      ) : null}
    </div>
  );
};

/**
 * انتقال دخول المشهد لكل مشهد (transitionIn + transitionSec) — حتمي 100%
 * داخل أول فريمات المشهد حصراً — مجموع المشاهد وزمن الصوت يبقيان متطابقين.
 */
export const SceneTransitionIn: React.FC<{
  kind: 'none' | 'fade' | 'slide-left' | 'slide-right' | 'zoom' | 'wipe';
  sec?: number;
  children: React.ReactNode;
}> = ({ kind, sec, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!kind || kind === 'none') return <React.Fragment>{children}</React.Fragment>;
  const durFrames = Math.max(1, Math.round((sec ?? 0.45) * fps));
  const t = interpolate(frame, [0, durFrames], [0, 1], CLAMP);
  if (kind === 'fade') {
    return <AbsoluteFill style={{ opacity: t }}>{children}</AbsoluteFill>;
  }
  if (kind === 'slide-left') {
    return (
      <AbsoluteFill style={{ opacity: interpolate(t, [0, 0.4], [0.3, 1], CLAMP), transform: `translateX(${interpolate(t, [0, 1], [90, 0], CLAMP)}px)` }}>
        {children}
      </AbsoluteFill>
    );
  }
  if (kind === 'slide-right') {
    return (
      <AbsoluteFill style={{ opacity: interpolate(t, [0, 0.4], [0.3, 1], CLAMP), transform: `translateX(${interpolate(t, [0, 1], [-90, 0], CLAMP)}px)` }}>
        {children}
      </AbsoluteFill>
    );
  }
  if (kind === 'zoom') {
    const s = interpolate(t, [0, 1], [1.12, 1], CLAMP);
    return <AbsoluteFill style={{ opacity: t, transform: `scale(${s})` }}>{children}</AbsoluteFill>;
  }
  // wipe — كشف من اليمين لليسار (اتجاه القراءة العربية — نفس رياضيات Wave 3)
  return (
    <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${interpolate(t, [0, 1], [100, 0], CLAMP)}%)` }}>
      {children}
    </AbsoluteFill>
  );
};
