/**
 * ProgressBarsEffect.tsx — أشرطة تقدّم أفقية متتابعة.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية (عناصر بألوان اختيارية) + خط عربي + تطبيع.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";
const AUTO_COLORS = ['#2dd4bf', '#f59e0b', '#f72585', '#4cc9f0', '#a855f7', '#34d399'];

export interface ProgressBarsEffectProps {
  items?: { label: string; value: number; color?: string }[];
  title?: string;
  /** أعلى قيمة للتطبيع — افتراضياً أعلى قيمة في العناصر. */
  maxValue?: number;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

export const ProgressBarsEffect: React.FC<ProgressBarsEffectProps> = ({
  items = [
    { label: 'سيولة نشطة', value: 90, color: '#2dd4bf' },
    { label: 'تراكم مبكر', value: 85, color: '#f59e0b' },
    { label: 'زخم صاعد', value: 75, color: '#f72585' },
    { label: 'تحذير توزيع', value: 60, color: '#4cc9f0' },
    { label: 'فخ هبوط', value: 45, color: '#a855f7' },
  ],
  title = 'نظرة عامة',
  maxValue,
  textColor = '#ffffff',
  bgColor = '#111827',
  surfaceColor = 'rgba(0, 0, 0, 0.2)',
}) => {
  const frame = useCurrentFrame();
  const top = Math.max(maxValue ?? Math.max(...items.map((it) => it.value)), 1);
  const colored = items.map((it, i) => ({
    ...it,
    color: it.color ?? AUTO_COLORS[i % AUTO_COLORS.length],
  }));

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, background: bgColor }}>
      <div style={{
        position: 'relative', width: 700, backgroundColor: surfaceColor,
        borderRadius: 16, boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)', padding: '40px 50px',
      }}>
        <div style={{
          fontSize: 28, fontWeight: 'bold', color: textColor,
          textShadow: '0 2px 4px rgba(0,0,0,0.3)', letterSpacing: '-0.5px',
          marginBottom: 35, textAlign: 'center',
        }}>
          {title}
        </div>
        {colored.map((item, i) => {
          const barProgress = interpolate(frame, [5 + i * 8, 25 + i * 8], [0, (item.value / top) * 100],
            { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' });
          const labelOpacity = interpolate(frame, [i * 8, 5 + i * 8], [0, 1],
            { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' });
          return (
            <div key={`item-${i}`} style={{
              marginBottom: i < colored.length - 1 ? 22 : 0, opacity: labelOpacity,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ color: textColor, fontSize: 16, fontWeight: 600 }}>{item.label}</span>
                <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 16, fontWeight: 500 }} dir="ltr">
                  {Math.round((item.value / top) * 100)}٪
                </span>
              </div>
              <div style={{
                width: '100%', height: 14, backgroundColor: 'rgba(255,255,255,0.1)',
                borderRadius: 7, overflow: 'hidden',
              }}>
                <div style={{
                  width: `${barProgress}%`, height: '100%', backgroundColor: item.color,
                  borderRadius: 7, boxShadow: `0 0 10px ${item.color}40`,
                }} />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
