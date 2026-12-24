/**
 * WhiteboardRevealEffect.tsx — السبورة التعليمية: رسم SVG بالترتيب.
 * ============================================================
 * الآلية مُقتبسة من excalidraw-animate (MIT): كشف مسارات SVG المتسلسل —
 * كل مسار يحصل على نافذة زمنية مرتّبة تتناسب مع وزنه، ويرسم بالحد
 * strokeDasharray/strokeDashoffset. النمط البصري مُقتبس من logo-stroke-draw
 * (remotion-templates، MIT): الحد يُرسم أولاً ثم يمتلئ باللون (حبر→لون).
 *
 * الحتمية: عبر pathLength={1} (تطبيع طول المسار) — لا قياس DOM ولا
 * Math.random — نفس الإطار يعطي نفس النتيجة دائماً (منهج Remotion الإلزامي).
 *
 * الاستخدام: مشاهد الدروس التعليمية (LessonReel/مشاهد unified من نوع
 * text أو hook) عبر effect='whiteboard-reveal' مع paths من scene.schema.
 */
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = "'Cairo','Noto Sans Arabic',Inter,system-ui,sans-serif";

export interface WhiteboardPath {
  /** مسار SVG بصيغة d. */
  d: string;
  /** لون الملء بعد اكتمال الرسم (اختياري). */
  fill?: string;
  /** لون الحد أثناء الرسم (اختياري — يرث لون الحبر). */
  stroke?: string;
  /** وزن المدة النسبية للمسار (1 افتراضياً — مسار أثقل = وقت أطول). */
  weight?: number;
}

export interface WhiteboardRevealEffectProps {
  paths?: WhiteboardPath[];
  viewBox?: string;
  /** عنوان يظهر تحت الرسمة بعد اكتمالها. */
  caption?: string;
  captionSub?: string;
  /** نسبة إطارات المشهد المستهلكة برسم كل المسارات (0.3..0.9). */
  drawFraction?: number;
  inkColor?: string;
  accentColor?: string;
  textColor?: string;
  bgColor?: string;
  strokeWidth?: number;
}

/** يبني نوافذ زمنية متسلسلة [بداية_نسبية، نهاية_نسبية] لكل مسار حسب الأوزان.
 *  نفس رياضيات التوقيت المتسلسل في excalidraw-animate — مبسطة لحتمية كاملة. */
function buildWindows(paths: WhiteboardPath[]): Array<[number, number]> {
  const weights = paths.map((p) => Math.max(p.weight ?? 1, 0.1));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = 0;
  return weights.map((w) => {
    const span = w / totalWeight;
    const window: [number, number] = [cursor, cursor + span];
    cursor += span;
    return window;
  });
}

export const WhiteboardRevealEffect: React.FC<WhiteboardRevealEffectProps> = ({
  paths = [
    { d: 'M 100 340 C 200 320, 240 240, 340 220 S 480 130, 540 90', weight: 2 },
    { d: 'M 540 90 L 496 104 M 540 90 L 536 136', weight: 0.6 },
    { d: 'M 100 340 L 540 340', weight: 1 },
  ],
  viewBox = '0 0 640 420',
  caption = 'المسار الصاعد',
  captionSub,
  drawFraction = 0.62,
  inkColor = '#e5e7eb',
  accentColor = '#2dd4bf',
  textColor = '#ffffff',
  bgColor = '#111827',
  strokeWidth = 6,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();

  const drawFrames = Math.max(
    Math.round(durationInFrames * Math.min(Math.max(drawFraction, 0.3), 0.9)),
    10,
  );
  const windows = buildWindows(paths);
  // امتلاء اللون بعد اكتمال رسم المسار بـ 0.4 ثانية، ويستغرق 0.5 ثانية.
  const fillStartFrames = Math.round(fps * 0.4);
  const fillFadeFrames = Math.max(Math.round(fps * 0.5), 6);
  // العنوان يظهر بعد اكتمال كل الرسم (نمط logo-stroke-draw).
  const captionStart = drawFrames;

  return (
    <AbsoluteFill style={{
      backgroundColor: bgColor, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', alignItems: 'center', overflow: 'hidden', fontFamily: FONT,
    }}>
      <svg viewBox={viewBox} style={{ width: '82%', maxWidth: 820 }}>
        {paths.map((p, i) => {
          const [wStart, wEnd] = windows[i];
          const segStart = wStart * drawFrames;
          const segEnd = wEnd * drawFrames;
          const progress = interpolate(frame, [segStart, segEnd], [0, 1], {
            extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
          });
          const fillOpacity = interpolate(
            frame, [segEnd + fillStartFrames, segEnd + fillStartFrames + fillFadeFrames],
            [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
          );
          const stroke = p.stroke ?? accentColor;
          return (
            <g key={`wp-${i}`}>
              {/* الملء: يمتلئ بعد اكتمال حدّ المسار (حبر → لون) */}
              <path
                d={p.d}
                fill={p.fill ?? 'transparent'}
                fillOpacity={fillOpacity * (p.fill ? 1 : 0)}
                stroke="none"
              />
              {/* الحد المتسلسل: pathLength=1 يطبّع الطول — الرسم بلا قياس DOM */}
              <path
                d={p.d}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={1 - progress}
              />
            </g>
          );
        })}
      </svg>
      {caption && (
        <div style={{
          marginTop: 24, textAlign: 'center', opacity: interpolate(
            frame, [captionStart, captionStart + 15], [0, 1],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
          ),
        }}>
          <div style={{ fontSize: 44, fontWeight: 800, color: textColor, direction: 'rtl' }}>
            {caption}
          </div>
          {captionSub && (
            <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.6)', marginTop: 8, direction: 'rtl' }}>
              {captionSub}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
