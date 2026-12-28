'use client';
/**
 * SceneOrderPanel.tsx — ترتيب المشاهد «مين قبل مين» + الموسيقى + التصدير (Wave 8).
 * ============================================================================
 * - قائمة مشاهد بأزرار تقديم/تأخير (▲/▼) + سحب وإفلات HTML5 + إضافة/تكرار/حذف
 *   + تعديل مدة كل مشهد بالثانية (متزامنة تماماً مع @xzdarcy/react-timeline-editor
 *   لأن التعديل يغيّر durationInFrames نفسه — مصدر الحقيقة الواحد).
 * - مسار الموسيقى الخلفية: اختيار ملف من media/music/ (مكتبة التسويق) أو رفع ملف
 *   + شريط مستوى الصوت (Auto-Ducking عند المعايرة الإذاعية في الرندر النهائي).
 * - بطاقة التصدير: بعد الرندر النهائي تظهر نسخة media/export/<timestamp>_editor.mp4
 *   باسمها ومسارها وزر تحميلها فور الانتهاء.
 * ألوان الواجهة: emerald/teal/amber/rose حصراً (Rule 30).
 */
import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, Music4, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { FPS } from '@/lib/ad-editor-timeline';
import type { AdProjectDoc } from '@/lib/ad-project';
import type { RenderResult } from '@/components/ad-editor/types';

/** عنصر موسيقى من مكتبة التسويق (media/music/). */
export interface MusicLibraryItem { name: string; url: string; }

interface SceneOrderPanelProps {
  doc: AdProjectDoc;
  selectedSceneIdx: number;
  onSelectScene: (idx: number) => void;
  onMoveScene: (from: number, to: number) => void;
  onDuplicateScene: (idx: number) => void;
  onDeleteScene: (idx: number) => void;
  onUpdateSceneDuration: (idx: number, durationFrames: number) => void;
  onAddScene: () => void;
  musicItems: MusicLibraryItem[];
  musicLoading: boolean;
  onRefreshMusic: () => void;
  onUploadMusic: (file: File) => Promise<void>;
  /** تعيين مسار الموسيقى (null = إزالة) — عبر setMusicSrc في StudioEditor */
  onSetMusic: (src: string | null) => void;
  /** تحديث مستوى صوت الموسيقى 0..0.25 */
  onUpdateMusicVolume: (volume: number) => void;
  renderResult: RenderResult | null;
}

export function SceneOrderPanel(p: SceneOrderPanelProps) {
  const dragFromRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const scenes = p.doc.scenes;
  const musicSrc = p.doc.music?.src || '';

  const moveBy = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= scenes.length) return;
    p.onMoveScene(from, to);
    p.onSelectScene(to);
  };

  return (
    <section className="rounded-xl border border-zinc-800 bg-[#101012] p-3" dir="rtl">
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-black text-amber-200">ترتيب المشاهد — مين قبل مين</h2>
        <span className="text-[10px] text-zinc-500">اسحب المشهد أو استخدم ▲/▼ — المدة متزامنة مع خط الزمن</span>
        <button type="button" onClick={p.onAddScene}
          className="ms-auto flex items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-600/10 px-2 py-1 text-[11px] font-black text-emerald-300 hover:bg-emerald-600/20">
          <Plus className="h-3.5 w-3.5" /> مشهد جديد
        </button>
      </header>

      <div className="grid gap-1.5">
        {scenes.map((s, i) => {
          const durSec = Math.max(1, Math.floor(s.durationInFrames || 90)) / FPS;
          return (
            <div
              key={s.id}
              draggable
              onDragStart={() => { dragFromRef.current = i; }}
              onDragOver={(e) => { e.preventDefault(); setDragOverIdx(i); }}
              onDragLeave={() => setDragOverIdx((cur) => (cur === i ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragFromRef.current;
                setDragOverIdx(null);
                dragFromRef.current = null;
                if (from == null || from === i) return;
                p.onMoveScene(from, i);
                p.onSelectScene(i);
              }}
              onDragEnd={() => { dragFromRef.current = null; setDragOverIdx(null); }}
                className={cn(
                  'flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 transition',
                  p.selectedSceneIdx === i ? 'border-teal-600/70 bg-teal-600/10' : 'border-zinc-800 bg-zinc-950/40 hover:bg-zinc-900/60',
                  dragOverIdx === i && dragFromRef.current != null && dragFromRef.current !== i ? 'border-teal-500/80' : '',
                )}
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-zinc-600" />
              <button type="button" onClick={() => p.onSelectScene(i)}
                className="flex min-w-0 flex-1 items-center gap-2 text-start">
                <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-black text-teal-300">{i + 1}</span>
                <span className="truncate text-xs font-bold text-zinc-200" dir="auto">{sceneLabel(s)}</span>
              </button>
              <label className="flex shrink-0 items-center gap-1 text-[10px] font-bold text-zinc-400">
                المدة
                <input type="number" min={0.3} max={60} step={0.1} value={Number(durSec.toFixed(1))}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0.3) p.onUpdateSceneDuration(i, Math.max(10, Math.round(v * FPS)));
                  }}
                  dir="ltr"
                  className="w-14 rounded border border-zinc-800 bg-zinc-950/70 px-1 py-0.5 text-center text-[11px] text-zinc-200 focus:border-teal-700 focus:outline-none" />
                ث
              </label>
              <button type="button" aria-label="تقديم المشهد" onClick={() => moveBy(i, -1)} disabled={i === 0}
                className="rounded border border-zinc-700 p-1 text-zinc-400 hover:text-amber-300 disabled:opacity-25">
                <ArrowUp className="h-3 w-3" />
              </button>
              <button type="button" aria-label="تأخير المشهد" onClick={() => moveBy(i, 1)} disabled={i === scenes.length - 1}
                className="rounded border border-zinc-700 p-1 text-zinc-400 hover:text-amber-300 disabled:opacity-25">
                <ArrowDown className="h-3 w-3" />
              </button>
              <button type="button" aria-label="تكرار المشهد" onClick={() => p.onDuplicateScene(i)}
                className="rounded border border-zinc-700 p-1 text-zinc-400 hover:text-teal-300">
                <Copy className="h-3 w-3" />
              </button>
              <button type="button" aria-label="حذف المشهد" onClick={() => p.onDeleteScene(i)} disabled={scenes.length <= 1}
                className="rounded border border-zinc-700 p-1 text-zinc-400 hover:text-rose-400 disabled:opacity-25">
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* الموسيقى الخلفية */}
      <div className="mt-3 grid gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 p-2.5 md:grid-cols-2">
        <div>
          <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black text-rose-300">
            <Music4 className="h-3.5 w-3.5" /> الموسيقى الخلفية (media/music/)
            <button type="button" onClick={p.onRefreshMusic} className="text-[10px] font-bold text-zinc-500 underline hover:text-zinc-300">تحديث</button>
            <button type="button" onClick={() => musicInputRef.current?.click()}
              className="flex items-center gap-0.5 text-[10px] font-bold text-teal-400 underline hover:text-teal-300">
              <Upload className="h-3 w-3" /> رفع ملف موسيقى
            </button>
            <input ref={musicInputRef} type="file" hidden accept="audio/mpeg,audio/wav,audio/x-m4a,audio/ogg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void p.onUploadMusic(f);
                e.target.value = '';
              }} />
          </p>
          <div className="flex flex-wrap gap-1">
            {p.musicItems.length === 0 && !p.musicLoading && (
              <p className="text-[10px] text-zinc-500">لا موسيقى بعد — ارفع ملفاً أو أضفه من مكتبة التسويق.</p>
            )}
            {p.musicItems.map((m) => (
              <button key={m.name} type="button" onClick={() => {
                // تعيين/إلغاء الموسيقى — src كامل عبر البروكسي يعمل في المعاينة والرندر
                if (musicSrc === m.url) p.onSetMusic(null);
                else p.onSetMusic(m.url);
              }}
                className={cn('max-w-[220px] truncate rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                  musicSrc === m.url ? 'border-rose-600/70 bg-rose-600/15 text-rose-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}
                title={m.name}>
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col justify-center gap-1.5">
          <label className="flex items-center gap-2 text-[11px] font-black text-zinc-400">
            مستوى الموسيقى (Auto-Ducking):
            <input type="range" min={0} max={25} step={1}
              value={Math.round((p.doc.music?.volume ?? 0.15) * 100)}
              onChange={(e) => p.onUpdateMusicVolume(Number(e.target.value) / 100)}
              disabled={!p.doc.music}
              className="w-40 accent-rose-500" aria-label="مستوى صوت الموسيقى" />
            <span dir="ltr">{Math.round((p.doc.music?.volume ?? 0.15) * 100)}%</span>
          </label>
          <p className="text-[10px] leading-5 text-zinc-500">
            الصوت يتكتم تلقائياً لصالح التعليق الصوتي أثناء المعايرة الإذاعية في الرندر النهائي.
          </p>
        </div>
      </div>

      {/* بطاقة التصدير — نسخة media/export */}
      {p.renderResult?.ok && p.renderResult.export_filename && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-700/60 bg-emerald-600/10 px-2.5 py-2">
          <span className="text-[11px] font-black text-emerald-200">📦 نُسخ الفيديو النهائي إلى media/export:</span>
          <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] font-bold text-zinc-200" dir="ltr">{p.renderResult.export_filename}</span>
          <span className="text-[10px] text-zinc-500" dir="ltr">{p.renderResult.export_path}</span>
          <a href={p.renderResult.export_download_url} download={p.renderResult.export_filename}
            className="rounded-lg bg-emerald-600/90 px-2.5 py-1 text-[11px] font-black text-white hover:bg-emerald-500">
            ⬇️ تحميل النسخة المحفوظة
          </a>
        </div>
      )}
    </section>
  );
}

/** اسم المشهد في القائمة — أول نص حقيقي أو معرّفه (بلا اختراع). */
function sceneLabel(s: AdProjectDoc['scenes'][number]): string {
  const textEl = s.elements.find((el) => el.type === 'text');
  if (textEl && 'text' in textEl && textEl.text.trim()) return textEl.text.trim();
  return s.narration?.trim() || s.id;
}
