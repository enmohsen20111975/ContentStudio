/**
 * ScreenshotFrameEffect.tsx — مشهد اللقطة الحية من صفحة المنصة.
 * ============================================================
 * نمط مُعمّم من prepare_tiktok_ad.py (الاقتراض #6 — html-to-video):
 * لقطة Playwright حقيقية من صفحة المنصة تُعرض داخل إطار جهاز أنيق
 * مع تقريب استقرار هادئ + تعليق سفلي — "شوف المنصة بنفسك".
 * Rule 27: الصورة لقطة حقيقية فقط — إن غابت يظهر إطار انتظار صريح
 * ولا تُستبدل أبداً بصورة مصطنعة.
 * التحريك مبني على الإطار (useCurrentFrame) وفق منهج Remotion الإلزامي.
 */
import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

/** يحل مسار الصورة: اسم ملف بسيط → staticFile، أو مسار/URL كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

export interface ScreenshotFrameEffectProps {
  imageUrl?: string;
  /** النص الرئيسي أسفل اللقطة (تعليق جاذب). */
  text?: string;
  /** الشرح الثانوي تحت النص الرئيسي. */
  subtext?: string;
  /** لون التمييز (من لوحة الألوان في SceneReel). */
  accent?: string;
  /** لون الخلفية خلف إطار الجهاز. */
  background?: string;
}

export const ScreenshotFrameEffect: React.FC<ScreenshotFrameEffectProps> = ({
  imageUrl,
  text,
  subtext,
  accent = '#F5A524',
  background = '#0B0F14',
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();

  // استقرار هادئ: تقريب من 1.08 → 1.0 خلال أول ثانية ثم نبض بطيء مستمر.
  const settle = interpolate(frame, [0, Math.round(fps)], [1.08, 1.0], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const pulse = interpolate(
    frame,
    [0, durationInFrames],
    [0, Math.sin((frame / fps) * 1.6) * 0.015],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const scale = settle + pulse;

  // دخول التعليق من الأسفل بعد ثلث الثانية الأولى.
  const captionIn = interpolate(frame, [6, 20], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });

  const src = resolveImg(imageUrl);
  return (
    <AbsoluteFill style={{ backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
      {/* إطار الجهاز حول اللقطة الحية */}
      <div style={{
        width: '82%', height: '74%', borderRadius: 28, overflow: 'hidden',
        border: `3px solid ${accent}55`, boxShadow: `0 24px 80px rgba(0,0,0,0.55)`,
        transform: `scale(${scale})`, backgroundColor: '#111827',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {src ? (
          <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          /* Rule 27: لا صورة وهمية — رسالة انتظار صريحة داخل الفريم */
          <div style={{ color: '#9CA3AF', fontSize: 34, fontFamily: 'system-ui', textAlign: 'center', padding: 24 }}>
            اللقطة الحية غير متاحة بعد — شغّل خطوة التقاط اللقطات ثم أعد الرندر
          </div>
        )}
      </div>

      {/* التعليق السفلي */}
      {(text || subtext) && (
        <div style={{
          position: 'absolute', bottom: 110, left: 32, right: 32,
          transform: `translateY(${(1 - captionIn) * 40}px)`, opacity: captionIn,
        }}>
          {text && (
            <div style={{
              color: '#FFFFFF', fontSize: 44, fontWeight: 700,
              textAlign: 'center', textShadow: '0 2px 12px rgba(0,0,0,0.8)',
            }}>
              {text}
            </div>
          )}
          {subtext && (
            <div style={{
              color: `${accent}`, fontSize: 28, fontWeight: 500, marginTop: 10,
              textAlign: 'center', textShadow: '0 2px 8px rgba(0,0,0,0.7)',
            }}>
              {subtext}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
