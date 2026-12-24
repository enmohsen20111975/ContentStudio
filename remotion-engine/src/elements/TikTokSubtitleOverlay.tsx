/**
 * TikTokSubtitleOverlay.tsx — كابشن عربي بارز ستايل TikTok/Reels (Wave 2).
 * ======================================================================
 * ترقية طبقة الترجمة في GenericAdReel: نص عريض كبير بألوان المشروع
 * (emerald/teal/white) داخل المنطقة الآمنة السفلية، مع نبضة دخول لكل عبارة.
 * متوافق 100% مع SubtitleCue[] القائمة — نفس props الطبقة السابقة.
 */
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { SubtitleCue } from '../types';

const FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";

export const TikTokSubtitleOverlay: React.FC<{
  subtitles: SubtitleCue[];
  accentColor?: string;
  textColor?: string;
}> = ({ subtitles, accentColor = '#2dd4bf', textColor = '#f8fafc' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;
  const active = subtitles.find(s => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;

  // نبضة دخول لكل عبارة + تلاشٍ خروج قصير — حتمية بالكامل (بلا random)
  const localFrame = Math.max(0, Math.round((currentSec - active.start) * fps));
  const pop = spring({ frame: localFrame, fps, config: { damping: 14, mass: 0.7 } });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.12], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const opacity = Math.min(pop, fadeOut);

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 400,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          opacity,
          transform: `scale(${0.92 + pop * 0.08})`,
          maxWidth: '88%', textAlign: 'center',
          background: 'rgba(6,13,24,0.78)', borderRadius: 18, padding: '14px 30px',
          border: `1.5px solid ${accentColor}55`, boxShadow: '0 10px 34px rgba(0,0,0,0.45)',
        }}
      >
        <span
          style={{
            fontSize: 46, fontWeight: 900, color: textColor, fontFamily: FONT,
            lineHeight: 1.45, display: 'inline-block', padding: '2px 6px',
            textShadow: '0 2px 10px rgba(0,0,0,0.85), 0 0 26px rgba(45,212,191,0.16)',
          }}
        >
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};
