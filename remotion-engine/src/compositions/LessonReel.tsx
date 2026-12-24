/**
 * LessonReel.tsx — Whiteboard-style educational reel (1080×1920 vertical, 30fps).
 * =====================================================================
 * يعرض درساً تعليمياً كاملاً برسوم متحركة على طراز السبورة: عنوان يُكتب
 * كلمة بكلمة، نص يظهر من اليمين إلى اليسار كلمة بكلمة، ورسوم بيانية
 * (أعمدة / خط / دائري / شموع) تُرسَم تدرجياً، ونقاط رئيسية تظهر واحدة
 * تلو الأخرى مع نبضة إبراز، ثم اختبار قصير، ثم دعوة لإجراء. الترجمة
 * متزامنة مع التعليق الصوتي في شريط أسفل آمن.
 *
 * Areas (TikTok/Reels): جميع النصوص داخل المنطقة الآمنة
 * (~135px أعلى/أسفل، ~60px جانبياً). paddingBottom 360 للترجمة.
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import type {
  LessonReelProps, LessonScene, LessonDiagram, LessonQuizQ, SubtitleCue,
} from '../types';

// ── Palette (dark luxury) ────────────────────────────────────────────
const C = {
  bg0: '#060d18', bg1: '#0f172a', card: '#1e293b',
  brand: '#2dd4bf', emerald: '#10b981', rose: '#f43f5e',
  amber: '#f59e0b', white: '#f8fafc', muted: '#94a3b8', dim: '#64748b',
};

const FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";

// ── Helpers ──────────────────────────────────────────────────────────
/** يحل مسار الملف: اسم بسيط → staticFile، أو URL كامل كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

/** عدد أحرف المحتوى في مشهد — يُستخدم لتوزيع المدة بشكل متناسب. */
function sceneCharCount(s: LessonScene): number {
  const kp = (s.keyPoints || []).reduce((a, k) => a + (k || '').length, 0);
  return (s.heading || '').length + (s.body || '').length + kp;
}

/** يقسم النص إلى كلمات مع المحافظة على المسافات البسيطة. */
function splitWords(text: string): string[] {
  return (text || '').split(/\s+/).filter(Boolean);
}

// ── Defensive diagram data shapes ────────────────────────────────────
interface BarDatum { label?: string; value: number; color?: string }
interface LinePoint { x?: number; y: number }
interface PieSlice { label?: string; value: number; color?: string }
interface CandleDatum { open: number; high: number; low: number; close: number }

function asArray(data: unknown): any[] {
  if (Array.isArray(data)) return data as any[];
  if (data && typeof data === 'object' && Array.isArray((data as any).items)) return (data as any).items as any[];
  if (data && typeof data === 'object' && Array.isArray((data as any).data)) return (data as any).data as any[];
  return [];
}
function toBars(arr: any[]): BarDatum[] {
  return arr.map((x) => {
    if (typeof x === 'number') return { value: x };
    if (x && typeof x === 'object') {
      const v = Number((x as any).value ?? (x as any).y ?? (x as any).height ?? 0);
      return { label: String((x as any).label ?? (x as any).name ?? ''), value: isNaN(v) ? 0 : v, color: (x as any).color };
    }
    return { value: 0 };
  });
}
function toLine(arr: any[]): LinePoint[] {
  return arr.map((x, i) => {
    if (typeof x === 'number') return { x: i, y: x };
    if (x && typeof x === 'object') {
      const y = Number((x as any).y ?? (x as any).value ?? 0);
      return { x: Number((x as any).x ?? i), y: isNaN(y) ? 0 : y };
    }
    return { x: i, y: 0 };
  });
}
function toPie(arr: any[]): PieSlice[] {
  return arr.map((x) => {
    if (typeof x === 'number') return { value: x };
    if (x && typeof x === 'object') {
      const v = Number((x as any).value ?? (x as any).y ?? 0);
      return { label: String((x as any).label ?? (x as any).name ?? ''), value: isNaN(v) ? 0 : v, color: (x as any).color };
    }
    return { value: 0 };
  });
}
function toCandles(arr: any[]): CandleDatum[] {
  return arr.map((x) => {
    if (x && typeof x === 'object') {
      const o = Number((x as any).open ?? (x as any).o ?? 0);
      const h = Number((x as any).high ?? (x as any).h ?? o);
      const l = Number((x as any).low ?? (x as any).l ?? o);
      const c = Number((x as any).close ?? (x as any).c ?? o);
      return { open: o, high: h, low: l, close: c };
    }
    return { open: 0, high: 0, low: 0, close: 0 };
  });
}

const PIE_COLORS = [C.brand, C.emerald, C.amber, C.rose, '#8b5cf6', '#06b6d4'];

// ── Main Composition ─────────────────────────────────────────────────
export const LessonReel: React.FC<LessonReelProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = props;

  // Timeline (proportional):
  //   Hook   0 → 12%
  //   Body   12% → (ctaStart - quizDur)
  //   Quiz   (ctaStart - quizDur) → ctaStart   (only if quiz exists)
  //   CTA    last 10%
  const hookEnd = Math.round(durationInFrames * 0.12);
  const ctaStart = durationInFrames - Math.round(durationInFrames * 0.10);
  const hasQuiz = !!(p.quiz && p.quiz.length);
  const quizDur = hasQuiz ? Math.max(90, Math.round(durationInFrames * 0.15)) : 0;
  const quizStart = ctaStart - quizDur;
  const bodyStart = hookEnd;
  const bodyEnd = hasQuiz ? quizStart : ctaStart;
  const bodyTotal = Math.max(60, bodyEnd - bodyStart);

  // Proportional scene durations based on content length.
  const sceneWeights = p.scenes.map(sceneCharCount);
  const totalWeight = Math.max(1, sceneWeights.reduce((a, b) => a + b, 0));
  const MIN_SCENE = 60;
  const rawDurs = p.scenes.map((_, i) => Math.max(MIN_SCENE, Math.round(bodyTotal * (sceneWeights[i] / totalWeight))));
  const sumRaw = rawDurs.reduce((a, b) => a + b, 0);
  // Scale to fit bodyTotal exactly.
  const sceneDurs = sumRaw > 0 ? rawDurs.map((d) => Math.round(d * bodyTotal / sumRaw)) : [];

  // Compute cumulative offsets for body scenes.
  let cursor = bodyStart;
  const sceneOffsets: number[] = [];
  p.scenes.forEach((_, i) => {
    sceneOffsets.push(cursor);
    cursor += sceneDurs[i] || MIN_SCENE;
  });

  return (
    <AbsoluteFill style={{
      background: `linear-gradient(135deg, ${C.bg0}, ${C.bg1})`,
      fontFamily: FONT,
    }}>
      {/* التعليق الصوتي */}
      {p.voiceoverUrl && <Audio src={resolveImg(p.voiceoverUrl)} />}

      {/* Subtitles overlay (مزامنة مع الصوت، أسفل المنطقة الآمنة) */}
      <SubtitleOverlay subtitles={p.subtitles} fps={fps} />

      {/* ── Hook Scene ── */}
      <Sequence from={0} durationInFrames={hookEnd}>
        <HookScene
          frame={frame}
          fps={fps}
          brandName={p.brandName}
          logoUrl={p.logoUrl}
          lessonIcon={p.lessonIcon}
          lessonTitle={p.lessonTitle}
          lessonSummary={p.lessonSummary}
        />
      </Sequence>

      {/* ── Body Scenes (كل المشاهد، بدون اقتطاع) ── */}
      {p.scenes.map((scene, i) => (
        <Sequence key={i} from={sceneOffsets[i]} durationInFrames={sceneDurs[i]}>
          <BodyScene
            scene={scene}
            sceneDur={sceneDurs[i]}
            index={i}
            frame={frame - sceneOffsets[i]}
            fps={fps}
          />
        </Sequence>
      ))}

      {/* ── Quiz Scene ── */}
      {hasQuiz && p.quiz && (
        <Sequence from={quizStart} durationInFrames={quizDur}>
          <QuizScene
            quiz={p.quiz}
            sceneDur={quizDur}
            frame={frame - quizStart}
            fps={fps}
          />
        </Sequence>
      )}

      {/* ── CTA Scene ── */}
      <Sequence from={ctaStart} durationInFrames={durationInFrames - ctaStart}>
        <CTAScene
          brandName={p.brandName}
          logoUrl={p.logoUrl}
          ctaText={p.ctaText}
          ctaUrl={p.ctaUrl}
          disclaimer={p.disclaimer}
          frame={frame - ctaStart}
          fps={fps}
        />
      </Sequence>
    </AbsoluteFill>
  );
};

// ── Subtitle Overlay ─────────────────────────────────────────────────
const SubtitleOverlay: React.FC<{ subtitles: SubtitleCue[]; fps: number }> = ({ subtitles, fps }) => {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;
  const active = subtitles.find((s) => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;
  const fadeIn = interpolate(currentSec - active.start, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const opacity = Math.min(fadeIn, fadeOut);
  return (
    <AbsoluteFill style={{
      justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 360,
      pointerEvents: 'none', zIndex: 50,
    }}>
      <div style={{
        opacity,
        background: 'rgba(0,0,0,0.74)', borderRadius: 14, padding: '12px 26px',
        maxWidth: '86%', textAlign: 'center', border: `1px solid ${C.brand}33`,
      }}>
        <span style={{ fontSize: 34, fontWeight: 800, color: C.white, fontFamily: FONT, lineHeight: 1.4 }}>
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};

// ── Hook Scene ───────────────────────────────────────────────────────
const HookScene: React.FC<{
  frame: number; fps: number;
  brandName: string; logoUrl: string; lessonIcon: string;
  lessonTitle: string; lessonSummary: string;
}> = ({ frame, fps, brandName, logoUrl, lessonIcon, lessonTitle, lessonSummary }) => {
  const resolvedLogo = resolveImg(logoUrl);

  const iconScale = spring({ frame, fps, config: { damping: 11, stiffness: 90 } });
  const iconOpacity = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });

  // Brand name fade.
  const brandOpacity = interpolate(frame, [10, 26], [0, 1], { extrapolateRight: 'clamp' });

  // Title — handwritten, word-by-word reveal with spring.
  const titleWords = splitWords(lessonTitle);
  const titleStart = 14;
  const titlePerWord = 4;
  const summaryOpacity = interpolate(frame, [titleStart + titleWords.length * titlePerWord + 8, 60], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{
      alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
      gap: 18, padding: '150px 60px 360px',
    }}>
      {/* أيقونة الدرس */}
      <div style={{
        opacity: iconOpacity, transform: `scale(${iconScale})`,
        width: 150, height: 150, borderRadius: 28,
        background: `linear-gradient(135deg, ${C.brand}22, ${C.emerald}11)`,
        border: `2px solid ${C.brand}55`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 12px 36px rgba(0,0,0,0.45)',
      }}>
        {/* أيقونة الدرس (emoji كنص — ليست صورة) */}
        <span style={{ fontSize: 70 }}>{lessonIcon || '📚'}</span>
      </div>

      {/* اسم العلامة */}
      <div style={{
        opacity: brandOpacity, fontSize: 30, fontWeight: 800, color: C.brand, letterSpacing: 0.5,
      }}>
        {brandName}
      </div>

      {/* عنوان الدرس — يُكتب كلمة بكلمة (RTL) */}
      <div dir="rtl" style={{
        fontSize: 48, fontWeight: 900, color: C.white, textAlign: 'center',
        maxWidth: '92%', lineHeight: 1.35, minHeight: 130,
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0.25em',
      }}>
        {titleWords.map((w, i) => {
          const delay = titleStart + i * titlePerWord;
          const s = spring({ frame: frame - delay, fps, config: { damping: 12, stiffness: 110 } });
          const op = interpolate(frame - delay, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
          return (
            <span key={i} style={{
              display: 'inline-block',
              opacity: op,
              transform: `scale(${0.6 + 0.4 * s}) translateY(${(1 - s) * 12}px)`,
            }}>
              {w}
            </span>
          );
        })}
      </div>

      {/* ملخص الدرس */}
      {lessonSummary && (
        <div dir="rtl" style={{
          opacity: summaryOpacity, fontSize: 26, fontWeight: 600, color: C.muted,
          textAlign: 'center', maxWidth: '88%', lineHeight: 1.5,
        }}>
          {lessonSummary}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Body Scene ───────────────────────────────────────────────────────
const BodyScene: React.FC<{
  scene: LessonScene; sceneDur: number; index: number; frame: number; fps: number;
}> = ({ scene, sceneDur, index, frame, fps }) => {
  // Heading reveal — word-by-word spring.
  const headingWords = splitWords(scene.heading);
  const headStart = 6;
  const headPerWord = 3;
  const headEnd = headStart + headingWords.length * headPerWord + 10;

  // Body text reveal — word-by-word RTL.
  const bodyWords = splitWords(scene.body);
  const textStartFrame = Math.max(headEnd, 18);
  // Reserve time for keyPoints reveal at the end if present.
  const hasKp = !!(scene.keyPoints && scene.keyPoints.length);
  const hasDiagram = !!scene.diagram;
  // Body reveal should consume most of the remaining scene; leave ~30% for keyPoints/diagram polish.
  const bodyReserve = hasKp ? Math.round(sceneDur * 0.30) : Math.round(sceneDur * 0.15);
  const textRevealDuration = Math.max(30, sceneDur - textStartFrame - bodyReserve);

  // Diagram start (parallel with body, slightly after).
  const diagramStart = textStartFrame + Math.min(20, Math.floor(textRevealDuration * 0.15));

  // KeyPoints start after body mostly revealed.
  const kpStart = textStartFrame + Math.floor(textRevealDuration * 0.75);

  // Scene entrance.
  const enter = spring({ frame, fps, config: { damping: 16 } });
  const enterOpacity = interpolate(enter, [0, 1], [0, 1]);

  // Scene exit (fade out last 6 frames).
  const exitOpacity = interpolate(frame, [sceneDur - 6, sceneDur], [1, 0], { extrapolateLeft: 'clamp' });
  const sceneOpacity = Math.min(enterOpacity, exitOpacity);

  // Body reveal progress.
  const progress = Math.max(0, Math.min(1, (frame - textStartFrame) / textRevealDuration));
  const visibleWords = Math.floor(progress * bodyWords.length);

  return (
    <AbsoluteFill style={{
      opacity: sceneOpacity,
      padding: '135px 60px 360px',
      flexDirection: 'column', gap: 14,
    }}>
      {/* رقم المشهد + العنوان */}
      <div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 2 }}>
        <div style={{
          fontSize: 18, fontWeight: 900, color: C.bg0, background: C.brand,
          borderRadius: 10, padding: '4px 12px', minWidth: 38, textAlign: 'center',
        }}>
          {index + 1}
        </div>
        <div dir="rtl" style={{
          fontSize: 34, fontWeight: 900, color: C.brand, lineHeight: 1.3,
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.2em',
        }}>
          {headingWords.map((w, i) => {
            const delay = headStart + i * headPerWord;
            const s = spring({ frame: frame - delay, fps, config: { damping: 12, stiffness: 110 } });
            const op = interpolate(frame - delay, [0, 5], [0, 1], { extrapolateRight: 'clamp' });
            return (
              <span key={i} style={{
                display: 'inline-block', opacity: op,
                transform: `scale(${0.6 + 0.4 * s}) translateY(${(1 - s) * 10}px)`,
              }}>
                {w}
              </span>
            );
          })}
        </div>
      </div>

      {/* المحتوى: نص + رسم بياني */}
      <div style={{ display: 'flex', flexDirection: 'row', gap: 18, flex: 1, alignItems: 'flex-start' }}>
        {/* النص (RTL، يظهر كلمة بكلمة) */}
        <div dir="rtl" style={{
          flex: 1, fontSize: 24, fontWeight: 600, color: C.white, lineHeight: 1.55,
          maxWidth: hasDiagram ? 540 : 920, wordBreak: 'break-word',
          display: 'flex', flexWrap: 'wrap', gap: '0.18em 0.32em', alignContent: 'flex-start',
        }}>
          {bodyWords.map((w, i) => {
            const revealed = i < visibleWords;
            if (!revealed) return <span key={i} style={{ opacity: 0 }}>{w}</span>;
            const perWord = textRevealDuration / Math.max(1, bodyWords.length);
            const wordStart = textStartFrame + i * perWord;
            const s = spring({ frame: frame - wordStart, fps, config: { damping: 13, stiffness: 120 } });
            const op = interpolate(frame - wordStart, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
            return (
              <span key={i} style={{
                display: 'inline-block', opacity: op,
                transform: `scale(${0.7 + 0.3 * s})`,
              }}>
                {w}
              </span>
            );
          })}
        </div>

        {/* الرسم البياني (تدريجي) */}
        {hasDiagram && (
          <div style={{
            width: 460, flexShrink: 0, background: `${C.card}cc`, borderRadius: 16,
            border: `1px solid ${C.brand}33`, padding: 14, boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}>
            <WhiteboardDiagram
              diagram={scene.diagram as LessonDiagram}
              frame={frame}
              fps={fps}
              startFrame={diagramStart}
            />
          </div>
        )}
      </div>

      {/* النقاط الرئيسية — تظهر واحدة تلو الأخرى مع نبضة إبراز */}
      {hasKp && scene.keyPoints && (
        <div dir="rtl" style={{
          display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4,
          maxWidth: 920,
        }}>
          {scene.keyPoints.map((kp, i) => {
            const kpDelay = kpStart + i * 14;
            const s = spring({ frame: frame - kpDelay, fps, config: { damping: 14 } });
            const op = interpolate(frame - kpDelay, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
            const x = interpolate(s, [0, 1], [40, 0]);
            // "Active" highlight pulse — the most-recently revealed point glows briefly.
            const activeSince = frame - kpDelay;
            const isActive = activeSince >= 0 && activeSince < 36;
            const pulse = isActive ? Math.sin((activeSince / 36) * Math.PI) : 0;
            return (
              <div key={i} style={{
                opacity: op, transform: `translateX(${x}px)`,
                display: 'flex', alignItems: 'center', gap: 10,
                background: isActive
                  ? `linear-gradient(90deg, ${C.emerald}${Math.round(pulse * 80).toString(16).padStart(2, '0')}22, ${C.card})`
                  : `${C.card}aa`,
                border: `1px solid ${isActive ? C.emerald : C.dim}33`,
                borderRadius: 10, padding: '8px 12px',
              }}>
                <span style={{
                  fontSize: 18, color: isActive ? C.emerald : C.brand, fontWeight: 900,
                  minWidth: 24, textAlign: 'center',
                  textShadow: isActive ? `0 0 ${8 * pulse}px ${C.emerald}` : 'none',
                }}>◆</span>
                <span style={{ fontSize: 22, fontWeight: 700, color: C.white, lineHeight: 1.4 }}>
                  {kp}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ── Whiteboard Diagram (progressive drawing) ─────────────────────────
const WhiteboardDiagram: React.FC<{
  diagram: LessonDiagram; frame: number; fps: number; startFrame: number;
}> = ({ diagram, frame, fps, startFrame }) => {
  const localFrame = Math.max(0, frame - startFrame);
  const arr = asArray(diagram.data);

  if (diagram.type === 'bar') {
    return <BarDiagram data={toBars(arr)} frame={localFrame} fps={fps} />;
  }
  if (diagram.type === 'line') {
    return <LineDiagram data={toLine(arr)} frame={localFrame} fps={fps} />;
  }
  if (diagram.type === 'pie') {
    return <PieDiagram data={toPie(arr)} frame={localFrame} fps={fps} />;
  }
  if (diagram.type === 'candle') {
    return <CandleDiagram data={toCandles(arr)} frame={localFrame} fps={fps} />;
  }
  return null;
};

// ── Bar Diagram (bars grow one-by-one) ───────────────────────────────
const BarDiagram: React.FC<{ data: BarDatum[]; frame: number; fps: number }> = ({ data, frame }) => {
  const bars = data.length > 0 ? data.slice(0, 12) : [];
  const maxV = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
  const W = 420, H = 240, pad = 24;
  const innerW = W - pad * 2, innerH = H - pad * 2 - 18;
  const barW = bars.length > 0 ? Math.min(48, innerW / bars.length - 6) : 30;
  const gap = bars.length > 0 ? (innerW - barW * bars.length) / Math.max(1, bars.length) : 6;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}>
      {/* baseline */}
      <line x1={pad} y1={H - pad - 18} x2={W - pad} y2={H - pad - 18} stroke={C.dim} strokeWidth={1} />
      {bars.map((b, i) => {
        const delay = i * 6;
        const t = interpolate(frame - delay, [0, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        const h = Math.abs(b.value) / maxV * innerH * t;
        const x = pad + i * (barW + gap);
        const y = H - pad - 18 - h;
        const col = b.color || (b.value >= 0 ? C.brand : C.rose);
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={Math.max(0, h)} fill={col} rx={4} opacity={0.92} />
            {b.label && (
              <text x={x + barW / 2} y={H - pad - 2} fontSize={11} fill={C.muted}
                textAnchor="middle" fontFamily={FONT}>{b.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

// ── Line Diagram (path draws via stroke-dashoffset) ──────────────────
const LineDiagram: React.FC<{ data: LinePoint[]; frame: number; fps: number }> = ({ data, frame }) => {
  const pts = data.length > 1 ? data.slice(0, 24) : data.length === 1 ? [data[0], data[0]] : [];
  if (pts.length < 2) return <div style={{ color: C.muted, fontSize: 14, padding: 20 }}>—</div>;
  const W = 420, H = 240, pad = 24;
  const innerW = W - pad * 2, innerH = H - pad * 2;
  const xs = pts.map((p) => p.x ?? 0);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const rangeX = Math.max(1, maxX - minX), rangeY = Math.max(1, maxY - minY);
  const toX = (x: number) => pad + ((x - minX) / rangeX) * innerW;
  const toY = (y: number) => pad + innerH - ((y - minY) / rangeY) * innerH;
  const polyPts = pts.map((p) => `${toX(p.x ?? 0).toFixed(1)},${toY(p.y).toFixed(1)}`).join(' ');
  // Draw progress over 30 frames.
  const drawT = interpolate(frame, [0, 30], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}>
      {/* axes */}
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={C.dim} strokeWidth={1} />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke={C.dim} strokeWidth={1} />
      <polyline
        points={polyPts}
        fill="none"
        stroke={C.brand}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={drawT}
      />
      {/* dots reveal as the line passes */}
      {pts.map((p, i) => {
        const dotDelay = (i / Math.max(1, pts.length - 1)) * 30;
        const dotOp = interpolate(frame - dotDelay, [0, 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        return (
          <circle key={i} cx={toX(p.x ?? 0)} cy={toY(p.y)} r={3.5}
            fill={C.emerald} opacity={dotOp} stroke={C.bg0} strokeWidth={1} />
        );
      })}
    </svg>
  );
};

// ── Pie Diagram (slices sweep in) ────────────────────────────────────
const PieDiagram: React.FC<{ data: PieSlice[]; frame: number; fps: number }> = ({ data, frame }) => {
  const slices = data.length > 0 ? data.slice(0, 8) : [];
  const total = Math.max(0.0001, slices.reduce((a, s) => a + Math.max(0, s.value), 0));
  const W = 240, H = 240, cx = W / 2, cy = H / 2, r = 70, sw = 36;
  let cumulative = 0;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}>
      <g transform={`rotate(-90 ${cx} ${cy})`}>
        {slices.map((s, i) => {
          const frac = Math.max(0, s.value) / total;
          const offset = cumulative;
          cumulative += frac;
          const delay = i * 8;
          const t = interpolate(frame - delay, [0, 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const revealed = frac * t;
          const col = s.color || PIE_COLORS[i % PIE_COLORS.length];
          return (
            <circle
              key={i}
              cx={cx} cy={cy} r={r}
              fill="none"
              stroke={col}
              strokeWidth={sw}
              pathLength={1}
              strokeDasharray={`${revealed} ${1 - revealed}`}
              strokeDashoffset={-offset}
            />
          );
        })}
      </g>
      {/* center hole feel */}
      <circle cx={cx} cy={cy} r={r - sw / 2 + 2} fill={C.card} />
      {/* legend */}
      {slices.map((s, i) => {
        const op = interpolate(frame - (i * 8 + 20), [0, 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
        const col = s.color || PIE_COLORS[i % PIE_COLORS.length];
        return (
          <g key={`l${i}`} opacity={op}>
            <rect x={8} y={H - 22 - (slices.length - i) * 16} width={10} height={10} fill={col} rx={2} />
            <text x={24} y={H - 14 - (slices.length - i) * 16} fontSize={11} fill={C.muted} fontFamily={FONT}>
              {s.label || `#${i + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// ── Candle Diagram (candles scale up from baseline) ──────────────────
const CandleDiagram: React.FC<{ data: CandleDatum[]; frame: number; fps: number }> = ({ data, frame, fps }) => {
  const candles = data.length > 0 ? data.slice(0, 16) : data;
  if (candles.length === 0) return <div style={{ color: C.muted, fontSize: 14, padding: 20 }}>—</div>;
  const W = 420, H = 240, pad = 24;
  const innerW = W - pad * 2, innerH = H - pad * 2;
  const allV = candles.flatMap((c) => [c.high, c.low]);
  const minV = Math.min(...allV), maxV = Math.max(...allV);
  const range = Math.max(0.0001, maxV - minV);
  const toY = (v: number) => pad + innerH - ((v - minV) / range) * innerH;
  const slotW = innerW / candles.length;
  const bodyW = Math.min(28, slotW * 0.6);
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}>
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={C.dim} strokeWidth={1} />
      {candles.map((c, i) => {
        const delay = i * 6;
        const s = spring({ frame: frame - delay, fps, config: { damping: 12, stiffness: 110 } });
        const cx = pad + i * slotW + slotW / 2;
        const col = c.close >= c.open ? C.emerald : C.rose;
        const yHigh = toY(c.high), yLow = toY(c.low);
        const yOpen = toY(c.open), yClose = toY(c.close);
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(2, Math.abs(yClose - yOpen));
        // Scale from baseline: translateY shifts the candle up as it grows.
        const baseY = H - pad;
        const ty = (1 - s) * (baseY - yLow);
        return (
          <g key={i} transform={`translate(0 ${ty})`} opacity={s}>
            {/* wick */}
            <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={col} strokeWidth={2} />
            {/* body */}
            <rect x={cx - bodyW / 2} y={bodyTop} width={bodyW} height={bodyH} fill={col} rx={2} opacity={0.92} />
          </g>
        );
      })}
    </svg>
  );
};

// ── Quiz Scene ───────────────────────────────────────────────────────
const QuizScene: React.FC<{
  quiz: LessonQuizQ[]; sceneDur: number; frame: number; fps: number;
}> = ({ quiz, sceneDur, frame, fps }) => {
  // Cycle through questions within the quiz slot.
  const qDur = Math.max(60, Math.floor(sceneDur / Math.max(1, quiz.length)));
  const qIndex = Math.min(quiz.length - 1, Math.floor(frame / qDur));
  const qLocal = frame - qIndex * qDur;

  const q = quiz[qIndex];
  const qWords = splitWords(q.question);

  // Phases within a question:
  //   0 → 18%  : question reveal
  //   18% → 55%: options reveal one-by-one
  //   55% → 70%: correct option highlight pulse
  //   70% → 100%: explanation appears below
  const qStart = 0;
  const qHeadEnd = Math.round(qDur * 0.18);
  const optStart = qHeadEnd;
  const optRevealEnd = Math.round(qDur * 0.55);
  const correctStart = Math.round(qDur * 0.55);
  const correctEnd = Math.round(qDur * 0.70);
  const explStart = correctEnd;

  const perOpt = Math.max(4, Math.floor((optRevealEnd - optStart) / Math.max(1, q.options.length)));

  // Question text — word-by-word reveal.
  const headProgress = Math.max(0, Math.min(1, (qLocal - qStart) / Math.max(1, qHeadEnd - qStart - 4)));
  const headVisible = Math.floor(headProgress * qWords.length);

  // Entrance/exit fade for the whole question block.
  const enter = spring({ frame: qLocal, fps, config: { damping: 16 } });
  const exit = interpolate(qLocal, [qDur - 6, qDur], [1, 0], { extrapolateLeft: 'clamp' });
  const blockOpacity = Math.min(enter, exit);

  return (
    <AbsoluteFill style={{
      opacity: blockOpacity,
      padding: '135px 60px 360px',
      flexDirection: 'column', gap: 18,
    }}>
      {/* شارة "اختبر نفسك" */}
      <div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{
          background: C.amber, color: C.bg0, fontWeight: 900, fontSize: 18,
          borderRadius: 10, padding: '4px 12px',
        }}>؟ اختبار</span>
        <span style={{ fontSize: 16, color: C.dim }}>
          سؤال {qIndex + 1} / {quiz.length}
        </span>
      </div>

      {/* نص السؤال — يكتب كلمة بكلمة */}
      <div dir="rtl" style={{
        fontSize: 30, fontWeight: 800, color: C.white, lineHeight: 1.4, maxWidth: 920,
        display: 'flex', flexWrap: 'wrap', gap: '0.2em',
      }}>
        {qWords.map((w, i) => {
          const revealed = i < headVisible;
          if (!revealed) return <span key={i} style={{ opacity: 0 }}>{w}</span>;
          const perW = Math.max(1, (qHeadEnd - 4 - qStart) / Math.max(1, qWords.length));
          const wStart = qStart + i * perW;
          const s = spring({ frame: qLocal - wStart, fps, config: { damping: 12, stiffness: 110 } });
          const op = interpolate(qLocal - wStart, [0, 5], [0, 1], { extrapolateRight: 'clamp' });
          return (
            <span key={i} style={{
              display: 'inline-block', opacity: op,
              transform: `scale(${0.7 + 0.3 * s})`,
            }}>{w}</span>
          );
        })}
      </div>

      {/* الخيارات */}
      <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 920 }}>
        {q.options.map((opt, i) => {
          const delay = optStart + i * perOpt;
          const s = spring({ frame: qLocal - delay, fps, config: { damping: 14 } });
          const op = interpolate(qLocal - delay, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
          const x = interpolate(s, [0, 1], [60, 0]);
          // Correct highlight pulse between correctStart and correctEnd.
          const inHighlight = qLocal >= correctStart && i === q.correctIndex;
          const pulsePhase = inHighlight
            ? Math.max(0, Math.min(1, (qLocal - correctStart) / Math.max(1, correctEnd - correctStart)))
            : 0;
          const pulse = inHighlight ? Math.sin(pulsePhase * Math.PI) : 0;
          const isCorrect = i === q.correctIndex;
          const showCorrect = qLocal >= correctStart && isCorrect;
          return (
            <div key={i} style={{
              opacity: op, transform: `translateX(${x}px)`,
              display: 'flex', alignItems: 'center', gap: 12,
              background: showCorrect
                ? `linear-gradient(90deg, ${C.emerald}${Math.round(180 + pulse * 60).toString(16).padStart(2, '0')}, ${C.card})`
                : `${C.card}cc`,
              border: `2px solid ${showCorrect ? C.emerald : C.dim}55`,
              borderRadius: 12, padding: '12px 16px',
              boxShadow: showCorrect ? `0 0 ${12 + 12 * pulse}px ${C.emerald}66` : 'none',
            }}>
              <span style={{
                fontSize: 22, fontWeight: 900, minWidth: 32, height: 32, borderRadius: 8,
                background: showCorrect ? C.emerald : C.bg1, color: showCorrect ? C.bg0 : C.muted,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {['أ', 'ب', 'ج', 'د', 'هـ', 'و'][i] || String.fromCharCode(65 + i)}
              </span>
              <span style={{ fontSize: 24, fontWeight: 700, color: C.white, lineHeight: 1.4 }}>
                {opt}
              </span>
              {showCorrect && (
                <span style={{ marginLeft: 'auto', color: C.emerald, fontSize: 24, fontWeight: 900 }}>✓</span>
              )}
            </div>
          );
        })}
      </div>

      {/* الشرح */}
      <div dir="rtl" style={{
        opacity: interpolate(qLocal - explStart, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
        background: `${C.bg1}cc`, borderRadius: 12, padding: '12px 16px',
        border: `1px solid ${C.emerald}33`, maxWidth: 920,
      }}>
        <div style={{ fontSize: 16, color: C.emerald, fontWeight: 800, marginBottom: 4 }}>الشرح</div>
        <div style={{ fontSize: 22, color: C.white, lineHeight: 1.5, fontWeight: 600 }}>
          {q.explanation}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ── CTA Scene ────────────────────────────────────────────────────────
const CTAScene: React.FC<{
  brandName: string; logoUrl: string; ctaText: string; ctaUrl: string; disclaimer: string;
  frame: number; fps: number;
}> = ({ brandName, logoUrl, ctaText, ctaUrl, disclaimer, frame, fps }) => {
  const resolvedLogo = resolveImg(logoUrl);
  const scale = spring({ frame: frame - 4, fps, config: { damping: 12, stiffness: 90 } });
  const ctaOpacity = interpolate(frame, [8, 24], [0, 1], { extrapolateRight: 'clamp' });
  const urlOpacity = interpolate(frame, [18, 36], [0, 1], { extrapolateRight: 'clamp' });
  const discOpacity = interpolate(frame, [40, 60], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{
      alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
      gap: 22, padding: '150px 60px 360px',
    }}>
      {resolvedLogo && (
        <Img src={resolvedLogo} style={{
          width: 110, height: 110, borderRadius: 22, objectFit: 'cover',
          opacity: ctaOpacity, transform: `scale(${scale})`,
        }} />
      )}
      <div style={{ opacity: ctaOpacity, fontSize: 26, fontWeight: 800, color: C.brand }}>{brandName}</div>

      <div dir="rtl" style={{
        transform: `scale(${scale})`, textAlign: 'center', maxWidth: '92%',
      }}>
        <div style={{ fontSize: 42, fontWeight: 900, color: C.white, lineHeight: 1.35 }}>{ctaText}</div>
      </div>

      <div style={{
        opacity: urlOpacity, background: `${C.card}ee`, borderRadius: 16, padding: '14px 36px',
        border: `2px solid ${C.brand}66`, boxShadow: `0 0 18px ${C.brand}33`,
      }}>
        <div style={{ fontSize: 32, fontWeight: 900, color: C.brand, fontFamily: FONT }}>{ctaUrl}</div>
      </div>

      {disclaimer && (
        <div dir="rtl" style={{
          opacity: discOpacity, fontSize: 16, color: C.dim, textAlign: 'center',
          maxWidth: '88%', lineHeight: 1.5,
        }}>
          {disclaimer}
        </div>
      )}
    </AbsoluteFill>
  );
};
