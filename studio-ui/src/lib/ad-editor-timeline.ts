/**
 * ad-editor-timeline.ts — جسر مستند المشروع ↔ خط الزمن OSS + جلسات السحب.
 * ============================================================================
 * docToTimelineData يبني صفوف المسارات الأربعة (مشاهد/نصوص/تعليق/موسيقى) من
 * AdProjectDoc نفسه — بلا أي حالة مشتقة مخزنة (الخط الزمني عرض فقط).
 * جلسات السحب (move/resize) تعمل بلا setState أثناء السحب (rAF على DOM)
 * وتلتزم القيمة النهائية مرة واحدة عند الإفلات — خطوة Undo واحدة لكل عملية.
 */
import type { TimelineAction, TimelineRow } from '@xzdarcy/timeline-engine';
import { docTotalFrames, type AdProjectDoc, type AdTextElement } from '@/lib/ad-project';

export const FPS = 30;
export const ROW_VIDEO = 'video';
export const ROW_TEXT = 'text';
export const ROW_VOICE = 'voice';
export const ROW_MUSIC = 'music';
/** فاصل معرّف عنصر النص في المسار: `${sceneId}::${elIdx}` */
export const TEXT_ACTION_SEP = '::';

// ── بناء بيانات خط الزمن من المستند ──────────────────────────────────────

export function docToTimelineData(doc: AdProjectDoc): TimelineRow[] {
  const fps = FPS;
  const videoActions: TimelineAction[] = [];
  const textActions: TimelineAction[] = [];
  let cursor = 0;

  for (const scene of doc.scenes) {
    const dur = Math.max(1, Math.floor(scene.durationInFrames || 90)) / fps;
    videoActions.push({
      id: scene.id,
      start: cursor,
      end: cursor + dur,
      effectId: 'scene',
    });
    for (let j = 0; j < scene.elements.length; j += 1) {
      const el = scene.elements[j];
      if (el.type !== 'text') continue;
      const t = el as AdTextElement;
      const delayF = Math.max(0, Math.floor(t.delay || 0));
      const visibleF = Math.floor(t.visibleFrames || Math.max(10, scene.durationInFrames - delayF));
      const start = cursor + delayF / fps;
      const end = start + Math.max(0.2, visibleF / fps);
      textActions.push({
        id: `${scene.id}${TEXT_ACTION_SEP}${j}`,
        start,
        end,
        effectId: 'text',
      });
    }
    cursor += dur;
  }

  const totalSec = Math.max(cursor, docTotalFrames(doc) / fps);
  const rows: TimelineRow[] = [
    { id: ROW_VIDEO, actions: videoActions, rowHeight: 32 },
    { id: ROW_TEXT, actions: textActions, rowHeight: 32 },
  ];
  if (doc.voiceoverText.trim()) {
    rows.push({
      id: ROW_VOICE,
      actions: [{ id: 'voice-track', start: 0, end: totalSec, effectId: 'voice' }],
      rowHeight: 32,
    });
  } else {
    rows.push({ id: ROW_VOICE, actions: [], rowHeight: 32 });
  }
  if (doc.music?.src) {
    rows.push({
      id: ROW_MUSIC,
      actions: [{ id: 'music-track', start: 0, end: totalSec, effectId: 'music' }],
      rowHeight: 32,
    });
  } else {
    rows.push({ id: ROW_MUSIC, actions: [], rowHeight: 32 });
  }
  return rows;
}

// ── جلسات السحب في المعاينة (بلا re-render أثناء السحب) ───────────────────

export type DragMode = 'move' | 'resize';

export interface DragSession {
  mode: DragMode;
  startX: number;
  startY: number;
  scale: number;
  orig: { x: number; y: number; width: number; height: number };
  last: { x?: number; y?: number; width?: number; height?: number };
  changed: boolean;
}

export function beginDragSession(
  mode: DragMode,
  orig: { x: number; y: number; width: number; height: number },
  start: { x: number; y: number },
  scale: number,
): DragSession {
  return { mode, startX: start.x, startY: start.y, scale, orig: { ...orig }, last: {}, changed: false };
}

export function trackDragMove(s: DragSession, dx: number, dy: number): void {
  if (s.mode === 'move') {
    const x = Math.max(0, Math.round(s.orig.x + dx / s.scale));
    const y = Math.max(0, Math.round(s.orig.y + dy / s.scale));
    s.last = { x, y };
    s.changed = s.changed || x !== s.orig.x || y !== s.orig.y;
  } else {
    const width = Math.max(40, Math.round(s.orig.width + dx / s.scale));
    const height = Math.max(40, Math.round(s.orig.height + dy / s.scale));
    s.last = { width, height };
    s.changed = s.changed || width !== s.orig.width || height !== s.orig.height;
  }
}

/** يعيد patch القيمة النهائية إن تغيّرت فعلاً — وإلا null (بلا خطوة تراجع). */
export function commitDragSession(s: DragSession): {
  x?: number; y?: number; width?: number; height?: number;
} | null {
  if (!s.changed) return null;
  return { ...s.last };
}
