/**
 * SceneReel.tsx — حاوية المشاهد الموحدة (أساس التحرير بنمط CapCut).
 * ============================================================
 * تستقبل scenes JSON موحد (scene.schema.ts) وتعرض كل مشهد عبر سجل
 * التأثيرات. نقل/حذف/إضافة/تبديل صورة = تعديل JSON فقط. المدة الكلية =
 * مجموع durationSec للمشاهد × fps. التعليق الصوتي والترجمة اختياريان
 * للمعاينة وإلزاميان في الرندر النهائي (--voice-last).
 *
 * دعم المقاسات المتجاوب (Wave 1 — ContentStudio):
 * نفس المشاهد JSON تُرندر على 9:16 (1080×1920) أو 16:9 (1920×1080)
 * أو 1:1 (1080×1080) — المواضع الإطارية (شريط العلامة، الترجمة، شارات
 * الصور) تُحسب من أبعاد الفيديو الفعلية عبر getAspectLayout() بدل
 * قيم رأسية ثابتة. المدة والمحتوى لا يتغيران بين المقاسات.
 *
 * مراجع: docs/CONTENT_ENGINE_BORROWING_LIST_2026-12-18.md §4أ
 */
import React from 'react';
import {
  AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile,
  useCurrentFrame, useVideoConfig,
} from 'remotion';
import { resolveEffectComponent } from '../effects';
import { resolvePalette, type Palette } from '../presets/colors';
import { FONTS } from '../presets/fonts';
import { KaraokeCaptions } from '../components/KaraokeCaptions';
import {
  DEFAULT_EFFECT_BY_TYPE, type SceneEffect, type SceneReelSettings, type SceneTransition,
  type UnifiedScene,
} from '../schemas/scene.schema';

export interface SubtitleCue { start: number; end: number; text: string; }

// ── تخطيط متجاوب حسب المقاس (حتمي 100% — بلا عشوائية) ─────────────────
export type AspectLayout = {
  /** فئة المقاس — تُستخدم للتفرع الواضح بلا حسابات مخفية. */
  kind: 'vertical' | 'square' | 'wide';
  /** إزاحة شريط العلامة من الأعلى. */
  brandBarTop: number;
  /** حجم شعار العلامة داخل الشريط العلوي. */
  brandLogoSize: number;
  brandFontSize: number;
  /** المسافة السفلية لطبقة الترجمة (لأعلى من الحافة). */
  subtitlePadBottom: number;
  subtitleFontSize: number;
  /** شارة مصدر البيانات فوق الصور. */
  imageBadgeTop: number;
  imageBadgeSide: number;
  /** النص العلوي فوق مشاهد الصور. */
  imageTextBottom: number;
  imageTextFontSize: number;
  imageTextSubFontSize: number;
  imageTextPadX: number;
};

/** يشتق التخطيط من أبعاد الفيديو الفعلية (width/height من useVideoConfig).
 * القيم الرأسية مطابقة للسلوك السابق حرفياً — المقاسات الأخرى نسب متجاوبة. */
export function getAspectLayout(width: number, height: number): AspectLayout {
  const minDim = Math.min(width, height);
  if (height > width) {
    // 9:16 — القيم الأصلية كما هي (1080×1920)
    return {
      kind: 'vertical',
      brandBarTop: 60,
      brandLogoSize: 64,
      brandFontSize: 30,
      subtitlePadBottom: 360,
      subtitleFontSize: 36,
      imageBadgeTop: 160,
      imageBadgeSide: 24,
      imageTextBottom: 380,
      imageTextFontSize: 42,
      imageTextSubFontSize: 28,
      imageTextPadX: 40,
    };
  }
  if (width === height) {
    // 1:1 (1080×1080)
    return {
      kind: 'square',
      brandBarTop: Math.round(height * 0.03),
      brandLogoSize: Math.round(minDim * 0.052),
      brandFontSize: Math.round(minDim * 0.026),
      subtitlePadBottom: Math.round(height * 0.14),
      subtitleFontSize: Math.round(minDim * 0.034),
      imageBadgeTop: Math.round(height * 0.05),
      imageBadgeSide: Math.round(minDim * 0.022),
      imageTextBottom: Math.round(height * 0.22),
      imageTextFontSize: Math.round(minDim * 0.039),
      imageTextSubFontSize: Math.round(minDim * 0.026),
      imageTextPadX: Math.round(minDim * 0.037),
    };
  }
  // 16:9 (1920×1080)
  return {
    kind: 'wide',
    brandBarTop: Math.round(height * 0.035),
    brandLogoSize: Math.round(minDim * 0.052),
    brandFontSize: Math.round(minDim * 0.026),
    subtitlePadBottom: Math.round(height * 0.11),
    subtitleFontSize: Math.round(minDim * 0.034),
    imageBadgeTop: Math.round(height * 0.055),
    imageBadgeSide: Math.round(minDim * 0.022),
    imageTextBottom: Math.round(height * 0.2),
    imageTextFontSize: Math.round(minDim * 0.039),
    imageTextSubFontSize: Math.round(minDim * 0.026),
    imageTextPadX: Math.round(minDim * 0.037),
  };
}

// type alias — قيد Record<string, unknown> في <Composition> (interface يكسر الاستدلال).
export type SceneReelProps = {
  scenes: UnifiedScene[];
  settings?: SceneReelSettings;
  /** للاستخدام البرمجي — إن غاب تُحسب من مجموع durationSec. */
  durationInFrames?: number;
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  subtitles?: SubtitleCue[];
  /** كاريوكي كلمة بكلمة — من captions_words.json (يحل محل SubtitleOverlay). */
  captionWords?: { word: string; startMs: number; endMs: number }[];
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
    case 'screen-studio':
      return {
        imageUrl: scene.image,
        title: scene.text,
        subtext: scene.subtext,
        accent: pal.accent,
        background: pal.bg,
        focus: scene.focus,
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

const IMAGE_EFFECTS: ReadonlySet<string> = new Set(['ken-burns', 'parallax-pan', 'zoom-pulse', 'screenshot-frame', 'screen-studio']);

const CL = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** عدد فريمات انتقال الدخول — داخل مدة المشهد نفسها (بلا تغيير المدة الكلية). */
const TRANSITION_FRAMES = 12;

/**
 * Wave 3 — انتقال دخول المشهد السينمائي (fade | slide | wipe).
 * حتمي 100%: يتحرك داخل أول فريمات المشهد حصراً — مجموع المشاهد وزمن الصوت
 * يبقيان متطابقين حرفياً (بلا overlap يكسر مزامنة التعليق الصوتي).
 */
const SceneTransition: React.FC<{ kind: SceneTransition; children: React.ReactNode }> = ({ kind, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!kind || kind === 'none') return <React.Fragment>{children}</React.Fragment>;
  const t = spring({ frame, fps, durationInFrames: TRANSITION_FRAMES, config: { damping: 200, mass: 0.9 } });
  if (kind === 'fade') {
    return <AbsoluteFill style={{ opacity: interpolate(t, [0, 1], [0, 1], CL) }}>{children}</AbsoluteFill>;
  }
  if (kind === 'slide') {
    // انزلاق من اليسار (اتجاه القراءة العربية) مع تلاشٍ خفيف
    return (
      <AbsoluteFill style={{
        opacity: interpolate(t, [0, 1], [0.3, 1], CL),
        transform: `translateX(${interpolate(t, [0, 1], [-90, 0], CL)}px)`,
      }}>{children}</AbsoluteFill>
    );
  }
  // wipe — كشف من اليمين لليسار (inset يسار يتقلص — اتجاه القراءة العربية)
  return (
    <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${interpolate(t, [0, 1], [100, 0], CL)}%)` }}>
      {children}
    </AbsoluteFill>
  );
};

/** مشهد واحد: التأثير + طبقة شارة المصدر فوق الصور + نص علوي للصور. */
const SceneRenderer: React.FC<{
  scene: UnifiedScene; pal: Palette; fontStack: string;
}> = ({ scene, pal, fontStack }) => {
  const { width, height } = useVideoConfig();
  const layout = getAspectLayout(width, height);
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
      {/* شارة تتبع مصدر البيانات فوق الصور — موضع متجاوب حسب المقاس */}
      {isImageEffect && scene.imageBadge && (
        <div style={{ position: 'absolute', top: layout.imageBadgeTop, left: layout.imageBadgeSide }}>
          <div style={{
            background: 'rgba(0,0,0,0.7)', borderRadius: 8, padding: '6px 14px',
            border: `1px solid ${pal.accent}44`,
          }}>
            <span style={{ fontSize: Math.round(layout.subtitleFontSize * 0.55), fontWeight: 700, color: pal.accent, fontFamily: fontStack }}>
              {scene.imageBadge}
            </span>
          </div>
        </div>
      )}
      {/* نص علوي فوق الصور (عناوين مشاهد اللقطات) — موضع متجاوب حسب المقاس.
          screen-studio يعرض النص بنفسه داخل النافذة — لا تكرار فوق الكاريوكي (Wave 3). */}
      {isImageEffect && effectId !== 'screen-studio' && scene.text && (
        <div style={{
          position: 'absolute', bottom: layout.imageTextBottom, left: 0, right: 0,
          textAlign: 'center', padding: `0 ${layout.imageTextPadX}px`,
        }}>
          <div style={{
            fontSize: layout.imageTextFontSize, fontWeight: 800, color: pal.text, fontFamily: fontStack,
            textShadow: '0 2px 10px rgba(0,0,0,0.7)', lineHeight: 1.35,
          }}>
            {scene.text}
          </div>
          {scene.subtext && (
            <div style={{ fontSize: layout.imageTextSubFontSize, color: pal.textMuted, fontFamily: fontStack, marginTop: 8 }}>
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
  const { fps, width, height } = useVideoConfig();
  const layout = getAspectLayout(width, height);
  const currentSec = frame / fps;
  const active = subtitles.find((s) => currentSec >= s.start && currentSec < s.end);
  if (!active) return null;
  const fadeIn = interpolate(currentSec - active.start, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(active.end - currentSec, [0, 0.15], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: layout.subtitlePadBottom, pointerEvents: 'none' }}>
      <div style={{
        opacity: Math.min(fadeIn, fadeOut),
        background: 'rgba(0,0,0,0.72)', borderRadius: 14, padding: '12px 26px',
        maxWidth: '86%', textAlign: 'center', border: `1px solid ${accentColor}33`,
      }}>
        <span style={{ fontSize: layout.subtitleFontSize, fontWeight: 800, color: textColor, fontFamily: fontStack, lineHeight: 1.4 }}>
          {active.text}
        </span>
      </div>
    </AbsoluteFill>
  );
};

export const SceneReel: React.FC<SceneReelProps> = (p) => {
  const { fps, width, height } = useVideoConfig();
  const layout = getAspectLayout(width, height);
  const pal = resolvePalette(p.settings?.palette);
  const fontStack = (p.settings?.font && FONTS[p.settings.font]?.stack) || FONTS.cairo.stack;
  const transition: SceneTransition = p.settings?.transition ?? 'none';
  const karaokeActive = Boolean(p.captionWords && p.captionWords.length > 0);

  const sceneFrames = p.scenes.map((s) => Math.max(Math.round((s.durationSec ?? 3) * fps), 1));
  const totalFrames = p.durationInFrames ?? sceneFrames.reduce((a, b) => a + b, 0);
  const logoUrl = resolveImg(p.settings?.logoUrl);

  let cursor = 0;
  return (
    <AbsoluteFill style={{ background: pal.bg }}>
      {p.voiceoverUrl && <Audio src={resolveImg(p.voiceoverUrl)} />}

      {/* شريط علوي رفيع: العلامة + العداد النسبي */}
      {p.settings?.brandName && (
        <div style={{
          position: 'absolute', top: layout.brandBarTop, left: 0, right: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14,
        }}>
          {logoUrl && <Img src={logoUrl} style={{ width: layout.brandLogoSize, height: layout.brandLogoSize, borderRadius: 12, objectFit: 'cover' }} />}
          <span style={{ fontSize: layout.brandFontSize, fontWeight: 900, color: pal.accent, fontFamily: fontStack }}>
            {p.settings.brandName}
          </span>
        </div>
      )}

      {p.scenes.map((scene, i) => {
        const from = cursor;
        cursor += sceneFrames[i];
        return (
          <Sequence key={scene.id || i} from={from} durationInFrames={sceneFrames[i]}>
            <SceneTransition kind={transition}>
              <SceneRenderer scene={scene} pal={pal} fontStack={fontStack} />
            </SceneTransition>
          </Sequence>
        );
      })}
      {/* أي فائض عن مجموع المشاهد (voiceover أطول) → خلفية هادئة حتى نهاية المدة */}
      {cursor < totalFrames && (
        <Sequence from={cursor} durationInFrames={totalFrames - cursor}>
          <AbsoluteFill style={{ background: pal.bg }} />
        </Sequence>
      )}

      {/* طبقات الترجمة فوق كل المشاهد — الكاريوكي يحل محل الترجمة القديمة
          عند توفر كلمات حقيقية من captions_words.json (Wave 3) */}
      {karaokeActive ? (
        <KaraokeCaptions
          words={p.captionWords!}
          activeColor={pal.accent.startsWith('#f') || pal.accent.startsWith('#F') ? '#fbbf24' : '#34d399'}
          fontStack={fontStack}
          // الكاريوكي أخفض من الترجمة القديمة (نمط Hormozi — أسفل الأمان) — يترك فوتر إطار Screen-Studio حراً
          padBottom={Math.round(layout.subtitlePadBottom * 0.62)}
        />
      ) : (
        <SubtitleOverlay subtitles={p.subtitles ?? []} accentColor={pal.accent} textColor={pal.text} fontStack={fontStack} />
      )}
    </AbsoluteFill>
  );
};
