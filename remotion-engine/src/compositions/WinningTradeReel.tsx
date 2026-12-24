/**
 * WinningTradeReel.tsx — 1080×1920 vertical reel (30fps, 15s = 450 frames).
 * Scenes: Brand intro → Trade card with entry→exit animation → CTA.
 * 100% Arabic (Rule 30). Dark luxury palette. RTL layout.
 */
import React from 'react';
import {
  AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring,
  Img, Audio, Sequence, Easing, staticFile,
} from 'remotion';
import type { WinningTradeReelProps } from '../types';

const C = {
  bg0: '#060d18', bg1: '#0f172a', card: '#1e293b',
  brand: '#2dd4bf', emerald: '#10b981', rose: '#f43f5e',
  white: '#f8fafc', muted: '#94a3b8', dim: '#64748b',
};

export const WinningTradeReel: React.FC<WinningTradeReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;
  const activeCue = (props.subtitles || []).find((cue) => currentSec >= cue.start && currentSec <= cue.end + 0.25);
  const S1 = [0, 90];
  const S2 = [90, 315];
  const S3 = [315, 450];
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${C.bg0}, ${C.bg1})` }}>
      {props.audioUrl && <Audio src={staticFile(props.audioUrl)} />}
      <Sequence from={S1[0]} durationInFrames={S1[1] - S1[0]}>
        <WTScene1 {...props} frame={frame - S1[0]} fps={fps} />
      </Sequence>
      <Sequence from={S2[0]} durationInFrames={S2[1] - S2[0]}>
        <WTScene2 {...props} frame={frame - S2[0]} fps={fps} />
      </Sequence>
      <Sequence from={S3[0]} durationInFrames={S3[1] - S3[0]}>
        <WTScene3 {...props} frame={frame - S3[0]} fps={fps} />
      </Sequence>
      {activeCue && (
        <div style={{
          position: 'absolute', bottom: 190, left: 56, right: 56, zIndex: 50,
          display: 'flex', justifyContent: 'center',
        }}>
          <div style={{
            background: 'rgba(2, 6, 23, 0.9)', border: '2px solid #fbbf24',
            borderRadius: 18, padding: '14px 22px', color: '#fef08a',
            fontSize: 30, fontWeight: 900, textAlign: 'center', lineHeight: 1.35,
          }}>{activeCue.text}</div>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Scene 1: Brand + title ───────────────────────────────────────────
const WTScene1: React.FC<WinningTradeReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const logoScale = spring({ frame, fps, config: { damping: 10 } });
  const titleOpacity = interpolate(frame, [15, 40], [0, 1], { extrapolateLeft: 'clamp' });
  const subOpacity = interpolate(frame, [30, 55], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 20 }}>
      <Img src={p.logoUrl && p.logoUrl.startsWith('http') && !p.logoUrl.includes('invist.m2y.net') ? p.logoUrl : staticFile('logo-square.png')} style={{ transform: `scale(${logoScale})`, width: 120, height: 120, borderRadius: 20 }} />
      <div style={{ opacity: titleOpacity }}>
        <div style={{ fontSize: 44, fontWeight: 900, color: C.brand, textAlign: 'center' }}>دليل الاستثمار</div>
      </div>
      <div style={{ opacity: subOpacity, textAlign: 'center' }}>
        <div style={{ fontSize: 36, fontWeight: 800, color: C.white }}>توثيق صفقة رابحة</div>
        <div style={{ fontSize: 22, color: C.muted, marginTop: 8 }}>{p.marketNameAr}</div>
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 2: Trade card ──────────────────────────────────────────────
const WTScene2: React.FC<WinningTradeReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const cardEnter = spring({ frame, fps, config: { damping: 14 } });
  const cardY = interpolate(cardEnter, [0, 1], [60, 0]);
  const cardOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateLeft: 'clamp' });

  // Arrow animation (entry → exit)
  const arrowProgress = interpolate(frame, [60, 150], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });

  // Win badge
  const badgeScale = spring({ frame: frame - 160, fps, config: { damping: 8, stiffness: 100 } });

  const isWin = p.returnPct > 0;
  const retColor = isWin ? C.emerald : C.rose;
  const retStr = `${p.returnPct > 0 ? '+' : ''}${p.returnPct.toFixed(1)}%`;

  return (
    <AbsoluteFill style={{ padding: 40, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{
        opacity: cardOpacity, transform: `translateY(${cardY}px)`,
        background: C.card, borderRadius: 24, padding: 32, width: '100%',
        border: `2px solid ${C.brand}33`,
      }}>
        {/* Ticker + name */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 52, fontWeight: 900, color: C.brand, fontFamily: 'monospace' }}>{p.ticker}</div>
          <div style={{ fontSize: 24, color: C.muted }}>{p.nameAr}</div>
        </div>

        {/* Entry → Exit cards */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          {/* Entry */}
          <div style={{
            background: `${C.bg1}`, borderRadius: 16, padding: '14px 18px', textAlign: 'center', flex: 1,
          }}>
            <div style={{ fontSize: 14, color: C.dim, marginBottom: 4 }}>الدخول</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: C.white }}>{p.entryPrice.toFixed(2)}</div>
            <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>{p.entryDate}</div>
          </div>

          {/* Arrow */}
          <div style={{ flex: 0.4, textAlign: 'center', position: 'relative', height: 30 }}>
            <div style={{
              position: 'absolute', top: 14, left: '10%', right: `${(1 - arrowProgress) * 90}%`,
              height: 2, background: C.brand, borderRadius: 2,
            }} />
            <div style={{
              position: 'absolute', top: 8, right: `${(1 - arrowProgress) * 90}%`,
              color: C.brand, fontSize: 18, opacity: arrowProgress > 0.9 ? 1 : 0,
            }}>←</div>
          </div>

          {/* Exit */}
          <div style={{
            background: `${C.bg1}`, borderRadius: 16, padding: '14px 18px', textAlign: 'center', flex: 1,
            opacity: arrowProgress,
          }}>
            <div style={{ fontSize: 14, color: C.dim, marginBottom: 4 }}>الإغلاق</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: C.white }}>{p.exitPrice.toFixed(2)}</div>
            <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>{p.exitDate}</div>
          </div>
        </div>

        {/* Return badge + holding days */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16, alignItems: 'center' }}>
          <div style={{
            transform: `scale(${badgeScale})`,
            background: `${retColor}22`, border: `2px solid ${retColor}`,
            borderRadius: 20, padding: '10px 28px',
          }}>
            <span style={{ fontSize: 36, fontWeight: 900, color: retColor }}>{retStr}</span>
          </div>
          <div style={{ fontSize: 16, color: C.muted }}>
            خلال {p.holdingDays} جلسة · {p.statusLabelAr}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 3: CTA ─────────────────────────────────────────────────────
const WTScene3: React.FC<WinningTradeReelProps & { frame: number; fps: number }> = ({ frame, fps, ..._p }) => {
  const ctaScale = spring({ frame: frame - 5, fps, config: { damping: 12 } });
  const urlOpacity = interpolate(frame, [25, 50], [0, 1], { extrapolateLeft: 'clamp' });
  const discOpacity = interpolate(frame, [60, 80], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 28, padding: 40 }}>
      <div style={{ transform: `scale(${ctaScale})`, textAlign: 'center' }}>
        <div style={{ fontSize: 34, fontWeight: 900, color: C.white, lineHeight: 1.4 }}>
          التوقعات الموثّقة بالتاريخ
        </div>
        <div style={{ fontSize: 28, fontWeight: 700, color: C.brand, marginTop: 8 }}>
          والأرقام على invist.m2y.net
        </div>
      </div>
      <div style={{ opacity: urlOpacity, background: C.card, borderRadius: 16, padding: '14px 36px', border: `2px solid ${C.brand}55` }}>
        <div style={{ fontSize: 32, fontWeight: 900, color: C.brand }}>invist.m2y.net</div>
      </div>
      <div style={{ opacity: discOpacity, fontSize: 14, color: C.dim, textAlign: 'center', marginTop: 12 }}>
        إخلاء مسؤولية: المحتوى إرشادي فقط — مراجعة المخاطر مسؤولية المستثمر
      </div>
    </AbsoluteFill>
  );
};
