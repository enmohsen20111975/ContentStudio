'use client';
/**
 * AdEditor — استوديو الإعلان CapCut/TikTok-ستايل (Phase 2).
 * ========================================================
 * ترقية المحرر الحر إلى تخطيط استوديو كامل من 4 مناطق فوق أساس OSS:
 *   - السكة اليسرى (AssetRail): وسائط/نصوص/صوت/موسيقى/قوالب.
 *   - المسرح المركزي (PreviewStage): معاينة Remotion + إطار عرض + مناطق آمنة
 *     + سحب العنصر المحدد مباشرة في المعاينة.
 *   - المفتش الأيمن (InspectorPanel): خصائص العنصر/المشهد/الصوتيات.
 *   - خط الزمن السفلي (TimelinePanel): 4 مسارات فوق @xzdarcy/react-timeline-editor
 *     (MIT) — سحب/قص/تقسيم/انجذاب/تراجع + اختصارات لوحة المفاتيح.
 *
 * أساس OSS (Phase A): @xzdarcy/react-timeline-editor (MIT) لخط الزمن +
 * OpenCut (MIT) كمرجع UX (docs/OSS_EDITOR_ADOPTION_NOTE_2026-12-19.md).
 *
 * خط الإنتاج المعتمد (2026-12-18) — السكربت والفيديو أولاً، الصوت أخيراً:
 *   1) الخطوة 1: السكربت + مسودة صامتة (MP4 بلا صوت — mode='draft').
 *   2) الخطوة 2: التحرير في الاستوديو أعلاه.
 *   3) الخطوة 3: الصوت أخيراً — توليد التعليق من السكربت النهائي + رندر MP4
 *      النهائي مع ترجمة متزامنة.
 * الرندر عبر نفس الخط الموحد (/api/admin/remotion-studio/render) — لا ذكاء
 * اصطناعي هنا ولا نشر تلقائي — القرار النهائي للمستخدم.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import type { TimelineState } from '@xzdarcy/react-timeline-editor';
import type { AdScene } from '@/lib/ad-project';
import {
  Plus, Trash2, Copy, GripVertical, Save, FolderOpen, Upload,
  Loader2, AlertTriangle, Check, Clapperboard, PencilRuler,
} from 'lucide-react';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, arrayMove, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  AD_CANVAS,
  createDefaultProject, createScene, createTextElement, createImageElement, createSketchElement,
  createWhiteboardScene,
  normalizeAdProjectDoc, validateAdProject, buildGenericAdProps, projectDurationSec,
  type AdProjectDoc, type AdProjectIssue, type AdProjectRecord,
  type AdElement, type AdTextElement, type AdImageElement, type AdSketchElement, type SketchShape,
} from '@/lib/ad-project';
import {
  FPS, buildTimelineData, totalDurationSec, splitSceneAt,
  applySceneResize, applyTextMove, applyTextResize,
  createHistory, pushHistory, undo, redo, canUndo, canRedo,
  ROW_VIDEO, ROW_TEXT, ROW_MUSIC, TEXT_ACTION_SEP,
  type HistoryStack,
} from '@/lib/ad-editor-timeline';
import { AssetRail } from './ad-editor/AssetRail';
import './ad-editor/timeline-dark.css';
import { PreviewStage, type AspectMode } from './ad-editor/PreviewStage';
import { InspectorPanel } from './ad-editor/InspectorPanel';
import { TimelinePanel } from './ad-editor/TimelinePanel';
import { PipelinePanel } from './ad-editor/PipelinePanel';
import type { AssetItem, ProjectSummary, RenderResult, RailTab, InspectorTab } from './ad-editor/types';
import type { AutoTemplateId } from '@/lib/ad-autostoryboard';
import { estimateCaptionsFromDoc } from '@/lib/ad-autostoryboard';

// ── بطاقة مشهد قابلة للسحب (شريط المشاهد — إعادة ترتيب) ──────────────
const SortableSceneCard: React.FC<{
  id: string; index: number; scene: AdScene; active: boolean; onSelect: () => void;
  onDuplicate: () => void; onDelete: () => void;
}> = ({ id, index, scene, active, onSelect, onDuplicate, onDelete }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const sec = Math.round((scene.durationInFrames / AD_CANVAS.fps) * 10) / 10;
  return (
    <div ref={setNodeRef} style={style} className={cn(
      'shrink-0 w-[140px] rounded-xl border-2 p-2 cursor-pointer transition-all select-none ad-studio-surface',
      active ? 'border-teal-500 bg-teal-500/10 shadow-md' : 'border-zinc-800 hover:bg-zinc-800/60',
      isDragging && 'opacity-50 z-50',
    )} onClick={onSelect} {...attributes}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1 text-zinc-400 cursor-grab active:cursor-grabbing"
          onClick={e => e.stopPropagation()} {...listeners}>
          <GripVertical className="w-3.5 h-3.5" />
          <span className="text-[11px] font-bold text-zinc-200">مشهد {index + 1}</span>
        </div>
        <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
          <button title="تكرار" onClick={onDuplicate} className="p-1 rounded hover:bg-zinc-800 text-zinc-400"><Copy className="w-3 h-3" /></button>
          <button title="حذف" onClick={onDelete} className="p-1 rounded hover:bg-rose-500/10 text-rose-400"><Trash2 className="w-3 h-3" /></button>
        </div>
      </div>
      <div className="h-20 rounded-lg overflow-hidden relative border border-zinc-800" style={{
        background: scene.backgroundGradient
          ? `linear-gradient(135deg, ${scene.background}, ${scene.backgroundGradient})` : scene.background,
      }}>
        {scene.elements.map((el, i) => el.type === 'text' ? (
          <div key={i} style={{
            position: 'absolute', left: `${(el.x / AD_CANVAS.width) * 100}%`, top: `${(el.y / AD_CANVAS.height) * 100}%`,
            fontSize: Math.max(4, (el as AdTextElement).fontSize / 10), color: (el as AdTextElement).color,
            fontWeight: 700, textAlign: (el as AdTextElement).align || 'right', direction: 'rtl',
            maxWidth: `${(((el as AdTextElement).width || 900) / AD_CANVAS.width) * 100}%`,
            overflow: 'hidden', lineHeight: 1.2,
          }}>{(el as AdTextElement).text.slice(0, 40)}</div>
        ) : el.type === 'sketch' ? (
          <span className="absolute text-[9px] text-zinc-400" style={{
            left: `${(el.x / AD_CANVAS.width) * 100}%`, top: `${(el.y / AD_CANVAS.height) * 100}%`,
          }}>رسمة</span>
        ) : (
          <img key={i} src={(el as AdImageElement).src || ''} alt="" style={{
            position: 'absolute', left: `${(el.x / AD_CANVAS.width) * 100}%`, top: `${(el.y / AD_CANVAS.height) * 100}%`,
            width: `${(el.width / AD_CANVAS.width) * 100}%`, height: `${(el.height / AD_CANVAS.height) * 100}%`,
            objectFit: (el as AdImageElement).fit || 'cover', borderRadius: 4,
          }} />
        ))}
      </div>
      <div className="flex items-center justify-between mt-1.5 text-[10px] text-zinc-500">
        <span>{sec} ث · {scene.elements.length} عنصر</span>
        {scene.whiteboard && <span className="text-teal-400">لوح أبيض</span>}
      </div>
    </div>
  );
};

/**
 * هل يُنتج الباتش تغييراً فعلياً على الكائن؟ (مقارنة قيم ملموسة)
 * يمنع setState/م/خطوات Undo فارغة عند وصول نفس القيمة مجدداً.
 * كل قيم الباتشات في المحرر primitives (أرقام/نصوص/boolean).
 */
function patchChanged(target: object, patch: Record<string, unknown>): boolean {
  const t = target as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (!Object.is(t[k], v)) return true;
  }
  return false;
}

// ── Main Component ───────────────────────────────────────────────────
export function AdEditor({ externalProject }: { externalProject?: AdProjectDoc | null } = {}) {
  const [doc, setDoc] = useState<AdProjectDoc>(() => createDefaultProject());
  const [projectId, setProjectId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [hist, setHist] = useState<HistoryStack>(() => createHistory(doc));

  const [sceneIdx, setSceneIdx] = useState(0);
  const [elIdx, setElIdx] = useState<number | null>(null);
  const [railTab, setRailTab] = useState<RailTab>('assets');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('scene');
  const [safeZones, setSafeZones] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewFrame, setPreviewFrame] = useState(0);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [studioAssets, setStudioAssets] = useState<AssetItem[]>([]);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const playerRef = useRef<PlayerRef>(null);
  const timelineRef = useRef<TimelineState | null>(null);
  const [timelineReady, setTimelineReady] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // ── Wave 4: مشروع قادم من «مصنع اليوم» — يُحمّل فوراً في المحرر اليدوي ──
  // بلا هدم أي وظيفة قائمة: التطبيع ثم استبدال المستند وإعادة ضبط الحالة.
  useEffect(() => {
    if (!externalProject) return;
    const normalized = normalizeAdProjectDoc(externalProject);
    setDoc(normalized); setProjectId(null); setDirty(false); setHist(createHistory(normalized));
    setSceneIdx(0); setElIdx(null); setCurrentTime(0); setPreviewFrame(0);
    setResult(null); setRenderError(null);
    toast.success(`تم تحميل مشروع مصنع اليوم في المحرر: ${normalized.name}`);
  }, [externalProject]);

  const issues: AdProjectIssue[] = useMemo(() => validateAdProject(doc), [doc]);
  // الكابشن في المعاينة: phrase-level متزامن مع المشاهد (توزيع بنسبة الكلمات) —
  // الرندر النهائي يستبدله بكابشن Word-level حقيقي من محرك الصوت.
  const previewProps = useMemo(
    () => buildGenericAdProps(doc, { subtitles: estimateCaptionsFromDoc(doc) }),
    [doc],
  );
  const previewDuration = previewProps.durationInFrames;
  const totalSec = useMemo(() => totalDurationSec(doc), [doc]);
  const timelineData = useMemo(
    () => buildTimelineData(doc, { selectedSceneIdx: sceneIdx }),
    [doc, sceneIdx],
  );

  const scene = doc.scenes[Math.min(sceneIdx, Math.max(0, doc.scenes.length - 1))];
  const selectedElement: AdElement | null = (scene && elIdx != null && scene.elements[elIdx]) || null;

  // ── Fix React #185 (2026-12-19): مراجع حية تجعل المعالجات مستقرة ──
  // السحب يُلتزم مرة واحدة عند pointerup → mutate مرة واحدة → خطوة Undo واحدة.
  const docRef = useRef(doc);
  docRef.current = doc;
  const sceneIdxRef = useRef(sceneIdx);
  sceneIdxRef.current = sceneIdx;
  const elIdxRef = useRef(elIdx);
  elIdxRef.current = elIdx;

  // ── مزامنة معاينة Remotion ↔ خط الزمن (OSS engine) ──
  // تشغيل: محرك الخط الزمني يحرك المؤشر + مشغّل Remotion يعمل بالتوازي.
  // المؤشر والإيقاف: نفس الزر يوقف الاثنين.
  useEffect(() => {
    const t = setInterval(() => {
      if (timelineRef.current) { setTimelineReady(true); clearInterval(t); }
    }, 150);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!timelineReady) return;
    const tl = timelineRef.current;
    if (!tl?.listener) return;
    const onTick = ({ time }: { time: number }) => {
      setCurrentTime(time);
      setPreviewFrame(Math.round(time * FPS));
    };
    const onPlayEv = () => setPlaying(true);
    const onPausedEv = () => setPlaying(false);
    const onEndedEv = () => { setPlaying(false); playerRef.current?.pause(); };
    tl.listener.on('setTimeByTick', onTick);
    tl.listener.on('play', onPlayEv);
    tl.listener.on('paused', onPausedEv);
    tl.listener.on('ended', onEndedEv);
    return () => {
      tl.listener.off('setTimeByTick', onTick);
      tl.listener.off('play', onPlayEv);
      tl.listener.off('paused', onPausedEv);
      tl.listener.off('ended', onEndedEv);
    };
  }, [timelineReady]);

  // تتبع الفريم الحالي من المشغّل نفسه (لرندر PNG من الموضع الحالي)
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onFrame = () => { setPreviewFrame(player.getCurrentFrame()); };
    player.addEventListener('frameupdate', onFrame);
    return () => player.removeEventListener('frameupdate', onFrame);
  }, []);

  const togglePlay = useCallback(() => {
    const tl = timelineRef.current;
    if (!tl) return;
    if (playing) {
      tl.pause();
      playerRef.current?.pause();
      setPlaying(false);
    } else {
      playerRef.current?.seekTo(Math.round(currentTime * FPS));
      playerRef.current?.play();
      tl.play({ toTime: totalSec, autoEnd: true });
      setPlaying(true);
    }
  }, [playing, currentTime, totalSec]);

  const seek = useCallback((sec: number) => {
    const clamped = Math.max(0, Math.min(totalSec, sec));
    setCurrentTime(clamped);
    setPreviewFrame(Math.round(clamped * FPS));
    playerRef.current?.pause();
    playerRef.current?.seekTo(Math.round(clamped * FPS));
    timelineRef.current?.setTime(clamped);
    setPlaying(false);
  }, [totalSec]);

  // ── Mutators (immutable updates) + تاريخ التراجع ──
  // مستقر بالكامل ([]): يقرأ المستند من docRef — لا إعادة إنشاء مع كل رندر.
  // الالتزامات المتكررة لن تُسجل خطوات Undo فارغة (التحقق داخل updateElement).
  const mutate = useCallback((fn: (d: AdProjectDoc) => AdProjectDoc) => {
    setHist(h => pushHistory(h, docRef.current));
    setDoc(d => fn(d));
    setDirty(prev => (prev ? prev : true));
    setResult(prev => (prev ? null : prev));
    setRenderError(prev => (prev ? null : prev));
  }, []);

  const doUndo = useCallback(() => {
    const res = undo(hist, doc);
    if (!res) { toast.info('لا شيء للتراجع عنه'); return; }
    setHist(res.stack);
    setDoc(res.doc);
    setDirty(true);
  }, [hist, doc]);

  const doRedo = useCallback(() => {
    const res = redo(hist, doc);
    if (!res) { toast.info('لا شيء للإعادة'); return; }
    setHist(res.stack);
    setDoc(res.doc);
    setDirty(true);
  }, [hist, doc]);

  const updateScene = useCallback((idx: number, patch: Partial<AdScene>) => {
    // حماية (Fix React #185): باتش بلا أثر فعلي → لا mutate ولا خطوة Undo
    const s = docRef.current.scenes[idx];
    if (!s || !patchChanged(s, patch)) return;
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === idx ? { ...s, ...patch } : s) }));
  }, [mutate]);

  const updateElement = useCallback((sIdx: number, eIdx: number, patch: Partial<AdElement>) => {
    const s = docRef.current.scenes[sIdx];
    if (!s || !s.elements[eIdx]) return; // العنصر اختفى — لا التزام ولا تاريخ
    if (!patchChanged(s.elements[eIdx], patch)) return;
    mutate(d => ({
      ...d,
      scenes: d.scenes.map((s, i) => i === sIdx
        ? { ...s, elements: s.elements.map((el, j) => j === eIdx ? { ...el, ...patch } as AdElement : el) }
        : s),
    }));
  }, [mutate]);

  const updateSelectedElement = useCallback((patch: Partial<AdElement>) => {
    const eIdx = elIdxRef.current;
    if (eIdx == null) return;
    updateElement(sceneIdxRef.current, eIdx, patch);
  }, [updateElement]);

  // معالجات السحب/التكبير — مستقرة (PreviewStage تلتزم مرة واحدة عند pointerup)
  const onElementDragCommit = useCallback((patch: { x?: number; y?: number }) => {
    if (patch.x === undefined && patch.y === undefined) return;
    updateSelectedElement(patch);
  }, [updateSelectedElement]);

  const onElementResizeCommit = useCallback((patch: { width?: number; height?: number }) => {
    if (patch.width === undefined && patch.height === undefined) return;
    updateSelectedElement(patch);
  }, [updateSelectedElement]);

  const addTextPreset = (partial: Partial<AdTextElement>) => {
    if (!scene) { toast.error('أضف مشهداً أولاً'); return; }
    const sIdx = doc.scenes.indexOf(scene);
    const el = createTextElement(partial);
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === sIdx ? { ...s, elements: [...s.elements, el] } : s) }));
    setElIdx(scene.elements.length);
    setSceneIdx(sIdx);
    setInspectorTab('element');
  };

  const addImage = (src?: string) => {
    if (!scene) { toast.error('أضف مشهداً أولاً'); return; }
    const sIdx = doc.scenes.indexOf(scene);
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === sIdx ? { ...s, elements: [...s.elements, createImageElement(src ? { src } : {})] } : s) }));
    setElIdx(scene.elements.length);
    setSceneIdx(sIdx);
    setInspectorTab('element');
  };

  const addSketch = (shape?: SketchShape) => {
    if (!scene) { toast.error('أضف مشهداً أولاً'); return; }
    const sIdx = doc.scenes.indexOf(scene);
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === sIdx
      ? { ...s, elements: [...s.elements, createSketchElement(shape ? { shape } : {})] } : s) }));
    setElIdx(scene.elements.length);
    setSceneIdx(sIdx);
    setInspectorTab('element');
    toast.success('تمت إضافة رسمة يدوية — تُرسم تدريجياً في الفيديو');
  };

  const convertSceneToWhiteboard = () => {
    if (!scene) return;
    const sIdx = doc.scenes.indexOf(scene);
    const toWhiteboard = !scene.whiteboard;
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === sIdx
      ? {
          ...s,
          whiteboard: toWhiteboard || undefined,
          background: toWhiteboard ? '#f6f3ea' : s.background,
        }
      : s) }));
    toast.success(toWhiteboard
      ? 'المشهد أصبح لوح أبيض — استخدم حركة آلة كاتبة للنص ورسمات يدوية'
      : 'تمت إزالة نمط اللوح الأبيض');
  };

  const deleteElement = (sIdx: number, eIdx: number) => {
    mutate(d => ({ ...d, scenes: d.scenes.map((s, i) => i === sIdx ? { ...s, elements: s.elements.filter((_, j) => j !== eIdx) } : s) }));
    setElIdx(null);
  };

  const moveElement = (sIdx: number, eIdx: number, dir: -1 | 1) => {
    const s = doc.scenes[sIdx];
    if (!s) return;
    const j = eIdx + dir;
    if (j < 0 || j >= s.elements.length) return;
    mutate(d => ({
      ...d,
      scenes: d.scenes.map((sc, i) => i === sIdx
        ? { ...sc, elements: arrayMove(sc.elements, eIdx, j) } : sc),
    }));
    setElIdx(j);
  };

  const addScene = () => {
    const s = createScene({ elements: [createTextElement({ text: 'عنوان المشهد', y: 400, fontSize: 56, fontWeight: 900, align: 'center' })] });
    mutate(d => ({ ...d, scenes: [...d.scenes, s] }));
    setSceneIdx(doc.scenes.length);
    setElIdx(0);
    setInspectorTab('scene');
  };

  const addWhiteboardScene = () => {
    const s = createWhiteboardScene({});
    mutate(d => ({ ...d, scenes: [...d.scenes, s] }));
    setSceneIdx(doc.scenes.length);
    setElIdx(0);
    toast.success('تمت إضافة مشهد لوح أبيض — عنوان + رسمة يدوية جاهزة للتعديل');
  };

  const duplicateScene = (idx: number) => {
    const src = doc.scenes[idx];
    if (!src) return;
    const clone: AdScene = {
      ...JSON.parse(JSON.stringify(src)),
      id: `scene-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`,
    };
    mutate(d => ({ ...d, scenes: [...d.scenes.slice(0, idx + 1), clone, ...d.scenes.slice(idx + 1)] }));
    setSceneIdx(idx + 1);
  };

  const deleteScene = (idx: number) => {
    mutate(d => ({ ...d, scenes: d.scenes.filter((_, i) => i !== idx) }));
    setSceneIdx(prev => Math.max(0, Math.min(prev, doc.scenes.length - 2)));
    setElIdx(null);
  };

  const splitAtPlayhead = useCallback(() => {
    if (!doc.scenes.length) { toast.error('لا مشاهد لتقسيمها'); return; }
    const globalFrame = Math.round(currentTime * FPS);
    mutate(d => splitSceneAt(d, Math.min(sceneIdx, d.scenes.length - 1), globalFrame));
    toast.success('تم تقسيم المشهد عند المؤشر');
  }, [doc.scenes.length, currentTime, sceneIdx, mutate]);

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = doc.scenes.findIndex(s => s.id === active.id);
    const to = doc.scenes.findIndex(s => s.id === over.id);
    if (from < 0 || to < 0) return;
    mutate(d => ({ ...d, scenes: arrayMove(d.scenes, from, to) }));
    setSceneIdx(to);
  };

  // ── اختيار من خط الزمن ──
  const onSelectAction = useCallback((rowId: string, actionId: string) => {
    if (rowId === ROW_VIDEO) {
      const idx = doc.scenes.findIndex(s => s.id === actionId);
      if (idx >= 0) { setSceneIdx(idx); setElIdx(null); setInspectorTab('scene'); }
    } else if (rowId === ROW_TEXT) {
      const [sceneId, elIdxStr] = actionId.split(TEXT_ACTION_SEP);
      const idx = doc.scenes.findIndex(s => s.id === sceneId);
      if (idx >= 0) { setSceneIdx(idx); setElIdx(Number(elIdxStr)); setInspectorTab('element'); }
    } else if (rowId === ROW_MUSIC) {
      setInspectorTab('music');
    }
  }, [doc.scenes]);

  // ── اختصارات لوحة المفاتيح (Space / S / Delete / Ctrl+Z / Ctrl+Y / Ctrl+D) ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
      if (typing) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); return; }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); }
        else if (k === 'd') { e.preventDefault(); duplicateScene(sceneIdx); }
        return;
      }
      if (e.key.toLowerCase() === 's') { e.preventDefault(); splitAtPlayhead(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (elIdx != null && scene) { e.preventDefault(); deleteElement(sceneIdx, elIdx); }
        else if (doc.scenes.length > 0) { e.preventDefault(); deleteScene(sceneIdx); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, doUndo, doRedo, splitAtPlayhead, sceneIdx, elIdx, scene, doc.scenes.length]);

  // ── Projects ──
  const loadProjects = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/remotion-studio/projects');
      const d = await r.json();
      if (d.ok) setProjects(d.projects || []);
      else toast.error(d.error || 'فشل قراءة المشاريع');
    } catch { toast.error('خطأ في الاتصال'); }
  }, []);

  const loadAssets = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/remotion-studio/assets');
      const d = await r.json();
      if (d.ok) {
        // القائمتان من السيرفر: صور مرفوعة + أصول استوديو — الصوت يُدرج مع المرفوعة
        setAssets(((d.assets || []) as AssetItem[]).map(a => ({ ...a, kind: 'upload' as const, media: (a.media || 'image') as 'image' | 'audio' })));
        setStudioAssets(((d.studioAssets || []) as AssetItem[]).map(a => ({ ...a, kind: 'studio' as const, media: 'image' as const })));
      }
      else toast.error(d.error || 'فشل قراءة المكتبة');
    } catch { toast.error('خطأ في الاتصال'); }
  }, []);

  useEffect(() => { loadProjects(); loadAssets(); }, [loadProjects, loadAssets]);

  const saveProject = async (asCopy: boolean) => {
    setSaving(true);
    try {
      const method = projectId && !asCopy ? 'PUT' : 'POST';
      const url = projectId && !asCopy
        ? `/api/admin/remotion-studio/projects/${projectId}`
        : '/api/admin/remotion-studio/projects';
      const r = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { ...doc, name: asCopy ? `${doc.name} - نسخة` : doc.name } }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) { toast.error(d.error || 'فشل الحفظ'); return; }
      setProjectId(d.project.id);
      setDirty(false);
      toast.success(asCopy ? 'تم الحفظ كنسخة جديدة' : 'تم الحفظ');
      loadProjects();
    } catch { toast.error('خطأ في الاتصال'); }
    finally { setSaving(false); }
  };

  const openProject = async (id: string) => {
    if (dirty && !window.confirm('هناك تعديلات غير محفوظة — فتح مشروع آخر سيفقدها. متابعة؟')) return;
    try {
      const r = await fetch(`/api/admin/remotion-studio/projects/${id}`);
      const d = await r.json();
      if (!r.ok || !d.ok) { toast.error(d.error || 'فشل فتح المشروع'); return; }
      const rec = d.project as AdProjectRecord;
      const normalized = normalizeAdProjectDoc(rec.data);
      setDoc(normalized);
      setProjectId(rec.id);
      setDirty(false);
      setHist(createHistory(normalized));
      setSceneIdx(0); setElIdx(null);
      setCurrentTime(0); setPreviewFrame(0);
      setProjectsOpen(false);
      toast.success(`تم فتح: ${rec.name}`);
    } catch { toast.error('خطأ في الاتصال'); }
  };

  const newProject = () => {
    if (dirty && !window.confirm('هناك تعديلات غير محفوظة — مشروع جديد سيفقدها. متابعة؟')) return;
    const fresh = createDefaultProject();
    setDoc(fresh);
    setProjectId(null); setDirty(false); setSceneIdx(0); setElIdx(null);
    setHist(createHistory(fresh));
    setResult(null); setRenderError(null);
    setCurrentTime(0); setPreviewFrame(0);
  };

  // ── Auto-Content Pipeline (بنقرة واحدة من محتوى المنصة الحقيقي) ──
  // يستدعي /api/admin/remotion-studio/auto-content الذي يجلب البيانات من
  // نقاط النهاية الرسمية (رادار/توصيات/أخبار) — بلا بيانات وهمية (Rule 27).
  const generateAutoDoc = useCallback(async (template: AutoTemplateId, market = 'EGX', aspect?: '9:16' | '1:1' | '16:9') => {
    if (dirty && !window.confirm('التوليد التلقائي سيستبدل المشاهد الحالية (الإعدادات تبقى). متابعة؟')) return;
    setAutoGenerating(true);
    try {
      const r = await fetch('/api/admin/remotion-studio/auto-content', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ template, market, aspect: aspect || docRef.current.aspect || '9:16' }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        toast.error(d.error || 'فشل التوليد التلقائي');
        return;
      }
      const normalized = normalizeAdProjectDoc(d.doc);
      setDoc(normalized);
      setProjectId(null); setDirty(false);
      setHist(createHistory(normalized));
      setSceneIdx(0); setElIdx(null);
      setCurrentTime(0); setPreviewFrame(0);
      setResult(null); setRenderError(null);
      toast.success('تم توليد المشروع من محتوى المنصة الحقيقي — عدّله كما تريد');
      if (Array.isArray(d.warnings) && d.warnings.length) {
        toast.warning(d.warnings.join(' · '), { duration: 6000 });
      }
    } catch {
      toast.error('خطأ في الاتصال');
    } finally {
      setAutoGenerating(false);
    }
  }, [dirty]);

  const deleteProject = async (id: string) => {
    if (!window.confirm('حذف المشروع نهائياً؟')) return;
    try {
      const r = await fetch(`/api/admin/remotion-studio/projects/${id}`, { method: 'DELETE' });
      const d = await r.json();
      if (!r.ok || !d.ok) { toast.error(d.error || 'فشل الحذف'); return; }
      if (id === projectId) { setProjectId(null); }
      toast.success('تم الحذف');
      loadProjects();
    } catch { toast.error('خطأ في الاتصال'); }
  };

  // ── Assets ──
  const uploadAsset = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch('/api/admin/remotion-studio/assets', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok || !d.ok) { toast.error(d.error || 'فشل الرفع'); return; }
      const media = (d.asset?.media || 'image') as 'image' | 'audio';
      toast.success(media === 'audio' ? 'تم رفع الصوت — فعّله من تبويب «موسيقى»' : 'تم رفع الصورة');
      loadAssets();
    } catch { toast.error('خطأ في الاتصال'); }
    finally { setUploading(false); }
  };

  const deleteAsset = async (name: string) => {
    try {
      const r = await fetch(`/api/admin/remotion-studio/assets?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
      const d = await r.json();
      if (!r.ok || !d.ok) { toast.error(d.error || 'فشل الحذف'); return; }
      toast.success('تم الحذف');
      loadAssets();
    } catch { toast.error('خطأ في الاتصال'); }
  };

  const pickImageAsset = (src: string) => {
    if (elIdx != null && scene && scene.elements[elIdx]?.type === 'image') {
      updateElement(sceneIdx, elIdx, { src } as Partial<AdImageElement>);
      toast.success('تم تعيين الصورة للعنصر المحدد');
    } else {
      addImage(src);
    }
  };

  // ── Render ── (draft: مسودة صامتة — الصوت آخر خطوة)
  const render = async (mode: 'video' | 'still' | 'draft') => {
    const issuesNow = validateAdProject(doc, { requireVoiceover: mode === 'video' });
    if (issuesNow.length) {
      toast.error(issuesNow[0].message);
      setRenderError(issuesNow.map(i => i.message).join(' · '));
      return;
    }
    setRendering(true); setRenderError(null); setResult(null);
    try {
      const body: Record<string, unknown> = {
        template: 'GenericAdReel', mode,
        voice: doc.voice || 'habibi-eg',
        project: doc,
      };
      if (mode === 'still') body.frame = previewFrame;
      const r = await fetch('/api/admin/remotion-studio/render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        setRenderError(d.error || 'فشل الإنتاج');
        toast.error(d.error || 'فشل الإنتاج');
        return;
      }
      setResult(d);
      toast.success(mode === 'still' ? 'تم إنتاج الصورة' : mode === 'draft' ? 'تم إنتاج المسودة الصامتة' : 'تم إنتاج الفيديو النهائي');
    } catch (e: unknown) {
      setRenderError(e instanceof Error ? e.message : 'خطأ في الاتصال');
      toast.error('خطأ في الاتصال');
    } finally { setRendering(false); }
  };

  // ── الموسيقى ──
  const setMusic = (src: string) => {
    mutate(d => ({ ...d, music: { src, volume: 0.15, fadeInSec: 0, fadeOutSec: 2 } }));
    setInspectorTab('music');
    toast.success('تم تعيين الموسيقى الخلفية — عدّل المستوى والتلاشي من المفتش');
  };
  const updateMusic = (patch: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => {
    mutate(d => ({ ...d, music: d.music ? { ...d.music, ...patch } : undefined }));
  };
  const removeMusic = () => {
    mutate(d => ({ ...d, music: undefined }));
    toast.success('تمت إزالة الموسيقى');
  };

  const hasVideoSelection = doc.scenes.length > 0;

  return (
    <div className="space-y-4">
      {/* ═══ الاستوديو — 4 مناطق CapCut-ستايل ═══ */}
      <div className="rounded-2xl border border-zinc-800 ad-studio-bg text-zinc-100 overflow-hidden shadow-xl">
        {/* شريط الرأس: المشروع + الحفظ */}
        <header className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-zinc-800 ad-studio-bg-soft" dir="rtl">
          <Clapperboard className="w-4 h-4 text-teal-400 shrink-0" />
          <Input dir="rtl" className="h-8 w-44 text-sm font-bold ad-studio-bg border-zinc-800 text-zinc-100" value={doc.name}
            onChange={e => mutate(d => ({ ...d, name: e.target.value }))} />
          {dirty && <Badge variant="outline" className="text-[10px] text-amber-400 border-amber-600/40">تعديلات غير محفوظة</Badge>}
          {projectId && !dirty && <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-600/40 gap-1"><Check className="w-3 h-3" /> محفوظ</Badge>}
          <span className="text-[10px] text-zinc-500" dir="ltr">{totalSec.toFixed(1)}s · {doc.scenes.length} مشاهد</span>
          <div className="flex-1" />
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs border-zinc-800 text-zinc-300" onClick={newProject}><Plus className="w-3.5 h-3.5" /> جديد</Button>
          <Button size="sm" className="h-8 gap-1.5 text-xs bg-teal-600 hover:bg-teal-700 text-white" disabled={saving} onClick={() => saveProject(false)}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} حفظ
          </Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs border-zinc-800 text-zinc-300" onClick={() => saveProject(true)}>
            <Copy className="w-3.5 h-3.5" /> حفظ كنسخة
          </Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs border-zinc-800 text-zinc-300" onClick={() => { loadProjects(); setProjectsOpen(true); }}>
            <FolderOpen className="w-3.5 h-3.5" /> المشاريع ({projects.length})
          </Button>
        </header>

        {/* 3 مناطق أفقية (LTR ليكون ترتيب المناطق محدداً: سكة يسار — مسرح — مفتش يمين) */}
        <div className="flex items-stretch" dir="ltr" style={{ height: 560 }}>
          {/* السكة اليسرى */}
          <aside className="w-56 shrink-0 border-e border-zinc-800 ad-studio-surface-60 min-h-0">
            <AssetRail
              tab={railTab} onTabChange={setRailTab}
              assets={assets} studioAssets={studioAssets}
              uploading={uploading}
              onUploadFile={uploadAsset}
              onDeleteAsset={deleteAsset}
              onPickImage={pickImageAsset}
              doc={doc}
              onSetMusic={setMusic}
              onUpdateMusic={updateMusic}
              onRemoveMusic={removeMusic}
              onVoiceChange={v => mutate(d => ({ ...d, voice: v }))}
              onAddTextPreset={addTextPreset}
              onApplyTemplate={scenes => {
                if (dirty && !window.confirm('تطبيق القالب سيستبدل المشاهد الحالية (السكربت والموسيقى تبقى). متابعة؟')) return;
                mutate(d => ({ ...d, scenes }));
                setSceneIdx(0); setElIdx(null);
                toast.success('تم تطبيق القالب');
              }}
              onApplyAutoTemplate={id => generateAutoDoc(id)}
              autoGenerating={autoGenerating}
            />
          </aside>

          {/* المسرح المركزي */}
          <main className="flex-1 min-w-0 ad-studio-bg p-3 min-h-0">
            <PreviewStage
              doc={doc}
              previewProps={previewProps}
              durationInFrames={previewDuration}
              aspect={(doc.aspect || '9:16') as AspectMode}
              onAspectChange={a => mutate(d => ({ ...d, aspect: a }))}
              safeZones={safeZones}
              onToggleSafeZones={() => setSafeZones(v => !v)}
              playerRef={playerRef}
              selectedElement={selectedElement}
              onElementDrag={onElementDragCommit}
              onElementResize={onElementResizeCommit}
            />
          </main>

          {/* المفتش الأيمن */}
          <aside className="w-72 shrink-0 border-s border-zinc-800 ad-studio-surface-60 min-h-0">
            <InspectorPanel
              tab={inspectorTab} onTabChange={setInspectorTab}
              doc={doc}
              selection={{ sceneIdx, elIdx }}
              onUpdateElement={patch => updateSelectedElement(patch)}
              onUpdateScene={patch => updateScene(sceneIdx, patch)}
              onUpdateMusic={updateMusic}
              onRemoveMusic={removeMusic}
              onDeleteElement={() => { if (elIdx != null) deleteElement(sceneIdx, elIdx); }}
              onMoveElement={dir => { if (elIdx != null) moveElement(sceneIdx, elIdx, dir); }}
              onPickAssetImage={() => { loadAssets(); setRailTab('assets'); toast.info('اختر صورة من المكتبة'); }}
              onSelectElement={j => { setElIdx(j); setInspectorTab('element'); }}
              onAddText={addTextPreset.bind(null, {})}
              onAddImage={() => addImage()}
              onAddSketch={addSketch}
              onAddWhiteboardScene={addWhiteboardScene}
              onAddScene={addScene}
              onConvertWhiteboard={convertSceneToWhiteboard}
              onVoiceChange={v => mutate(d => ({ ...d, voice: v }))}
            />
          </aside>
        </div>

        {/* المنطقة الرابعة: خط الزمن متعدد المسارات */}
        <div className="border-t border-zinc-800 ad-studio-surface-40 px-3 py-2.5">
          <TimelinePanel
            doc={doc}
            timelineData={timelineData}
            timelineRef={timelineRef}
            playing={playing}
            currentTime={currentTime}
            totalSec={totalSec}
            onPlayPause={togglePlay}
            onSeek={seek}
            onSceneResize={(sceneId, dir, deltaSec) => mutate(d => applySceneResize(d, sceneId, dir, deltaSec))}
            onTextMove={(actionId, newStartSec) => mutate(d => applyTextMove(d, actionId, newStartSec))}
            onTextResize={(actionId, dir, deltaSec) => mutate(d => applyTextResize(d, actionId, dir, deltaSec))}
            onSelectAction={onSelectAction}
            onSplit={splitAtPlayhead}
            onDuplicateScene={() => duplicateScene(sceneIdx)}
            onDeleteSelection={() => {
              if (elIdx != null && scene) deleteElement(sceneIdx, elIdx);
              else if (doc.scenes.length > 0) deleteScene(sceneIdx);
            }}
            canUndo={canUndo(hist)} canRedo={canRedo(hist)}
            onUndo={doUndo} onRedo={doRedo}
            hasVideoSelection={hasVideoSelection}
          />
        </div>
      </div>

      {/* شريط المشاهد (سحب وإفلات — إعادة الترتيب) */}
      <Card className="border-zinc-800 ad-studio-surface-40">
        <CardContent className="pt-4 space-y-2" dir="rtl">
          <div className="flex items-center justify-between">
            <Label className="text-sm text-zinc-200">المشاهد ({doc.scenes.length}) — اسحب لإعادة الترتيب</Label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-500">المدة الكلية ≈ {projectDurationSec(doc)} ث</span>
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1 border-zinc-800 text-zinc-300" onClick={addScene}><Plus className="w-3 h-3" /> مشهد</Button>
            </div>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={doc.scenes.map(s => s.id)} strategy={horizontalListSortingStrategy}>
              <div className="flex gap-2 overflow-x-auto pb-2 max-h-56" dir="ltr">
                {doc.scenes.map((s, i) => (
                  <SortableSceneCard key={s.id} id={s.id} index={i} scene={s} active={scene === s}
                    onSelect={() => { setSceneIdx(i); setElIdx(null); setInspectorTab('scene'); }}
                    onDuplicate={() => duplicateScene(i)}
                    onDelete={() => deleteScene(i)} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </CardContent>
      </Card>

      {/* تحذيرات التحقق */}
      {issues.length > 0 && (
        <Card className="border-amber-600/40 bg-amber-500/5" dir="rtl">
          <CardContent className="py-3 space-y-1">
            <div className="flex items-center gap-1.5 text-amber-400 text-xs font-bold">
              <AlertTriangle className="w-3.5 h-3.5" /> ملاحظات التحقق ({issues.length})
            </div>
            {issues.slice(0, 4).map((iss, i) => (
              <p key={i} className="text-[11px] text-zinc-400">• {iss.message}</p>
            ))}
            {issues.length > 4 && <p className="text-[11px] text-zinc-500">+ {issues.length - 4} أخرى…</p>}
          </CardContent>
        </Card>
      )}

      {/* خط الإنتاج — 3 خطوات */}
      <PipelinePanel
        doc={doc}
        rendering={rendering}
        result={result}
        renderError={renderError}
        onRender={render}
        onUpdateDoc={patch => mutate(d => ({ ...d, ...patch }))}
        previewFrame={previewFrame}
        autoGenerating={autoGenerating}
        onGenerateAuto={generateAutoDoc}
      />

      {/* حوار المشاريع المحفوظة */}
      <Dialog open={projectsOpen} onOpenChange={setProjectsOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm">المشاريع المحفوظة</DialogTitle>
          </DialogHeader>
          <ScrollArea className="h-80 rounded-lg border border-border">
            <div className="space-y-1.5 p-2">
              {projects.length === 0 && <p className="text-xs text-muted-foreground text-center py-8">لا توجد مشاريع محفوظة بعد</p>}
              {projects.map(pr => (
                <div key={pr.id} className={cn('flex items-center gap-2 rounded-lg border px-3 py-2',
                  pr.id === projectId ? 'border-teal-500 bg-teal-500/5' : 'border-border')}>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{pr.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {pr.scenes} مشاهد · {pr.elements} عنصر · ≈ {pr.durationSec} ث · {new Date(pr.updatedAt).toLocaleString('ar-EG')}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => openProject(pr.id)}>فتح</Button>
                  <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-rose-500" onClick={() => deleteProject(pr.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
