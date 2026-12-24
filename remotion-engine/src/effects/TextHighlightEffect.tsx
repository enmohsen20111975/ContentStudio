/**
 * TextHighlightEffect.tsx — إبراز الكلمات كلمة كلمة بخلفية متحركة.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: نص عربي RTL + ألوان قابلة للتخصيص + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface TextHighlightEffectProps {
  /** النص — يُقسَّم بمسافات إلى كلمات. */
  text?: string;
  /** زمن إبراز كل كلمة بالثواني. */
  secondsPerWord?: number;
  highlightFrom?: string;
  highlightTo?: string;
  textColor?: string;
  bgColor?: string;
  fontSize?: number;
}

export const TextHighlightEffect: React.FC<TextHighlightEffectProps> = ({
  text = 'تدفق الأموال الذكية إلى القطاعات الواعدة',
  secondsPerWord = 0.6,
  highlightFrom = '#2dd4bf',
  highlightTo = '#0d9488',
  textColor = '#ffffff',
  bgColor = '#111827',
  fontSize = 56,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const words = text.split(/\s+/).filter(Boolean);
  const framesPerWord = Math.max(Math.floor(fps * secondsPerWord), 1);

  return (
    <AbsoluteFill style={{
      background: bgColor, display: 'flex', justifyContent: 'center',
      alignItems: 'center', overflow: 'hidden', fontFamily: FONT,
    }}>
      <div style={{
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center',
        gap: 16, maxWidth: 800, padding: 40, direction: 'rtl',
      }}>
        {words.map((word, i) => {
          const wordStart = i * framesPerWord;
          const highlightProgress = interpolate(
            frame, [wordStart, wordStart + framesPerWord * 0.5], [0, 1],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
          );
          return (
            <span key={`w-${i}`} style={{
              position: 'relative', display: 'inline-block',
              fontSize, fontWeight: 'bold', color: textColor, padding: '4px 12px',
            }}>
              <span style={{
                position: 'absolute', left: 0, top: 0, bottom: 0,
                width: `${highlightProgress * 100}%`,
                background: `linear-gradient(135deg, ${highlightFrom}, ${highlightTo})`,
                borderRadius: 6, zIndex: 0,
                opacity: highlightProgress > 0 ? 0.85 : 0,
              }} />
              <span style={{ position: 'relative', zIndex: 1 }}>{word}</span>
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
