/**
 * CrossDissolveEffect.tsx — انتقال تلاشي متقاطع (الخروج والدخول معاً).
 * ============================================================
 * مُقتبس من remotion-templates (MIT، reactvideoeditor.com).
 * التكييف: يستقبل محتوى الخروج/الدخول الحقيقي (children) بدل مشهدي
 * معاينة ثابتين، مدة قابلة للضبط، حتمية كاملة.
 */
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface CrossDissolveEffectProps {
  /** مدة الانتقال بالثواني. */
  durationSec?: number;
  /** محتوى المشهد الخارج (أ). */
  exitContent?: React.ReactNode;
  /** محتوى المشهد الداخل (ب). */
  enterContent?: React.ReactNode;
  /** نصوص المعاينة الافتراضية. */
  exitTitle?: string;
  enterTitle?: string;
  accentColor?: string;
  bgColor?: string;
}

export const CrossDissolveEffect: React.FC<CrossDissolveEffectProps> = ({
  durationSec = 2.5,
  exitContent,
  enterContent,
  exitTitle = 'المشهد السابق',
  enterTitle = 'المشهد التالي',
  accentColor = '#2dd4bf',
  bgColor = '#111827',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const totalFrames = fps * durationSec;
  const progress = Math.min(frame / Math.max(totalFrames, 1), 1);

  const sceneAOpacity = 1 - progress;
  const sceneBOpacity = progress;

  return (
    <AbsoluteFill style={{ backgroundColor: bgColor, overflow: 'hidden' }}>
      <AbsoluteFill style={{ opacity: sceneAOpacity }}>
        {exitContent ?? (
          <AbsoluteFill style={{
            display: 'flex', flexDirection: 'column',
            justifyContent: 'center', alignItems: 'center', fontFamily: FONT,
          }}>
            <div style={{
              width: 80, height: 80, borderRadius: '50%',
              background: `linear-gradient(135deg, ${accentColor}, #0d9488)`,
              marginBottom: '1rem',
            }} />
            <h2 style={{ color: 'white', fontSize: '2.5rem', fontWeight: 'bold', margin: 0 }}>
              {exitTitle}
            </h2>
          </AbsoluteFill>
        )}
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: sceneBOpacity }}>
        {enterContent ?? (
          <AbsoluteFill style={{
            display: 'flex', flexDirection: 'column',
            justifyContent: 'center', alignItems: 'center', fontFamily: FONT,
          }}>
            <div style={{
              width: 80, height: 80, borderRadius: 12,
              background: 'linear-gradient(135deg, #f59e0b, #b45309)',
              marginBottom: '1rem',
            }} />
            <h2 style={{ color: 'white', fontSize: '2.5rem', fontWeight: 'bold', margin: 0 }}>
              {enterTitle}
            </h2>
          </AbsoluteFill>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
