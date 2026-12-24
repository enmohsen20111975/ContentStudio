/**
 * QuoteCardEffect.tsx — بطاقة اقتباس أنيقة (مفردة متلاشية ثم النص ثم المصدر).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: RTL كامل + خط أميري للاقتباسات العربية.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const QUOTE_FONT = "'Amiri','Cairo',serif";
const BODY_FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface QuoteCardEffectProps {
  quote?: string;
  author?: string;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
}

export const QuoteCardEffect: React.FC<QuoteCardEffectProps> = ({
  quote = 'السوق ينقل الأموال من الصبور إلى المستعجل.',
  author = 'منهج التداول المنضبط',
  accentColor = '#2dd4bf',
  textColor = '#ffffff',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();

  const quoteMarkOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const textOpacity = interpolate(frame, [10, 30], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const attributionOpacity = interpolate(frame, [30, 45], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const attributionX = interpolate(frame, [30, 45], [-40, 0], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{
      backgroundColor: bgColor, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', alignItems: 'center', padding: '4rem', overflow: 'hidden',
    }}>
      <span style={{
        color: accentColor, fontSize: '6rem', fontWeight: 700, lineHeight: 1,
        opacity: quoteMarkOpacity, fontFamily: QUOTE_FONT, marginBottom: '1rem',
      }}>
        {'\u201D'}
      </span>
      <p style={{
        color: textColor, fontSize: '1.8rem', fontWeight: 400, lineHeight: 1.7,
        textAlign: 'center', maxWidth: 700, margin: 0, opacity: textOpacity,
        fontFamily: QUOTE_FONT, direction: 'rtl',
      }}>
        {quote}
      </p>
      <p style={{
        color: '#9ca3af', fontSize: '1.1rem', fontWeight: 500, margin: 0,
        marginTop: '2rem', opacity: attributionOpacity,
        transform: `translateX(${attributionX}px)`, fontFamily: BODY_FONT, direction: 'rtl',
      }}>
        — {author}
      </p>
    </AbsoluteFill>
  );
};
