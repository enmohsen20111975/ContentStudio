/**
 * ad-autostoryboard.ts — تقدير كابشن إيقاعي + ثوابت القوالب التلقائية.
 * ============================================================================
 * estimateCaptionsFromScenes: يقسم نص كل مشهد إلى شرائح مقروءة ويوزعها على
 * مدة المشهد بالتساوي — توقيت تقديري للمعاينة فقط؛ الترجمة النهائية المزامنة
 * تأتي من خط الإنتاج (scene_timings المقاسة من الصوت الفعلي — Rule 27 صادق).
 */
import type { SubtitleCue } from '@/lib/ad-project';

/** CTA الافتراضي عند غياب دعوة براند (نص عام — ليس بيانات). */
export const CTA_TEXT = 'تابعنا للمزيد';

/** معرّفات القوالب التلقائية (تُعرض فقط إن وصّل الاستضافة لها). */
export type AutoTemplateId = 'radar' | 'pick' | 'news' | 'edu';

const WORDS_PER_CUE = 9;
const MIN_CUE_SEC = 0.8;

export function estimateCaptionsFromScenes(
  items: { durationInFrames: number; narration: string }[],
  fps: number = 30,
): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let cursor = 0;
  for (const item of items) {
    const dur = Math.max(1, Math.floor(item.durationInFrames || 0)) / fps;
    const words = (item.narration || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      cursor += dur;
      continue;
    }
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += WORDS_PER_CUE) {
      chunks.push(words.slice(i, i + WORDS_PER_CUE).join(' '));
    }
    const per = Math.max(MIN_CUE_SEC, dur / chunks.length);
    for (let i = 0; i < chunks.length; i += 1) {
      const start = cursor + i * per;
      cues.push({
        start: Math.round(start * 100) / 100,
        end: Math.round(Math.min(cursor + dur, start + per) * 100) / 100,
        text: chunks[i],
      });
    }
    cursor += dur;
  }
  return cues;
}
