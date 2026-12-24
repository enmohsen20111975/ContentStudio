/**
 * RadarPulseReel.tsx — 1080×1920 vertical reel (30fps, 18s = 540 frames).
 * Scenes: Brand intro → KPI count-up → Top 5 stocks → CTA.
 * 100% Arabic (Rule 30). Dark luxury palette. RTL layout.
 */
import React from 'react';
import {
  AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring,
  Img, Audio, Sequence, Easing, staticFile,
} from 'remotion';
import type { RadarPulseReelProps } from '../types';

// ── Palette ──────────────────────────────────────────────────────────
const C = {
  bg0: '#060d18', bg1: '#0f172a', card: '#1e293b',
  brand: '#2dd4bf', emerald: '#10b981', rose: '#f43f5e',
  amber: '#f59e0b', white: '#f8fafc', muted: '#94a3b8', dim: '#64748b',
};

// ── Arabic classification safety net (matches buildRadarCarouselData.ts) ─
const CLS_AR: Record<string, string> = {
  EXPLOSIVE_VOLUME: 'انفجار حجمي', BREAKOUT_VOLUME: 'اختراق بزخم سيولة',
  ACCUMULATION: 'تجميع قوي', ACCUMULATION_CONFIRMED: 'تجميع مؤسسي مؤكد',
  INSTITUTIONAL_ACCUMULATION: 'تجميع مؤسسي', QUIET_ACCUMULATION: 'تجميع هادئ',
  PRE_SURGE: 'ما قبل الانطلاق', WEAK_UPTREND: 'صعود ضعيف',
  MAKER_ENTRY: 'دخول صانع سوق', SMART_MONEY_INFLOW: 'تدفق أموال ذكية',
  BUY_PRESSURE: 'ضغط شرائي قوي', LIQUIDITY_SWEEP: 'اختراق سيولة مؤسسية',
  NEAR_BREAKOUT: 'قرب الاختراق', BALANCED_MOMENTUM: 'زخم متوازن',
  CORRECTION_END: 'قرب نهاية التصحيح',
  DISTRIBUTION: 'توزيع', STEALTH_DISTRIBUTION: 'توزيع خفي',
  DISTRIBUTION_TRAP: 'فخ تصريف', FALLING_KNIFE: 'سقوط حر',
  EXHAUSTION: 'إنهاك', RALLY_FADE: 'تلاشي صعود', BULL_TRAP: 'فخ صعودي',
  SELL_PRESSURE: 'ضغط بيعي حاد', DIRTY_DISTRIBUTION: 'تصريف مشبوه',
  AT_PEAK: 'عند الذروة', NEAR_PEAK: 'قرب الذروة', NEUTRAL: 'محايد',
  CORRECTION: 'في تصحيح', DECLINING: 'في تراجع',
  INSUFFICIENT_DATA: 'بيانات غير كافية', UNCLASSIFIED: 'غير مصنف',
};
function clsAr(cls: string): string {
  const v = CLS_AR[String(cls || '').toUpperCase()];
  if (v) return v;
  if (/[A-Z_]/.test(cls || '')) return 'سيولة نشطة';
  return cls || 'قيد المتابعة';
}

// ── Count-up helper ──────────────────────────────────────────────────
function countUp(frame: number, start: number, duration: number, target: number): number {
  const t = Math.max(0, Math.min(1, (frame - start) / duration));
  const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
  return Math.round(target * eased);
}

// ── KPI Card ─────────────────────────────────────────────────────────
function KPICard({
  frame, label, value, color, delay, startX,
}: { frame: number; label: string; value: number; color: string; delay: number; startX: number }) {
  const enter = spring({ frame: frame - delay, fps: 30, config: { damping: 14 } });
  const x = interpolate(enter, [0, 1], [startX, 0]);
  const opacity = interpolate(enter, [0, 1], [0, 1]);
  const shown = countUp(frame, delay + 8, 40, value);
  return (
    <div style={{
      transform: `translateX(${x}px)`, opacity,
      background: `${C.card}`, border: `2px solid ${color}55`,
      borderRadius: 16, padding: '12px 8px', textAlign: 'center', flex: 1,
    }}>
      <div style={{ fontSize: 52, fontWeight: 900, color, lineHeight: 1, fontFamily: 'system-ui, sans-serif' }}>
        {shown}
      </div>
      <div style={{ fontSize: 16, color: C.muted, marginTop: 6, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

// ── Stock Row ────────────────────────────────────────────────────────
function StockRow({ frame, index, stock }: { frame: number; index: number; stock: any }) {
  const delay = 235 + index * 25;
  const enter = spring({ frame: frame - delay, fps: 30, config: { damping: 16 } });
  const opacity = interpolate(enter, [0, 1], [0, 1]);
  const x = interpolate(enter, [0, 1], [80, 0]);
  const barGrow = interpolate(frame - delay - 10, [0, 40], [0, 1], { extrapolateRight: 'clamp' });
  const score = stock.score || 0;
  const barColor = score >= 70 ? C.emerald : score >= 40 ? C.amber : C.rose;
  const chg = stock.changePct;
  const chgStr = chg != null ? `${chg > 0 ? '+' : ''}${chg.toFixed(1)}%` : '—';
  const chgColor = (chg || 0) >= 0 ? C.emerald : C.rose;
  return (
    <div style={{
      transform: `translateX(${x}px)`, opacity,
      background: `${C.card}dd`, borderRadius: 12, padding: '10px 14px',
      marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 28, fontWeight: 900, color: C.brand, minWidth: 28 }}>{index + 1}</span>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: C.white, fontFamily: 'system-ui, monospace' }}>{stock.ticker}</div>
          <div style={{ fontSize: 13, color: C.dim }}>{clsAr(stock.tagAr)}</div>
        </div>
      </div>
      <div style={{ textAlign: 'left' }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: C.white }}>
          {stock.price != null ? stock.price.toFixed(2) : '—'}
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: chgColor }}>{chgStr}</div>
      </div>
      {/* Liquidity bar */}
      <div style={{
        position: 'absolute', bottom: 0, left: 14, right: 14, height: 3,
        background: `${C.bg1}`, borderRadius: 2, overflow: 'hidden',
      }}>
        <div style={{ width: `${barGrow * Math.min(100, score)}%`, height: '100%', background: barColor }} />
      </div>
    </div>
  );
}

// ── Main Composition ─────────────────────────────────────────────────
export const RadarPulseReel: React.FC<RadarPulseReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;
  const activeCue = (props.subtitles || []).find((cue) => currentSec >= cue.start && currentSec <= cue.end + 0.25);

  // Scene timing
  const S1 = [0, 105];   // Brand intro
  const S2 = [105, 225]; // KPI cards
  const S3 = [225, 435]; // Top 5 stocks
  const S4 = [435, 540]; // CTA

  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${C.bg0}, ${C.bg1})` }}>
      {props.audioUrl && <Audio src={staticFile(props.audioUrl)} />}

      {/* ── Scene 1: Brand intro (0–105) ── */}
      <Sequence from={S1[0]} durationInFrames={S1[1] - S1[0]}>
        <Scene1 {...props} frame={frame - S1[0]} fps={fps} />
      </Sequence>

      {/* ── Scene 2: KPI cards (105–225) ── */}
      <Sequence from={S2[0]} durationInFrames={S2[1] - S2[0]}>
        <Scene2 {...props} frame={frame - S2[0]} />
      </Sequence>

      {/* ── Scene 3: Top 5 stocks (225–435) ── */}
      <Sequence from={S3[0]} durationInFrames={S3[1] - S3[0]}>
        <Scene3 {...props} frame={frame - S3[0]} />
      </Sequence>

      {/* ── Scene 4: CTA (435–540) ── */}
      <Sequence from={S4[0]} durationInFrames={S4[1] - S4[0]}>
        <Scene4 {...props} frame={frame - S4[0]} fps={fps} />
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

// ── Scene 1 ──────────────────────────────────────────────────────────
const Scene1: React.FC<RadarPulseReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const logoScale = spring({ frame, fps, config: { damping: 10, stiffness: 80 } });
  const titleY = interpolate(frame, [15, 45], [40, 0], { extrapolateLeft: 'clamp', easing: Easing.out(Easing.cubic) });
  const titleOpacity = interpolate(frame, [15, 40], [0, 1], { extrapolateLeft: 'clamp' });
  const subOpacity = interpolate(frame, [35, 60], [0, 1], { extrapolateLeft: 'clamp' });
  const dateOpacity = interpolate(frame, [50, 70], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 20 }}>
      <Img src={p.logoUrl && p.logoUrl.startsWith('http') && !p.logoUrl.includes('invist.m2y.net') ? p.logoUrl : staticFile('logo-square.png')} style={{ transform: `scale(${logoScale})`, width: 140, height: 140, borderRadius: 24 }} />
      <div style={{ opacity: titleOpacity, transform: `translateY(${titleY}px)`, textAlign: 'center' }}>
        <div style={{ fontSize: 56, fontWeight: 900, color: C.brand }}>دليل الاستثمار</div>
      </div>
      <div style={{ opacity: subOpacity, textAlign: 'center' }}>
        <div style={{ fontSize: 36, fontWeight: 800, color: C.white }}>{p.filterTitle}</div>
        <div style={{ fontSize: 24, color: C.muted, marginTop: 8 }}>{p.marketNameAr}</div>
      </div>
      <div style={{ opacity: dateOpacity, fontSize: 20, color: C.dim }}>جلسة {p.dateStr}</div>
    </AbsoluteFill>
  );
};

// ── Scene 2 ──────────────────────────────────────────────────────────
const Scene2: React.FC<RadarPulseReelProps & { frame: number }> = ({ frame, ...p }) => {
  const titleOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateLeft: 'clamp' });
  const distOpacity = interpolate(frame, [60, 85], [0, 1], { extrapolateLeft: 'clamp' });
  const total = Math.max(p.scannedCount, 1);
  const activePct = Math.max(2, (p.activeLiquidityCount / total) * 100);
  const trapPct = Math.max(2, (p.trapsCount / total) * 100);
  const readyPct = Math.max(2, (p.nearCorrectionEndCount / total) * 100);
  return (
    <AbsoluteFill style={{ padding: 40, flexDirection: 'column', justifyContent: 'center', gap: 24 }}>
      <div style={{ opacity: titleOpacity, fontSize: 32, fontWeight: 800, color: C.white, textAlign: 'center' }}>
        توزيع السيولة اليوم
      </div>
      <div style={{ display: 'flex', gap: 12 }}>
        <KPICard frame={frame} delay={10} label="سيولة نشطة / تجميع" value={p.activeLiquidityCount} color={C.emerald} startX={-200} />
        <KPICard frame={frame} delay={20} label="فخاخ / تصريف" value={p.trapsCount} color={C.rose} startX={200} />
        <KPICard frame={frame} delay={30} label="قرب نهاية تصحيح" value={p.nearCorrectionEndCount} color={C.amber} startX={-200} />
      </div>
      {/* Distribution bar */}
      <div style={{ opacity: distOpacity, marginTop: 16 }}>
        <div style={{ fontSize: 14, color: C.dim, marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
          <span>توزيع السوق</span><span>إجمالي {p.scannedCount}</span>
        </div>
        <div style={{ height: 14, borderRadius: 8, background: C.bg1, overflow: 'hidden', display: 'flex' }}>
          <div style={{ width: `${activePct}%`, background: C.emerald }} />
          <div style={{ width: `${trapPct}%`, background: C.rose }} />
          <div style={{ width: `${readyPct}%`, background: C.amber }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 3 ──────────────────────────────────────────────────────────
const Scene3: React.FC<RadarPulseReelProps & { frame: number }> = ({ frame, ...p }) => {
  const titleOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ padding: 40, flexDirection: 'column', justifyContent: 'center' }}>
      <div style={{ opacity: titleOpacity, fontSize: 32, fontWeight: 800, color: C.white, textAlign: 'center', marginBottom: 20 }}>
        أقوى 5 أسهم
      </div>
      <div style={{ position: 'relative' }}>
        {p.top5.map((s, i) => (
          <StockRow key={i} frame={frame} index={i} stock={s} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 4 ──────────────────────────────────────────────────────────
const Scene4: React.FC<RadarPulseReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const ctaScale = spring({ frame: frame - 5, fps, config: { damping: 12 } });
  const urlOpacity = interpolate(frame, [25, 50], [0, 1], { extrapolateLeft: 'clamp' });
  const discOpacity = interpolate(frame, [60, 80], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 28, padding: 40 }}>
      <div style={{ transform: `scale(${ctaScale})`, textAlign: 'center' }}>
        <div style={{ fontSize: 38, fontWeight: 900, color: C.white, lineHeight: 1.4 }}>
          لا تتحرك مع القطيع
        </div>
        <div style={{ fontSize: 28, fontWeight: 700, color: C.brand, marginTop: 12 }}>
          راقب السيولة الذكية لحظياً
        </div>
      </div>
      <div style={{
        opacity: urlOpacity, background: `${C.card}`, borderRadius: 16, padding: '14px 36px',
        border: `2px solid ${C.brand}55`,
      }}>
        <div style={{ fontSize: 36, fontWeight: 900, color: C.brand }}>invist.m2y.net</div>
      </div>
      <div style={{ opacity: discOpacity, fontSize: 14, color: C.dim, textAlign: 'center', marginTop: 16 }}>
        دليل الاستثمار — قراءة سيولة حية للأسواق العربية والعالمية
        <br />إخلاء مسؤولية: المحتوى إرشادي فقط — مراجعة المخاطر مسؤولية المستثمر
      </div>
    </AbsoluteFill>
  );
};
