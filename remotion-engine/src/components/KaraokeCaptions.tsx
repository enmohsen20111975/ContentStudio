/**
 * KaraokeCaptions.tsx — ترجمة الكاريوكي كلمة بكلمة (Wave 3 — مُخرَج 3.2).
 * ============================================================================
 * أسلوب CapCut / Hormozi بالعربية RTL: سطر واحد من 3–5 كلمات قصيرة في منطقة
 * آمنة فوق الحافة السفلية، والكلمة المنطوقة لحظياً تُضاء بلون bright
 * (emerald-400 افتراضياً / amber-400) مع Spring pop بسيط وخلفية حبّة داكنة
 * عالية التباين للقراءة على أي خلفية.
 *
 * حتمي 100%: كل حركة دالة صريحة في frame — التوقيتات من captions_words.json
 * حصراً (Rule 27: لا تخمين توقيت داخل الواجهة — بلا كلمات = لا طبقة كاريوكي).
 */
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CaptionWord } from '../schemas/scene.schema';

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FONT_STACK = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";

/** علامات تقطيع قوية تُنهي السطر (نهاية جملة/سؤال/استفهام). */
const LINE_BREAK = /[.!?؟؛]$/;

export interface KaraokeCaptionsProps {
  /** كلمات بتوقيت حقيقي — من captions_words.json (بلا ملف = لا كاريوكي). */
  words: CaptionWord[];
  /** لون إبراز الكلمة النشطة (emerald-400 افتراضياً). */
  activeColor?: string;
  /** لون الكلمات الهادئة. */
  idleColor?: string;
  /** أقصى عدد كلمات في السطر (3–5). */
  maxWordsPerLine?: number;
  /** stack الخط (من إعدادات SceneReel). */
  fontStack?: string;
  /** إزاحة من الأسفل (من getAspectLayout — منطقة آمنة لكل مقاس). */
  padBottom?: number;
}

export interface KaraokeLine {
  words: CaptionWord[];
  startMs: number;
  endMs: number;
}

/** يجمّع الكلمات أسطراً من 3–5 مع تقطيع عند الترقيم القوي — حتمي بالكامل. */
export function groupKaraokeLines(words: CaptionWord[], maxWords = 4): KaraokeLine[] {
  const lines: KaraokeLine[] = [];
  let current: CaptionWord[] = [];
  for (const w of words) {
    current.push(w);
    if (current.length >= Math.max(2, Math.min(5, maxWords)) || LINE_BREAK.test(w.word)) {
      lines.push({ words: current, startMs: current[0].startMs, endMs: current[current.length - 1].endMs });
      current = [];
    }
  }
  if (current.length) {
    lines.push({ words: current, startMs: current[0].startMs, endMs: current[current.length - 1].endMs });
  }
  return lines;
}

/**
 * KaraokeCaptions — يُعرض داخل SceneReel عندما توفر captionWords.
 * السطر المعروض = السطر الذي يحتوي الكلمة النشطة (أو التالي فور انتهاء
 * السطر الحالي — لا فراغ ميت بين الأسطر).
 */
export const KaraokeCaptions: React.FC<KaraokeCaptionsProps> = ({
  words,
  activeColor = '#34d399',   // emerald-400 — هوية العلامة الوحيدة المسموحة
  idleColor = '#f4f4f5',
  maxWordsPerLine = 4,
  fontStack = FONT_STACK,
  padBottom,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const lines = groupKaraokeLines(words, maxWordsPerLine);
  if (!lines.length) return null; // بلا كلمات صادقة — لا طبقة مختلقة (Rule 27)

  const currentMs = Math.round((frame / fps) * 1000);
  // السطر النشط: الذي يحتوي اللحظة الحالية، وإلا أول سطر لم يبدأ بعد
  let lineIdx = lines.findIndex((l) => currentMs >= l.startMs && currentMs <= l.endMs);
  if (lineIdx < 0) {
    const upcoming = lines.findIndex((l) => l.startMs > currentMs);
    lineIdx = upcoming >= 0 ? upcoming : lines.length - 1;
  }
  const line = lines[lineIdx];

  // دخول السطر: spring ناعم — يبدأ من لحظة بدء السطر
  const lineAge = Math.max(0, frame - Math.floor((line.startMs / 1000) * fps));
  const lineIn = spring({ frame: lineAge, fps, config: { damping: 200, mass: 0.6 } });
  const lineY = interpolate(lineIn, [0, 1], [18, 0], CL);

  const safePad = padBottom ?? Math.round(height * 0.14);

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end', alignItems: 'center', paddingBottom: safePad,
        pointerEvents: 'none', direction: 'rtl',
      }}
    >
      <div
        style={{
          display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline',
          gap: `${Math.round(width * 0.014)}px ${Math.round(width * 0.012)}px`,
          direction: 'rtl', maxWidth: '88%',
          background: 'rgba(9, 9, 11, 0.78)',           // حبّة داكنة عالية التباين
          borderRadius: Math.round(height * 0.018),
          padding: `${Math.round(height * 0.016)}px ${Math.round(width * 0.032)}px`,
          boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
          border: '1px solid rgba(255,255,255,0.10)',
          opacity: lineIn, transform: `translateY(${lineY}px)`,
        }}
      >
        {line.words.map((w, i) => {
          const isActive = currentMs >= w.startMs && currentMs <= w.endMs;
          const wasSpoken = currentMs > w.endMs;
          // Spring pop للكلمة لحظة اشتغالها — قمة صغيرة ثم استقرار
          const startFrame = Math.floor((w.startMs / 1000) * fps);
          const pop = spring({
            frame: Math.max(0, frame - startFrame), fps,
            config: { damping: 12, mass: 0.45, stiffness: 220 },
          });
          const scale = isActive ? 1 + 0.16 * Math.min(1, pop) : 1;
          const color = isActive || wasSpoken ? activeColor : idleColor;
          const dim = !isActive && !wasSpoken ? 0.82 : 1;
          return (
            <span
              key={`${w.startMs}-${i}`}
              style={{
                fontSize: Math.round(width * (height > width ? 0.055 : 0.036)),
                fontWeight: 900,
                fontFamily: fontStack,
                lineHeight: 1.3,
                color,
                opacity: dim,
                transform: `scale(${scale})`,
                display: 'inline-block',
                textShadow: isActive
                  ? `0 0 1px ${activeColor}, 0 2px 14px rgba(0,0,0,0.8)`
                  : '0 2px 8px rgba(0,0,0,0.7)',
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
