/**
 * DataWidgetElements.tsx — عناصر البيانات البصرية المتحركة (Wave 2).
 * ==================================================================
 * DataWidgetRenderer يرسم عناصر البيانات بحركات Remotion سلسة:
 *   1. شارت شموع ياباني (emerald صعود / rose هبوط + فوليوم + مستويات تدريجية)
 *   2. معركة السيولة (أعمدة مصريين/عرب/أجانب — أفراد ومؤسسات — 6 صفوف كاملة بلا قص)
 *   3. بطاقة سهم فينتك داكنة
 *   4. شارة بودكاست بموجة صوتية تُبرز المتحدث الحالي
 *   5. الجولة الحية «Zoom Follows the Click» (Wave 5B — WalkthroughElement)
 *
 * حتمي 100% (بلا Math.random) — RTL عربي بخط Cairo — ألوان Rule 30 فقط.
 */
import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  AdCandlestickChartElement, AdInvestorFlowElement, AdStockCardElement,
  AdPodcastBadgeElement, AdDataWidgetElement, AdCandle, AdDataWidgetBase,
} from './data-element-types';
import { WalkthroughView } from './WalkthroughElement';

const FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";
const C = {
  up: '#10b981', upSoft: '#34d399', down: '#f43f5e', teal: '#2dd4bf',
  amber: '#f59e0b', panel: '#0f172a', panelDeep: '#060d18', edge: '#1e293b',
  text: '#f8fafc', muted: '#94a3b8',
} as const;

/** شمعة صالحة فقط (Rule 27 — الشمعة الميتة/المتضاربة تُسقط). */
const validCandle = (c: AdCandle): boolean =>
  [c.open, c.high, c.low, c.close].every(v => Number.isFinite(v))
  && c.high >= c.low && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close);

const fmtNum = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)} مليار`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)} مليون`;
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
};
const fmtPct = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const pctColor = (v: number): string => (v >= 0 ? C.up : C.down);

/** حركة دخول موحدة — نفس قاموس GenericAdReel. */
function useWidgetEntrance(el: AdDataWidgetBase) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = Math.max(0, frame - (el.delay || 0));
  const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const e = el.entrance || 'fade';
  if (e === 'none') return { opacity: 1, transform: 'none', filter: 'none' };
  if (e === 'rise') {
    return {
      opacity: interpolate(f, [0, 10], [0, 1], cl),
      transform: `translateY(${interpolate(f, [0, 12], [46, 0], cl)}px)`, filter: 'none',
    };
  }
  if (e === 'pop') {
    const s = spring({ frame: f, fps, config: { damping: 12 } });
    return { opacity: Math.min(1, s * 1.2), transform: `scale(${0.86 + s * 0.14})`, filter: 'none' };
  }
  if (e === 'zoom-in') {
    return {
      opacity: interpolate(f, [0, 10], [0, 1], cl),
      transform: `scale(${interpolate(f, [0, 16], [1.3, 1], cl)})`, filter: 'none',
    };
  }
  if (e === 'slide-left' || e === 'slide-right') {
    const x = interpolate(f, [0, 14], [e === 'slide-left' ? 140 : -140, 0], cl);
    return { opacity: interpolate(f, [0, 10], [0, 1], cl), transform: `translateX(${x}px)`, filter: 'none' };
  }
  const opacity = interpolate(f, [0, 8], [0, 1], cl);
  return { opacity, transform: 'none', filter: 'none' };
}

const Panel: React.FC<{ el: AdDataWidgetBase; children: React.ReactNode; style?: React.CSSProperties }> =
({ el, children, style }) => {
  const frame = useCurrentFrame();
  const { opacity, transform, filter } = useWidgetEntrance(el);
  const trimmed = el.visibleFrames != null && frame >= (el.delay || 0) + el.visibleFrames;
  if (trimmed) return null;
  return (
    <div
      dir="rtl"
      style={{
        position: 'absolute', left: el.x, top: el.y, width: el.width, height: el.height,
        opacity: opacity * (el.opacity ?? 1), transform, filter, fontFamily: FONT,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

const PanelBox: React.FC<{ children: React.ReactNode; pad?: number }> = ({ children, pad = 26 }) => (
  <div style={{
    width: '100%', height: '100%', background: C.panel, borderRadius: 24,
    border: `1.5px solid ${C.edge}`, boxShadow: '0 14px 44px rgba(0,0,0,0.5)',
    padding: pad, boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column',
  }}>
    {children}
  </div>
);

const WidgetHeader: React.FC<{ title: string; chip?: string; chipColor?: string; right?: React.ReactNode }> =
({ title, chip, chipColor = C.teal, right }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
    <span style={{ fontSize: 34, fontWeight: 900, color: C.text, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
    {chip && <span style={{ fontSize: 24, fontWeight: 800, color: chipColor, background: `${chipColor}1a`, borderRadius: 10, padding: '4px 14px' }}>{chip}</span>}
    {right}
  </div>
);

// ── 1) شارت الشموع ───────────────────────────────────────────────────
const LEVEL_STYLE: Record<string, { color: string; label: string }> = {
  support: { color: C.teal, label: 'دعم' }, resistance: { color: C.amber, label: 'مقاومة' },
  target: { color: C.up, label: 'هدف' }, stop: { color: C.down, label: 'وقف' },
  entry: { color: C.teal, label: 'دخول' }, exit: { color: C.upSoft, label: 'خروج' },
};

const CandlestickView: React.FC<{ el: AdCandlestickChartElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const candles = el.candles.filter(validCandle).slice(0, 300);
  const change = typeof el.changePct === 'number' && Number.isFinite(el.changePct) ? el.changePct : null;
  return (
    <Panel el={el}>
      <PanelBox>
        <WidgetHeader
          title={el.title || 'شارت'}
          chip={el.ticker || undefined}
          right={change !== null ? (
            <span style={{ fontSize: 26, fontWeight: 900, color: pctColor(change) }}>{fmtPct(change)}</span>
          ) : undefined}
        />
        {candles.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <span style={{ fontSize: 30, fontWeight: 800, color: C.amber }}>لا توجد شموع متاحة حالياً</span>
            <span style={{ fontSize: 22, fontWeight: 600, color: C.muted }}>سيُعرض الشارت عند توفر بيانات حقيقية</span>
          </div>
        ) : (
          <ChartBody el={el} candles={candles} frame={frame} />
        )}
        {el.note && (
          <div style={{ marginTop: 10, fontSize: 22, fontWeight: 700, color: C.teal, textAlign: 'center' }}>{el.note}</div>
        )}
      </PanelBox>
    </Panel>
  );
};

const ChartBody: React.FC<{ el: AdCandlestickChartElement; candles: AdCandle[]; frame: number }> = ({ el, candles, frame }) => {
  const chartH = 300; // منطقة الأسعار (تتكيّف داخل PanelBox عبر flex)
  const lows = candles.map(c => c.low); const highs = candles.map(c => c.high);
  const yMin = Math.min(...lows); const yMax = Math.max(...highs);
  const span = Math.max(yMax - yMin, 1e-9) * 1.06 + yMax * 0.002;
  const yOf = (v: number) => chartH - ((v - yMin) / span) * chartH;
  const maxVol = Math.max(1, ...candles.map(c => c.volume || 0));
  const step = Math.min(3, Math.max(1, Math.floor(36 / Math.max(1, candles.length))));
  const revealDone = (candles.length - 1) * step + 10;
  const n = candles.length;
  const slot = 100 / n;
  const bw = Math.max(2, slot * 0.58);
  const levels = Object.entries(el.levels || {})
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v as number));
  return (
    <div style={{ flex: 1, position: 'relative', minHeight: 260 }}>
      <svg width="100%" height="100%" viewBox={`0 0 100 ${chartH + 56}`} preserveAspectRatio="none" style={{ overflow: 'visible' }}>
        {candles.map((c, i) => {
          const t = Math.max(0, Math.min(1, (frame - i * step) / 8));
          if (t <= 0) return null;
          const up = c.close >= c.open; const col = up ? C.up : C.down;
          const cx = i * slot + slot / 2;
          const bodyTop = yOf(Math.max(c.open, c.close));
          const bodyScaled = Math.max(1.2, Math.abs(yOf(c.open) - yOf(c.close))) * t;
          const volH = ((c.volume || 0) / maxVol) * 40;
          return (
            <g key={i} opacity={t}>
              <line x1={cx} x2={cx} y1={yOf(c.high)} y2={yOf(c.low)} stroke={col} strokeWidth={0.5} />
              <rect x={cx - bw / 2} y={bodyTop} width={bw} height={bodyScaled} fill={col} rx={0.6} />
              <rect x={cx - bw / 2} y={chartH + 16 + (40 - volH)} width={bw} height={volH * t} fill={col} opacity={0.45} rx={0.5} />
            </g>
          );
        })}
        {levels.map(([kind, val], li) => {
          const t = Math.max(0, Math.min(1, (frame - revealDone - li * 6) / 10));
          if (t <= 0) return null;
          const st = LEVEL_STYLE[kind] || { color: C.teal, label: kind };
          const y = yOf(val as number);
          return (
            <g key={kind} opacity={t}>
              <line x1={0} x2={100} y1={y} y2={y} stroke={st.color} strokeWidth={0.7} strokeDasharray="2 1.6" opacity={0.9} />
              <text x={99} y={y - 2} fontSize={7} fontWeight={800} fill={st.color} textAnchor="end" fontFamily={FONT}>
                {`${st.label} ${fmtNum(val as number)}`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

// ── 2) معركة السيولة ─────────────────────────────────────────────────
const NAT_AR: Record<string, string> = { egyptian: 'المصريين', arab: 'العرب', foreign: 'الأجانب' };
const ITYPE_AR: Record<string, string> = { individuals: 'أفراد', institutions: 'مؤسسات' };

const InvestorFlowView: React.FC<{ el: AdInvestorFlowElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const rows = el.flows.filter(f => typeof f.net_value === 'number' && Number.isFinite(f.net_value)).slice(0, 6);
  const maxAbs = Math.max(1, ...rows.map(f => Math.abs(f.net_value || 0)));
  return (
    <Panel el={el}>
      <PanelBox>
        <WidgetHeader title={el.title || 'معركة السيولة'} />
        {rows.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <span style={{ fontSize: 28, fontWeight: 800, color: C.amber }}>لا توجد بيانات تدفقات متاحة</span>
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, justifyContent: 'center' }}>
            {rows.map((f, i) => {
              const net = f.net_value || 0;
              const t = Math.max(0, Math.min(1, (frame - 4 - i * 5) / 12));
              const frac = (Math.abs(net) / maxAbs) * 46;
              const nat = NAT_AR[f.nationality || ''] || 'أخرى';
              const kind = ITYPE_AR[f.investor_type || ''] || '';
              const buy = net >= 0;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 190, flexShrink: 0 }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: C.text }}>{nat}</div>
                    {kind && <div style={{ fontSize: 20, fontWeight: 600, color: C.muted }}>{kind}</div>}
                  </div>
                  <div style={{ flex: 1, position: 'relative', height: 36 }}>
                    <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: C.edge }} />
                    <div style={{
                      position: 'absolute', top: 3, height: 30, borderRadius: 8,
                      left: buy ? '50%' : `${50 - frac * t}%`,
                      width: `${frac * t}%`,
                      background: buy ? C.up : C.down, opacity: 0.92,
                    }} />
                    <span style={{
                      position: 'absolute', top: 2, fontSize: 22, fontWeight: 800,
                      color: buy ? C.up : C.down,
                      [buy ? 'left' : 'right']: `${50 + frac * t + 2}%`,
                      whiteSpace: 'nowrap',
                    } as React.CSSProperties}>
                      {`${buy ? '+' : '-'}${fmtNum(Math.abs(net))}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, color: C.muted }}>
          <span>{el.dataAsOf ? `بيانات ${el.dataAsOf}` : ''}</span>
          {typeof el.turnover === 'number' && Number.isFinite(el.turnover) && (
            <span>{`إجمالي التداول ${fmtNum(el.turnover)} ${el.currency || 'EGP'}`}</span>
          )}
        </div>
      </PanelBox>
    </Panel>
  );
};

// ── 3) بطاقة السهم ───────────────────────────────────────────────────
const StockCardView: React.FC<{ el: AdStockCardElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const change = typeof el.changePct === 'number' && Number.isFinite(el.changePct) ? el.changePct : null;
  const score = typeof el.liquidityScore === 'number' && Number.isFinite(el.liquidityScore) ? el.liquidityScore : null;
  const price = typeof el.price === 'number' && Number.isFinite(el.price) ? el.price : null;
  const barT = score === null ? 0 : Math.max(0, Math.min(1, (frame - 10) / 20));
  const pop = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 13 } });
  return (
    <Panel el={el}>
      <PanelBox pad={30}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 42, fontWeight: 900, color: C.text, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{el.nameAr}</span>
          <span style={{ fontSize: 24, fontWeight: 800, color: C.teal, background: `${C.teal}1a`, borderRadius: 10, padding: '5px 16px' }}>{el.ticker}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 16 }}>
          {price !== null && <span style={{ fontSize: 58, fontWeight: 900, color: C.text, fontFamily: FONT }}>{fmtNum(price)}</span>}
          {change !== null && (
            <span style={{
              fontSize: 30, fontWeight: 900, color: pctColor(change),
              transform: `scale(${0.8 + pop * 0.2})`, display: 'inline-block',
            }}>
              {`${change >= 0 ? '▲' : '▼'} ${fmtPct(change)}`}
            </span>
          )}
        </div>
        {score !== null && (
          <div style={{ marginTop: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, fontWeight: 700, color: C.muted, marginBottom: 8 }}>
              <span>درجة السيولة</span><span style={{ color: C.upSoft }}>{Math.round(score)}/100</span>
            </div>
            <div style={{ height: 16, borderRadius: 8, background: C.edge, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${Math.max(0, Math.min(100, score)) * barT}%`, background: `linear-gradient(90deg, ${C.up}, ${C.upSoft})`, borderRadius: 8 }} />
            </div>
          </div>
        )}
        <div style={{ marginTop: 'auto', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {el.sector && <span style={{ fontSize: 20, fontWeight: 700, color: C.muted, background: `${C.edge}88`, borderRadius: 8, padding: '5px 14px' }}>{el.sector}</span>}
          {typeof el.rrRatio === 'number' && Number.isFinite(el.rrRatio) && (
            <span style={{ fontSize: 20, fontWeight: 800, color: C.amber, background: `${C.amber}1a`, borderRadius: 8, padding: '5px 14px' }}>{`عائد/مخاطرة ${el.rrRatio.toFixed(1)}`}</span>
          )}
        </div>
      </PanelBox>
    </Panel>
  );
};

// ── 4) شارة البودكاست ────────────────────────────────────────────────
const PodPill: React.FC<{ active: boolean; label: string; frame: number; base: number }> =
({ active, label, frame, base }) => (
  <div style={{
    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
    background: active ? `${C.teal}26` : `${C.panel}cc`, borderRadius: 999,
    border: `2px solid ${active ? C.teal : C.edge}`, padding: '12px 18px',
    transform: active ? 'scale(1.04)' : 'scale(1)', opacity: active ? 1 : 0.6,
    transition: 'none',
  }}>
    <span style={{ fontSize: 26 }}>🎙️</span>
    <span style={{ fontSize: 26, fontWeight: 900, color: active ? C.teal : C.muted }}>{label}</span>
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 26 }}>
      {Array.from({ length: 5 }, (_, i) => {
        const h = active ? 6 + Math.abs(Math.sin(frame * 0.35 + base + i * 1.3)) * 20 : 6;
        return <div key={i} style={{ width: 4, height: h, borderRadius: 2, background: active ? C.teal : C.edge }} />;
      })}
    </div>
  </div>
);

const PodcastBadgeView: React.FC<{ el: AdPodcastBadgeElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  return (
    <Panel el={el} style={{ pointerEvents: 'none' }}>
      <div style={{ display: 'flex', gap: 14, width: '100%', height: '100%', alignItems: 'stretch' }}>
        <PodPill active={el.speaker === 'host_m'} label={el.labelM || 'مذيع'} frame={frame} base={0} />
        <PodPill active={el.speaker === 'host_f'} label={el.labelF || 'مذيعة'} frame={frame} base={2.1} />
      </div>
    </Panel>
  );
};

// ── الرندر الموحد ────────────────────────────────────────────────────
/** يرسم أي عنصر بيانات (data-*) — يُستدعى من SceneView في GenericAdReel. */
export const DataWidgetRenderer: React.FC<{ el: AdDataWidgetElement }> = ({ el }) => {
  switch (el.type) {
    case 'data-candlestick': return <CandlestickView el={el} />;
    case 'data-investor-flow': return <InvestorFlowView el={el} />;
    case 'data-stock-card': return <StockCardView el={el} />;
    case 'data-podcast-badge': return <PodcastBadgeView el={el} />;
    case 'data-walkthrough': return <WalkthroughView el={el} />;
    default: return null;
  }
};
