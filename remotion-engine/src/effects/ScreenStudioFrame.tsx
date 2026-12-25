/**
 * ScreenStudioFrame.tsx — إطار Screen-Studio السينمائي (Wave 3 — مُخرَج 3.4).
 * ============================================================================
 * نمط Apple/OpenScreen: لقطة أو فيديو مشروعك (من Wave 2 live_capture) داخل
 * نافذة استوديو أنيقة — خلفية متدرجة داكنة ناعمة (emerald/teal/zinc)، إطار
 * نافذة macOS بزوايا دائرية وشريط رأس بثلاث نقاط (بألوان الهوية المسموحة)،
 * ظل عميق، دخول spring ناعم، وزوم فيزيائي «Zoom Follows the Click» على
 * إحداثيات walkthrough_manifest.json + مؤشر نقرة ناعم متحرك.
 *
 * الرياضيات الكاميرا مُعاد استخدامها كانونياً من WalkthroughElement
 * (computeWalkthroughCamera — Rule 28: لا نسخة ثانية من أي دالة مشتركة).
 * حتمي 100% — بلا Math.random ولا fetch. Rule 27: بلا صورة/فيديو = حالة
 * انتظار صادقة، ولا يُستبدل المحتوى أبداً بمحتوى مختلق.
 */
import React from 'react';
import {
  AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import { computeWalkthroughCamera } from '../elements/WalkthroughElement';
import type { ScreenFocus } from '../schemas/scene.schema';

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_STACK = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";
// نقاط النافذة الثلاث — بألوان الهوية المسموحة حصراً (rose/amber/emerald)
const DOT_COLORS = ['#fb7185', '#fbbf24', '#34d399'] as const;

export interface ScreenStudioFrameProps {
  /** الصورة (PNG/JPG) أو الفيديو (MP4/WEBM) — مسار staticFile أو URL كامل. */
  imageUrl?: string;
  /** عنوان النافذة (اسم المشروع/الصفحة). */
  title?: string;
  /** نص ثانوي أسفل النافذة. */
  subtext?: string;
  /** لون التمييز (من لوحة SceneReel). */
  accent?: string;
  /** تركيز الزوم + نقاط النقر من walkthrough_manifest.json. */
  focus?: ScreenFocus;
  /** لون الخلفية الأساسي (من لوحة SceneReel). */
  background?: string;
}

/** يحل مسار الوسيط: مسار نسبي → staticFile، أو URL/مسار مطلق كما هو. */
function resolveMedia(src?: string): string | undefined {
  if (!src || src.includes('..')) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

const isVideoSrc = (src?: string): boolean =>
  Boolean(src && /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(src));

/** المؤشر الناعم: نقطة بيضاء بحلقة توهج — تنزلق لنقطة النقر بنعومة. */
const SoftCursor: React.FC<{ x: number; y: number; opacity: number; rippleT: number }> = ({
  x, y, opacity, rippleT,
}) => (
  <React.Fragment>
    {rippleT > 0 && rippleT < 1 && (
      <div style={{
        position: 'absolute', left: x - rippleT * 30, top: y - rippleT * 30,
        width: rippleT * 60, height: rippleT * 60, borderRadius: '50%',
        border: '3px solid #fbbf24', opacity: (1 - rippleT) * 0.9,
        pointerEvents: 'none',
      }} />
    )}
    <div style={{
      position: 'absolute', left: x - 9, top: y - 9, width: 18, height: 18,
      borderRadius: '50%', background: '#fafafa',
      boxShadow: '0 0 0 4px rgba(250,250,250,0.25), 0 4px 14px rgba(0,0,0,0.55)',
      opacity, pointerEvents: 'none',
    }} />
  </React.Fragment>
);

export const ScreenStudioFrame: React.FC<ScreenStudioFrameProps> = ({
  imageUrl, title, subtext, accent = '#34d399', focus, background = '#09090b',
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();

  // ── الدخول: spring ناعم (سقوط النافذة من أعلى قليلاً مع تلاشٍ) ──
  const enter = spring({ frame, fps, config: { damping: 18, mass: 0.9 } });
  const enterY = interpolate(enter, [0, 1], [36, 0], CL);
  const enterScale = interpolate(enter, [0, 1], [0.94, 1], CL);

  // ── الكاميرا: Zoom Follows the Click (الرياضيات كانونية من WalkthroughElement)
  const zoom = Math.max(1, Math.min(3, focus?.zoom ?? 1.6));
  const fx = Math.max(0, Math.min(1, focus?.x ?? 0.5));
  const fy = Math.max(0, Math.min(1, focus?.y ?? 0.5));
  // صندوق الشاشة الداخلي الفعلي: النافذة 0.84×width ناقص الهوامش 2×(0.008×width)
  const screenW = width * 0.824;
  const screenH = height * 0.52;
  const cam = computeWalkthroughCamera({
    stepFrame: frame, durationFrames: durationInFrames, fps, zoom,
    cursor: focus ? { x: fx, y: fy } : undefined,
    px: fx * screenW, py: fy * screenH, screenW, screenH,
  });

  // ── المؤشر المتحرك على نقاط النقر (walkthrough_manifest.json) ──
  const clicks = focus?.clicks ?? [];
  const elapsedSec = frame / fps;
  let cursorX = fx * screenW;
  let cursorY = fy * screenH;
  let cursorOpacity = clicks.length ? interpolate(frame, [6, 12], [0, 1], CL) : 0;
  let rippleT = 0;
  if (clicks.length) {
    // نقطة النقر الحالية: آخر نقرة وصلنا إليها — انتقال انزلاقي ناعم نحوها
    let target = 0;
    for (let i = 0; i < clicks.length; i++) {
      if (elapsedSec >= clicks[i].atSec) target = i;
    }
    const at = clicks[target];
    const t0 = Math.floor(at.atSec * fps);
    const glide = spring({ frame: Math.max(0, frame - t0), fps, config: { damping: 16, mass: 0.6 } });
    const prev = target > 0 ? clicks[target - 1] : { x: fx, y: fy, atSec: 0 };
    const fromX = prev.x * screenW;
    const fromY = prev.y * screenH;
    cursorX = interpolate(glide, [0, 1], [fromX, at.x * screenW], CL);
    cursorY = interpolate(glide, [0, 1], [fromY, at.y * screenH], CL);
    // حلقة النقر تتنفس عند الوصول لكل نقطة
    rippleT = Math.max(0, (frame - t0) / 16);
    // نقطة التركيز الثابتة بلا نقرات صريحة → المؤشر بلا حلقة
    if (clicks.length === 1 && clicks[0].atSec === 0 && frame < 8) rippleT = 0;
  }

  const media = resolveMedia(imageUrl);
  const video = isVideoSrc(media);

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(${Math.round(width * 1.1)}px ${Math.round(height * 0.7)}px at 50% -8%, rgba(16,185,129,0.16), transparent 70%),`
        + `radial-gradient(${Math.round(width * 0.9)}px ${Math.round(height * 0.6)}px at 88% 108%, rgba(20,184,166,0.13), transparent 70%), ${background}`,
      fontFamily: FONT_STACK, alignItems: 'center', justifyContent: 'center',
    }}>
      {/* النافذة — إطار macOS/Studio بظل عميق */}
      <div style={{
        width: width * 0.84, transform: `translateY(${enterY}px) scale(${enterScale})`,
        opacity: Math.min(1, enter * 1.4), borderRadius: Math.round(width * 0.016),
        overflow: 'hidden', background: '#0c0f14',
        border: '1px solid rgba(255,255,255,0.10)',
        boxShadow: '0 40px 90px rgba(0,0,0,0.65), 0 14px 34px rgba(0,0,0,0.5)',
      }}>
        {/* شريط الرأس: ثلاث نقاط + العنوان */}
        <div style={{
          height: Math.round(height * 0.05), display: 'flex', alignItems: 'center',
          padding: `0 ${Math.round(width * 0.018)}px`, gap: Math.round(width * 0.008),
          background: 'rgba(255,255,255,0.04)', borderBottom: '1px solid rgba(255,255,255,0.07)',
        }}>
          {DOT_COLORS.map((c) => (
            <div key={c} style={{ width: Math.round(height * 0.016), height: Math.round(height * 0.016), borderRadius: '50%', background: c, opacity: 0.95 }} />
          ))}
          {title && (
            <span style={{
              marginLeft: 'auto', marginRight: 'auto', color: '#a1a1aa',
              fontSize: Math.round(height * 0.018), fontWeight: 700,
              overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', maxWidth: '70%',
            }}>{title}</span>
          )}
        </div>
        {/* صندوق الشاشة — الزوم يُطبّق داخله (بلا خلفية مكشوفة) */}
        <div style={{
          position: 'relative', height: height * 0.52, overflow: 'hidden',
          background: '#000', margin: Math.round(width * 0.008),
          borderRadius: Math.round(width * 0.008),
        }}>
          {media ? (
            video ? (
              <OffthreadVideo src={media} style={{
                position: 'absolute', width: '100%', height: '100%', objectFit: 'contain',
                transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`,
                transformOrigin: '0 0',
              }} />
            ) : (
              <Img src={media} style={{
                position: 'absolute', width: '100%', height: '100%', objectFit: 'contain',
                transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.scale})`,
                transformOrigin: '0 0',
              }} />
            )
          ) : (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ color: '#fbbf24', fontSize: Math.round(height * 0.024), fontWeight: 800, textAlign: 'center', padding: 24 }}>
                لا وسط ملتقط للمشهد — اربط لقطة/فيديو من «مشاريعي والمصادر» (Rule 27)
              </span>
            </div>
          )}
          <SoftCursor x={cursorX} y={cursorY} opacity={cursorOpacity} rippleT={rippleT} />
        </div>
        {/* النص الثانوي داخل النافذة (فوتر) — يترك منطقة الكاريوكي السفلية حرة */}
        {subtext && (
          <div style={{
            padding: `${Math.round(height * 0.008)}px ${Math.round(width * 0.02)}px ${Math.round(height * 0.014)}px`,
            textAlign: 'center', color: '#d4d4d8',
            fontSize: Math.round(height * 0.02), fontWeight: 700,
            opacity: interpolate(frame, [8, 20], [0, 1], CL),
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>{subtext}</div>
        )}
      </div>
      {/* شريط تمييز سفلي بلون البراند — توقيع بصري خفيف */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: 6,
        background: `linear-gradient(90deg, transparent, ${accent}66, transparent)`,
        opacity: interpolate(frame, [0, 15], [0, 1], CL),
      }} />
    </AbsoluteFill>
  );
};
