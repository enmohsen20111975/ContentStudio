/**
 * content-factory-storyboard.ts — تحويل مشاهد خط الإنتاج الموحّدة → مستند المحرر.
 * ============================================================================
 * backend/server.py (run_script_stage) يعيد مشاهد موحّدة بالشكل:
 *   { id, type: hook|chart|proof|text|image|list|comparison|quote|cta,
 *     effect, text, subtext?, data?: [{label, value}], durationSec }
 * هذا الملف ينسخها حرفياً (نصوص/أرقام كما وردت — بلا تحويل أو اختراع — Rule 27)
 * إلى مستند عناصر حرّة AdProjectDoc قابل للفتح في المحرر اليدوي (GenericAdReel).
 */
import {
  buildGenericAdProps,
  createScene,
  createTextElement,
  normalizeAdProjectDoc,
  docTotalFrames,
  type AdProjectDoc,
  type AdSocialKit,
  type SubtitleCue,
} from '@/lib/ad-project';
import { estimateCaptionsFromScenes } from '@/lib/ad-autostoryboard';

/** عنصر بيانات موحّد من خط الإنتاج — label/value كما يعيد الـ LLM المحلي. */
export interface UnifiedDataItem {
  label: string;
  value: number;
}

/** مشهد موحّد — نفس مخطط JSON المطلوب من النموذج في backend/server.py. */
export interface UnifiedScene {
  id?: string;
  type: string;
  effect?: string;
  text: string;
  subtext?: string;
  data?: UnifiedDataItem[];
  durationSec?: number;
  /** صورة/لقطة للمشهد (تُستخدم في image/screenshot — موجودة في backend). */
  image?: string;
  /** تركيز الزوم لإطار Screen-Studio (walkthrough_manifest.json). */
  focus?: Record<string, unknown>;
}

/** حزمة السكريبت كما تعيدها نقاط /api/pipeline/script و /api/pipeline/auto. */
export interface ScriptPackage {
  title: string;
  narration_script: string;
  scenes: UnifiedScene[];
  social_kit?: AdSocialKit;
  warnings?: string[];
  project_id?: string;
  aspect?: string;
  model?: string;
  fact_pack_available?: boolean;
}

export interface RichStoryboardResult {
  doc: AdProjectDoc;
  subtitles: SubtitleCue[];
  /** حوار بودكاست — غير مستخدم في المسار الحالي (محمول مستقبلاً). */
  dialogueScenes?: { speaker: 'host_m' | 'host_f'; text: string }[];
}

const DARK_PALETTES: { bg: string; grad: string }[] = [
  { bg: '#060d18', grad: '#0f172a' },
  { bg: '#0a0f1a', grad: '#101c2c' },
  { bg: '#04211d', grad: '#0b1220' },
  { bg: '#0d0b06', grad: '#1c1508' },
];

function sceneBackground(type: string, effect: string, idx: number): { bg: string; grad?: string } {
  if (effect.startsWith('whiteboard')) return { bg: '#f8f7f2' };
  if (type === 'cta') return { bg: '#042f2e', grad: '#0f172a' };
  return DARK_PALETTES[idx % DARK_PALETTES.length];
}

function inkColor(effect: string): string {
  return effect.startsWith('whiteboard') ? '#0f172a' : '#f8fafc';
}

/** يبني مستند المحرر من حزمة السكريبت — النصوص والأرقام كما وردت حرفياً. */
export function buildRichStoryboardFromScriptPackage(pack: ScriptPackage): RichStoryboardResult {
  const scenes = (pack.scenes || []).map((us, idx) => {
    const effect = String(us.effect || '');
    const type = String(us.type || 'text');
    const { bg, grad } = sceneBackground(type, effect, idx);
    const ink = inkColor(effect);
    const isWb = effect.startsWith('whiteboard');
    const dur = Math.max(30, Math.round((us.durationSec || 3) * 30));
    const elements = [
      createTextElement({
        text: us.text || '',
        x: 90, y: type === 'cta' ? 800 : 360, width: 900,
        fontSize: type === 'hook' ? 64 : type === 'cta' ? 60 : 52,
        fontWeight: type === 'hook' || type === 'cta' ? 900 : 800,
        align: 'center',
        color: ink,
        entrance: isWb ? 'typewriter' : type === 'cta' ? 'pop' : 'rise',
        bg: type === 'cta' ? 'rgba(13,148,136,0.30)' : undefined,
        padding: type === 'cta' ? 30 : undefined,
        radius: type === 'cta' ? 24 : undefined,
      }),
    ];
    let delay = 10;
    if (us.subtext && us.subtext.trim()) {
      elements.push(
        createTextElement({
          text: us.subtext.trim(),
          x: 90, y: type === 'cta' ? 1000 : 560, width: 900,
          fontSize: 38, fontWeight: 600, align: 'center',
          color: isWb ? '#334155' : '#94a3b8',
          entrance: 'fade', delay,
        }),
      );
      delay += 8;
    }
    for (const item of (us.data || []).slice(0, 4)) {
      const label = String(item?.label ?? '').trim();
      const value = Number(item?.value);
      if (!label) continue;
      const shown = Number.isFinite(value) ? `${label}: ${value}` : label;
      elements.push(
        createTextElement({
          text: shown,
          x: 90, y: 660 + elements.length * 90, width: 900,
          fontSize: 40, fontWeight: 800, align: 'center',
          color: isWb ? '#0f766e' : '#2dd4bf',
          entrance: isWb ? 'typewriter' : 'fade',
          delay,
        }),
      );
      delay += 8;
    }
    return createScene({
      background: bg,
      backgroundGradient: grad,
      durationInFrames: dur,
      whiteboard: isWb || undefined,
      elements,
      // Wave 8 — البيانات الحقيقية تنتقل كما هي لطبقة المؤثرات (Rule 27)
      text: us.text || '',
      subtext: us.subtext || undefined,
      effect: us.effect || undefined,
      data: (us.data || []).map((d) => ({ label: String(d.label), value: Number(d.value) })),
    });
  });

  const doc = normalizeAdProjectDoc({
    name: pack.title || 'مشروع خط الإنتاج',
    voice: 'habibi-eg',
    voiceoverText: pack.narration_script || '',
    music: null,
    scenes,
    socialKit: pack.social_kit,
    projectId: pack.project_id,
    aspect: pack.aspect,
  });

  const subtitles = estimateCaptionsFromScenes(
    scenes.map((s, i) => ({ durationInFrames: s.durationInFrames, narration: (pack.scenes[i] || { text: '' }).text || '' })),
  );

  return { doc, subtitles };
}

/** props معاينة جاهزة لحزمة السكريبت (اختصار شائع في الواجهة). */
export function storyboardPreviewProps(built: RichStoryboardResult) {
  return buildGenericAdProps(built.doc, { subtitles: built.subtitles });
}

/** مدة المستند بالثواني (تقدير العرض — الرندر النهائي يزامن من الصوت). */
export function storyboardDurationSec(built: RichStoryboardResult): number {
  return Math.round((docTotalFrames(built.doc) / 30) * 10) / 10;
}

// ── Wave 8 — جسر «مدير التسويق» → «المحرر اليدوي» ──────────────────────────

/** مشهد من حزمة غرفة الفيديو المتقن — نصوص حقيقية كما وردت (Rule 27). */
export interface DirectorSceneLite {
  beat?: string;
  tts_text?: string;
  screen_text?: string;
  subtext_ar?: string;
}

/**
 * يبني مستند المحرر من مشاهد المخرج المتقن — النصوص منسوخة حرفياً:
 * نص الشاشة من screen_text وإلا tts_text، ونص النطق narration = tts_text،
 * والنص الثانوي subtext_ar كما هو. بلا تحويل أو اختراع.
 */
export function buildEditorDocFromDirectorPack(pack: {
  title?: string;
  brief?: string;
  winning_hook?: string;
  scenes?: DirectorSceneLite[];
}): AdProjectDoc {
  const scenes = (pack.scenes || []).map((sc, idx) => {
    const mainText = (sc.screen_text || sc.tts_text || '').trim();
    const sub = (sc.subtext_ar || '').trim();
    const elements = [
      createTextElement({
        text: mainText || `${sc.beat || 'مشهد'} ${idx + 1}`,
        x: 90, y: idx === 0 ? 360 : 480, width: 900,
        fontSize: idx === 0 ? 64 : 52,
        fontWeight: idx === 0 ? 900 : 800,
        align: 'center',
        color: '#f8fafc',
        entrance: idx === 0 ? 'rise' : 'fade',
      }),
    ];
    if (sub) {
      elements.push(createTextElement({
        text: sub,
        x: 90, y: idx === 0 ? 560 : 680, width: 900,
        fontSize: 38, fontWeight: 600, align: 'center',
        color: '#94a3b8', entrance: 'fade', delay: 10,
      }));
    }
    return createScene({
      background: idx === 0 ? '#04211d' : '#060d18',
      backgroundGradient: '#0f172a',
      durationInFrames: 90,
      elements,
      // نص النطق الحقيقي للمشهد — مصدر زر «ولّد الصوت المصري من النص»
      narration: (sc.tts_text || '').trim(),
      text: mainText,
      subtext: sub || undefined,
    });
  });
  return normalizeAdProjectDoc({
    name: pack.title || 'فكرة من مدير التسويق',
    voice: 'habibi-eg',
    voiceoverText: (pack.scenes || []).map((s) => (s.tts_text || '').trim()).filter(Boolean).join('\n'),
    music: null,
    scenes,
  });
}
