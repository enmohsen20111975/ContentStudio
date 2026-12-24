/**
 * EndCardEffect.tsx — بطاقة النهاية (شكر + دعوة + هوية).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: نصوص عربية + هوية المنصة + شارة بيانات التتبع.
 */
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface EndCardEffectProps {
  title?: string;
  ctaText?: string;
  ctaUrl?: string;
  brandName?: string;
  disclaimer?: string;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
}

export const EndCardEffect: React.FC<EndCardEffectProps> = ({
  title = 'شكراً لمتابعتكم',
  ctaText = 'جرّب مجاناً',
  ctaUrl = 'invist.m2y.net',
  brandName = 'دليل الاستثمار',
  disclaimer,
  accentColor = '#4361ee',
  textColor = '#ffffff',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = spring({
    frame, fps, from: 0.8, to: 1, durationInFrames: 35,
    config: { damping: 12, mass: 0.6 },
  });
  const contentOpacity = spring({
    frame, fps, from: 0, to: 1, durationInFrames: 30,
  });
  const glowOpacity = interpolate(Math.sin(frame * 0.08), [-1, 1], [0.3, 0.7]);
  const buttonOpacity = spring({
    frame: Math.max(0, frame - 20), fps, from: 0, to: 1, durationInFrames: 25,
  });
  const brandOpacity = spring({
    frame: Math.max(0, frame - 30), fps, from: 0, to: 1, durationInFrames: 25,
  });

  return (
    <AbsoluteFill style={{
      background: bgColor, display: 'flex',
      alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        transform: `scale(${scale})`, opacity: contentOpacity,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        padding: 48, borderRadius: 16,
        border: `2px solid ${accentColor}${Math.round(glowOpacity * 255).toString(16).padStart(2, '0')}`,
        boxShadow: `0 0 40px ${accentColor}${Math.round(glowOpacity * 77).toString(16).padStart(2, '0')}`,
        background: 'rgba(17, 24, 39, 0.8)', maxWidth: '88%',
      }}>
        <h1 style={{
          color: textColor, fontSize: '3.2rem', fontWeight: 'bold',
          margin: 0, letterSpacing: '0.03em', fontFamily: FONT, textAlign: 'center',
        }}>
          {title}
        </h1>
        {ctaText && (
          <div style={{
            opacity: buttonOpacity, marginTop: 32, padding: '14px 40px',
            background: `linear-gradient(90deg, ${accentColor}, #14b8a6)`,
            borderRadius: 8,
          }}>
            <span style={{
              color: 'white', fontSize: '1.2rem', fontWeight: 600,
              letterSpacing: '0.05em', fontFamily: FONT,
            }}>
              {ctaText}
            </span>
          </div>
        )}
        {ctaUrl && (
          <div style={{ marginTop: 24, opacity: brandOpacity }} dir="ltr">
            <span style={{
              color: accentColor, fontSize: '1.4rem', fontWeight: 700, fontFamily: FONT,
            }}>
              {ctaUrl}
            </span>
          </div>
        )}
        <p style={{
          color: 'rgba(255, 255, 255, 0.5)', fontSize: '0.9rem',
          marginTop: 28, letterSpacing: '0.1em', fontWeight: 300, fontFamily: FONT,
          opacity: brandOpacity,
        }}>
          {brandName}
        </p>
        {disclaimer && (
          <p style={{
            color: 'rgba(255, 255, 255, 0.4)', fontSize: '0.75rem',
            marginTop: 12, fontFamily: FONT, textAlign: 'center', lineHeight: 1.5,
          }}>
            {disclaimer}
          </p>
        )}
      </div>
    </AbsoluteFill>
  );
};
