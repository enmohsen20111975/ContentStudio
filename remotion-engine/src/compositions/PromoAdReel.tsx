/**
 * PromoAdReel.tsx — Promotional ad composition (1080×1920 vertical).
 * ============================================================
 * يعرض مواد GLMinvestment الحقيقية (لقطات شاشة الرادار، بيانات الأسهم
 * المكتشفة) وليس نصوصاً متحركة فقط. التعليق الصوتي إلزامي. الترجمة متزامنة
 * مع الصوت. الموسيقى (عند تفعيلها) بمستوى مضبوط لا يغطي التعليق.
 *
 * Scenes (configurable via props):
 *   1. Hook (logo + headline + subheadline)
 *   2. Body (feature points مع لقطات شاشة حقيقية قابلة للقراءة على الموبايل)
 *   3. CTA (call to action + URL + disclaimer)
 *
 * Safe Areas (TikTok/Reels): النصوص داخل المنطقة الآمنة (~135px أعلى/أسفل).
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';

// ── Types ────────────────────────────────────────────────────────────
export interface SubtitleCue { start: number; end: number; text: string; }
export interface AdScene {
  headline: string;
  subtext?: string;
  imageUrl?: string;       // اسم ملف في public/ (يُحل عبر staticFile) أو URL كامل
  /** شارة اختيارية فوق الصورة (مثال: "جلسة 2026-12-10") لتتبع مصدر البيانات */
  imageBadge?: string;
}
// type alias — قيد Record<string, unknown> في <Composition>
export type PromoAdReelProps = {
  brandName: string;
  logoUrl: string;
  headline: string;
  subheadline?: string;
  scenes: AdScene[];
  ctaText: string;
  ctaUrl: string;
  disclaimer?: string;
  // التعليق الصوتي إلزامي في خط الإنتاج (produce_ad.py + API يتحققان منه).
  // النوع اختياري فقط لعرض الاستوديو؛ الرندر الفعلي يمرّره دائماً.
  voiceoverUrl?: string;
  voiceoverDurationSec?: number; // مدة الصوت الفعلية (ffprobe) للتزامن
  bgMusicUrl?: string;           // ملف موسيقى في public/ — يُفعَّل فقط عند وجوده فعلياً
  bgMusicVolume?: number;        // 0..1 — افتراضي 0.15 (لا يغطي التعليق)
  subtitles: SubtitleCue[];
  durationInFrames: number;
  bgColor?: string;
  bgGradient?: string;
  accentColor?: string;
  textColor?: string;
}

const DEFAULTS = {
  bgColor: '#060d18', bgGradient: '#0f172a',
  accentColor: '#2dd4bf', textColor: '#f8fafc',
  muted: '#94a3b8', dim: '#64748b',
};

/** يحل مسار الصورة: اسم ملف بسيط → staticFile، أو URL كامل كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

// ── Main Composition ─────────────────────────────────────────────────
export const PromoAdReel: React.FC<PromoAdReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = { ...DEFAULTS, bgMusicVolume: 0.15, ...props };
  const musicVol = Math.max(0, Math.min(0.25, Number(p.bgMusicVolume) || 0.15));

  const logoUrl = resolveImg(p.logoUrl);

  // Timeline: hook (0-15%) → body scenes (15-75%) → CTA (75-100%)
  const hookEnd = Math.round(durationInFrames * 0.15);
  const bodyEnd = Math.round(durationInFrames * 0.75);
  const ctaStart = bodyEnd;
  const sceneCount = Math.max(1, p.scenes.length);
  const sceneDur = Math.round((bodyEnd - hookEnd) / sceneCount);

  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${p.bgColor}, ${p.bgGradient})` }}>
      {/* التعليق الصوتي إلزامي — يُحمَّل دائماً */}
      {p.voiceoverUrl && <Audio src={resolveImg(p.voiceoverUrl)} />}
      {/* الموسيقى: تُفعَّل فقط عند وجود ملف فعلي — لا ندّعي Audio Mixing غير منفذ */}
      {p.bgMusicUrl && <Audio src={resolveImg(p.bgMusicUrl)} volume={musicVol} />}

      {/* Subtitles overlay (داخل المنطقة الآمنة السفلية) */}
      <SubtitleOverlay subtitles={p.subtitles} fps={fps} accentColor={p.accentColor} textColor={p.textColor} />

      {/* Scene 1: Hook */}
      <Sequence from={0} durationInFrames={hookEnd}>
        <HookScene logoUrl={logoUrl} brandName={p.brandName} headline={p.headline}
          subheadline={p.subheadline} accentColor={p.accentColor} textColor={p.textColor} frame={frame} fps={fps} />
      </Sequence>

      {/* Scene 2: Body (feature scenes مع لقطات حقيقية) */}
      {p.scenes.map((scene, i) => (
        <Sequence key={i} from={hookEnd + i * sceneDur} durationInFrames={sceneDur}>
          <BodyScene scene={scene} frame={frame - (hookEnd + i * sceneDur)} fps={fps}
            accentColor={p.accentColor} textColor={p.textColor} index={i} />
        </Sequence>
      ))}

      {/* Scene 3: CTA */}
      <Sequence from={ctaStart} durationInFrames={durationInFrames - ctaStart}>
        <CTAScene ctaText={p.ctaText} ctaUrl={p.ctaUrl} disclaimer={p.disclaimer}
          accentColor={p.accentColor} textColor={p.textColor} frame={frame - ctaStart} fps={fps} />
      </Sequence>
    </AbsoluteFill>
  );
};

// ── Subtitle Overlay (تزامن مع الصوت) ────────────────────────────────
const SubtitleOverlay: React.FC<{
  subtitles: SubtitleCue[]; fps: number; accentColor: string; textColor: string;
}> = ({ subtitles, fps, accentColor, textColor }) => {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;
  const active = subtitles.find(s => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;
  const fadeIn = interpolate(currentSec - active.start, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const opacity = Math.min(fadeIn, fadeOut);
  return (
    // paddingBottom 360 يضع الترجمة فوق المنطقة الآمنة السفلية لـ TikTok/Reels
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 360, pointerEvents: 'none' }}>
      <div style={{
        opacity,
        background: 'rgba(0,0,0,0.72)', borderRadius: 14, padding: '12px 26px',
        maxWidth: '86%', textAlign: 'center',
        border: `1px solid ${accentColor}33`,
      }}>
        <span style={{ fontSize: 36, fontWeight: 800, color: textColor, fontFamily: "'Cairo','Noto Sans Arabic',system-ui", lineHeight: 1.4 }}>
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};

// ── Hook Scene ───────────────────────────────────────────────────────
const HookScene: React.FC<any> = ({ frame, fps, logoUrl, brandName, headline, subheadline, accentColor, textColor }) => {
  const logoScale = spring({ frame, fps, config: { damping: 10 } });
  const titleY = interpolate(frame, [10, 30], [30, 0], { extrapolateLeft: 'clamp' });
  const titleOpacity = interpolate(frame, [10, 25], [0, 1], { extrapolateLeft: 'clamp' });
  const subOpacity = interpolate(frame, [20, 40], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 18, padding: '160px 40px' }}>
      {logoUrl && <Img src={logoUrl} style={{ transform: `scale(${logoScale})`, width: 130, height: 130, borderRadius: 22, objectFit: 'cover' }} />}
      <div style={{ fontSize: 38, fontWeight: 900, color: accentColor, opacity: titleOpacity, transform: `translateY(${titleY}px)` }}>{brandName}</div>
      <div style={{ opacity: titleOpacity, fontSize: 46, fontWeight: 800, color: textColor, textAlign: 'center', maxWidth: '86%', lineHeight: 1.3 }}>{headline}</div>
      {subheadline && <div style={{ opacity: subOpacity, fontSize: 30, color: DEFAULTS.muted, textAlign: 'center' }}>{subheadline}</div>}
    </AbsoluteFill>
  );
};

// ── Body Scene (يعرض لقطات الشاشة الحقيقية بشكل قابل للقراءة على الموبايل) ──
const BodyScene: React.FC<any> = ({ scene, frame, fps, accentColor, textColor, index }) => {
  const enter = spring({ frame, fps, config: { damping: 14 } });
  const opacity = interpolate(enter, [0, 1], [0, 1]);
  const imgUrl = resolveImg(scene.imageUrl);

  if (imgUrl) {
    // مشهد بصورة حقيقية: الصورة كبيرة قابلة للقراءة + شارة المصدر + عنوان علوي بتدرّج
    const imgScale = interpolate(enter, [0, 1], [1.04, 1]);
    const badgeOpacity = interpolate(frame, [12, 26], [0, 1], { extrapolateLeft: 'clamp' });
    return (
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', padding: '150px 28px 360px' }}>
        {/* العنوان أعلى الصورة داخل المنطقة الآمنة */}
        <div style={{ opacity, textAlign: 'center', marginBottom: 18 }}>
          <div style={{ fontSize: 38, fontWeight: 800, color: accentColor, lineHeight: 1.3 }}>{scene.headline}</div>
        </div>
        {/* إطار الصورة الحقيقية — عرض كبير مع إطار وزوايا */}
        <div style={{ opacity, transform: `scale(${imgScale})`, position: 'relative', width: '100%', maxWidth: 980, borderRadius: 18, overflow: 'hidden', border: `2px solid ${accentColor}55`, boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }}>
          <Img src={imgUrl} style={{ width: '100%', height: 'auto', maxHeight: 1180, objectFit: 'cover', display: 'block' }} />
          {/* شارة المصدر فوق الصورة (تتبع البيانات) */}
          {scene.imageBadge && (
            <div style={{ opacity: badgeOpacity, position: 'absolute', top: 12, left: 12, background: 'rgba(0,0,0,0.7)', borderRadius: 8, padding: '6px 14px', border: `1px solid ${accentColor}44` }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: accentColor, fontFamily: "'Cairo',system-ui" }}>{scene.imageBadge}</span>
            </div>
          )}
        </div>
        {scene.subtext && (
          <div style={{ opacity, marginTop: 14, fontSize: 26, color: textColor, textAlign: 'center', maxWidth: '88%', lineHeight: 1.4 }}>{scene.subtext}</div>
        )}
      </AbsoluteFill>
    );
  }

  // مشهد نصي فقط
  const x = interpolate(enter, [0, 1], [60, 0]);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 20, padding: '160px 40px 360px' }}>
      <div style={{ opacity, transform: `translateX(${x}px)`, textAlign: 'center' }}>
        <div style={{ fontSize: 38, fontWeight: 800, color: accentColor, marginBottom: 8 }}>{scene.headline}</div>
        {scene.subtext && <div style={{ fontSize: 26, color: textColor, lineHeight: 1.4 }}>{scene.subtext}</div>}
      </div>
    </AbsoluteFill>
  );
};

// ── CTA Scene ────────────────────────────────────────────────────────
const CTAScene: React.FC<any> = ({ frame, fps, ctaText, ctaUrl, disclaimer, accentColor, textColor }) => {
  const scale = spring({ frame: frame - 5, fps, config: { damping: 12 } });
  const urlOpacity = interpolate(frame, [15, 35], [0, 1], { extrapolateLeft: 'clamp' });
  const discOpacity = interpolate(frame, [40, 60], [0, 1], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 24, padding: '160px 40px 360px' }}>
      <div style={{ transform: `scale(${scale})`, textAlign: 'center' }}>
        <div style={{ fontSize: 42, fontWeight: 900, color: textColor, lineHeight: 1.3 }}>{ctaText}</div>
      </div>
      <div style={{ opacity: urlOpacity, background: 'rgba(30,41,59,0.9)', borderRadius: 16, padding: '14px 36px', border: `2px solid ${accentColor}55` }}>
        <div style={{ fontSize: 36, fontWeight: 900, color: accentColor }}>{ctaUrl}</div>
      </div>
      {disclaimer && <div style={{ opacity: discOpacity, fontSize: 16, color: DEFAULTS.dim, textAlign: 'center', maxWidth: '84%' }}>{disclaimer}</div>}
    </AbsoluteFill>
  );
};
