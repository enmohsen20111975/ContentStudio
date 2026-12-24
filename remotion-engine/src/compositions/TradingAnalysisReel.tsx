/**
 * TradingAnalysisReel.tsx — 1080×1920 vertical reel (30fps, duration via props).
 * ====================================================================
 * يعرض تحليل جلسة تداول حقيقي من رادار GLMinvestment — بيانات فعلية فقط
 * (نقطة سعر لحظية + مستويات دخول موثّقة + سيولة + تذبذب + زخم). لا يتم
 * اختراع أي شموع أو أسعار تاريخية غير موجودة محلياً. عند غياب المستويات
 * نعرض رسالة صريحة بدلاً من fabrication.
 *
 * المشاهد:
 *   1. Hook (0-12%): شعار + ticker + nameAr + السوق + التاريخ + سعر لحظي count-up + changePct.
 *   2. Price-Level Diagram (12-55%): محور رأسي + خطوط أفقية (entry/tp1/tp2/stop) تُرسم تدرجياً + علامة السعر الحالي نابضة.
 *   3. Metrics panel (55-80%): gauge سيولة + شريط volumeRatio + شريط ATR + زخم 10/30 يوم + شارة classificationAr + whoState.
 *   4. CTA (80-100%): ctaText + rr highlight + ctaUrl + disclaimer.
 *
 * Safe Areas (TikTok/Reels): ~135px top/bottom, ~60px sides. الترجمة في safe سفلي (paddingBottom ~360px).
 * 100% Arabic (Rule 30). Dark luxury palette. RTL layout.
 */
import React from 'react';
import {
  AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring,
  Img, Audio, Sequence, Easing, staticFile,
} from 'remotion';
import type { TradingAnalysisReelProps, SubtitleCue } from '../types';

// ── Palette ──────────────────────────────────────────────────────────
const C = {
  bg0: '#060d18', bg1: '#0f172a', card: '#1e293b',
  brand: '#2dd4bf', emerald: '#10b981', rose: '#f43f5e',
  amber: '#f59e0b', white: '#f8fafc', muted: '#94a3b8', dim: '#64748b',
};

const ARABIC_FONT = "'Cairo','Noto Sans Arabic',system-ui";
const MONO_FONT = 'system-ui, monospace';

// ── Count-up helpers (مطابقة لنمط RadarPulseReel) ───────────────────
function countUp(frame: number, start: number, duration: number, target: number): number {
  const t = Math.max(0, Math.min(1, (frame - start) / duration));
  const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
  return Math.round(target * eased);
}
function countUpF(frame: number, start: number, duration: number, target: number): number {
  const t = Math.max(0, Math.min(1, (frame - start) / duration));
  const eased = 1 - Math.pow(1 - t, 3);
  return target * eased;
}

/** يحل مسار الصوت/الصورة: اسم ملف بسيط → staticFile؛ абсолют أو URL → كما هو. */
function resolveMedia(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

// ── Subtitle Overlay (متزامن مع التعليق الصوتي) ─────────────────────
const SubtitleOverlay: React.FC<{ subtitles: SubtitleCue[]; fps: number }> = ({ subtitles, fps }) => {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;
  const active = subtitles.find(s => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;
  const fadeIn = interpolate(currentSec - active.start, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const opacity = Math.min(fadeIn, fadeOut);
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 360, pointerEvents: 'none' }}>
      <div style={{
        opacity,
        background: 'rgba(0,0,0,0.72)', borderRadius: 14, padding: '12px 26px',
        maxWidth: '86%', textAlign: 'center',
        border: `1px solid ${C.brand}33`,
      }}>
        <span style={{ fontSize: 34, fontWeight: 800, color: C.white, fontFamily: ARABIC_FONT, lineHeight: 1.4 }}>
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};

// ── Main Composition ─────────────────────────────────────────────────
export const TradingAnalysisReel: React.FC<TradingAnalysisReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Scene boundaries (proportional to total duration)
  const S1 = [0, Math.max(1, Math.round(durationInFrames * 0.12))];
  const S2 = [S1[1], Math.max(S1[1] + 1, Math.round(durationInFrames * 0.55))];
  const S3 = [S2[1], Math.max(S2[1] + 1, Math.round(durationInFrames * 0.80))];
  const S4 = [S3[1], durationInFrames];

  const logoUrl = resolveMedia(props.logoUrl) || staticFile('logo-square.png');

  return (
    <AbsoluteFill style={{
      background: `linear-gradient(135deg, ${C.bg0}, ${C.bg1})`,
      fontFamily: ARABIC_FONT,
    }}>
      {/* التعليق الصوتي — يُحمَّل عند وجوده (يُحل كاسم ملف بسيط عبر staticFile) */}
      {props.voiceoverUrl && <Audio src={resolveMedia(props.voiceoverUrl)} />}

      {/* الترجمة المتزامنة مع الصوت — فوق المنطقة الآمنة السفلية */}
      <SubtitleOverlay subtitles={props.subtitles} fps={fps} />

      {/* ── Scene 1: Hook ── */}
      <Sequence from={S1[0]} durationInFrames={S1[1] - S1[0]}>
        <HookScene {...props} logoUrl={logoUrl} frame={frame - S1[0]} fps={fps} />
      </Sequence>

      {/* ── Scene 2: Price-Level Diagram ── */}
      <Sequence from={S2[0]} durationInFrames={S2[1] - S2[0]}>
        <PriceDiagramScene {...props} frame={frame - S2[0]} fps={fps} />
      </Sequence>

      {/* ── Scene 3: Metrics panel ── */}
      <Sequence from={S3[0]} durationInFrames={S3[1] - S3[0]}>
        <MetricsScene {...props} frame={frame - S3[0]} fps={fps} />
      </Sequence>

      {/* ── Scene 4: CTA ── */}
      <Sequence from={S4[0]} durationInFrames={S4[1] - S4[0]}>
        <CTAScene {...props} frame={frame - S4[0]} fps={fps} />
      </Sequence>
    </AbsoluteFill>
  );
};

// ── Scene 1: Hook ────────────────────────────────────────────────────
const HookScene: React.FC<TradingAnalysisReelProps & { logoUrl: string; frame: number; fps: number }> = ({ frame, fps, logoUrl, ...p }) => {
  const logoScale = spring({ frame, fps, config: { damping: 10, stiffness: 80 } });
  const titleY = interpolate(frame, [8, 30], [30, 0], { extrapolateLeft: 'clamp', easing: Easing.out(Easing.cubic) });
  const titleOpacity = interpolate(frame, [8, 25], [0, 1], { extrapolateLeft: 'clamp' });
  const tickerOpacity = interpolate(frame, [18, 38], [0, 1], { extrapolateLeft: 'clamp' });
  const dateOpacity = interpolate(frame, [30, 50], [0, 1], { extrapolateLeft: 'clamp' });
  const priceOpacity = interpolate(frame, [25, 48], [0, 1], { extrapolateLeft: 'clamp' });
  const chgOpacity = interpolate(frame, [42, 62], [0, 1], { extrapolateLeft: 'clamp' });
  const chgPop = spring({ frame: frame - 42, fps, config: { damping: 8, stiffness: 120 } });

  // Count-up current price (float, 2dp)
  const shownPrice = countUpF(frame, 25, 42, p.currentPrice);
  const isPos = p.changePct >= 0;
  const chgColor = isPos ? C.emerald : C.rose;
  const chgStr = `${isPos ? '+' : ''}${p.changePct.toFixed(2)}%`;

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 18, padding: '150px 60px 360px' }}>
      <Img src={logoUrl} style={{ transform: `scale(${logoScale})`, width: 110, height: 110, borderRadius: 20, objectFit: 'cover' }} />
      <div style={{ opacity: titleOpacity, transform: `translateY(${titleY}px)`, fontSize: 26, fontWeight: 800, color: C.brand }}>{p.brandName}</div>

      {/* Ticker + nameAr */}
      <div style={{ opacity: tickerOpacity, textAlign: 'center' }}>
        <div style={{ fontSize: 64, fontWeight: 900, color: C.white, fontFamily: MONO_FONT, letterSpacing: 1 }}>{p.ticker}</div>
        <div style={{ fontSize: 28, fontWeight: 700, color: C.muted, marginTop: 4 }}>{p.nameAr}</div>
      </div>

      {/* Market + date */}
      <div style={{ opacity: dateOpacity, fontSize: 22, color: C.dim, textAlign: 'center' }}>
        {p.marketNameAr} · جلسة {p.dateStr}
      </div>

      {/* Current price count-up */}
      <div style={{ opacity: priceOpacity, marginTop: 6, textAlign: 'center' }}>
        <div style={{ fontSize: 18, color: C.dim, marginBottom: 4 }}>السعر الحالي</div>
        <div style={{ fontSize: 72, fontWeight: 900, color: C.brand, fontFamily: MONO_FONT, lineHeight: 1 }}>
          {shownPrice.toFixed(2)}
        </div>
      </div>

      {/* changePct animated badge */}
      <div style={{ opacity: chgOpacity, transform: `scale(${chgPop})`, marginTop: 2 }}>
        <div style={{
          background: `${chgColor}22`, border: `2px solid ${chgColor}`,
          borderRadius: 18, padding: '8px 22px', display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <span style={{ fontSize: 34, fontWeight: 900, color: chgColor, fontFamily: MONO_FONT }}>{chgStr}</span>
          <span style={{ fontSize: 16, color: C.dim }}>عن الإغلاق السابق {p.prevClose.toFixed(2)}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ── Scene 2: Price-Level Diagram ─────────────────────────────────────
// SVG layout constants (diagram canvas)
const DIAG_W = 920;
const DIAG_H = 1080;
const DIAG_PAD_TOP = 40;
const DIAG_PAD_BOTTOM = 60;
const DIAG_PAD_LEFT = 70;   // room for currentPrice marker label (left of axis)
const DIAG_PAD_RIGHT = 210; // room for price+pct pill (right of axis)
const AXIS_X = DIAG_W - DIAG_PAD_RIGHT;   // vertical price axis x position
const LINE_LEFT_X = DIAG_PAD_LEFT;       // left start of horizontal level lines
const LINE_LEN = AXIS_X - LINE_LEFT_X;   // length of each level line
const DIAG_TOP_Y = DIAG_PAD_TOP;
const DIAG_BOTTOM_Y = DIAG_H - DIAG_PAD_BOTTOM;

// Format helpers
const fmtPrice = (n: number) => n.toFixed(2);
const fmtPct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;

type LevelKind = 'entry' | 'tp1' | 'tp2' | 'stop';

interface LevelRow {
  kind: LevelKind;
  price: number;
  pct?: number;     // signed change-from-entry % (stop_pct negated before passing in)
  label: string;    // Arabic label
  color: string;
  dashed: boolean;
  delay: number;
}

const LevelLine: React.FC<{
  row: LevelRow;
  y: number;
  frame: number;
  drawDur: number;
  idSuffix: string;
}> = ({ row, y, frame, drawDur, idSuffix }) => {
  const p_ = interpolate(frame, [row.delay, row.delay + drawDur], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic),
  });
  const labelOpacity = interpolate(frame, [row.delay + drawDur - 6, row.delay + drawDur + 8], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const clipId = `lvl-clip-${idSuffix}`;
  const revealedWidth = (LINE_LEN + 6) * p_;
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          {/* Clip rect grows left→right to reveal the line progressively */}
          <rect x={LINE_LEFT_X - 3} y={y - 14} width={revealedWidth} height={28} />
        </clipPath>
      </defs>

      {/* Horizontal level line (clipped by growing rect; dash pattern preserved) */}
      <g clipPath={`url(#${clipId})`}>
        <line
          x1={LINE_LEFT_X} y1={y} x2={AXIS_X} y2={y}
          stroke={row.color} strokeWidth={3}
          strokeDasharray={row.dashed ? '14 8' : undefined}
          strokeLinecap="round"
        />
      </g>

      {/* Arabic label centered above the line */}
      <text
        x={(LINE_LEFT_X + AXIS_X) / 2} y={y - 12}
        fill={row.color} fontSize={22} fontWeight={800}
        fontFamily={ARABIC_FONT} direction="rtl" textAnchor="middle"
        opacity={labelOpacity}
      >
        {row.label}
      </text>

      {/* Price + pct pill on the right of the vertical axis */}
      <g opacity={labelOpacity}>
        <rect
          x={AXIS_X + 10} y={y - 20} width={185} height={40} rx={10}
          fill={`${row.color}22`} stroke={`${row.color}88`} strokeWidth={1.5}
        />
        <text
          x={AXIS_X + 22} y={y + 5}
          fill={row.color} fontSize={22} fontWeight={800}
          fontFamily={MONO_FONT}
        >
          {fmtPrice(row.price)}
        </text>
        {row.pct != null && (
          <text
            x={AXIS_X + 22} y={y + 22}
            fill={C.dim} fontSize={14}
            fontFamily={MONO_FONT}
          >
            {fmtPct(row.pct)}
          </text>
        )}
      </g>
    </g>
  );
};

const PriceDiagramScene: React.FC<TradingAnalysisReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const titleOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateLeft: 'clamp' });
  const titleY = interpolate(frame, [0, 15], [20, 0], { extrapolateLeft: 'clamp', easing: Easing.out(Easing.cubic) });

  // ── Honest fallback when no documented levels exist ──
  if (!p.tradeLevels) {
    const msgOpacity = interpolate(frame, [10, 40], [0, 1], { extrapolateLeft: 'clamp' });
    const msgScale = spring({ frame: frame - 10, fps, config: { damping: 14 } });
    return (
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 22, padding: '150px 60px 360px' }}>
        <div style={{ opacity: titleOpacity, transform: `translateY(${titleY}px)`, fontSize: 32, fontWeight: 800, color: C.white, textAlign: 'center' }}>
          مستويات الصفقة
        </div>
        <div style={{
          opacity: msgOpacity, transform: `scale(${msgScale})`, textAlign: 'center',
          background: C.card, borderRadius: 20, padding: '28px 32px',
          border: `2px solid ${C.amber}55`, maxWidth: '88%',
        }}>
          <div style={{ fontSize: 26, color: C.amber, fontWeight: 700, lineHeight: 1.5 }}>
            لا توجد مستويات دخول موثّقة لهذا السهم في الجلسة الحالية
          </div>
          <div style={{ fontSize: 18, color: C.dim, marginTop: 12 }}>
            نعرض السيولة والتذبذب فقط — لا نخترع أرقاماً
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  const tl = p.tradeLevels;

  // ── Compute vertical price range (include ALL real levels + currentPrice; never clamp a real value off-screen) ──
  const prices = [tl.stop_loss, tl.entry, tl.tp1, tl.tp2, p.currentPrice];
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const range = Math.max(rawMax - rawMin, Math.abs(rawMax) * 0.001, 0.0001);
  const pad = range * 0.12;
  const yMin = rawMin - pad; // bottom of axis
  const yMax = rawMax + pad; // top of axis

  // Map a price → y coordinate (price up = y down, since SVG y grows downward)
  const yOf = (price: number): number => {
    const clamped = Math.max(yMin, Math.min(yMax, price));
    return DIAG_TOP_Y + (yMax - clamped) / (yMax - yMin) * (DIAG_BOTTOM_Y - DIAG_TOP_Y);
  };

  const drawDur = 22;
  // Sequence: entry → tp1 → tp2 → stop (per spec)
  const rows: LevelRow[] = [
    { kind: 'entry', price: tl.entry, label: 'الدخول', color: C.brand, dashed: false, delay: 22 },
    { kind: 'tp1', price: tl.tp1, pct: tl.tp1_pct, label: 'هدف 1', color: C.emerald, dashed: true, delay: 50 },
    { kind: 'tp2', price: tl.tp2, pct: tl.tp2_pct, label: 'هدف 2', color: C.emerald, dashed: true, delay: 78 },
    { kind: 'stop', price: tl.stop_loss, pct: -Math.abs(tl.stop_pct), label: 'الإيقاف', color: C.rose, dashed: true, delay: 106 },
  ];

  // Current-price pulsing marker (revealed after the level lines finish drawing)
  const markerStart = 106 + drawDur + 12;
  const markerOpacity = interpolate(frame, [markerStart, markerStart + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const markerDrawP = interpolate(frame, [markerStart, markerStart + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const pulse = 1 + 0.18 * Math.sin(Math.max(0, frame - markerStart) * 0.18);
  const markerY = yOf(p.currentPrice);

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'flex-start', flexDirection: 'column', padding: '120px 60px 360px' }}>
      <div style={{ opacity: titleOpacity, transform: `translateY(${titleY}px)`, textAlign: 'center', marginBottom: 6 }}>
        <div style={{ fontSize: 32, fontWeight: 800, color: C.white }}>مخطط المستويات</div>
        <div style={{ fontSize: 18, color: C.dim, marginTop: 4 }}>
          {p.ticker} · {p.nameAr} · المصدر: {tl.source}
        </div>
      </div>

      <svg width={DIAG_W} height={DIAG_H} viewBox={`0 0 ${DIAG_W} ${DIAG_H}`} style={{ maxWidth: '100%', height: 'auto' }}>
        {/* Vertical price axis (right side) */}
        <line x1={AXIS_X} y1={DIAG_TOP_Y} x2={AXIS_X} y2={DIAG_BOTTOM_Y} stroke={`${C.dim}66`} strokeWidth={2} />
        {/* End ticks + labels */}
        <line x1={AXIS_X - 8} y1={DIAG_TOP_Y} x2={AXIS_X + 8} y2={DIAG_TOP_Y} stroke={C.dim} strokeWidth={2} />
        <line x1={AXIS_X - 8} y1={DIAG_BOTTOM_Y} x2={AXIS_X + 8} y2={DIAG_BOTTOM_Y} stroke={C.dim} strokeWidth={2} />
        <text x={AXIS_X - 14} y={DIAG_TOP_Y + 6} fill={C.dim} fontSize={14} fontFamily={MONO_FONT} textAnchor="end">أعلى</text>
        <text x={AXIS_X - 14} y={DIAG_BOTTOM_Y + 6} fill={C.dim} fontSize={14} fontFamily={MONO_FONT} textAnchor="end">أدنى</text>

        {/* Level rows (entry → tp1 → tp2 → stop) */}
        {rows.map((row) => (
          <LevelLine key={row.kind} row={row} y={yOf(row.price)} frame={frame} drawDur={drawDur} idSuffix={row.kind} />
        ))}

        {/* Current-price pulsing marker (amber, distinct from level colors) */}
        <g opacity={markerOpacity}>
          <defs>
            <clipPath id="current-price-clip">
              <rect x={LINE_LEFT_X - 3} y={markerY - 14} width={(LINE_LEN + 6) * markerDrawP} height={28} />
            </clipPath>
          </defs>
          <g clipPath="url(#current-price-clip)">
            <line
              x1={LINE_LEFT_X} y1={markerY} x2={AXIS_X} y2={markerY}
              stroke={C.amber} strokeWidth={2}
              strokeDasharray="6 6" strokeLinecap="round"
            />
          </g>
          {/* Pulsing dot at the left end */}
          <circle cx={LINE_LEFT_X} cy={markerY} r={16 * pulse} fill={`${C.amber}33`} stroke={C.amber} strokeWidth={2} />
          <circle cx={LINE_LEFT_X} cy={markerY} r={6} fill={C.amber} />
          {/* Marker label to the LEFT of the line start (RTL: text-anchor=start + direction=rtl → right edge at x, extends leftward) */}
          <text
            x={LINE_LEFT_X - 14} y={markerY + 6}
            fill={C.amber} fontSize={18} fontWeight={800}
            fontFamily={ARABIC_FONT} direction="rtl" textAnchor="end"
          >
            {`السعر: ${fmtPrice(p.currentPrice)}`}
          </text>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

// ── Scene 3: Metrics panel ───────────────────────────────────────────
const LiquidityGauge: React.FC<{ value: number; color: string }> = ({ value, color }) => {
  // Semi-circular gauge (180° → 360° passing through top)
  const W = 280, H = 170, cx = W / 2, cy = H - 24, r = 112;
  const pct = Math.max(0, Math.min(100, value)) / 100;
  const startAngle = Math.PI;        // 180° (left)
  const endAngle = 2 * Math.PI;      // 360° (right)
  const valueAngle = startAngle + (endAngle - startAngle) * pct;
  const arc = (a0: number, a1: number) => {
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
  };
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {/* Background track */}
      <path d={arc(startAngle, endAngle)} fill="none" stroke={C.bg1} strokeWidth={18} strokeLinecap="round" />
      {/* Value arc (only if pct > 0 to avoid zero-length path) */}
      {pct > 0.001 && (
        <path d={arc(startAngle, valueAngle)} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />
      )}
      <text x={cx} y={cy - 30} fill={color} fontSize={52} fontWeight={900} textAnchor="middle" fontFamily={MONO_FONT}>
        {Math.round(value)}
      </text>
      <text x={cx} y={cy - 8} fill={C.dim} fontSize={14} textAnchor="middle" fontFamily={MONO_FONT}>/ 100</text>
    </svg>
  );
};

const MetricBar: React.FC<{
  label: string;
  value: number;
  max: number;
  baseline?: number;
  suffix: string;
  color: string;
  opacity: number;
  decimals?: number;
}> = ({ label, value, max, baseline, suffix, color, opacity, decimals = 2 }) => {
  const pctOfMax = Math.max(0, Math.min(1, value / max));
  const baselinePct = baseline != null ? Math.max(0, Math.min(1, baseline / max)) : null;
  return (
    <div style={{ opacity, width: '100%', marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 18, color: C.muted, fontWeight: 700 }}>{label}</span>
        <span style={{ fontSize: 22, fontWeight: 800, color, fontFamily: MONO_FONT }}>
          {value.toFixed(decimals)}{suffix}
        </span>
      </div>
      <div style={{ position: 'relative', height: 14, borderRadius: 8, background: C.bg1, overflow: 'hidden' }}>
        <div style={{ width: `${pctOfMax * 100}%`, height: '100%', background: color, borderRadius: 8 }} />
        {baselinePct != null && (
          <div style={{
            position: 'absolute', top: -3, bottom: -3,
            left: `${baselinePct * 100}%`, width: 2, background: C.white, opacity: 0.75,
          }} />
        )}
      </div>
      {baseline != null && (
        <div style={{ fontSize: 13, color: C.dim, marginTop: 3 }}>
          الخط الأبيض = خط الأساس {baseline.toFixed(decimals)}{suffix}
        </div>
      )}
    </div>
  );
};

const DivergingBar: React.FC<{ label: string; value: number | null; max: number }> = ({ label, value, max }) => {
  if (value == null) {
    return (
      <div style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 18, color: C.muted, fontWeight: 700 }}>{label}</span>
          <span style={{ fontSize: 22, fontWeight: 800, color: C.dim }}>—</span>
        </div>
        <div style={{ position: 'relative', height: 14, borderRadius: 8, background: C.bg1 }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, background: C.dim }} />
        </div>
      </div>
    );
  }
  const isPos = value >= 0;
  const color = isPos ? C.emerald : C.rose;
  const pct = Math.min(1, Math.abs(value) / max);
  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 18, color: C.muted, fontWeight: 700 }}>{label}</span>
        <span style={{ fontSize: 22, fontWeight: 800, color, fontFamily: MONO_FONT }}>
          {value > 0 ? '+' : ''}{value.toFixed(2)}%
        </span>
      </div>
      <div style={{ position: 'relative', height: 14, borderRadius: 8, background: C.bg1, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, background: C.dim, zIndex: 2 }} />
        <div style={{
          position: 'absolute', top: 0, bottom: 0,
          ...(isPos
            ? { left: '50%', width: `${pct * 50}%` }
            : { right: '50%', width: `${pct * 50}%` }),
          background: color,
        }} />
      </div>
    </div>
  );
};

const MetricsScene: React.FC<TradingAnalysisReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const titleOpacity = interpolate(frame, [0, 15], [0, 1], { extrapolateLeft: 'clamp' });
  const badgeScale = spring({ frame: frame - 8, fps, config: { damping: 12 } });

  // Liquidity gauge (0-100 integer)
  const liqShown = countUp(frame, 20, 50, p.liquidityScore);
  const liqColor = p.liquidityScore >= 70 ? C.emerald : p.liquidityScore >= 40 ? C.amber : C.rose;
  const liqOpacity = interpolate(frame, [15, 30], [0, 1], { extrapolateLeft: 'clamp' });

  // Volume ratio bar (relative to 1.0 baseline)
  const volShown = countUpF(frame, 60, 50, p.volumeRatio);
  const volMax = Math.max(2.0, p.volumeRatio * 1.25);
  const volOpacity = interpolate(frame, [55, 70], [0, 1], { extrapolateLeft: 'clamp' });

  // ATR20% volatility bar
  const atrShown = countUpF(frame, 100, 50, p.atr20Pct);
  const atrMax = Math.max(5.0, p.atr20Pct * 1.3);
  const atrOpacity = interpolate(frame, [95, 110], [0, 1], { extrapolateLeft: 'clamp' });

  // ROC 10d / 30d momentum (diverging bars)
  const roc10Shown = p.roc10d != null ? countUpF(frame, 140, 50, p.roc10d) : null;
  const roc30Shown = p.roc30d != null ? countUpF(frame, 170, 50, p.roc30d) : null;
  const rocAbsMax = Math.max(Math.abs(p.roc10d || 0), Math.abs(p.roc30d || 0), 5);
  const rocMax = rocAbsMax * 1.3;
  const rocOpacity = interpolate(frame, [135, 150], [0, 1], { extrapolateLeft: 'clamp' });

  // whoState (status line, fades in after metrics)
  const whoOpacity = interpolate(frame, [200, 222], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'flex-start', flexDirection: 'column', padding: '130px 60px 360px' }}>
      <div style={{ opacity: titleOpacity, fontSize: 32, fontWeight: 800, color: C.white, textAlign: 'center', marginBottom: 12 }}>
        مؤشرات الرادار
      </div>

      {/* Classification badge */}
      <div style={{ transform: `scale(${badgeScale})`, marginBottom: 18 }}>
        <div style={{
          background: `${liqColor}22`, border: `2px solid ${liqColor}`,
          borderRadius: 18, padding: '8px 24px',
        }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: liqColor }}>{p.classificationAr}</span>
        </div>
      </div>

      {/* Liquidity gauge */}
      <div style={{ opacity: liqOpacity, textAlign: 'center', marginBottom: 18 }}>
        <LiquidityGauge value={liqShown} color={liqColor} />
        <div style={{ fontSize: 16, color: C.dim, marginTop: -8 }}>درجة السيولة</div>
      </div>

      {/* Volume ratio bar (baseline 1.0) */}
      <MetricBar
        label="نسبة الحجم" value={volShown} max={volMax}
        baseline={1.0} suffix="×" color={C.brand} opacity={volOpacity}
      />

      {/* ATR20% volatility bar */}
      <MetricBar
        label="التذبذب (ATR20)" value={atrShown} max={atrMax}
        suffix="%" color={C.amber} opacity={atrOpacity} decimals={2}
      />

      {/* ROC 10d / 30d diverging bars */}
      <div style={{ opacity: rocOpacity, width: '100%', maxWidth: 880, marginTop: 8 }}>
        <DivergingBar label="الزخم 10 أيام" value={roc10Shown} max={rocMax} />
        <div style={{ height: 12 }} />
        <DivergingBar label="الزخم 30 يوم" value={roc30Shown} max={rocMax} />
      </div>

      {/* whoState status line */}
      {p.whoState && (
        <div style={{
          opacity: whoOpacity, marginTop: 20, textAlign: 'center',
          background: C.card, borderRadius: 14, padding: '10px 22px',
          border: `1px solid ${C.dim}33`, maxWidth: '90%',
        }}>
          <span style={{ fontSize: 18, color: C.muted, fontWeight: 700 }}>{p.whoState}</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Scene 4: CTA ─────────────────────────────────────────────────────
const CTAScene: React.FC<TradingAnalysisReelProps & { frame: number; fps: number }> = ({ frame, fps, ...p }) => {
  const ctaScale = spring({ frame: frame - 5, fps, config: { damping: 12 } });
  const rrOpacity = interpolate(frame, [20, 45], [0, 1], { extrapolateLeft: 'clamp' });
  const urlOpacity = interpolate(frame, [30, 50], [0, 1], { extrapolateLeft: 'clamp' });
  const discOpacity = interpolate(frame, [50, 70], [0, 1], { extrapolateLeft: 'clamp' });
  const rrScale = spring({ frame: frame - 20, fps, config: { damping: 10, stiffness: 100 } });

  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 22, padding: '160px 60px 360px' }}>
      <div style={{ transform: `scale(${ctaScale})`, textAlign: 'center' }}>
        <div style={{ fontSize: 38, fontWeight: 900, color: C.white, lineHeight: 1.4 }}>{p.ctaText}</div>
      </div>

      {/* RR highlight (only when documented trade levels exist) */}
      {p.tradeLevels && (
        <div style={{
          opacity: rrOpacity, transform: `scale(${rrScale})`,
          background: `${C.brand}22`, border: `2px solid ${C.brand}`,
          borderRadius: 18, padding: '12px 30px', textAlign: 'center',
        }}>
          <div style={{ fontSize: 16, color: C.dim }}>نسبة العائد / المخاطرة</div>
          <div style={{ fontSize: 44, fontWeight: 900, color: C.brand, fontFamily: MONO_FONT }}>
            1 : {p.tradeLevels.rr.toFixed(2)}
          </div>
        </div>
      )}

      <div style={{
        opacity: urlOpacity, background: C.card, borderRadius: 16, padding: '14px 36px',
        border: `2px solid ${C.brand}55`,
      }}>
        <div style={{ fontSize: 32, fontWeight: 900, color: C.brand, fontFamily: MONO_FONT }}>{p.ctaUrl}</div>
      </div>

      <div style={{ opacity: discOpacity, fontSize: 14, color: C.dim, textAlign: 'center', maxWidth: '84%', lineHeight: 1.5 }}>
        {p.disclaimer}
      </div>
    </AbsoluteFill>
  );
};
