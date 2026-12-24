/**
 * CameraShakeEffect.tsx — اهتزاز كاميرا متضائل يلتف على المحتوى.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: يستقبل children حقيقية (محتوى المشهد) بدل البطاقة الافتراضية،
 * شدة قابلة للضبط، حتمية كاملة، خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface CameraShakeEffectProps {
  /** شدة الاهتزاز الابتدائية بالبكسل (تتضاءل إلى صفر نهاية المشهد). */
  intensity?: number;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
  /** المحتوى الحقيقي — عند غيابه تُعرض بطاقة افتراضية للمعاينة. */
  children?: React.ReactNode;
  /** نص البطاقة الافتراضية (للمعاينة فقط). */
  fallbackTitle?: string;
  fallbackSubtext?: string;
}

export const CameraShakeEffect: React.FC<CameraShakeEffectProps> = ({
  intensity = 15,
  accentColor = '#2dd4bf',
  textColor = '#ffffff',
  bgColor = '#111827',
  children,
  fallbackTitle = 'لحظة حاسمة',
  fallbackSubtext = 'اهتزاز متضائل للتأكيد',
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const amplitude = interpolate(frame, [0, durationInFrames], [intensity, 0], {
    extrapolateRight: 'clamp',
  });
  const shakeX = Math.sin(frame * 0.8) * amplitude;
  const shakeY = Math.cos(frame * 1.1) * amplitude;

  return (
    <AbsoluteFill style={{
      backgroundColor: bgColor, overflow: 'hidden',
      display: 'flex', justifyContent: 'center', alignItems: 'center',
    }}>
      <div style={{
        transform: `translate(${shakeX}px, ${shakeY}px)`, width: '100%', height: '100%',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      }}>
        {children ?? (
          <div style={{
            background: 'linear-gradient(135deg, #1e293b, #0f172a)',
            border: `1px solid ${accentColor}4d`, borderRadius: 16,
            padding: '2.5rem 3rem', display: 'flex', flexDirection: 'column',
            alignItems: 'center', boxShadow: `0 0 40px ${accentColor}26`,
          }}>
            <h1 style={{
              color: textColor, fontSize: '3.5rem', fontWeight: 'bold',
              margin: 0, fontFamily: FONT,
            }}>{fallbackTitle}</h1>
            <div style={{
              width: 60, height: 3,
              background: `linear-gradient(90deg, ${accentColor}, #a855f7)`,
              margin: '1rem 0', borderRadius: 2,
            }} />
            <p style={{ color: '#93c5fd', fontSize: '1.1rem', margin: 0, textAlign: 'center', fontFamily: FONT }}>
              {fallbackSubtext}
            </p>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
