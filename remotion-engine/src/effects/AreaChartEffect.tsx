/**
 * AreaChartEffect.tsx — رسم المساحة الممتلئة تحت الخط (يُكشف من اليسار).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية + خط عربي + تطبيع القيم لأي نطاق رقمي حقيقي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface AreaChartEffectProps {
  data?: { label: string; value: number }[];
  title?: string;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

export const AreaChartEffect: React.FC<AreaChartEffectProps> = ({
  data = [
    { label: 'أ', value: 20 }, { label: 'ب', value: 45 }, { label: 'ج', value: 35 },
    { label: 'د', value: 60 }, { label: 'هـ', value: 55 }, { label: 'و', value: 75 },
    { label: 'ز', value: 70 }, { label: 'ح', value: 85 },
  ],
  title = 'أداء التدفق',
  accentColor = '#4361ee',
  textColor = '#ffffff',
  bgColor = '#111827',
  surfaceColor = 'rgba(0, 0, 0, 0.2)',
}) => {
  const frame = useCurrentFrame();

  const chartWidth = 900;
  const chartHeight = 500;
  const padding = 70;
  const maxValue = Math.max(...data.map((d) => d.value), 1);

  const xScale = (x: number) =>
    (x / Math.max(data.length - 1, 1)) * (chartWidth - padding * 2) + padding;
  const yScale = (v: number) =>
    chartHeight - padding - (v / maxValue) * (chartHeight - padding * 2);

  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i)} ${yScale(d.value)}`)
    .join(' ');
  const areaPath =
    linePath +
    ` L ${xScale(data.length - 1)} ${chartHeight - padding}` +
    ` L ${xScale(0)} ${chartHeight - padding} Z`;

  // كشف من اليسار لليمين (حتمي).
  const clipWidth = interpolate(frame, [0, 60], [0, chartWidth - padding * 2], {
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, background: bgColor }}>
      <div style={{
        position: 'relative', width: chartWidth, height: chartHeight,
        backgroundColor: surfaceColor, borderRadius: 16,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)', overflow: 'hidden', padding: 20,
      }}>
        <svg width={chartWidth} height={chartHeight}>
          <defs>
            <linearGradient id="areaRevealGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.6" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
            </linearGradient>
            <clipPath id="areaRevealClip">
              <rect x={padding} y={0} width={clipWidth} height={chartHeight} />
            </clipPath>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
            <line key={`grid-${frac}`} x1={padding} y1={yScale(frac * maxValue)}
              x2={chartWidth - padding} y2={yScale(frac * maxValue)}
              stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
          ))}
          <line x1={padding} y1={chartHeight - padding}
            x2={chartWidth - padding} y2={chartHeight - padding}
            stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
          <line x1={padding} y1={padding} x2={padding} y2={chartHeight - padding}
            stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
          {data.map((point, i) => (
            <text key={`x-${i}`} x={xScale(i)} y={chartHeight - padding + 25}
              textAnchor="middle" fill="rgba(255,255,255,0.8)" fontSize="14" fontWeight="500">
              {point.label}
            </text>
          ))}
          <path d={areaPath} fill="url(#areaRevealGradient)" clipPath="url(#areaRevealClip)" />
          <path d={linePath} fill="none" stroke={accentColor} strokeWidth="3"
            strokeLinecap="round" strokeLinejoin="round" clipPath="url(#areaRevealClip)" />
          {data.map((point, i) => {
            const progress = interpolate(frame, [5 + i * 6, 10 + i * 6], [0, 1],
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <circle key={`p-${i}`} cx={xScale(i)} cy={yScale(point.value)}
                r={4 * progress} fill="white" stroke={accentColor} strokeWidth="2" opacity={progress} />
            );
          })}
        </svg>
        <div style={{
          position: 'absolute', top: 25, left: '50%', transform: 'translateX(-50%)',
          fontSize: 28, fontWeight: 'bold', color: textColor,
          textShadow: '0 2px 4px rgba(0,0,0,0.3)', letterSpacing: '-0.5px',
        }}>
          {title}
        </div>
      </div>
    </AbsoluteFill>
  );
};
