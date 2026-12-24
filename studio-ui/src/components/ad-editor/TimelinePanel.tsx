'use client';
/**
 * TimelinePanel.tsx — خط الزمن متعدد المسارات (CapCut-ستايل) فوق OSS.
 * ==================================================================
 * الأساس: @xzdarcy/react-timeline-editor (MIT) — محرك سحب/قص/تقسيم/انجذاب
 * مجرّب — نربطه بمستند مشروعنا (ad-editor-timeline.ts) وبمعاينة Remotion.
 *
 * المسارات الأربعة: فيديو (مشاهد متلاصقة) / نصوص عربية / تعليق صوتي / موسيقى.
 * شريط الأدوات: تشويف، تقسيم عند المؤشر، تكرار/حذف، تراجع/إعادة، تقريب، انجذاب.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Timeline, type TimelineState } from '@xzdarcy/react-timeline-editor';
import type { TimelineAction, TimelineRow } from '@xzdarcy/timeline-engine';
import '@xzdarcy/react-timeline-editor/dist/react-timeline-editor.css';
import './timeline-dark.css';
import {
  Play, Pause, Scissors, Copy, Trash2, Undo2, Redo2, ZoomIn, ZoomOut, Magnet,
  Film, Type, Volume2, Music as MusicIcon, MousePointer2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FPS, ROW_VIDEO, ROW_TEXT, ROW_VOICE, ROW_MUSIC, TEXT_ACTION_SEP } from '@/lib/ad-editor-timeline';
import type { AdProjectDoc, AdTextElement } from '@/lib/ad-project';

const TIME_AREA_H = 32; // ارتفاع منطقة الأرقام في OSS CSS — عمود العناوين يُحاذيها

interface TimelinePanelProps {
  doc: AdProjectDoc;
  timelineData: TimelineRow[];
  timelineRef: React.MutableRefObject<TimelineState | null>;
  playing: boolean;
  currentTime: number;
  totalSec: number;
  onPlayPause: () => void;
  onSeek: (sec: number) => void;
  onSceneResize: (sceneId: string, dir: 'left' | 'right', deltaSec: number) => void;
  onTextMove: (actionId: string, newStartSec: number) => void;
  onTextResize: (actionId: string, dir: 'left' | 'right', deltaSec: number) => void;
  onSelectAction: (rowId: string, actionId: string) => void;
  onSplit: () => void;
  onDuplicateScene: () => void;
  onDeleteSelection: () => void;
  canUndo: boolean; canRedo: boolean;
  onUndo: () => void; onRedo: () => void;
  hasVideoSelection: boolean;
}

const TRACK_HEADERS: { id: string; label: string; icon: React.ReactNode }[] = [
  { id: ROW_VIDEO, label: 'المشاهد', icon: <Film className="w-3.5 h-3.5" /> },
  { id: ROW_TEXT, label: 'النصوص', icon: <Type className="w-3.5 h-3.5" /> },
  { id: ROW_VOICE, label: 'التعليق الصوتي', icon: <Volume2 className="w-3.5 h-3.5" /> },
  { id: ROW_MUSIC, label: 'الموسيقى', icon: <MusicIcon className="w-3.5 h-3.5" /> },
];

export function TimelinePanel(p: TimelinePanelProps) {
  const [scaleWidth, setScaleWidth] = useState(110);
  const [gridSnap, setGridSnap] = useState(true);
  const resizeStart = useRef<{ dir: 'left' | 'right'; start: number; end: number } | null>(null);
  const moveStart = useRef<{ start: number } | null>(null);

  // ── معاينات مخصصة للمقاطع (نفس بيانات المشروع — لا اختلاق) ──
  const getActionRender = useCallback((action: TimelineAction, row: TimelineRow): React.ReactNode => {
    if (row.id === ROW_VIDEO) {
      const idx = p.doc.scenes.findIndex(s => s.id === action.id);
      const scene = p.doc.scenes[idx];
      const dur = Math.max(1, Math.floor(scene?.durationInFrames || 90));
      return (
        <div className="flex items-center gap-2 h-full px-2 rounded-md bg-gradient-to-l from-teal-900/70 to-zinc-800/80 border border-teal-700/50 overflow-hidden select-none" dir="rtl">
          <Film className="w-3 h-3 text-teal-300 shrink-0" />
          <span className="text-[10px] font-bold text-teal-200 whitespace-nowrap">مشهد {idx + 1}</span>
          <span className="text-[9px] text-zinc-400 whitespace-nowrap">{(dur / FPS).toFixed(1)}ث · {scene?.elements.length || 0} عنصر</span>
        </div>
      );
    }
    if (row.id === ROW_TEXT) {
      const [sceneId, elIdxStr] = action.id.split(TEXT_ACTION_SEP);
      const idx = p.doc.scenes.findIndex(s => s.id === sceneId);
      const elIdx = Number(elIdxStr);
      const el = idx >= 0 ? p.doc.scenes[idx].elements[elIdx] : null;
      const text = el && el.type === 'text' ? (el as AdTextElement).text : '';
      return (
        <div className="flex items-center gap-1.5 h-full px-2 rounded-md bg-zinc-800/90 border border-teal-800/60 overflow-hidden select-none" dir="rtl">
          <Type className="w-3 h-3 text-teal-400 shrink-0" />
          <span className="text-[10px] text-zinc-200 truncate">{text.slice(0, 60) || 'نص'}</span>
        </div>
      );
    }
    if (row.id === ROW_VOICE) {
      const has = Boolean(p.doc.voiceoverText.trim());
      return (
        <div className={cn(
          'flex items-center gap-2 h-full px-2 rounded-md border overflow-hidden select-none',
          has ? 'bg-emerald-900/60 border-emerald-700/50' : 'bg-zinc-800/60 border-zinc-700/50 border-dashed',
        )} dir="rtl">
          <Volume2 className={cn('w-3 h-3 shrink-0', has ? 'text-emerald-300' : 'text-zinc-500')} />
          <span className={cn('text-[10px] whitespace-nowrap', has ? 'text-emerald-200' : 'text-zinc-500')}>
            {has ? `سكربت معتمد — ${action.end.toFixed(1)}ث (تقديري)` : 'لا سكربت بعد — الخطوة 3 (الصوت أخيراً)'}
          </span>
        </div>
      );
    }
    // music
    const m = p.doc.music;
    return (
      <div className={cn(
        'flex items-center gap-2 h-full px-2 rounded-md border overflow-hidden select-none',
        m ? 'bg-amber-900/50 border-amber-700/50' : 'bg-zinc-800/60 border-zinc-700/50 border-dashed',
      )} dir="rtl">
        <MusicIcon className={cn('w-3 h-3 shrink-0', m ? 'text-amber-300' : 'text-zinc-500')} />
        <span className={cn('text-[10px] truncate', m ? 'text-amber-200' : 'text-zinc-500')}>
          {m ? `${m.src.split('/').pop()} · ${Math.round((m.volume ?? 0.15) * 100)}%` : 'لا موسيقى — أضفها من السكة اليسرى'}
        </span>
      </div>
    );
  }, [p.doc]);

  // ── أحداث السحب والقص → مستند المشروع ──
  const onActionMoveStart = useCallback((params: { action: TimelineAction; row: TimelineRow }) => {
    moveStart.current = { start: params.action.start };
  }, []);

  const onActionMoveEnd = useCallback((params: { action: TimelineAction; row: TimelineRow; start: number; end: number }) => {
    moveStart.current = null;
    if (params.row.id !== ROW_TEXT) return;
    p.onTextMove(params.action.id, params.start);
  }, [p]);

  const onActionResizeStart = useCallback((params: { action: TimelineAction; row: TimelineRow; dir: 'left' | 'right' }) => {
    resizeStart.current = { dir: params.dir, start: params.action.start, end: params.action.end };
  }, []);

  const onActionResizeEnd = useCallback((params: { action: TimelineAction; row: TimelineRow; start: number; end: number; dir: 'left' | 'right' }) => {
    const st = resizeStart.current;
    resizeStart.current = null;
    if (!st) return;
    if (params.row.id === ROW_VIDEO) {
      const delta = st.dir === 'right'
        ? params.end - st.end       // يمين المشهد: موجب = أطول
        : st.start - params.start;  // يسار المشهد: موجب = المشهد يبتلع من السابق
      p.onSceneResize(params.action.id, st.dir, Math.round(delta * 1000) / 1000);
    } else if (params.row.id === ROW_TEXT) {
      const delta = st.dir === 'right'
        ? params.end - st.end       // يمين النص: موجب = ظهور أطول
        : params.start - st.start;  // يسار النص: موجب = تأخير أكبر
      p.onTextResize(params.action.id, st.dir, Math.round(delta * 1000) / 1000);
    }
  }, [p]);

  const onClickActionOnly = useCallback((_: React.MouseEvent, param: { action: TimelineAction; row: TimelineRow }) => {
    p.onSelectAction(param.row.id, param.action.id);
  }, [p]);

  // اختيار المشهد بالنقر على مسار الفيديو (أي مكان فارغ في الصف)
  const onClickRow = useCallback((_: React.MouseEvent, param: { row: TimelineRow; time: number }) => {
    if (param.row.id !== ROW_VIDEO) return;
    const hit = param.row.actions.find(a => param.time >= a.start && param.time <= a.end);
    if (hit) p.onSelectAction(param.row.id, hit.id);
  }, [p]);

  const onCursorDrag = useCallback((time: number) => { p.onSeek(time); }, [p]);
  // API المكتبة: إعادة false تمنع ضبط الوقت — نعيد undefined للسماح به
  const onClickTimeArea = useCallback((time: number, _e?: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
    p.onSeek(time);
    return undefined;
  }, [p]);

  const rowsHeight = useMemo(
    () => p.timelineData.reduce((s, r) => s + (r.rowHeight || 32), 0),
    [p.timelineData],
  );

  const effects = useMemo(() => ({
    scene: { id: 'scene', name: 'مشهد' },
    text: { id: 'text', name: 'نص' },
    voice: { id: 'voice', name: 'تعليق صوتي' },
    music: { id: 'music', name: 'موسيقى' },
  }), []);

  return (
    <div className="space-y-1.5" dir="rtl">
      {/* شريط الأدوات */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={p.onPlayPause}
          className={cn('h-7 gap-1.5 text-[11px] px-2.5', p.playing ? 'bg-amber-600 hover:bg-amber-700' : 'bg-teal-600 hover:bg-teal-700', 'text-white')}>
          {p.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {p.playing ? 'إيقاف' : 'تشغيل'}
        </Button>
        <span className="text-[11px] text-zinc-400 font-mono px-1" dir="ltr">
          {p.currentTime.toFixed(1)}s / {p.totalSec.toFixed(1)}s
        </span>

        <span className="w-px h-4 bg-zinc-800 mx-1" />

        <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px] border-zinc-800 text-zinc-300" onClick={p.onSplit} title="تقسيم المشهد عند المؤشر (S)">
          <Scissors className="w-3 h-3" /> تقسيم
        </Button>
        <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px] border-zinc-800 text-zinc-300" onClick={p.onDuplicateScene} disabled={!p.hasVideoSelection} title="تكرار المشهد المحدد (Ctrl+D)">
          <Copy className="w-3 h-3" /> تكرار
        </Button>
        <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px] border-zinc-800 text-zinc-300 hover:text-rose-400" onClick={p.onDeleteSelection} disabled={!p.hasVideoSelection} title="حذف المحدد (Delete)">
          <Trash2 className="w-3 h-3" /> حذف
        </Button>

        <span className="w-px h-4 bg-zinc-800 mx-1" />

        <Button size="sm" variant="outline" className="h-7 w-7 p-0 border-zinc-800 text-zinc-300" onClick={p.onUndo} disabled={!p.canUndo} title="تراجع (Ctrl+Z)">
          <Undo2 className="w-3.5 h-3.5" />
        </Button>
        <Button size="sm" variant="outline" className="h-7 w-7 p-0 border-zinc-800 text-zinc-300" onClick={p.onRedo} disabled={!p.canRedo} title="إعادة (Ctrl+Y)">
          <Redo2 className="w-3 h-3.5" />
        </Button>

        <span className="flex-1" />

        <Button size="sm" variant="outline" className={cn('h-7 gap-1 text-[11px] border-zinc-800', gridSnap ? 'text-teal-300' : 'text-zinc-400')}
          onClick={() => setGridSnap(v => !v)} title="انجذاب للشبكة">
          <Magnet className="w-3 h-3" /> انجذاب
        </Button>
        <Button size="sm" variant="outline" className="h-7 w-7 p-0 border-zinc-800 text-zinc-300" onClick={() => setScaleWidth(w => Math.max(60, w - 20))} title="تصغير">
          <ZoomOut className="w-3.5 h-3.5" />
        </Button>
        <Button size="sm" variant="outline" className="h-7 w-7 p-0 border-zinc-800 text-zinc-300" onClick={() => setScaleWidth(w => Math.min(320, w + 20))} title="تكبير">
          <ZoomIn className="w-3.5 h-3.5" />
        </Button>
        <span className="flex items-center gap-1 text-[9px] text-zinc-500">
          <MousePointer2 className="w-3 h-3" />
          Space تشغيل · S تقسيم · Delete حذف · Ctrl+Z/Y تراجع
        </span>
      </div>

      {/* OSS Timeline + عمود العناوين */}
      <div className="ad-timeline-shell flex rounded-lg overflow-hidden border border-zinc-800 bg-[#191b1d]" dir="ltr">
        {/* عمود العناوين (ثابت يساراً) */}
        <div className="shrink-0 border-e border-zinc-800 ad-studio-bg-soft select-none" style={{ width: 104 }}>
          <div style={{ height: TIME_AREA_H }} className="flex items-center justify-center text-[9px] text-zinc-500 font-bold border-b border-zinc-800">
            المسارات
          </div>
          {TRACK_HEADERS.map(h => {
            const row = p.timelineData.find(r => r.id === h.id);
            return (
              <div key={h.id} style={{ height: row?.rowHeight || 32 }}
                className="flex items-center gap-1.5 px-2 text-[10px] text-zinc-300 border-b border-zinc-800/60 last:border-b-0">
                <span className="text-teal-400">{h.icon}</span>
                <span className="truncate">{h.label}</span>
              </div>
            );
          })}
        </div>
        {/* خط الزمن (LTR — الزمن يسير يساراً→يميناً) */}
        <div className="flex-1 min-w-0" style={{ height: TIME_AREA_H + rowsHeight }}>
          <Timeline
            ref={(ref: TimelineState | null) => { p.timelineRef.current = ref; }}
            editorData={p.timelineData}
            effects={effects}
            scale={1}
            scaleSplitCount={10}
            scaleWidth={scaleWidth}
            minScaleCount={20}
            startLeft={12}
            gridSnap={gridSnap}
            dragLine
            autoScroll
            rowHeight={32}
            getActionRender={getActionRender}
            onActionMoveStart={onActionMoveStart}
            onActionMoveEnd={onActionMoveEnd}
            onActionResizeStart={onActionResizeStart}
            onActionResizeEnd={onActionResizeEnd}
            onClickActionOnly={onClickActionOnly}
            onClickRow={onClickRow}
            onCursorDrag={onCursorDrag}
            onCursorDragEnd={onCursorDrag}
            onClickTimeArea={onClickTimeArea}
          />
        </div>
      </div>
    </div>
  );
}
