/**
 * LineChartEffect.tsx — رسم خط البيانات المتحرك (يُرسم من اليسار لليمين).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية ببيانات افتراضية للمعاينة + خط عربي +
 * حتمية كاملة (لا Math.random) + تطبيع القيم لأي نطاق رقمي حقيقي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface LineChartEffectProps {
  /** نقاط البيانات الحقيقية (تُطبَّع مقابل أعلى قيمة). */
  data?: { label: string; value: number }[];
  title?: string;
  accentColor?: string;
  pointColor?: string;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

export const LineChartEffect: React.FC<LineChartEffectProps> = ({
  data = [
    { label: 'أ', value: 25 }, { label: 'ب', value: 40 }, { label: 'ج', value: 35 },
    { label: 'د', value: 55 }, { label: 'هـ', value: 50 }, { label: 'و', value: 70 },
    { label: 'ز', value: 65 }, { label: 'ح', value: 80 },
  ],
  title = 'تطور القيم',
  accentColor = '#4361ee',
  pointColor = '#f72585',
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

  const points = data.map((d, i) => `${xScale(i)},${yScale(d.value)}`).join(' ');

  // طول المسار التقريبي (حتمي — لا عشوائية).
  let totalLength = 0;
  for (let i = 1; i < data.length; i++) {
    const dx = xScale(i) - xScale(i - 1);
    const dy = yScale(data[i].value) - yScale(data[i - 1].value);
    totalLength += Math.sqrt(dx * dx + dy * dy);
  }

  const dashOffset = interpolate(frame, [0, 60], [totalLength, 0], {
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
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
            <line key={`grid-${frac}`} x1={padding} y1={yScale(frac * maxValue)}
              x2={chartWidth - padding} y2={yScale(frac * maxValue)}
              stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
          ))}
          {/* المحور الأفقي */}
          <line x1={padding} y1={chartHeight - padding}
            x2={chartWidth - padding} y2={chartHeight - padding}
            stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
          {/* المحور الرأسي */}
          <line x1={padding} y1={padding} x2={padding} y2={chartHeight - padding}
            stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
          {/* تسميات المحور الأفقي */}
          {data.map((point, i) => (
            <text key={`x-${i}`} x={xScale(i)} y={chartHeight - padding + 25}
              textAnchor="middle" fill="rgba(255,255,255,0.8)" fontSize="14" fontWeight="500">
              {point.label}
            </text>
          ))}
          {/* الخط المتحرك */}
          <polyline points={points} fill="none" stroke={accentColor} strokeWidth="3"
            strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={totalLength} strokeDashoffset={dashOffset} />
          {/* نقاط البيانات */}
          {data.map((point, i) => {
            const progress = interpolate(frame, [5 + i * 6, 10 + i * 6], [0, 1],
              { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <circle key={`p-${i}`} cx={xScale(i)} cy={yScale(point.value)}
                r={5 * progress} fill={pointColor} stroke="white" strokeWidth="2"
                opacity={progress} />
            );
          })}
        </svg>
        {/* العنوان */}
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
