/**
 * KenBurnsEffect.tsx — تقريب سينمائي بطيء على الصورة (Ken Burns).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف الجوهري: التحريك الأصلي CSS keyframes لا يلتقطه الرندر عند
 * seek — حُوِّل إلى تحريك مبني على الإطار (useCurrentFrame + interpolate)
 * وفق منهج Remotion الإلزامي (لا CSS animations).
 */
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

/** يحل مسار الصورة: اسم ملف بسيط → staticFile، أو URL كامل كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

export interface KenBurnsEffectProps {
  imageUrl?: string;
  /** معامل التقريب النهائي (1 = بلا تقريب). */
  scale?: number;
  /** الإزاحة الأفقية النهائية بالبكسل (اتجاه RTL يُطبَّق تلقائياً بالنسبة). */
  translateX?: number;
  /** الإزاحة الرأسية النهائية بالبكسل. */
  translateY?: number;
  /** جزء مدة المشهد الذي يستغرقه الوصول للتقريب الكامل (0..1). */
  easeFraction?: number;
}

export const KenBurnsEffect: React.FC<KenBurnsEffectProps> = ({
  imageUrl = 'logo-square.png',
  scale = 1.5,
  translateX = -50,
  translateY = -30,
  easeFraction = 0.85,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const endFrame = Math.max(Math.round(durationInFrames * easeFraction), 1);
  const progress = interpolate(frame, [0, endFrame], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const currentScale = 1 + (scale - 1) * progress;
  const currentX = translateX * progress;
  const currentY = translateY * progress;

  const src = resolveImg(imageUrl);
  return (
    <AbsoluteFill style={{ backgroundColor: 'black', overflow: 'hidden' }}>
      {src && (
        <Img src={src} style={{
          width: '100%', height: '100%', objectFit: 'cover',
          transform: `scale(${currentScale}) translate(${currentX}px, ${currentY}px)`,
        }} />
      )}
    </AbsoluteFill>
  );
};
