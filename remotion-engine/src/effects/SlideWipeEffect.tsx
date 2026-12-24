/**
 * SlideWipeEffect.tsx — انتقال انزلاق أفقي (اللوحة القديمة تنزلق خارجاً).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: يستقبل محتوى الخروج/الدخول الحقيقي، مدة قابلة للضبط، اتجاه
 * انزلاق قابل للاختيار (مع RTL يُفضَّل الخروج لليسار).
 */
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface SlideWipeEffectProps {
  durationSec?: number;
  /** اتجاه انزلاق اللوحة الخارج. */
  direction?: 'left' | 'right';
  exitContent?: React.ReactNode;
  enterContent?: React.ReactNode;
  exitTitle?: string;
  enterTitle?: string;
  accentColor?: string;
  bgColor?: string;
}

export const SlideWipeEffect: React.FC<SlideWipeEffectProps> = ({
  durationSec = 2,
  direction = 'left',
  exitContent,
  enterContent,
  exitTitle = 'المشهد السابق',
  enterTitle = 'المشهد التالي',
  accentColor = '#2dd4bf',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const holdFrames = Math.round(fps * durationSec * 0.25);
  const slideProgress = spring({
    frame: frame - holdFrames, fps,
    config: { damping: 200, stiffness: 100, mass: 0.5 },
  });
  const translateX = slideProgress * 100;
  const sign = direction === 'left' ? '-' : '';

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
      {/* اللوحة الخارج (تنزلق) */}
      <AbsoluteFill style={{
        transform: `translateX(${sign}${translateX}%)`, backgroundColor: bgColor,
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
