/**
 * ParallaxPanEffect.tsx — تحريك انزياحي عبر الصورة (بارالاكس).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف الجوهري: CSS animation → تحريك مبني على الإطار (منهج Remotion)،
 * واستبدال next/image بـ Img القياسي (الاستوديو معزول عن Next.js).
 */
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

export type PanDirection = 'left-right' | 'right-left' | 'top-bottom' | 'bottom-top';

export interface ParallaxPanEffectProps {
  imageUrl?: string;
  direction?: PanDirection;
  /** معامل التكبير الأساسي (يجب > 1 ليتسع الانزياح). */
  scale?: number;
  /** نسبة الانزياح من بعد الصورة (0.2 = 20٪). */
  panPercent?: number;
}

export const ParallaxPanEffect: React.FC<ParallaxPanEffectProps> = ({
  imageUrl = 'logo-square.png',
  direction = 'left-right',
  scale = 1.2,
  panPercent = 0.2,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  // تقدم متبادل (يصل ثم يعود) — بديل حتمي لـ ease-in-out infinite alternate.
  const t = durationInFrames > 1 ? frame / (durationInFrames - 1) : 0;
  const wave = Math.sin(t * Math.PI) * 0.5 + (t >= 1 ? 1 : 0.5 * (1 - Math.cos(t * Math.PI)));
  const progress = Math.min(wave, 1);

  const offset = panPercent * 100 * progress;
  const transforms: Record<PanDirection, string> = {
    'left-right': `scale(${scale}) translateX(-${offset}%)`,
    'right-left': `scale(${scale}) translateX(${offset - panPercent * 100}%)`,
    'top-bottom': `scale(${scale}) translateY(-${offset}%)`,
    'bottom-top': `scale(${scale}) translateY(${offset - panPercent * 100}%)`,
  };

  const src = resolveImg(imageUrl);
  return (
    <AbsoluteFill style={{ backgroundColor: 'black', overflow: 'hidden' }}>
      {src && (
        <Img src={src} alt="مشهد بارالاكس" style={{
          width: '100%', height: '100%', objectFit: 'cover',
          transform: transforms[direction],
        }} />
      )}
    </AbsoluteFill>
  );
};
