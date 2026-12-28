/**
 * props.ts — بناء props كل تأثير من محتوى المشهد (المصدر الوحيد — Rule 28).
 * ============================================================
 * انتقل من SceneReel.tsx (Wave 8) ليُعاد استخدامه حصراً من:
 *  - SceneReel (المشاهد الموحدة — خط الإنتاج)،
 *  - EditorEffectLayer (المحرر اليدوي — layer المؤثرات فوق عناصر المشهد).
 * كل القيم من المشهد الحقيقي — لا افتراضات دعائية هنا (الافتراضيات الديمو
 * داخل كل تأثير للمعاينة في الاستوديو فقط).
 */
import type { Palette } from '../presets/colors';
import type { SceneEffect, UnifiedScene } from '../schemas/scene.schema';

export function buildEffectProps(scene: UnifiedScene, effect: SceneEffect, pal: Palette): Record<string, unknown> {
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

/** التأثيرات التي تعرض أرقاماً — بلا بيانات حقيقية تعرض رسالة صدق بدل فراغ (Rule 27). */
export const DATA_DRIVEN_EFFECTS: ReadonlySet<string> = new Set([
  'line-chart', 'area-chart', 'donut-chart', 'stat-counter',
  'comparison-chart', 'progress-bars', 'animated-list',
]);

/** التأثيرات التي ترسم scene.image بنفسها (طبقة الوسائط اليدوية تحل محلها عند mediaLayout). */
export const IMAGE_EFFECTS: ReadonlySet<string> = new Set([
  'ken-burns', 'parallax-pan', 'zoom-pulse', 'screenshot-frame', 'screen-studio',
]);
