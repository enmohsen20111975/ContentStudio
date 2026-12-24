/**
 * GlitchTextEffect.tsx — نص بتأثير التشويش الرقمي (انحراف لوني).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: نص عربي + حتمية كاملة (حركة جيبية فقط) + خط عربي.
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface GlitchTextEffectProps {
  text?: string;
  /** شدة التشويش (بكسل). */
  intensity?: number;
  fontSize?: number;
  textColor?: string;
  channelAColor?: string;
  channelBColor?: string;
}

export const GlitchTextEffect: React.FC<GlitchTextEffectProps> = ({
  text = 'إشارة حاسمة',
  intensity = 10,
  fontSize = 80,
  textColor = '#ffffff',
  channelAColor = '#00e5ff',
  channelBColor = '#ff2d95',
}) => {
  const frame = useCurrentFrame();

  // حركة جيبية حتمية — نفس الإطار يعطي نفس النتيجة دائماً.
  const glitchIntensity = Math.sin(frame / 10) * intensity;
  const rgbOffset = Math.sin(frame / 5) * (intensity / 2);

  return (
    <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', fontFamily: FONT, fontWeight: 'bold', fontSize }}>
        <div style={{
          position: 'absolute', color: channelAColor, direction: 'rtl',
          transform: `translate(${rgbOffset}px, ${glitchIntensity}px)`,
          mixBlendMode: 'screen',
        }}>
          {text}
        </div>
        <div style={{
          position: 'absolute', color: channelBColor, direction: 'rtl',
          transform: `translate(${-rgbOffset}px, ${-glitchIntensity}px)`,
          mixBlendMode: 'screen',
        }}>
          {text}
        </div>
        <div style={{ color: textColor, opacity: 0.85, direction: 'rtl' }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};
