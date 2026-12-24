/**
 * SceneReel.tsx — حاوية المشاهد الموحدة (أساس التحرير بنمط CapCut).
 * ============================================================
 * تستقبل scenes JSON موحد (scene.schema.ts) وتعرض كل مشهد عبر سجل
 * التأثيرات. نقل/حذف/إضافة/تبديل صورة = تعديل JSON فقط. المدة الكلية =
 * مجموع durationSec للمشاهد × fps. التعليق الصوتي والترجمة اختياريان
 * للمعاينة وإلزاميان في الرندر النهائي (--voice-last).
 *
 * مراجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §4أ
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import { resolveEffectComponent } from '../effects';
import { resolvePalette, type Palette } from '../presets/colors';
import { FONTS } from '../presets/fonts';
import {
  DEFAULT_EFFECT_BY_TYPE, type SceneEffect, type SceneReelSettings, type UnifiedScene,
} from '../schemas/scene.schema';

export interface SubtitleCue { start: number; end: number; text: string; }

// type alias — قيد Record<string, unknown> في <Composition> (interface يكسر الاستدلال).
export type SceneReelProps = {
  scenes: UnifiedScene[];
  settings?: SceneReelSettings;
  /** للاستخدام البرمجي — إن غاب تُحسب من مجموع durationSec. */
  durationInFrames?: number;
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  subtitles?: SubtitleCue[];
};

/** يحل مسار الصورة: اسم ملف بسيط → staticFile، أو URL كامل كما هو. */
function resolveImg(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
    return src;
  }
  return staticFile(src);
}

/**
 * يبني props كل تأثير من محتوى المشهد (نص/بيانات/صورة) + لوحة الألوان.
 * كل القيم من المشهد الحقيقي — لا افتراضات دعائية هنا (الافتراضيات
 * الديمو داخل كل تأثير للمعاينة في الاستوديو فقط).
 */
function buildEffectProps(scene: UnifiedScene, effect: SceneEffect, pal: Palette): Record<string, unknown> {
  const data = (scene.data ?? []).map((d) => ({ label: d.label, value: d.value, color: d.color }));
  const theme = { accentColor: pal.accent, textColor: pal.text, bgColor: pal.bg };
  switch (effect) {
    case 'line-chart':      return { data, title: scene.text, ...theme };
    case 'area-chart':      return { data, title: scene.text, ...theme };
    case 'donut-chart':     return { segments: data, title: scene.text, ...theme };
    case 'progress-bars':   return { items: data, title: scene.text, ...theme };
    case 'stat-counter':
      return { value: data[0]?.value ?? 0, label: scene.text, changeCaption: scene.subtext, ...theme };
    case 'comparison-chart':
      return {
        title: scene.text,
        beforeLabel: data[0]?.label, beforeValue: data[0]?.value,
        afterLabel: data[1]?.label, afterValue: data[1]?.value,
        ...theme,
      };
    case 'ken-burns':       return { imageUrl: scene.image };
    case 'parallax-pan':    return { imageUrl: scene.image };
    case 'zoom-pulse':      return { imageUrl: scene.image };
    case 'screenshot-frame':
      return {
        imageUrl: scene.image,
        text: scene.text,
        subtext: scene.subtext,
        accent: pal.accent,
        background: pal.bg,
      };
    case 'whiteboard-reveal':
      return {
        paths: scene.paths,
        caption: scene.text,
        captionSub: scene.subtext,
        inkColor: '#e5e7eb',
        accentColor: pal.accent,
        bgColor: pal.bg,
      };
    case 'typewriter-subtitle': return { text: scene.text };
    case 'text-highlight':  return { text: scene.text };
    case 'glitch-text':     return { text: scene.text };
    case 'animated-list':   return { items: data.map((d) => ({ label: d.label, color: d.color })) };
    case 'camera-shake':    return { fallbackTitle: scene.text, fallbackSubtext: scene.subtext, ...theme };
    case 'lower-third':     return { name: scene.text, role: scene.subtext, accentColor: pal.accent, textColor: pal.text };
    case 'end-card':        return { title: scene.text, ctaText: scene.subtext, accentColor: pal.accent, textColor: pal.text, bgColor: pal.bg };
    case 'subscribe-reminder': return { accentColor: pal.accent };
    case 'quote-card':      return { quote: scene.text, author: scene.subtext, accentColor: pal.accent, textColor: pal.text, bgColor: pal.bg };
    // الانتقالات: تُعرض في الاستوديو كمشاهد مستقلة — الربط بين المشاهد لاحقاً.
    case 'cross-dissolve':  return { enterTitle: scene.text, accentColor: pal.accent };
    case 'clock-wipe':      return { enterTitle: scene.text, accentColor: pal.accent };
    case 'slide-wipe':      return { enterTitle: scene.text, accentColor: pal.accent };
    default: return { ...theme };
  }
}

const IMAGE_EFFECTS: ReadonlySet<string> = new Set(['ken-burns', 'parallax-pan', 'zoom-pulse', 'screenshot-frame']);

/** مشهد واحد: التأثير + طبقة شارة المصدر فوق الصور + نص علوي للصور. */
const SceneRenderer: React.FC<{
  scene: UnifiedScene; pal: Palette; fontStack: string;
}> = ({ scene, pal, fontStack }) => {
  const effectId: SceneEffect = scene.effect ?? DEFAULT_EFFECT_BY_TYPE[scene.type];
  const meta = resolveEffectComponent(effectId, scene.type);
  if (!meta) {
    // لا تخمين — رسالة واضحة عربية داخل الفريم (يمنع الرندر الصامت الخاطئ).
    return (
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: fontStack }}>
        <div style={{ color: pal.textMuted, fontSize: 40 }}>تأثير غير معروف: {effectId}</div>
      </AbsoluteFill>
    );
  }
  const EffectComponent = meta.component;
  const props = buildEffectProps(scene, effectId, pal);
  const isImageEffect = IMAGE_EFFECTS.has(effectId);
  return (
    <AbsoluteFill>
      <EffectComponent {...props} />
      {/* شارة تتبع مصدر البيانات فوق الصور */}
      {isImageEffect && scene.imageBadge && (
        <div style={{ position: 'absolute', top: 160, left: 24 }}>
          <div style={{
            background: 'rgba(0,0,0,0.7)', borderRadius: 8, padding: '6px 14px',
            border: `1px solid ${pal.accent}44`,
          }}>
            <span style={{ fontSize: 20, fontWeight: 700, color: pal.accent, fontFamily: fontStack }}>
              {scene.imageBadge}
            </span>
          </div>
        </div>
      )}
      {/* نص علوي فوق الصور (عناوين مشاهد اللقطات) */}
      {isImageEffect && scene.text && (
        <div style={{
          position: 'absolute', bottom: 380, left: 0, right: 0,
          textAlign: 'center', padding: '0 40px',
        }}>
          <div style={{
            fontSize: 42, fontWeight: 800, color: pal.text, fontFamily: fontStack,
            textShadow: '0 2px 10px rgba(0,0,0,0.7)', lineHeight: 1.35,
          }}>
            {scene.text}
          </div>
          {scene.subtext && (
            <div style={{ fontSize: 28, color: pal.textMuted, fontFamily: fontStack, marginTop: 8 }}>
              {scene.subtext}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};

/** طبقة الترجمة المتزامنة (نفس منطق PromoAdReel). */
const SubtitleOverlay: React.FC<{
  subtitles: SubtitleCue[]; accentColor: string; textColor: string; fontStack: string;
}> = ({ subtitles, accentColor, textColor, fontStack }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;
  const active = subtitles.find((s) => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;
  const fadeIn = interpolate(currentSec - active.start, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 360, pointerEvents: 'none' }}>
      <div style={{
        opacity: Math.min(fadeIn, fadeOut),
        background: 'rgba(0,0,0,0.72)', borderRadius: 14, padding: '12px 26px',
        maxWidth: '86%', textAlign: 'center', border: `1px solid ${accentColor}33`,
      }}>
        <span style={{ fontSize: 36, fontWeight: 800, color: textColor, fontFamily: fontStack, lineHeight: 1.4 }}>
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};

export const SceneReel: React.FC<SceneReelProps> = (p) => {
  const { fps } = useVideoConfig();
  const pal = resolvePalette(p.settings?.palette);
  const fontStack = (p.settings?.font && FONTS[p.settings.font]?.stack) || FONTS.cairo.stack;

  const sceneFrames = p.scenes.map((s) => Math.max(Math.round((s.durationSec ?? 3) * fps), 1));
  const totalFrames = p.durationInFrames ?? sceneFrames.reduce((a, b) => a + b, 0);
  const logoUrl = resolveImg(p.settings?.logoUrl);

  let cursor = 0;
  return (
    <AbsoluteFill style={{ background: pal.bg }}>
      {p.voiceoverUrl && <Audio src={resolveImg(p.voiceoverUrl)} />}
      <SubtitleOverlay subtitles={p.subtitles ?? []} accentColor={pal.accent} textColor={pal.text} fontStack={fontStack} />

      {/* شريط علوي رفيع: العلامة + العداد النسبي */}
      {p.settings?.brandName && (
        <div style={{
          position: 'absolute', top: 60, left: 0, right: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14,
        }}>
          {logoUrl && <Img src={logoUrl} style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }} />}
          <span style={{ fontSize: 30, fontWeight: 900, color: pal.accent, fontFamily: fontStack }}>
            {p.settings.brandName}
          </span>
        </div>
      )}

      {p.scenes.map((scene, i) => {
        const from = cursor;
        cursor += sceneFrames[i];
        return (
          <Sequence key={scene.id || i} from={from} durationInFrames={sceneFrames[i]}>
            <SceneRenderer scene={scene} pal={pal} fontStack={fontStack} />
          </Sequence>
        );
      })}
      {/* أي فائض عن مجموع المشاهد (voiceover أطول) → خلفية هادئة حتى نهاية المدة */}
      {cursor < totalFrames && (
        <Sequence from={cursor} durationInFrames={totalFrames - cursor}>
          <AbsoluteFill style={{ background: pal.bg }} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};
