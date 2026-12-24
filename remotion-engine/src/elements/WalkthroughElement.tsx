/**
 * WalkthroughElement.tsx — عنصر «الجولة الحية» (Wave 5B — Zoom Follows the Click).
 * ==============================================================================
 * نمط Screen-Studio: لقطات المنصة المسجّلة بعقد Wave 5A (walkthrough_manifest.json)
 * داخل إطار جهاز فخم بزوايا دائرية وظل ناعم على خلفية داكنة، مع كاميرا زوم/بان
 * سلسة (spring) تتجه تلقائياً نحو إحداثيات النقر cursor بمعامل zoom (افتراضي
 * 1.55) ثم تعود بنعومة، وماوس متجهي ينزلق لنقطة النقر، وحلقة نقر نابضة بلون
 * teal عند click_ripple.
 *
 * حتمي 100%: بلا Math.random ولا fetch — كل حركة دالة صريحة في frame.
 * Rule 27: خطوة بلا لقطة أو جولة بلا خطوات = حالة صريحة ظاهرة (لا اختلاق).
 * Rule 30: teal فقط للتمييز — RTL بخط Cairo.
 */
import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { AdDataWidgetBase, AdWalkthroughElement, AdWalkthroughStep } from './data-element-types';

const FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";
const C = { teal: '#2dd4bf', panel: '#0b1220', edge: '#1e293b', text: '#f8fafc', amber: '#f59e0b' } as const;
const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// ── رياضيات الكاميرا (نقية 100% — قابلة للاختبار مباشرة بلا React) ────
export interface WalkthroughCameraInput {
  /** الفريم المحلي داخل الخطوة */
  stepFrame: number;
  /** مدة الخطوة بفريمات */
  durationFrames: number;
  fps: number;
  /** معامل الزوم المستهدف (يُقص 1..3) */
  zoom: number;
  cursor: { x: number; y: number } | null | undefined;
  /** موضع النقر بالبكسل داخل صندوق الشاشة المعروض */
  px: number;
  py: number;
  screenW: number;
  screenH: number;
}
export interface WalkthroughCamera {
  scale: number;
  tx: number;
  ty: number;
  /** موضع النقرة بعد تحويل الكاميرا (للماوس والحلقة — يركبان الزوم) */
  cx: number;
  cy: number;
}

/** قصّ الإزاحة داخل حدود الصورة المكبّرة — لا خلفية مكشوفة أبداً. */
const clampT = (t: number, size: number, s: number): number =>
  Math.min(0, Math.max(size * (1 - s), t));

/** كاميرا «Zoom Follows the Click»: صعود spring نحو النقرة ثم عودة ناعمة عند
 *  آخر الخطوة. بلا نقرة → مقياس 1 دائماً. البان مزاح للنقطة نحو مركز الشاشة
 *  بحدود حواف الصورة (عقد Wave 5A: cursor بإحداثيات viewport المطلقة). */
export function computeWalkthroughCamera(inp: WalkthroughCameraInput): WalkthroughCamera {
  const { stepFrame, durationFrames: D, fps, screenW: W, screenH: H, px, py } = inp;
  if (!inp.cursor || D <= 0) return { scale: 1, tx: 0, ty: 0, cx: px, cy: py };
  const z = Math.max(1, Math.min(3, inp.zoom || 1.55));
  const rise = spring({ frame: Math.max(0, stepFrame), fps, config: { damping: 15, mass: 0.8 } });
  const back = interpolate(stepFrame, [D * 0.68, Math.max(D * 0.68 + 1, D - 2)], [0, 1], CL);
  const scale = 1 + (z - 1) * Math.min(1, rise * 1.1) * (1 - back);
  const k = z > 1 ? (scale - 1) / (z - 1) : 0;
  const tx = clampT((W / 2 - px * scale) * k, W, scale);
  const ty = clampT((H / 2 - py * scale) * k, H, scale);
  return { scale, tx, ty, cx: px * scale + tx, cy: py * scale + ty };
}

/** يحل مسار اللقطة: walkthroughs/… → staticFile (أو URL كامل) — وإلا فمرفوض (Rule 27). */
const resolveShot = (p?: string): string | undefined => {
  if (!p || p.includes('..')) return undefined;
  if (p.startsWith('http://') || p.startsWith('https://') || p.startsWith('/')) return p;
  return p.startsWith('walkthroughs/') ? staticFile(p) : undefined;
};

/** غلاف الموضع/الدخول/التريم — نفس عقد Panel في DataWidgetElements (نسخة معزولة
 *  لمنع الاستيراد الدائري: DataWidgetElements يستورد WalkthroughView من هنا). */
const Shell: React.FC<{ el: AdDataWidgetBase; children: React.ReactNode }> = ({ el, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = Math.max(0, frame - (el.delay || 0));
  const e = el.entrance || 'fade';
  let opacity = 1;
  let transform = 'none';
  if (e !== 'none') {
    if (e === 'rise') {
      opacity = interpolate(f, [0, 10], [0, 1], CL);
      transform = `translateY(${interpolate(f, [0, 12], [46, 0], CL)}px)`;
    } else if (e === 'pop') {
      const s = spring({ frame: f, fps, config: { damping: 12 } });
      opacity = Math.min(1, s * 1.2);
      transform = `scale(${0.86 + s * 0.14})`;
    } else {
      opacity = interpolate(f, [0, 8], [0, 1], CL);
    }
  }
  if (el.visibleFrames != null && frame >= (el.delay || 0) + el.visibleFrames) return null;
  return (
    <div dir="rtl" style={{
      position: 'absolute', left: el.x, top: el.y, width: el.width, height: el.height,
      opacity: opacity * (el.opacity ?? 1), transform, fontFamily: FONT,
    }}>{children}</div>
  );
};

/** ماوس متجهي (Vector Cursor) — سهم نظيف بظل ناعم فوق اللقطة. */
const CursorSvg: React.FC<{ x: number; y: number; opacity: number }> = ({ x, y, opacity }) => (
  <svg width={44} height={44} viewBox="0 0 24 24" style={{
    position: 'absolute', left: x - 4, top: y - 2, opacity,
    filter: 'drop-shadow(0 3px 8px rgba(0,0,0,0.55))', pointerEvents: 'none',
  }}>
    <path d="M4 2 L4 19 L9.2 14.6 L12.4 21.6 L15.3 20.2 L12.2 13.4 L19 13 Z"
      fill="#f8fafc" stroke="#0b1220" strokeWidth={1.2} />
  </svg>
);

/** الخطوة الفعّالة: لقطة سابقة (كروس فيد) + لقطة حالية بكاميرا الزوم/البان
 *  + حلقتا نقر نابضتان teal + ماوس متجهي ينزلق للنقرة + كابشن الخطوة. */
const StepScreen: React.FC<{
  el: AdWalkthroughElement;
  step: AdWalkthroughStep;
  prev: AdWalkthroughStep | null;
  stepFrame: number;
  durationFrames: number;
  screen: { w: number; h: number; left: number; top: number };
}> = ({ el, step, prev, stepFrame, durationFrames, screen }) => {
  const { fps } = useVideoConfig();
  const vpW = el.viewport?.width || 0;
  const vpH = el.viewport?.height || 0;
  // إحداثيات النقر نسبةً لصندوق الشاشة (viewport التسجيل → البكسل المعروض)
  const px = step.cursor && vpW > 0
    ? Math.min(1, Math.max(0, step.cursor.x / vpW)) * screen.w : screen.w / 2;
  const py = step.cursor && vpH > 0
    ? Math.min(1, Math.max(0, step.cursor.y / vpH)) * screen.h : screen.h / 2;
  const cam = computeWalkthroughCamera({
    stepFrame, durationFrames, fps, zoom: step.zoom ?? el.defaultZoom ?? 1.55,
    cursor: step.cursor, px, py, screenW: screen.w, screenH: screen.h,
  });
  const shot = resolveShot(step.image);
  const prevShot = resolveShot(prev?.image);
  const curOpacity = prev ? interpolate(stepFrame, [0, 7], [0, 1], CL) : 1;
  const glide = spring({ frame: Math.max(0, stepFrame), fps, config: { damping: 14 } });
  const cursorOpacity = step.cursor ? interpolate(stepFrame, [0, 4], [0, 1], CL) : 0;
  const capOpacity = interpolate(stepFrame, [4, 12], [0, 1], CL);
  return (
    <div style={{
      position: 'absolute', left: screen.left, top: screen.top, width: screen.w, height: screen.h,
      borderRadius: 30, overflow: 'hidden', background: '#000',
      boxShadow: 'inset 0 0 0 1.5px rgba(45,212,191,0.16)',
    }}>
      {prevShot && <Img src={prevShot} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'fill' }} />}
      {shot ? (
        <Img src={shot} style={{
          position: 'absolute', width: '100%', height: '100%', objectFit: 'fill', opacity: curOpacity,
          transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`, transformOrigin: '0 0',
        }} />
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 26, fontWeight: 800, color: C.amber, textAlign: 'center', padding: 20 }}>
            لقطة الخطوة غير موجودة — أعد التسجيل (Rule 27)
          </span>
        </div>
      )}
      {/* حلقتا نقر نابضتان (Click Ripple بلون teal) بعد وصول الماوس */}
      {step.click_ripple && step.cursor && [0, 9].map(off => {
        const t = Math.max(0, Math.min(1, (stepFrame - 10 - off) / 18));
        if (t <= 0 || t >= 1) return null;
        const r = 8 + t * 26;
        return <div key={off} style={{
          position: 'absolute', left: cam.cx - r, top: cam.cy - r, width: r * 2, height: r * 2,
          borderRadius: '50%', border: `3px solid ${C.teal}`, opacity: (1 - t) * 0.9,
        }} />;
      })}
      {step.cursor && <CursorSvg x={cam.cx + (1 - glide) * 80} y={cam.cy + (1 - glide) * 60} opacity={cursorOpacity} />}
      {step.caption_ar && (
        <div style={{
          position: 'absolute', bottom: 16, left: 14, right: 14, opacity: capOpacity,
          background: 'rgba(2,6,12,0.74)', borderRadius: 14, padding: '10px 16px', textAlign: 'center',
        }}>
          <span style={{ fontSize: 24, fontWeight: 700, color: C.text }}>{step.caption_ar}</span>
        </div>
      )}
    </div>
  );
};

/** الجولة الحية كاملة — الخطوات تتابعياً على الخط الزمني، وآخر خطوة تُعلَّق عند النهاية. */
export const WalkthroughView: React.FC<{ el: AdWalkthroughElement }> = ({ el }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeline = React.useMemo(() => {
    let from = 0;
    return (el.steps || []).map(step => {
      const dur = Math.max(6, Math.round((step.duration_sec ?? 1.5) * fps));
      const entry = { step, from, dur };
      from += dur;
      return entry;
    });
  }, [el.steps, fps]);
  if (!timeline.length) {
    // Rule 27 — جولة بلا خطوات مسجّلة: حالة صريحة ظاهرة، لا لقطة مختلقة
    return (
      <Shell el={el}>
        <div style={{
          width: '100%', height: '100%', background: C.panel, borderRadius: 44,
          border: `1.5px solid ${C.edge}`, boxShadow: '0 26px 80px rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <span style={{ fontSize: 30, fontWeight: 800, color: C.amber, textAlign: 'center', padding: 24 }}>
            جولة بلا خطوات مسجّلة — سجّل الجولة أولاً (Wave 5A)
          </span>
        </div>
      </Shell>
    );
  }
  const total = timeline.reduce((a, t) => a + t.dur, 0);
  const frameC = Math.min(Math.max(0, frame), total - 1);
  let idx = 0;
  for (let i = 0; i < timeline.length; i++) if (frameC >= timeline[i].from) idx = i;
  const active = timeline[idx];
  const prev = idx > 0 ? timeline[idx - 1].step : null;
  // إطار الجهاز: الشاشة تحافظ على نسبة viewport التسجيل (مطابقة كاملة لإحداثيات النقر)
  const bezel = Math.max(10, Math.round(Math.min(el.width, el.height) * 0.03));
  const availW = Math.max(40, el.width - bezel * 2);
  const availH = Math.max(40, el.height - bezel * 2);
  const vpW = el.viewport?.width || 0;
  const vpH = el.viewport?.height || 0;
  const aspect = vpW > 0 && vpH > 0 ? vpW / vpH : availW / availH;
  let sw = availW;
  let sh = sw / aspect;
  if (sh > availH) { sh = availH; sw = sh * aspect; }
  const screen = { w: sw, h: sh, left: (el.width - sw) / 2, top: (el.height - sh) / 2 };
  return (
    <Shell el={el}>
      <div style={{
        position: 'relative', width: '100%', height: '100%',
        background: `linear-gradient(160deg, ${C.panel}, #060d18)`,
        borderRadius: 44, border: `1.5px solid ${C.edge}`, boxShadow: '0 26px 80px rgba(0,0,0,0.6)',
      }}>
        <StepScreen el={el} step={active.step} prev={prev}
          stepFrame={frameC - active.from} durationFrames={active.dur} screen={screen} />
        {el.title && (
          <div style={{
            position: 'absolute', top: 10, right: 14, maxWidth: Math.max(120, sw - 40),
            background: 'rgba(2,6,12,0.72)', borderRadius: 10, padding: '6px 14px',
          }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: C.teal }}>{el.title}</span>
          </div>
        )}
      </div>
    </Shell>
  );
};

export default WalkthroughView;
