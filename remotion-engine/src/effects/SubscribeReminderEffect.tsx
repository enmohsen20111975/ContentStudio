/**
 * SubscribeReminderEffect.tsx — تذكير المتابعة (شارة منزلقة أسفل الزاوية).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: RTL (الزاوية اليسرى السفلية) + اسم قناة عربي + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface SubscribeReminderEffectProps {
  /** نص التذكير (مثال: تابعنا). */
  label?: string;
  /** معرف القناة المعروض. */
  handle?: string;
  accentColor?: string;
  /** المحتوى الخلفي (children) — عند غيابه نص معاينة. */
  children?: React.ReactNode;
  fallbackText?: string;
}

export const SubscribeReminderEffect: React.FC<SubscribeReminderEffectProps> = ({
  label = 'تابعنا',
  handle = '@دليل_الاستثمار',
  accentColor = '#2dd4bf',
  children,
  fallbackText = 'محتوى الفيديو هنا',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slideIn = spring({
    frame: Math.max(frame - 10, 0), fps,
    config: { damping: 14, stiffness: 100 },
  });
  const translateY = interpolate(slideIn, [0, 1], [100, 0]);
  const bellPulse = interpolate(Math.sin(frame * 0.15), [-1, 1], [1, 1.15]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#111827', position: 'relative', overflow: 'hidden' }}>
      <AbsoluteFill style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        {children ?? (
          <span style={{ color: '#374151', fontSize: '1.5rem', fontFamily: FONT }}>
            {fallbackText}
          </span>
        )}
      </AbsoluteFill>
      {/* RTL: الزاوية اليسرى السفلية */}
      <div style={{
        position: 'absolute', bottom: 24, left: 24,
        display: 'flex', alignItems: 'center', gap: '0.75rem',
        backgroundColor: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)',
        padding: '0.6rem 1.2rem', borderRadius: 999,
        transform: `translateY(${translateY}px)`,
        border: '1px solid rgba(255, 255, 255, 0.1)',
      }}>
        <div style={{
          width: 28, height: 28, borderRadius: '50%', backgroundColor: accentColor,
          display: 'flex', justifyContent: 'center', alignItems: 'center',
          transform: `scale(${bellPulse})`,
        }}>
          <span style={{ color: 'white', fontSize: '0.8rem' }}>🔔</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ color: 'white', fontSize: '0.85rem', fontWeight: 600, fontFamily: FONT }}>
            {label}
          </span>
          <span style={{ color: '#9ca3af', fontSize: '0.65rem', fontFamily: FONT }}>
            {handle}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
