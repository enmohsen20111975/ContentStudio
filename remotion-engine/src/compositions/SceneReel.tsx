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
import { buildEffectProps, IMAGE_EFFECTS } from '../effects/props';
import { resolvePalette, type Palette } from '../presets/colors';
import { FONTS } from '../presets/fonts';
import { KaraokeCaptions } from '../components/KaraokeCaptions';
import {
  SceneBackgroundLayer, SceneMediaLayer, SceneTextLayer, SceneTransitionIn,
} from '../components/SceneVisualLayer';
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

// buildEffectProps + IMAGE_EFFECTS انتقلا إلى effects/props.ts (المصدر الوحيد — Rule 28)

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

/** مشهد واحد: التأثير + طبقات التخطيط الحر (Wave 8) + شارة المصدر + نص الصور. */
const SceneRenderer: React.FC<{
  scene: UnifiedScene; pal: Palette; fontStack: string; sceneFrames: number;
}> = ({ scene, pal, fontStack, sceneFrames }) => {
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
  // Wave 8 — وضع التخطيط الحر: أي حقل من (bgStyle/mediaLayout/textLayout) يفعّله.
  // غيابها كلها = السلوك القديم حرفياً (توافق خلفي 100%).
  const hasMediaLayout = Boolean(scene.mediaLayout);
  const hasTextLayout = Boolean(scene.textLayout);
  const freeMedia = hasMediaLayout && Boolean(scene.image);
  const visualProps: Record<string, unknown> = props;
  return (
    <AbsoluteFill>
      {/* الخلفية: bgStyle يغلب — وإلا التأثير القديم يرسم خلفيته بنفسه */}
      {scene.bgStyle && (
        <SceneBackgroundLayer bgStyle={scene.bgStyle} mediaSrc={scene.image} fallbackBg={pal.bg} />
      )}
      {/* الوسائط: mediaLayout يرسم الصورة/الفيديو يدوياً ويحل محل تأثيرات الصور
          (منع الرسم المزدوج) — أما باقي التأثيرات (رسوم/نصوص/هوية) فتبقى كما هي */}
      {freeMedia ? (
        <SceneMediaLayer scene={scene} layout={scene.mediaLayout!} sceneFrames={sceneFrames} />
      ) : (
        <EffectComponent {...visualProps} />
      )}
      {/* شارة تتبع مصدر البيانات فوق الصور — موضع متجاوب حسب المقاس */}
      {(isImageEffect || freeMedia) && scene.imageBadge && (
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
      {/* النص: textLayout يرسمه بموضع/حجم/لون حر (Wave 8) — وإلا النص العلوي القديم.
          screen-studio يعرض النص بنفسه داخل النافذة — لا تكرار فوق الكاريوكي (Wave 3). */}
      {hasTextLayout && scene.text ? (
        <SceneTextLayer
          text={scene.text}
          subtext={scene.subtext}
          layout={scene.textLayout!}
          fontStack={fontStack}
          fallbackColor={pal.text}
        />
      ) : (
        isImageEffect && effectId !== 'screen-studio' && !freeMedia && scene.text && (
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
        )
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
        // Wave 8 — انتقال لكل مشهد: transitionIn يتجاوز settings.transition عند وجوده
        return (
          <Sequence key={scene.id || i} from={from} durationInFrames={sceneFrames[i]}>
            {scene.transitionIn ? (
              <SceneTransitionIn kind={scene.transitionIn} sec={scene.transitionSec}>
                <SceneRenderer scene={scene} pal={pal} fontStack={fontStack} sceneFrames={sceneFrames[i]} />
              </SceneTransitionIn>
            ) : (
              <SceneTransition kind={transition}>
                <SceneRenderer scene={scene} pal={pal} fontStack={fontStack} sceneFrames={sceneFrames[i]} />
              </SceneTransition>
            )}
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
