'use client';
/**
 * InteractiveCanvasOverlay.tsx — طبقة السحب والتكبير المباشر على الكانفاس (Wave 8).
 * ============================================================================
 * تركب فوق @remotion/player (داخل PreviewStage) وتتيح بالماوس مباشرة على
 * المشهد الحالي (بنمط CapCut):
 *  1) النقر لتحديد عنصر النص أو الصورة/الفيديو.
 *  2) سحب العنصر لأي مكان لتحديث xPct / yPct لحظياً (0–100% من اللوحة).
 *  3) سحب مقبض الزاوية لتكبير/تصغير widthPct / heightPct (أو fontSize للنص).
 *  4) أزرار سريعة فوق الكانفاس: توسيط أفقي · ملء الشاشة للصورة ·
 *     أعلى/وسط/أسفل للنص · إعادة ضبط التخطيط + زر تشغيل/إيقاف وضع التحرير.
 * كل التغييرات تُلتزم مرة واحدة عند رفع الزر (خطوة تراجع واحدة لكل عملية)
 * فتنعكس فوراً في @remotion/player بلا إعادة تحميل — نفس نمط PreviewStage
 * المثبت (rAF على DOM أثناء السحب — بلا setState لمنع كراش React #185).
 * React Pointer Events أصلية 100% — صفر مكتبات جديدة (حماية باقة الإنترنت).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  AlignCenterHorizontal, AlignVerticalJustifyCenter, ArrowDownToLine,
  ArrowUpToLine, Maximize, MousePointerClick, RotateCcw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AD_CANVAS, type AdElement, type AdScene } from '@/lib/ad-project';

const CANVAS_W = AD_CANVAS.width;   // 1080
const CANVAS_H = AD_CANVAS.height;  // 1920

/** الإجراءات السريعة فوق الكانفاس — تُنفَّذ في StudioEditor على العنصر المحدد. */
export type CanvasQuickAction =
  | 'center-x' | 'fill-media' | 'text-top' | 'text-middle' | 'text-bottom' | 'reset-layout';

/** نسب العنصر 0..100% — واجهة الطبقة الملتزَم بها عند رفع الزر. */
export interface ElementPctPatch {
  xPct?: number;
  yPct?: number;
  widthPct?: number;
  heightPct?: number;
  fontSize?: number;
}

interface InteractiveCanvasOverlayProps {
  scene: AdScene | null;
  enabled: boolean;
  onToggleEnabled: () => void;
  selectedElIdx: number | null;
  onSelect: (elIdx: number | null) => void;
  onCommit: (elIdx: number, patch: ElementPctPatch) => void;
  onQuickAction: (action: CanvasQuickAction) => void;
}

/** صندوق العنصر بالبكسل على اللوحة 1080×1920 (تقدير ارتفاع النص). */
function elementBoxPx(el: AdElement): { x: number; y: number; w: number; h: number; isText: boolean } {
  const isText = el.type === 'text';
  const fontSize = isText && 'fontSize' in el ? el.fontSize : 56;
  const w = ('width' in el && el.width) || (isText ? 920 : 400);
  const h = ('height' in el && el.height) || (isText ? Math.max(70, Math.round(fontSize * 1.8)) : 300);
  return { x: el.x, y: el.y, w, h, isText };
}

const clampPct = (v: number) => Math.min(100, Math.max(0, v));

interface DragSessionState {
  mode: 'move' | 'resize';
  elIdx: number;
  startX: number;
  startY: number;
  start: { x: number; y: number; w: number; h: number; fontSize: number };
  box: DOMRect;
  changed: boolean;
  fontSize: number;
  /** آخر قيم نسب مُحسوبة في rAF — مصدر الالتزام عند رفع الزر (0–100%). */
  last: { xPct: number; yPct: number; widthPct: number; fontSize: number };
}

export function InteractiveCanvasOverlay(p: InteractiveCanvasOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSessionState | null>(null);
  const rafRef = useRef(0);
  // مرجع الثوابت الحية — يبقي معالجات السحب مستقرة دون إعادة ربط
  const liveRef = useRef({ onCommit: p.onCommit, onSelect: p.onSelect });
  liveRef.current = { onCommit: p.onCommit, onSelect: p.onSelect };

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    dragRef.current = null;
  }, []);

  const beginDrag = useCallback((e: React.PointerEvent, mode: 'move' | 'resize', elIdx: number) => {
    const scene = p.scene;
    const root = rootRef.current;
    if (!scene || !root) return;
    const el = scene.elements[elIdx];
    if (!el) return;
    const box = elementBoxPx(el);
    dragRef.current = {
      mode, elIdx,
      startX: e.clientX, startY: e.clientY,
      start: { ...box, fontSize: el.type === 'text' ? el.fontSize : 0 },
      box: root.getBoundingClientRect(),
      changed: false,
      fontSize: el.type === 'text' ? el.fontSize : 0,
      last: {
        xPct: (box.x / CANVAS_W) * 100,
        yPct: (box.y / CANVAS_H) * 100,
        widthPct: (box.w / CANVAS_W) * 100,
        fontSize: el.type === 'text' ? el.fontSize : 0,
      },
    };
    liveRef.current.onSelect(elIdx);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    e.stopPropagation();
    e.preventDefault();
  }, [p.scene]);

  // أثناء السحب: تحديث بصري فقط عبر rAF على صندوق الشبح + حفظ آخر النسب — لا setState
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const scale = st.box.width / CANVAS_W;
    const dxPct = ((e.clientX - st.startX) / st.box.width) * 100;
    const dyPct = ((e.clientY - st.startY) / st.box.height) * 100;
    st.changed = true;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const ghost = ghostRef.current;
      if (!ghost) return;
      if (st.mode === 'move') {
        const nx = clampPct((st.start.x / CANVAS_W) * 100 + dxPct);
        const ny = clampPct((st.start.y / CANVAS_H) * 100 + dyPct);
        st.last.xPct = nx;
        st.last.yPct = ny;
        ghost.style.left = `${(nx / 100) * CANVAS_W * scale}px`;
        ghost.style.top = `${(ny / 100) * CANVAS_H * scale}px`;
      } else {
        const nw = Math.max(5, (st.start.w / CANVAS_W) * 100 + dxPct);
        st.last.widthPct = nw;
        if (st.fontSize > 0) {
          const ratio = Math.max(0.2, nw / ((st.start.w / CANVAS_W) * 100));
          st.last.fontSize = Math.max(12, Math.round(st.start.fontSize * ratio));
          ghost.style.fontSize = `${st.last.fontSize}px`;
        }
        ghost.style.width = `${(nw / 100) * CANVAS_W * scale}px`;
      }
    });
  }, []);

  // عند رفع الزر فقط: التزام مرة واحدة بآخر النسب المحفوظة (خطوة تراجع واحدة)
  const endDrag = useCallback(() => {
    const st = dragRef.current;
    if (!st) return;
    cancelAnimationFrame(rafRef.current);
    dragRef.current = null;
    if (!st.changed) return;
    if (st.mode === 'move') {
      liveRef.current.onCommit(st.elIdx, { xPct: clampPct(st.last.xPct), yPct: clampPct(st.last.yPct) });
      return;
    }
    const patch: ElementPctPatch = { widthPct: clampPct(st.last.widthPct) };
    if (st.fontSize > 0 && st.last.fontSize > 0) {
      patch.fontSize = st.last.fontSize;
    }
    liveRef.current.onCommit(st.elIdx, patch);
  }, []);

  const QuickButtons = (
    <div
      className="pointer-events-auto absolute inset-x-0 top-1.5 z-20 flex flex-wrap items-center justify-center gap-1 px-2"
      dir="rtl"
    >
      <button type="button" onClick={() => p.onToggleEnabled()}
        className={cn('flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-black transition',
          p.enabled ? 'border-amber-600/70 bg-amber-600/20 text-amber-200' : 'border-zinc-700 bg-black/70 text-zinc-300 hover:text-zinc-100')}>
        <MousePointerClick className="h-3 w-3" />
        {p.enabled ? 'وضع التحرير: مفعّل' : 'حرّر على الكانفاس'}
      </button>
      {p.enabled && (
        <>
          <button type="button" title="توسيط أفقي" onClick={() => p.onQuickAction('center-x')}
            className="flex items-center gap-1 rounded-lg border border-teal-700/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-teal-200 hover:bg-teal-900/40">
            <AlignCenterHorizontal className="h-3 w-3" /> توسيط
          </button>
          <button type="button" title="ملء الشاشة للصورة/الفيديو" onClick={() => p.onQuickAction('fill-media')}
            className="flex items-center gap-1 rounded-lg border border-teal-700/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-teal-200 hover:bg-teal-900/40">
            <Maximize className="h-3 w-3" /> ملء الشاشة
          </button>
          <button type="button" title="النص أعلى" onClick={() => p.onQuickAction('text-top')}
            className="flex items-center gap-1 rounded-lg border border-amber-700/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-900/40">
            <ArrowUpToLine className="h-3 w-3" /> أعلى
          </button>
          <button type="button" title="النص وسط" onClick={() => p.onQuickAction('text-middle')}
            className="flex items-center gap-1 rounded-lg border border-amber-700/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-900/40">
            <AlignVerticalJustifyCenter className="h-3 w-3" /> وسط
          </button>
          <button type="button" title="النص أسفل" onClick={() => p.onQuickAction('text-bottom')}
            className="flex items-center gap-1 rounded-lg border border-amber-700/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-900/40">
            <ArrowDownToLine className="h-3 w-3" /> أسفل
          </button>
          <button type="button" title="إعادة ضبط تخطيط العنصر المحدد" onClick={() => p.onQuickAction('reset-layout')}
            className="flex items-center gap-1 rounded-lg border border-rose-800/70 bg-black/70 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-900/40">
            <RotateCcw className="h-3 w-3" /> إعادة ضبط
          </button>
        </>
      )}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={cn('absolute inset-0 z-10', p.enabled ? '' : 'pointer-events-none')}
      dir="ltr"
    >
      {QuickButtons}
      {p.enabled && p.scene && (
        <div
          className="absolute inset-0"
          onPointerDown={() => liveRef.current.onSelect(null)}
        >
          {p.scene.elements.map((el, i) => {
            const box = elementBoxPx(el);
            const selected = p.selectedElIdx === i;
            return (
              <div
                key={i}
                role="button"
                tabIndex={-1}
                aria-label={`تحديد العنصر ${i + 1} (${el.type})`}
                className={cn(
                  'absolute cursor-move',
                  selected
                    ? 'border-2 border-amber-400/95 bg-amber-400/5'
                    : 'border border-teal-400/45 border-dashed hover:border-teal-300/80 hover:bg-teal-400/5',
                )}
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                onPointerDown={(e) => { e.stopPropagation(); beginDrag(e, 'move', i); }}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                {selected && (
                  <>
                    <span className="absolute -top-5 right-0 rounded bg-amber-500 px-1.5 text-[10px] font-black text-zinc-900">
                      {el.type === 'text' ? 'نص' : el.type === 'image' ? (el as { mediaKind?: string }).mediaKind === 'video' ? 'فيديو' : 'صورة' : el.type}
                    </span>
                    <span
                      className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-zinc-900 bg-amber-400"
                      title="تغيير الحجم (للنص: العرض وحجم الخط)"
                      onPointerDown={(e) => { e.stopPropagation(); beginDrag(e, 'resize', i); }}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                    />
                  </>
                )}
              </div>
            );
          })}
          {/* الصندوق الطافي أثناء السحب — عرض بصري فقط (القيم بالبكسل المعروض) */}
          <div ref={ghostRef} className="pointer-events-none absolute hidden border-2 border-amber-300/80" />
        </div>
      )}
    </div>
  );
}
