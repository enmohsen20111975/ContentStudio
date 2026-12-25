/**
 * TypewriterSubtitleEffect.tsx — كتابة آلة كاتبة حرفاً بحرف.
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: إزالة Math.random (كانت متغيراً غير مستخدم — كسر الحتمية)،
 * دعم عربي RTL كامل، مؤشر وميض حتمي، خط عربي.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface TypewriterSubtitleEffectProps {
  text?: string;
  /** عدد الإطارات اللازمة لإكمال النص كاملاً. */
  typeFrames?: number;
  fontSize?: number;
  accentColor?: string;
  textColor?: string;
}

export const TypewriterSubtitleEffect: React.FC<TypewriterSubtitleEffectProps> = ({
  text = 'رادار السيولة اللحظي',
  typeFrames = 45,
  fontSize = 48,
  accentColor = '#34d399',
  textColor = '#ffffff',
}) => {
  const frame = useCurrentFrame();

  const visibleCharacters = Math.floor(
    interpolate(frame, [0, typeFrames], [0, text.length], { extrapolateRight: 'clamp' }),
  );

  // مؤشر وميض حتمي: يظهر 7 إطارات من كل 15.
  const caretVisible = frame % 15 < 7;

  return (
    <AbsoluteFill style={{
      width: '100%', textAlign: 'center', padding: '2rem',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexDirection: 'column',
    }}>
      <div style={{ direction: 'rtl' }}>
        <span style={{
          fontFamily: FONT, fontSize, fontWeight: 'bold', color: textColor,
          whiteSpace: 'pre-wrap', lineHeight: 1.5,
        }}>
          {text.slice(0, visibleCharacters)}
        </span>
        {caretVisible && (
          <span style={{
            fontSize, color: accentColor, opacity: 1,
            marginRight: '0.2rem', verticalAlign: 'middle',
          }}>
            ▌
          </span>
        )}
      </div>
    </AbsoluteFill>
  );
};
