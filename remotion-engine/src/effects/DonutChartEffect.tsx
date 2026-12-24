/**
 * DonutChartEffect.tsx — الرسم الحلقي بشرائح متتابعة وقيمة مركزية.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية (شرائح بألوان اختيارية تلقائية) + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";
const AUTO_COLORS = ['#2dd4bf', '#f59e0b', '#f72585', '#4cc9f0', '#a855f7', '#34d399'];

export interface DonutChartEffectProps {
  segments?: { label: string; value: number; color?: string }[];
  title?: string;
  centerLabel?: string;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

export const DonutChartEffect: React.FC<DonutChartEffectProps> = ({
  segments = [
    { label: 'سيولة نشطة', value: 40, color: '#2dd4bf' },
    { label: 'تحذير', value: 25, color: '#f59e0b' },
    { label: 'فخ توزيع', value: 20, color: '#f72585' },
    { label: 'خامل', value: 15, color: '#4cc9f0' },
  ],
  title = 'توزيع الرادار',
  centerLabel,
  textColor = '#ffffff',
  bgColor = '#111827',
  surfaceColor = 'rgba(0, 0, 0, 0.2)',
}) => {
  const frame = useCurrentFrame();

  const colored = segments.map((s, i) => ({
    ...s,
    color: s.color ?? AUTO_COLORS[i % AUTO_COLORS.length],
  }));
  const total = colored.reduce((sum, s) => sum + Math.max(s.value, 0), 0) || 1;
  const dominantShare = Math.round(
    (Math.max(...colored.map((s) => s.value)) / total) * 100,
  );
  const cx = 300;
  const cy = 230;
  const radius = 120;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const centerValue = Math.round(
    interpolate(frame, [10, 50], [0, dominantShare], {
      extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
    }),
  );

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, background: bgColor }}>
      <div style={{
        position: 'relative', width: 600, height: 520,
        backgroundColor: surfaceColor, borderRadius: 16,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)', overflow: 'hidden', padding: 20,
      }}>
        <div style={{
          position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)',
          fontSize: 28, fontWeight: 'bold', color: textColor,
          textShadow: '0 2px 4px rgba(0,0,0,0.3)', letterSpacing: '-0.5px',
        }}>
          {title}
        </div>

        <svg width={600} height={460} style={{ marginTop: 10 }}>
          <circle cx={cx} cy={cy} r={radius} fill="none"
            stroke="rgba(255,255,255,0.05)" strokeWidth={strokeWidth} />
          {colored.map((segment, i) => {
            const segmentLength = (Math.max(segment.value, 0) / total) * circumference;
            const currentOffset = cumulativeOffset;
            cumulativeOffset += segmentLength;
            const segmentProgress = interpolate(
              frame, [i * 12, 20 + i * 12], [0, 1],
              { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' },
            );
            const animatedLength = segmentLength * segmentProgress;
            return (
              <circle key={`seg-${i}`} cx={cx} cy={cy} r={radius} fill="none"
                stroke={segment.color} strokeWidth={strokeWidth} strokeLinecap="round"
                strokeDasharray={`${animatedLength} ${circumference - animatedLength}`}
                strokeDashoffset={-currentOffset}
                transform={`rotate(-90 ${cx} ${cy})`} />
            );
          })}
          <text x={cx} y={cy - 5} textAnchor="middle" dominantBaseline="middle"
            fill="white" fontSize="48" fontWeight="bold">
            {centerValue}٪
          </text>
          <text x={cx} y={cy + 30} textAnchor="middle" dominantBaseline="middle"
            fill="rgba(255,255,255,0.6)" fontSize="16">
            {centerLabel ?? title}
          </text>
        </svg>

        {/* مفتاح الألوان */}
        <div style={{
          position: 'absolute', bottom: 25, left: '50%', transform: 'translateX(-50%)',
          display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 560,
        }}>
          {colored.map((segment, i) => {
            const legendOpacity = interpolate(
              frame, [5 + i * 12, 15 + i * 12], [0, 1],
              { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' },
            );
            return (
              <div key={`legend-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: legendOpacity }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: segment.color }} />
                <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14 }}>{segment.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
