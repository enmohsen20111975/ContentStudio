/**
 * LowerThirdEffect.tsx — شريط التعريف السفلي (اسم + دور).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: RTL (الشريط يظهر من اليمين) + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface LowerThirdEffectProps {
  name?: string;
  role?: string;
  accentColor?: string;
  textColor?: string;
}

export const LowerThirdEffect: React.FC<LowerThirdEffectProps> = ({
  name = 'رادار السيولة',
  role = 'تحليل لحظي للأسواق',
  accentColor = '#3b82f6',
  textColor = '#ffffff',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // RTL: الشريط يدخل من اليمين (+300 بدل -300).
  const accentSlide = spring({
    frame, fps, from: 300, to: 0, durationInFrames: 25,
    config: { damping: 15, mass: 0.6 },
  });
  const barSlide = spring({
    frame: Math.max(0, frame - 5), fps, from: 400, to: 0,
    durationInFrames: 30, config: { damping: 14, mass: 0.7 },
  });
  const textOpacity = spring({
    frame: Math.max(0, frame - 15), fps, from: 0, to: 1, durationInFrames: 20,
  });

  return (
    <AbsoluteFill style={{ background: 'transparent' }}>
      <div style={{ position: 'absolute', bottom: '20%', right: 40 }}>
        <div style={{
          width: 200, height: 3,
          background: `linear-gradient(90deg, ${accentColor}, #14b8a6)`,
          transform: `translateX(${accentSlide}px)`, borderRadius: 2, marginBottom: 4,
        }} />
        <div style={{ display: 'flex', flexDirection: 'row-reverse', transform: `translateX(${barSlide}px)` }}>
          <div style={{ width: 4, background: accentColor, borderRadius: '2px 2px 0 0' }} />
          <div style={{
            background: 'rgba(0, 0, 0, 0.7)', padding: '16px 32px',
            borderRadius: '4px 0 0 4px',
          }}>
            <div style={{
              color: textColor, fontSize: '1.6rem', fontWeight: 'bold',
              opacity: textOpacity, letterSpacing: '0.02em', fontFamily: FONT,
            }}>
              {name}
            </div>
            <div style={{
              color: 'rgba(255, 255, 255, 0.7)', fontSize: '1rem', fontWeight: 300,
              opacity: textOpacity, marginTop: 4, letterSpacing: '0.05em', fontFamily: FONT,
            }}>
              {role}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
