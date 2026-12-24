/**
 * TikTokRadarAdReel.tsx — 1080×1920 (9:16) TikTok & Reels Ad with:
 *   1. Strict TikTok/Reels Safe Zones (top 140px, bottom 320px, right 110px)
 *   2. REAL live platform screenshot (Playwright capture) with Ken Burns Zoom
 *   3. Synced Egyptian Arabic voiceover (<Audio src={staticFile('voiceover.mp3')} />)
 *   4. Viral TikTok-style Arabic captions synced to speech timestamps
 *   5. One single focused topic: Smart Money Radar Discovery + invist.m2y.net CTA
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface TikTokAdStock {
  ticker: string;
  nameAr: string;
  price: number | null;
  changePct: number | null;
  score: number;
  tagAr: string;
}

// type alias — قيد Record<string, unknown> في <Composition>
export type TikTokRadarAdProps = {
  marketCode: string;
  marketNameAr: string;
  hookTitle: string;
  dateStr: string;
  scannedCount: number;
  activeCount: number;
  trapsCount: number;
  top3: TikTokAdStock[];
  durationInFrames: number;
  subtitles: SubtitleCue[];
  audioUrl?: string;
}

const FONT = "'Cairo', 'Tajawal', 'Noto Sans Arabic', system-ui, sans-serif";

export const TikTokRadarAdReel: React.FC<TikTokRadarAdProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentSec = frame / fps;

  // Dynamic timeline aligned with Egyptian voiceover
  const hookEnd = Math.round(fps * 3.2);
  const ctaStart = Math.max(hookEnd + Math.round(fps * 8), durationInFrames - Math.round(fps * 3.8));
  const proofEnd = ctaStart;

  // Ken Burns smooth zoom on real live platform screenshot
  const shotProgress = interpolate(frame, [hookEnd, proofEnd], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shotScale = interpolate(shotProgress, [0, 1], [1.0, 1.14]);
  const shotY = interpolate(shotProgress, [0, 1], [0, -28]);

  // Active synced subtitle cue
  const activeCue = (props.subtitles || []).find((c) => currentSec >= c.start && currentSec <= c.end + 0.25);

  return (
    <AbsoluteFill style={{
      background: 'radial-gradient(circle at 20% 15%, #0f2942 0%, #07111f 55%, #030712 100%)',
      fontFamily: FONT,
      direction: 'rtl',
      color: '#ffffff',
      overflow: 'hidden',
    }}>
      {/* Egyptian Arabic Neural Voiceover */}
      {props.audioUrl && <Audio src={staticFile(props.audioUrl)} volume={1.0} />}

      {/* Top Brand Bar (inside TikTok Safe Zone: top >= 120px) */}
      <div style={{
        position: 'absolute',
        top: 115,
        left: 56,
        right: 56,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '14px 22px',
        borderRadius: 20,
        background: 'rgba(15, 23, 42, 0.85)',
        border: '1px solid rgba(45, 212, 191, 0.35)',
        zIndex: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Img src={staticFile('logo-square.png')} style={{ width: 64, height: 64, borderRadius: 14 }} />
          <div>
            <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.1 }}>دليل الاستثمار</div>
            <div style={{ fontSize: 20, color: '#2dd4bf', fontWeight: 700 }}>{props.marketNameAr}</div>
          </div>
        </div>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#34d399', background: 'rgba(16,185,129,0.15)', padding: '6px 14px', borderRadius: 999 }}>
            رادار السيولة الحي
          </div>
          <div style={{ fontSize: 18, color: '#94a3b8', marginTop: 4 }}>{props.dateStr}</div>
        </div>
      </div>

      {/* SCENE 1: Strong Visual Hook (0 -> 3.2s) */}
      <Sequence from={0} durationInFrames={hookEnd}>
        <AbsoluteFill style={{
          justifyContent: 'center',
          alignItems: 'center',
          padding: '260px 95px 380px 70px',
          textAlign: 'center',
        }}>
          <div style={{
            transform: `scale(${spring({ frame, fps, config: { damping: 12 } })})`,
            background: 'linear-gradient(135deg, rgba(20,184,166,0.22), rgba(15,23,42,0.92))',
            border: '2px solid rgba(45,212,191,0.55)',
            borderRadius: 32,
            padding: '44px 36px',
            boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
          }}>
            <div style={{ fontSize: 30, fontWeight: 800, color: '#fbbf24', marginBottom: 20 }}>
              سؤال مهم لكل متداول 👇
            </div>
            <div style={{ fontSize: 54, fontWeight: 900, lineHeight: 1.35, color: '#ffffff' }}>
              {props.hookTitle}
            </div>
            <div style={{ fontSize: 28, color: '#cbd5e1', marginTop: 24, fontWeight: 600 }}>
              شاهد اللقطة الحقيقية من قلب المنصة الآن
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* SCENE 2: REAL Platform Screenshot + Live Numbers + Top 3 Stocks */}
      <Sequence from={hookEnd} durationInFrames={proofEnd - hookEnd}>
        <AbsoluteFill style={{
          padding: '240px 95px 360px 60px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}>
          {/* Real KPI strip */}
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ flex: 1, background: 'rgba(16,185,129,0.16)', border: '1.5px solid rgba(52,211,153,0.45)', borderRadius: 20, padding: '16px 18px', textAlign: 'center' }}>
              <div style={{ fontSize: 44, fontWeight: 900, color: '#34d399' }}>{props.activeCount}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#d1fae5' }}>سهم سيولة نشطة</div>
            </div>
            <div style={{ flex: 1, background: 'rgba(244,63,94,0.16)', border: '1.5px solid rgba(251,113,133,0.45)', borderRadius: 20, padding: '16px 18px', textAlign: 'center' }}>
              <div style={{ fontSize: 44, fontWeight: 900, color: '#fb7185' }}>{props.trapsCount}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#ffe4e6' }}>فخاخ تصريف</div>
            </div>
          </div>

          {/* REAL Live Screenshot from localhost:3000 inside sleek glass frame */}
          <div style={{
            position: 'relative',
            borderRadius: 26,
            overflow: 'hidden',
            border: '2px solid rgba(45, 212, 191, 0.5)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            height: 600,
            background: '#0b1220',
          }}>
            <Img
              src={staticFile('live-radar-screen.png')}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'top center',
                transform: `scale(${shotScale}) translateY(${shotY}px)`,
              }}
            />
            <div style={{
              position: 'absolute',
              top: 14,
              right: 14,
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid #2dd4bf',
              borderRadius: 999,
              padding: '6px 16px',
              fontSize: 20,
              fontWeight: 800,
              color: '#5eead4',
            }}>
              ● لقطة حية من invist.m2y.net
            </div>
          </div>

          {/* Top 3 Real Stocks strip */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(props.top3 || []).slice(0, 3).map((s, idx) => {
              const localF = Math.max(0, frame - hookEnd - idx * 14);
              const pop = spring({ frame: localF, fps, config: { damping: 14 } });
              const chg = s.changePct != null ? `${s.changePct > 0 ? '+' : ''}${s.changePct.toFixed(1)}%` : '—';
              return (
                <div key={s.ticker} style={{
                  transform: `scale(${0.92 + 0.08 * pop})`,
                  opacity: pop,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'rgba(30, 41, 59, 0.92)',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  borderRadius: 18,
                  padding: '14px 20px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ fontSize: 30, fontWeight: 900, color: '#2dd4bf', width: 34 }}>{idx + 1}</div>
                    <div>
                      <div style={{ fontSize: 28, fontWeight: 900 }}>{s.ticker}</div>
                      <div style={{ fontSize: 19, color: '#94a3b8' }}>{s.tagAr}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 28, fontWeight: 900 }}>{s.price != null ? s.price.toFixed(2) : '—'}</div>
                    <div style={{ fontSize: 21, fontWeight: 800, color: (s.changePct ?? 0) >= 0 ? '#34d399' : '#fb7185' }}>{chg}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* SCENE 3: Strong Conversion CTA */}
      <Sequence from={ctaStart} durationInFrames={durationInFrames - ctaStart}>
        <AbsoluteFill style={{
          justifyContent: 'center',
          alignItems: 'center',
          padding: '260px 95px 380px 70px',
          textAlign: 'center',
        }}>
          <div style={{
            transform: `scale(${spring({ frame: frame - ctaStart, fps, config: { damping: 12 } })})`,
            background: 'linear-gradient(145deg, rgba(13,148,136,0.28), rgba(15,23,42,0.96))',
            border: '2px solid #2dd4bf',
            borderRadius: 34,
            padding: '48px 40px',
            width: '100%',
          }}>
            <Img src={staticFile('logo-square.png')} style={{ width: 120, height: 120, borderRadius: 24, margin: '0 auto 20px' }} />
            <div style={{ fontSize: 44, fontWeight: 900, color: '#ffffff', lineHeight: 1.35 }}>
              شوف السيولة الحقيقية بنفسك قبل ما تشتري
            </div>
            <div style={{
              marginTop: 28,
              background: '#14b8a6',
              color: '#042f2e',
              fontSize: 42,
              fontWeight: 900,
              padding: '16px 32px',
              borderRadius: 20,
              letterSpacing: 1,
            }}>
              invist.m2y.net
            </div>
            <div style={{ fontSize: 22, color: '#94a3b8', marginTop: 22 }}>
              تحليل سيولة حي لـ 6 أسواق • أداة تعليمية وتحليلية وليست توصية استثمارية
            </div>
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* Viral TikTok-Style Synced Arabic Subtitles (above bottom Safe Zone: bottom=210px) */}
      {activeCue && (
        <div style={{
          position: 'absolute',
          bottom: 200,
          left: 56,
          right: 110,
          display: 'flex',
          justifyContent: 'center',
          zIndex: 30,
        }}>
          <div style={{
            background: 'rgba(2, 6, 23, 0.88)',
            border: '2px solid #fbbf24',
            borderRadius: 20,
            padding: '16px 26px',
            fontSize: 34,
            fontWeight: 900,
            color: '#fef08a',
            textAlign: 'center',
            lineHeight: 1.35,
            boxShadow: '0 10px 30px rgba(0,0,0,0.7)',
          }}>
            {activeCue.text}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
