'use client';
/**
 * PreviewStage.tsx — المسرح المركزي: معاينة Remotion حية + إطار عرض + مناطق آمنة.
 * ==============================================================================
 * - مبدّل الإطار: 9:16 (الافتراضي) / 1:1 / 16:9 — يعرض أي جزء من اللوحة الرأسية
 *   1080×1920 سيُقص عند النشر بهذه النسب (إطار معاينة — الرندر النهائي 1080×1920).
 * - طبقة المناطق الآمنة (TikTok/Reels): هوامش واجهة المنصة التي تغطي المحتوى.
 * - طبقة تفاعلية فوق المعاينة: سحب العنصر المحدد للتحريك + مقبض زاوية لتغيير الحجم.
 *   إحداثيات اللوحة تُحول متناسباً مع حجم العرض الفعلي (نسبة ثابتة).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  Smartphone, Square, Monitor, ShieldAlert, Move, Maximize2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AD_CANVAS, type AdProjectDoc, type AdElement } from '@/lib/ad-project';
import {
  beginDragSession, trackDragMove, commitDragSession, type DragSession,
} from '@/lib/ad-editor-timeline';
import { GenericAdReel } from '../../../../remotion-engine/src/compositions/GenericAdReel';
import type { GenericAdReelProps } from '../../../../remotion-engine/src/compositions/GenericAdReel';

export type AspectMode = '9:16' | '1:1' | '16:9';

const ASPECTS: { id: AspectMode; label: string; icon: React.ReactNode; ratio: number }[] = [
  { id: '9:16', label: 'ريلز / تيك توك', icon: <Smartphone className="w-3.5 h-3.5" />, ratio: 9 / 16 },
  { id: '1:1', label: 'مربع', icon: <Square className="w-3.5 h-3.5" />, ratio: 1 },
  { id: '16:9', label: 'يوتيوب', icon: <Monitor className="w-3.5 h-3.5" />, ratio: 16 / 9 },
];

// مناطق أمان TikTok/Reels على اللوحة 1080×1920 (تقريب معروف للواجهات المغطاة)
const SAFE_TOP_PX = 130;
const SAFE_BOTTOM_PX = 340;
const SAFE_SIDE_PX = 40;

interface PreviewStageProps {
  doc: AdProjectDoc;
  previewProps: GenericAdReelProps;
  durationInFrames: number;
  aspect: AspectMode;
  onAspectChange: (a: AspectMode) => void;
  safeZones: boolean;
  onToggleSafeZones: () => void;
  playerRef: React.RefObject<PlayerRef | null>;
  selectedElement: AdElement | null;
  onElementDrag: (patch: { x?: number; y?: number }) => void;
  onElementResize: (patch: { width?: number; height?: number }) => void;
  /** Wave 8 — طبقة التحرير على الكانفاس (InteractiveCanvasOverlay) تُركب فوق المشغّل */
  overlay?: React.ReactNode;
  /** Wave 8 — إخفاء صندوق التحديد القديم عند تفعيل وضع التحرير على الكانفاس (منع ازدواج السحب) */
  hideSelectionBox?: boolean;
}

export function PreviewStage(p: PreviewStageProps) {
  const aspect = ASPECTS.find(a => a.id === p.aspect) || ASPECTS[0];
  const frameRef = useRef<HTMLDivElement>(null);
  // صندوق العنصر المحدد — تُحدَّث موضعه أثناء السحب عبر rAF مباشرة على DOM
  // (عرض مرئي فقط) ثم يعاد بناؤه من React بعد الالتزام النهائي.
  const dragBoxRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<DragSession | null>(null);
  const dragRaf = useRef<number>(0);
  // مرجع الثوابت الحية — يجعل معالجات السحب مستقرة دون إعادة ربط مع كل رندر
  const liveRef = useRef({ onElementDrag: p.onElementDrag, onElementResize: p.onElementResize });
  liveRef.current = {
    onElementDrag: p.onElementDrag,
    onElementResize: p.onElementResize,
  };

  // تنظيف السحب عند unmount: إلغاء rAF وتفريغ الحالة — بلا أي التزام (لا setState)
  useEffect(() => () => {
    cancelAnimationFrame(dragRaf.current);
    dragState.current = null;
  }, []);

  // نسبة عرض اللوحة داخل الإطار: العرض دائماً كامل الإطار؛ الارتفاع يُقص حسب النسبة
  // (المعاينة تعرض "قصّة" النشر المستهدفة من اللوحة الرأسية)
  const canvasScale = 1; // العرض = عرض الإطار (اللوحة تملأ العرض)

  const onPointerDown = useCallback((e: React.PointerEvent, mode: 'move' | 'resize') => {
    const el = p.selectedElement;
    const frame = frameRef.current;
    if (!el || !frame) return;
    const canvasBox = frame.getBoundingClientRect();
    dragState.current = beginDragSession(
      mode,
      {
        x: el.x, y: el.y,
        width: el.width || 400,
        height: ('height' in el && el.height) || (el.type === 'text' ? 80 : 300),
      },
      { x: e.clientX, y: e.clientY },
      canvasBox.width / AD_CANVAS.width,
    );
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    e.stopPropagation();
  }, [p.selectedElement]);

  // أثناء السحب: تحديث بصري فقط عبر requestAnimationFrame على صندوق المعاينة —
  // لا setState، لا doc، لا سجل تراجع (سبب كراش React #185 القديم).
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const st = dragState.current;
    const box = dragBoxRef.current;
    if (!st || !box) return;
    trackDragMove(st, e.clientX - st.startX, e.clientY - st.startY);
    cancelAnimationFrame(dragRaf.current);
    dragRaf.current = requestAnimationFrame(() => {
      const s = dragState.current;
      if (!s || !s.last || !dragBoxRef.current) return;
      if (s.mode === 'move') {
        dragBoxRef.current.style.left = `${s.last.x! * s.scale}px`;
        dragBoxRef.current.style.top = `${s.last.y! * s.scale}px`;
      } else {
        if (s.last.width != null) dragBoxRef.current.style.width = `${s.last.width * s.scale}px`;
        if (s.last.height != null) dragBoxRef.current.style.height = `${s.last.height * s.scale}px`;
      }
    });
  }, []);

  // عند pointerup/pointercancel فقط: التزام مرة واحدة بالقيمة النهائية إذا
  // تغيرت فعلاً — خطوة Undo واحدة لكل عملية سحب/تكبير.
  const endDrag = useCallback(() => {
    const st = dragState.current;
    if (!st) return;
    cancelAnimationFrame(dragRaf.current);
    const patch = commitDragSession(st);
    dragState.current = null;
    if (!patch) return;
    if (st.mode === 'move') {
      liveRef.current.onElementDrag({ x: patch.x, y: patch.y });
    } else {
      liveRef.current.onElementResize({ width: patch.width, height: patch.height });
    }
  }, []);

  // حجم الإطار المعروض (يتناسب مع المساحة المتاحة — الحد 470px ارتفاعاً)
  const frameMaxH = 470;
  const frameH = aspect.id === '9:16' ? frameMaxH : aspect.id === '1:1' ? Math.min(frameMaxH, 430) : Math.min(frameMaxH, 300);
  const frameW = Math.round(frameH / aspect.ratio);

  // الإطار يقصّ اللوحة الرأسية: العرض ملء الإطار، والارتفاع حسب النسبة — مركزياً
  const canvasDisplayW = frameW;
  const canvasDisplayH = Math.round(canvasDisplayW * (AD_CANVAS.height / AD_CANVAS.width));
  // إزاحة القص العمودية: اللوحة الأطول من الإطار تُقص من الجانبين (مركزياً)
  const cropOffsetY = -Math.max(0, (canvasDisplayH - frameH) / 2);

  const sel = p.selectedElement;
  const scale = canvasDisplayW / AD_CANVAS.width;

  return (
    <div className="w-full h-full flex flex-col items-center gap-2 overflow-hidden">
      {/* شريط أدوات الإطار */}
      <div className="flex items-center gap-1.5 shrink-0" dir="rtl">
        <div className="flex rounded-lg border border-zinc-800 ad-studio-surface overflow-hidden">
          {ASPECTS.map(a => (
            <button key={a.id} title={`${a.label} (${a.id})`} onClick={() => p.onAspectChange(a.id)}
              className={cn(
                'flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-medium transition-colors',
                p.aspect === a.id ? 'bg-teal-600/20 text-teal-300' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800',
              )}>
              {a.icon}
              <span dir="ltr">{a.id}</span>
            </button>
          ))}
        </div>
        <button onClick={p.onToggleSafeZones} title="طبقة المناطق الآمنة (TikTok/Reels)"
          className={cn(
            'flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10px] transition-colors',
            p.safeZones ? 'border-amber-600/50 bg-amber-500/10 text-amber-300' : 'border-zinc-800 ad-studio-surface text-zinc-400 hover:text-zinc-200',
          )}>
          <ShieldAlert className="w-3.5 h-3.5" />
          مناطق آمنة
        </button>
        {sel && (
          <span className="flex items-center gap-1 text-[10px] text-teal-400">
            <Move className="w-3 h-3" /> اسحب العنصر في المعاينة لتحريكه
          </span>
        )}
      </div>

      {/* الإطار + اللوحة */}
      <div className="flex-1 min-h-0 flex items-center justify-center w-full">
        <div ref={frameRef}
          className="relative rounded-xl overflow-hidden border-2 border-zinc-700 bg-black shadow-2xl"
          style={{ width: frameW, height: frameH }} dir="ltr">
          {/* اللوحة الكاملة 1080×1920 (تُقص حسب الإطار) */}
          <div className="absolute" style={{ width: canvasDisplayW, height: canvasDisplayH, left: 0, top: cropOffsetY }}>
            <Player
              ref={p.playerRef as unknown as React.RefObject<PlayerRef>}
              component={GenericAdReel}
              inputProps={p.previewProps}
              durationInFrames={p.durationInFrames}
              fps={AD_CANVAS.fps}
              compositionWidth={AD_CANVAS.width}
              compositionHeight={AD_CANVAS.height}
              style={{ width: '100%', height: '100%' }}
              controls={false}
              clickToPlay={false}
              doubleClickToFullscreen={false}
              acknowledgeRemotionLicense
            />
            {/* طبقة المناطق الآمنة */}
            {p.safeZones && (
              <div className="absolute inset-0 pointer-events-none" style={{ transform: `scale(${canvasScale})` }}>
                <div className="absolute border border-dashed border-amber-400/60" style={{
                  left: SAFE_SIDE_PX * scale, right: SAFE_SIDE_PX * scale,
                  top: SAFE_TOP_PX * scale, bottom: SAFE_BOTTOM_PX * scale,
                }} />
                <div className="absolute inset-x-0 top-0 bg-amber-500/10" style={{ height: SAFE_TOP_PX * scale }} />
                <div className="absolute inset-x-0 bottom-0 bg-amber-500/10" style={{ height: SAFE_BOTTOM_PX * scale }} />
                <span className="absolute text-amber-400/80" style={{
                  fontSize: 11, top: SAFE_TOP_PX * scale + 4, right: SAFE_SIDE_PX * scale + 4,
                }}>منطقة واجهة المنصة</span>
              </div>
            )}
            {/* طبقة العنصر المحدد — سحب للتحريك + مقبض زاوية
                (تُخفى عند تفعيل وضع التحرير على الكانفاس — Wave 8) */}
            {sel && !p.hideSelectionBox && (
              <div
                ref={dragBoxRef}
                className="absolute cursor-move border-2 border-teal-400/90 rounded-sm"
                style={{
                  left: sel.x * scale,
                  top: sel.y * scale,
                  width: (sel.width || 300) * scale,
                  height: (('height' in sel && sel.height) || (sel.type === 'text' ? 80 : 300)) * scale,
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.18)',
                }}
                onPointerDown={e => onPointerDown(e, 'move')}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              >
                <span
                  className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-teal-400 border-2 border-zinc-900 cursor-nwse-resize"
                  title="تغيير الحجم"
                  onPointerDown={e => { e.stopPropagation(); onPointerDown(e, 'resize'); }}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                >
                  <Maximize2 className="w-2 h-2 text-zinc-900" />
                </span>
              </div>
            )}
            {/* Wave 8 — طبقة التحرير المباشر على الكانفاس (تحديد/سحب/تكبير + أزرار سريعة) */}
            {p.overlay}
          </div>
        </div>
      </div>
      {p.aspect !== '9:16' && (
        <p className="text-[9px] text-zinc-500 text-center shrink-0 px-4">
          المعاينة تعرض قصّة {p.aspect} المستهدفة من اللوحة الرأسية — الرندر النهائي يُنتج 1080×1920 كما هو.
        </p>
      )}
    </div>
  );
}
