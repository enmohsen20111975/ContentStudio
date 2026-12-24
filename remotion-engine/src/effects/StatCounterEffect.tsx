/**
 * StatCounterEffect.tsx — عداد أرقام متصاعد مع شارة تغيّر.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: props اختيارية (قيمة/وحدة/تغيّر) + خط عربي + تنسيق شرقي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface StatCounterEffectProps {
  /** القيمة الأساسية (حقيقية من الرادار — لا اختراع). */
  value?: number;
  label?: string;
  prefix?: string;
  suffix?: string;
  /** عدد المنازل العشرية للعرض. */
  decimals?: number;
  /** نسبة التغيّر المعروضة (مثال: 12.5) — موجبة صعوداً وسالبة هبوطاً. */
  changePercent?: number;
  /** وصف جانبي صغير (مثال: هذا الأسبوع). */
  changeCaption?: string;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
  surfaceColor?: string;
}

/** تنسيق رقم بفواصل آمن (بدون toLocaleString لضمان حتمية الرندر). */
function formatNumber(n: number, decimals: number): string {
  const fixed = n.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart ? `${withCommas}.${decPart}` : withCommas;
}

export const StatCounterEffect: React.FC<StatCounterEffectProps> = ({
  value = 1247,
  label = 'إجمالي المتتبعين',
  prefix = '',
  suffix = '',
  decimals = 0,
  changePercent = 12.5,
  changeCaption = 'هذا الشهر',
  accentColor = '#4361ee',
  textColor = '#ffffff',
  bgColor = '#111827',
  surfaceColor = 'rgba(0, 0, 0, 0.2)',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scaleSpring = spring({ frame, fps, config: { damping: 12, stiffness: 100 } });
  const count = Math.round(
    interpolate(frame, [10, 60], [0, value], {
      extrapolateRight: 'clamp', extrapolateLeft: 'clamp',
    }),
  );
  const subStatsOpacity = interpolate(frame, [40, 55], [0, 1], { extrapolateRight: 'clamp' });
  const up = changePercent >= 0;

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, background: bgColor }}>
      <div style={{
        position: 'relative', backgroundColor: surfaceColor, borderRadius: 16,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)', padding: '60px 80px',
        textAlign: 'center', transform: `scale(${scaleSpring})`,
      }}>
        <div style={{
          fontSize: 96, fontWeight: 'bold', color: textColor,
          textShadow: '0 4px 8px rgba(0,0,0,0.3)', letterSpacing: '-2px', lineHeight: 1,
        }} dir="ltr">
          {prefix}{formatNumber(count, decimals)}{suffix}
        </div>
        <div style={{
          fontSize: 24, color: 'rgba(255,255,255,0.7)', marginTop: 12,
          fontWeight: 500, letterSpacing: '1px',
        }}>
          {label}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 30, marginTop: 30, opacity: subStatsOpacity }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{
              color: up ? '#22c55e' : '#ef4444', fontSize: 18, fontWeight: 600,
            }} dir="ltr">
              {up ? '▲' : '▼'} {Math.abs(changePercent)}٪
            </span>
          </div>
          {changeCaption && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: 18, fontWeight: 400 }}>
                {changeCaption}
              </span>
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};
