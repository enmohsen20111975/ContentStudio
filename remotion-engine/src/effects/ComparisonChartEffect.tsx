/**
 * ComparisonChartEffect.tsx — مقارنة قبل/بعد بعمودين متحركين.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية (قيم وأسماء حقيقية) + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface ComparisonChartEffectProps {
  title?: string;
  beforeLabel?: string;
  beforeValue?: number;
  beforeColor?: string;
  afterLabel?: string;
  afterValue?: number;
  afterColor?: string;
  /** أعلى قيمة للتطبيع — افتراضياً أكبر القيمتين. */
  maxValue?: number;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

export const ComparisonChartEffect: React.FC<ComparisonChartEffectProps> = ({
  title = 'مقارنة الأداء',
  beforeLabel = 'قبل',
  beforeValue = 34,
  beforeColor = '#ef4444',
  afterLabel = 'بعد',
  afterValue = 89,
  afterColor = '#2dd4bf',
  maxValue,
  textColor = '#ffffff',
  bgColor = '#111827',
  surfaceColor = 'rgba(0, 0, 0, 0.2)',
}) => {
  const frame = useCurrentFrame();
  const maxBarHeight = 280;
  const top = Math.max(maxValue ?? Math.max(beforeValue, afterValue), 1);

  const beforeCount = Math.round(
    interpolate(frame, [10, 40], [0, beforeValue], {
      extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
    }),
  );
  const beforeBarHeight = interpolate(frame, [10, 40], [0, (beforeValue / top) * maxBarHeight], {
    extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
  });
  const afterCount = Math.round(
    interpolate(frame, [20, 50], [0, afterValue], {
      extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
    }),
  );
  const afterBarHeight = interpolate(frame, [20, 50], [0, (afterValue / top) * maxBarHeight], {
    extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
  });
  const dividerOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateRight: 'clamp' });
  const dividerHeight = interpolate(frame, [0, 20], [0, 350], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, background: bgColor }}>
      <div style={{
        position: 'relative', width: 700, height: 480,
        backgroundColor: surfaceColor, borderRadius: 16,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)', padding: 40,
      }}>
        <div style={{
          fontSize: 28, fontWeight: 'bold', color: textColor,
          textShadow: '0 2px 4px rgba(0,0,0,0.3)', letterSpacing: '-0.5px',
          textAlign: 'center', marginBottom: 30,
        }}>
          {title}
        </div>
        <div style={{
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          height: maxBarHeight + 80, position: 'relative',
        }}>
          {/* الجانب الأول (قبل) */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
            <div style={{ fontSize: 48, fontWeight: 'bold', color: beforeColor, marginBottom: 15 }} dir="ltr">
              {beforeCount}
            </div>
            <div style={{
              width: 120, height: beforeBarHeight, backgroundColor: beforeColor,
              borderRadius: '8px 8px 0 0', boxShadow: `0 0 20px ${beforeColor}4d`,
            }} />
            <div style={{ fontSize: 20, fontWeight: 600, color: 'rgba(255,255,255,0.8)', marginTop: 15 }}>
              {beforeLabel}
            </div>
          </div>
          {/* الفاصل */}
          <div style={{
            width: 2, height: dividerHeight, backgroundColor: 'rgba(255,255,255,0.2)',
            opacity: dividerOpacity, alignSelf: 'center', margin: '0 30px',
          }} />
          {/* الجانب الثاني (بعد) */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
            <div style={{ fontSize: 48, fontWeight: 'bold', color: afterColor, marginBottom: 15 }} dir="ltr">
              {afterCount}
            </div>
            <div style={{
              width: 120, height: afterBarHeight, backgroundColor: afterColor,
              borderRadius: '8px 8px 0 0', boxShadow: `0 0 20px ${afterColor}4d`,
            }} />
            <div style={{ fontSize: 20, fontWeight: 600, color: 'rgba(255,255,255,0.8)', marginTop: 15 }}>
              {afterLabel}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
