/**
 * ZoomPulseEffect.tsx — نبض تقريب دوري على الصورة.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف الجوهري: CSS animation → تحريك مبني على الإطار (منهج Remotion)،
 * واستبدال next/image بـ Img القياسي (الاستوديو معزول عن Next.js).
 */
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

export interface ZoomPulseEffectProps {
  imageUrl?: string;
  /** عدد الثواني لكل نبضة تقريب كاملة. */
  pulseSeconds?: number;
  minScale?: number;
  maxScale?: number;
}

export const ZoomPulseEffect: React.FC<ZoomPulseEffectProps> = ({
  imageUrl = 'logo-square.png',
  pulseSeconds = 4,
  minScale = 1,
  maxScale = 1.1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // نبضة جيبية حتمية: scale يتأرجح بين min وmax بلا قفزات.
  const pulsePeriodFrames = Math.max(pulseSeconds * fps, 2);
  const angle = (frame / pulsePeriodFrames) * Math.PI * 2;
  const s = minScale + (maxScale - minScale) * (Math.sin(angle) * 0.5 + 0.5);

  const src = resolveImg(imageUrl);
  return (
    <AbsoluteFill style={{ backgroundColor: 'black', overflow: 'hidden' }}>
      {src && (
        <Img src={src} alt="مشهد نبض تقريب" style={{
          width: '100%', height: '100%', objectFit: 'cover',
          transform: `scale(${s})`,
        }} />
      )}
    </AbsoluteFill>
  );
};
