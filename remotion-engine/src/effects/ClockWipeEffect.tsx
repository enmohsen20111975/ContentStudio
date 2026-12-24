/**
 * ClockWipeEffect.tsx — انتقال مسح ساعة (كشف دائري بزاوية 360 درجة).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: يستقبل محتوى الخروج/الدخول الحقيقي، مدة قابلة للضبط.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface ClockWipeEffectProps {
  durationSec?: number;
  exitContent?: React.ReactNode;
  enterContent?: React.ReactNode;
  exitTitle?: string;
  enterTitle?: string;
  accentColor?: string;
  bgColor?: string;
}

export const ClockWipeEffect: React.FC<ClockWipeEffectProps> = ({
  durationSec = 2.5,
  exitContent,
  enterContent,
  exitTitle = 'المشهد السابق',
  enterTitle = 'المشهد التالي',
  accentColor = '#2dd4bf',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const totalFrames = fps * durationSec;
  const angle = interpolate(frame, [0, totalFrames], [0, 360], {
    extrapolateRight: 'clamp',
  });

  // بناء مضلع المسح الساعي حتمياً (نفس رياضيات القالب الأصلي).
  const polygon = `polygon(50% 50%, 50% 0%, ${
    angle <= 90 ? `${50 + 50 * Math.tan((angle * Math.PI) / 180)}% 0%` : '100% 0%'
  }${angle > 90 ? `, 100% ${angle <= 180 ? `${50 * Math.tan(((angle - 90) * Math.PI) / 180)}%` : '100%'}` : ''}${
    angle > 180 ? `, ${100 - 50 * Math.tan(((angle - 180) * Math.PI) / 180)}% 100%` : ''
  }${angle > 270 ? `, 0% ${100 - 50 * Math.tan(((angle - 270) * Math.PI) / 180)}%` : ''}${
    angle >= 360 ? ', 0% 0%, 50% 0%' : ''
  })`;

  return (
    <AbsoluteFill style={{ backgroundColor: bgColor, overflow: 'hidden' }}>
      {/* المشهد الداخل (أسفل) */}
      <AbsoluteFill>
        {enterContent ?? (
          <AbsoluteFill style={{
            display: 'flex', flexDirection: 'column',
            justifyContent: 'center', alignItems: 'center', fontFamily: FONT,
          }}>
            <div style={{
              width: 80, height: 80, borderRadius: 12,
              background: 'linear-gradient(135deg, #f59e0b, #b45309)', marginBottom: '1rem',
            }} />
            <h2 style={{ color: 'white', fontSize: '2.5rem', fontWeight: 'bold', margin: 0 }}>
              {enterTitle}
            </h2>
          </AbsoluteFill>
        )}
      </AbsoluteFill>
      {/* المشهد الخارج (أعلى — يُمسح بحركة الساعة) */}
      <AbsoluteFill style={{
        clipPath: polygon, opacity: angle >= 360 ? 0 : 1,
      }}>
        {exitContent ?? (
          <AbsoluteFill style={{
            display: 'flex', flexDirection: 'column',
            justifyContent: 'center', alignItems: 'center', fontFamily: FONT,
          }}>
            <div style={{
              width: 80, height: 80, borderRadius: '50%',
              background: `linear-gradient(135deg, ${accentColor}, #0d9488)`, marginBottom: '1rem',
            }} />
            <h2 style={{ color: 'white', fontSize: '2.5rem', fontWeight: 'bold', margin: 0 }}>
              {exitTitle}
            </h2>
          </AbsoluteFill>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
