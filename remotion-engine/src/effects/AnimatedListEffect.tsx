/**
 * AnimatedListEffect.tsx — قائمة عناصر تدخل متتابعة من الجانب.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: عناصر عربية RTL + ألوان اختيارية تلقائية + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";
const AUTO_COLORS = ['#2dd4bf', '#f59e0b', '#4cc9f0', '#f72585', '#a855f7', '#34d399'];

export interface AnimatedListEffectProps {
  items?: { label: string; color?: string }[];
  /** تأخير الإدخال بين العناصر بالإطارات. */
  staggerFrames?: number;
  fontSize?: number;
  textColor?: string;
  bgColor?: string;
}

export const AnimatedListEffect: React.FC<AnimatedListEffectProps> = ({
  items = [
    { label: 'أعلى سيولة نشطة', color: '#2dd4bf' },
    { label: 'تراكم مبكر مؤكد', color: '#f59e0b' },
    { label: 'تحذير فخ توزيع', color: '#f72585' },
  ],
  staggerFrames = 8,
  fontSize = 56,
  textColor = '#ffffff',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      width: '100%', padding: '2rem', background: bgColor, fontFamily: FONT,
    }}>
      <div style={{ width: '100%', maxWidth: 800, direction: 'rtl' }}>
        {items.map((item, i) => {
          const delay = i * staggerFrames;
          const slideX = spring({
            frame: frame - delay, fps, from: 120, to: 0,
            config: { damping: 12, mass: 0.5 },
          });
          const opacity = spring({
            frame: frame - delay, fps, from: 0, to: 1,
            config: { damping: 12, mass: 0.5 },
          });
          const scale = spring({
            frame: frame - delay, fps, from: 0.3, to: 1,
            config: { damping: 12, mass: 0.5 },
          });
          return (
            <div key={`item-${i}`} style={{
              display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem',
              transform: `translateX(${slideX}px) scale(${scale})`, opacity,
            }}>
              <div style={{
                width: 72, height: 72, borderRadius: '50%',
                backgroundColor: item.color ?? AUTO_COLORS[i % AUTO_COLORS.length],
                flexShrink: 0, boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
              }} />
              <span style={{ color: textColor, fontSize, fontWeight: 500 }}>{item.label}</span>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
