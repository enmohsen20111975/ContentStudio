'use client';
/**
 * StudioEditor.tsx — غراء المحرر اليدوي (CapCut-ستايل) فوق مكونات ad-editor.
 * ============================================================================
 * - مستند محكوم من الأعلى (doc + onDocChange) مع تراجع/إعادة (60 خطوة).
 * - السكة اليسرى (AssetRail) + المعاينة الحية (PreviewStage) + المفتش (InspectorPanel)
 *   + خط الزمن (TimelinePanel) + لوحة خط الإنتاج (PipelinePanel).
 * - اختصارات: Space تشغيل · S تقسيم · Delete حذف · Ctrl+Z/Y تراجع · Ctrl+D تكرار.
 * - رندر المسودة/الصوت/PNG عبر /api/pipeline/editor-render + سجل SSE حي.
 * - مكتبة الوسائط عبر /api/assets (رفع multipart + حذف).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerRef } from '@remotion/player';
import type { TimelineState } from '@xzdarcy/react-timeline-editor';
import { Loader2, TerminalSquare } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  AD_CANVAS, buildGenericAdProps, createImageElement, createScene, createSketchElement,
  createTextElement, createWhiteboardScene, docTotalFrames, newId,
  type AdElement, type AdProjectDoc, type AdScene, type AdTextElement, type SketchShape,
} from '@/lib/ad-project';
import { docToTimelineData, FPS, ROW_TEXT, ROW_VIDEO } from '@/lib/ad-editor-timeline';
import { AssetRail } from '@/components/ad-editor/AssetRail';
import { PreviewStage, type AspectMode } from '@/components/ad-editor/PreviewStage';
import { TimelinePanel } from '@/components/ad-editor/TimelinePanel';
import { InspectorPanel } from '@/components/ad-editor/InspectorPanel';
import { PipelinePanel } from '@/components/ad-editor/PipelinePanel';
import type { AssetItem, InspectorTab, RailTab, RenderResult, StudioSelection } from '@/components/ad-editor/types';

const MAX_HISTORY = 60;

interface StudioEditorProps {
  doc: AdProjectDoc;
  onDocChange: (doc: AdProjectDoc) => void;
}

interface JobEventLite {
  type: string;
  message_ar?: string;
  pct?: number | null;
}

export function StudioEditor({ doc, onDocChange }: StudioEditorProps) {
  // ── حالة الاستوديو ────────────────────────────────────────────────────
  const [selection, setSelection] = useState<StudioSelection>({ sceneIdx: 0, elIdx: null });
  const [railTab, setRailTab] = useState<RailTab>('assets');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('element');
  const [aspect, setAspect] = useState<AspectMode>('9:16');
  const [safeZones, setSafeZones] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [studioAssets, setStudioAssets] = useState<AssetItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderResult, setRenderResult] = useState<RenderResult | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderLog, setRenderLog] = useState<JobEventLite[]>([]);

  const playerRef = useRef<PlayerRef | null>(null);
  const timelineRef = useRef<TimelineState | null>(null);
  const undoStack = useRef<AdProjectDoc[]>([]);
  const redoStack = useRef<AdProjectDoc[]>([]);
  const historyVersion = useRef(0);
  const [, forceHistoryRender] = useState(0);
  const docRef = useRef(doc);
  docRef.current = doc;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  // تراجع/إعادة — نسخ المستند السابق قبل كل تغيير
  const applyDoc = useCallback((next: AdProjectDoc, pushHistory = true) => {
    if (pushHistory) {
      undoStack.current.push(docRef.current);
      if (undoStack.current.length > MAX_HISTORY) undoStack.current.shift();
      redoStack.current = [];
      historyVersion.current += 1;
    }
    onDocChange(next);
    forceHistoryRender((v) => v + 1);
  }, [onDocChange]);

  const canUndo = undoStack.current.length > 0;
  const canRedo = redoStack.current.length > 0;

  const onUndo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(docRef.current);
    onDocChange(prev);
    forceHistoryRender((v) => v + 1);
  }, [onDocChange]);

  const onRedo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(docRef.current);
    onDocChange(next);
    forceHistoryRender((v) => v + 1);
  }, [onDocChange]);

  // ── مشتقات ────────────────────────────────────────────────────────────
  const scenes = doc.scenes;
  const sceneIdxSafe = Math.min(selection.sceneIdx, Math.max(0, scenes.length - 1));
  const scene: AdScene | undefined = scenes[sceneIdxSafe];
  const selectedElement: AdElement | null =
    scene && selection.elIdx != null ? scene.elements[selection.elIdx] || null : null;
  const timelineData = useMemo(() => docToTimelineData(doc), [doc]);
  const totalSec = useMemo(() => docTotalFrames(doc) / FPS, [doc]);
  const previewProps = useMemo(() => buildGenericAdProps(doc), [doc]);
  const previewFrame = useMemo(
    () => Math.round(currentTime * FPS),
    [currentTime],
  );
  const hasVideoSelection = useMemo(() => {
    if (selection.elIdx != null) return false;
    const hit = timelineData
      .find((r) => r.id === ROW_VIDEO)?.actions
      ?.some((a) => currentTime >= a.start && currentTime <= a.end);
    return Boolean(hit);
  }, [timelineData, currentTime, selection.elIdx]);

  // ── التعديلات ─────────────────────────────────────────────────────────
  const updateElement = useCallback((patch: Partial<AdElement>) => {
    const sel = selectionRef.current;
    if (sel.elIdx == null) return;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) =>
        i !== sel.sceneIdx ? s : {
          ...s,
          elements: s.elements.map((el, j) => (j === sel.elIdx ? ({ ...el, ...patch } as AdElement) : el)),
        },
      ),
    });
  }, [applyDoc]);

  const updateScene = useCallback((patch: Partial<AdScene>) => {
    const idx = selectionRef.current.sceneIdx;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  }, [applyDoc]);

  const updateDoc = useCallback((patch: Partial<AdProjectDoc>) => {
    applyDoc({ ...docRef.current, ...patch });
  }, [applyDoc]);

  const updateMusic = useCallback((patch: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => {
    const m = docRef.current.music;
    if (!m) return;
    applyDoc({ ...docRef.current, music: { ...m, ...patch } });
  }, [applyDoc]);

  const removeMusic = useCallback(() => {
    applyDoc({ ...docRef.current, music: null });
  }, [applyDoc]);

  const setMusicSrc = useCallback((src: string) => {
    applyDoc({ ...docRef.current, music: { src, volume: 0.15, fadeInSec: 0, fadeOutSec: 0 } });
  }, [applyDoc]);

  const setVoice = useCallback((voice: string) => {
    applyDoc({ ...docRef.current, voice });
  }, [applyDoc]);

  const addElement = useCallback((el: AdElement) => {
    const idx = selectionRef.current.sceneIdx;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => (i === idx ? { ...s, elements: [...s.elements, el] } : s)),
    });
    setSelection({ sceneIdx: idx, elIdx: docRef.current.scenes[idx]?.elements.length ?? 0 });
    setInspectorTab('element');
  }, [applyDoc]);

  const onAddTextPreset = useCallback((partial: Partial<AdTextElement>) => {
    addElement(createTextElement(partial));
  }, [addElement]);

  const onAddText = useCallback(() => addElement(createTextElement()), [addElement]);
  const onAddImage = useCallback(() => addElement(createImageElement()), [addElement]);
  const onAddSketch = useCallback((shape?: SketchShape) => {
    addElement(createSketchElement(shape ? { shape } : {}));
  }, [addElement]);

  const onAddScene = useCallback(() => {
    applyDoc({ ...docRef.current, scenes: [...docRef.current.scenes, createScene()] });
    setSelection({ sceneIdx: docRef.current.scenes.length, elIdx: null });
    setInspectorTab('scene');
  }, [applyDoc]);

  const onAddWhiteboardScene = useCallback(() => {
    applyDoc({ ...docRef.current, scenes: [...docRef.current.scenes, createWhiteboardScene()] });
    setSelection({ sceneIdx: docRef.current.scenes.length, elIdx: null });
    setInspectorTab('scene');
  }, [applyDoc]);

  const onConvertWhiteboard = useCallback(() => {
    const idx = selectionRef.current.sceneIdx;
    const target = docRef.current.scenes[idx];
    if (!target) return;
    const nextWb = target.whiteboard !== true;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => i !== idx ? s : {
        ...s,
        whiteboard: nextWb,
        background: nextWb ? '#f8f7f2' : '#0b1220',
        backgroundGradient: nextWb ? undefined : '#122033',
        elements: nextWb
          ? s.elements.map((el) => (el.type === 'text' ? { ...el, color: '#0f172a', entrance: 'typewriter' } : el))
          : s.elements,
      }),
    });
  }, [applyDoc]);

  const deleteElement = useCallback(() => {
    const sel = selectionRef.current;
    if (sel.elIdx == null) return;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) =>
        i !== sel.sceneIdx ? s : { ...s, elements: s.elements.filter((_, j) => j !== sel.elIdx) },
      ),
    });
    setSelection((st) => ({ ...st, elIdx: null }));
  }, [applyDoc]);

  const moveElement = useCallback((dir: -1 | 1) => {
    const sel = selectionRef.current;
    if (sel.elIdx == null) return;
    const j = sel.elIdx;
    const target = j + dir;
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => {
        if (i !== sel.sceneIdx) return s;
        if (target < 0 || target >= s.elements.length) return s;
        const els = [...s.elements];
        [els[j], els[target]] = [els[target], els[j]];
        return { ...s, elements: els };
      }),
    });
    setSelection((st) => ({ ...st, elIdx: target }));
  }, [applyDoc]);

  // ── مشاهد: تقسيم/تكرار/حذف/مدد ────────────────────────────────────────

  /** يحدد معرّف المشهد المحدد من زمن المؤشر (أول مشهد يحتوي الوقت). */
  const sceneIdAtCursor = useCallback((sec: number): string | null => {
    let cursor = 0;
    for (const s of docRef.current.scenes) {
      const dur = Math.max(1, Math.floor(s.durationInFrames || 90)) / FPS;
      if (sec >= cursor && sec <= cursor + dur) return s.id;
      cursor += dur;
    }
    return null;
  }, []);

  const onSplit = useCallback(() => {
    const hitId = sceneIdAtCursor(currentTime);
    if (!hitId) { toast.warning('ضع المؤشر داخل مشهد أولاً'); return; }
    const idx = docRef.current.scenes.findIndex((s) => s.id === hitId);
    const target = docRef.current.scenes[idx];
    if (!target || target.durationInFrames < 30) { toast.warning('المشهد قصير جداً للتقسيم'); return; }
    const fps = FPS;
    let cursor = 0;
    for (let i = 0; i < idx; i += 1) {
      cursor += Math.max(1, Math.floor(docRef.current.scenes[i].durationInFrames || 90)) / fps;
    }
    const localSec = Math.max(0.2, currentTime - cursor);
    const cutFrame = Math.min(target.durationInFrames - 10, Math.max(10, Math.round(localSec * fps)));
    const a: AdScene = { ...target, id: newId(target.id), durationInFrames: cutFrame };
    const b: AdScene = { ...target, id: newId(`${target.id}b`), durationInFrames: target.durationInFrames - cutFrame };
    const scenesNext = [...docRef.current.scenes];
    scenesNext.splice(idx, 1, a, b);
    applyDoc({ ...docRef.current, scenes: scenesNext });
    toast.success('تم تقسيم المشهد عند المؤشر');
  }, [applyDoc, currentTime, sceneIdAtCursor]);

  const duplicateScene = useCallback(() => {
    const idx = selectionRef.current.sceneIdx;
    const target = docRef.current.scenes[idx];
    if (!target) return;
    const copy: AdScene = {
      ...target,
      id: newId(`${target.id}copy`),
      elements: target.elements.map((el) => ({ ...el })),
    };
    const scenesNext = [...docRef.current.scenes];
    scenesNext.splice(idx + 1, 0, copy);
    applyDoc({ ...docRef.current, scenes: scenesNext });
    setSelection({ sceneIdx: idx + 1, elIdx: null });
    toast.success('تم تكرار المشهد');
  }, [applyDoc]);

  const deleteSelection = useCallback(() => {
    const sel = selectionRef.current;
    if (sel.elIdx != null) { deleteElement(); return; }
    if (docRef.current.scenes.length <= 1) { toast.warning('لا يمكن حذف آخر مشهد'); return; }
    applyDoc({ ...docRef.current, scenes: docRef.current.scenes.filter((_, i) => i !== sel.sceneIdx) });
    setSelection({ sceneIdx: Math.max(0, sel.sceneIdx - 1), elIdx: null });
  }, [applyDoc, deleteElement]);

  const onSceneResize = useCallback((sceneId: string, dir: 'left' | 'right', deltaSec: number) => {
    const idx = docRef.current.scenes.findIndex((s) => s.id === sceneId);
    if (idx < 0) return;
    const s = docRef.current.scenes[idx];
    const deltaFrames = Math.round(deltaSec * FPS);
    if (dir === 'right') {
      const dur = Math.max(10, s.durationInFrames + deltaFrames);
      applyDoc({
        ...docRef.current,
        scenes: docRef.current.scenes.map((x, i) => (i === idx ? { ...x, durationInFrames: dur } : x)),
      }, false);
    } else if (idx > 0) {
      // يسار المشهد: يبتلع من السابق — السابق يقصر والمحدد يبدأ أبكر (نفس الطول)
      const dur = Math.max(10, s.durationInFrames + deltaFrames);
      const prev = docRef.current.scenes[idx - 1];
      const prevDur = Math.max(10, prev.durationInFrames - deltaFrames);
      applyDoc({
        ...docRef.current,
        scenes: docRef.current.scenes.map((x, i) =>
          i === idx - 1 ? { ...x, durationInFrames: prevDur }
            : i === idx ? { ...x, durationInFrames: dur } : x,
        ),
      }, false);
    }
  }, [applyDoc]);

  const onTextMove = useCallback((actionId: string, newStartSec: number) => {
    const [sceneId, elIdxStr] = actionId.split('::');
    const idx = docRef.current.scenes.findIndex((s) => s.id === sceneId);
    if (idx < 0) return;
    const elIdx = Number(elIdxStr);
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => {
        if (i !== idx) return s;
        const sceneStartFrames = docRef.current.scenes.slice(0, idx)
          .reduce((a, x) => a + Math.max(1, Math.floor(x.durationInFrames || 90)), 0);
        const local = Math.round(newStartSec * FPS) - sceneStartFrames;
        return {
          ...s,
          elements: s.elements.map((el, j) =>
            j === elIdx ? ({ ...el, delay: Math.max(0, local) } as AdElement) : el,
          ),
        };
      }),
    }, false);
  }, [applyDoc]);

  const onTextResize = useCallback((actionId: string, dir: 'left' | 'right', deltaSec: number) => {
    const [sceneId, elIdxStr] = actionId.split('::');
    const idx = docRef.current.scenes.findIndex((s) => s.id === sceneId);
    if (idx < 0) return;
    const elIdx = Number(elIdxStr);
    const deltaFrames = Math.round(deltaSec * FPS);
    applyDoc({
      ...docRef.current,
      scenes: docRef.current.scenes.map((s, i) => {
        if (i !== idx) return s;
        const el = s.elements[elIdx];
        if (!el || el.type !== 'text') return s;
        const t = el as AdTextElement;
        if (dir === 'right') {
          const visible = Math.max(10, Math.floor(t.visibleFrames || s.durationInFrames - (t.delay || 0)) + deltaFrames);
          return {
            ...s,
            elements: s.elements.map((x, j) => (j === elIdx ? ({ ...x, visibleFrames: visible } as AdElement) : x)),
          };
        }
        // يسار النص: موجب = تأخير أكبر (تأجيل الظهور)
        const delay = Math.max(0, Math.floor(t.delay || 0) + deltaFrames);
        return {
          ...s,
          elements: s.elements.map((x, j) => (j === elIdx ? ({ ...x, delay } as AdElement) : x)),
        };
      }),
    }, false);
  }, [applyDoc]);

  const onSelectAction = useCallback((rowId: string, actionId: string) => {
    if (rowId === ROW_VIDEO) {
      const idx = docRef.current.scenes.findIndex((s) => s.id === actionId);
      if (idx >= 0) { setSelection({ sceneIdx: idx, elIdx: null }); setInspectorTab('scene'); }
    } else if (rowId === ROW_TEXT) {
      const [sceneId, elIdxStr] = actionId.split('::');
      const idx = docRef.current.scenes.findIndex((s) => s.id === sceneId);
      if (idx >= 0) { setSelection({ sceneIdx: idx, elIdx: Number(elIdxStr) }); setInspectorTab('element'); }
    }
  }, []);

  // ── المعاينة: تشغيل/إيقاف/سحب ─────────────────────────────────────────

  const onPlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) player.pause();
    else void player.play();
    setPlaying((p) => !p);
  }, [playing]);

  const onSeek = useCallback((sec: number) => {
    setCurrentTime(sec);
    const frame = Math.max(0, Math.round(sec * FPS));
    try { playerRef.current?.seekTo(frame); } catch { /* المعاينة غير جاهزة بعد */ }
  }, []);

  const onElementDrag = useCallback((patch: { x?: number; y?: number }) => {
    updateElement(patch as Partial<AdElement>);
  }, [updateElement]);

  const onElementResizeCanvas = useCallback((patch: { width?: number; height?: number }) => {
    updateElement(patch as Partial<AdElement>);
  }, [updateElement]);

  // ── مكتبة الوسائط ─────────────────────────────────────────────────────

  const refreshAssets = useCallback(() => {
    fetch('/api/backend/assets')
      .then((r) => r.json())
      .then((d) => {
        setAssets((d?.uploads || []).map((u: AssetItem) => ({ ...u, kind: 'upload' as const })));
        setStudioAssets((d?.studio || []).map((s: AssetItem) => ({ ...s, kind: 'studio' as const })));
      })
      .catch(() => { /* بروكسي الخلفية غير متاح — تعرض القوائم فارغة */ });
  }, []);
  useEffect(() => { refreshAssets(); }, [refreshAssets]);

  const onUploadFile = useCallback((f: File) => {
    setUploading(true);
    const form = new FormData();
    form.append('file', f);
    fetch('/api/backend/assets/upload', { method: 'POST', body: form })
      .then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => null);
          throw new Error(body?.detail || `فشل الرفع (HTTP ${r.status})`);
        }
        return r.json();
      })
      .then(() => { toast.success('تم رفع الملف'); refreshAssets(); })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setUploading(false));
  }, [refreshAssets]);

  const onDeleteAsset = useCallback((name: string) => {
    fetch(`/api/backend/assets/${encodeURIComponent(name)}`, { method: 'DELETE' })
      .then(async (r) => {
        if (!r.ok) throw new Error(`فشل الحذف (HTTP ${r.status})`);
        toast.success('تم حذف الملف');
        refreshAssets();
      })
      .catch((e) => toast.error((e as Error).message));
  }, [refreshAssets]);

  const onPickImage = useCallback((src: string) => {
    const sel = selectionRef.current;
    const cur = sel.elIdx != null ? docRef.current.scenes[sel.sceneIdx]?.elements[sel.elIdx] : null;
    if (cur && cur.type === 'image') {
      updateElement({ src } as Partial<AdElement>);
      toast.success('تم تعيين الصورة للعنصر المحدد');
      return;
    }
    addElement(createImageElement({ src }));
    toast.success('أُضيفت صورة جديدة للمشهد');
  }, [addElement, updateElement]);

  // ── الرندر عبر خط الإنتاج (job + SSE) ─────────────────────────────────

  const onRender = useCallback((mode: 'video' | 'still' | 'draft') => {
    if (!docRef.current.scenes.length) { toast.error('لا مشاهد — أضف مشهداً أولاً'); return; }
    setRendering(true);
    setRenderError(null);
    setRenderLog([]);
    const voice = docRef.current.voice || 'habibi-eg';
    fetch('/api/backend/pipeline/editor-render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc: docRef.current, mode, frame: previewFrame, voice }),
    })
      .then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => null);
          throw new Error(body?.detail || `فشل بدء المهمة (HTTP ${r.status})`);
        }
        return r.json() as Promise<{ job_id: string }>;
      })
      .then(({ job_id }) => new Promise<RenderResult>((resolve, reject) => {
        const es = new EventSource(`/api/backend/jobs/${job_id}/events`);
        es.onmessage = (msg) => {
          let ev: JobEventLite;
          try { ev = JSON.parse(msg.data) as JobEventLite; } catch { return; }
          setRenderLog((logs) => [...logs.slice(-120), ev]);
          if (ev.type === 'done') {
            es.close();
            const data = (ev as unknown as { data?: RenderResult }).data;
            resolve({ ok: true, ...(data || {}) });
          } else if (ev.type === 'error') {
            es.close();
            reject(new Error(ev.message_ar || 'فشل الرندر'));
          }
        };
        es.onerror = () => { es.close(); reject(new Error('انقطع سجل المهمة (SSE)')); };
      }))
      .then((result) => {
        setRenderResult(result);
        toast.success(mode === 'still' ? 'الصورة جاهزة' : mode === 'draft' ? 'المسودة الصامتة جاهزة' : 'الفيديو النهائي جاهز');
      })
      .catch((e) => {
        setRenderError((e as Error).message);
        toast.error((e as Error).message);
      })
      .finally(() => setRendering(false));
  }, [previewFrame]);

  // ── اختصارات لوحة المفاتيح ────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code === 'Space') { e.preventDefault(); onPlayPause(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); onUndo(); return; }
        if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); onRedo(); return; }
        if (e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateScene(); return; }
        return;
      }
      if (e.key.toLowerCase() === 's') { e.preventDefault(); onSplit(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [deleteSelection, duplicateScene, onPlayPause, onRedo, onSplit, onUndo]);

  // ── التخطيط ───────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-3" dir="rtl">
      {/* الصف العلوي: سكة يسار + معاينة + مفتش */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr_260px] gap-3 items-stretch">
        <div className="rounded-xl border border-zinc-800 bg-[#101012] overflow-hidden min-h-[440px]">
          <AssetRail
            tab={railTab}
            onTabChange={setRailTab}
            assets={assets}
            studioAssets={studioAssets}
            uploading={uploading}
            onUploadFile={onUploadFile}
            onDeleteAsset={onDeleteAsset}
            onPickImage={onPickImage}
            doc={doc}
            onSetMusic={setMusicSrc}
            onUpdateMusic={updateMusic}
            onRemoveMusic={removeMusic}
            onVoiceChange={setVoice}
            onAddTextPreset={onAddTextPreset}
            onApplyTemplate={(nextScenes) => {
              applyDoc({ ...docRef.current, scenes: nextScenes });
              setSelection({ sceneIdx: 0, elIdx: null });
              toast.success('تم تطبيق القالب — المشاهد أُعيد بناؤها');
            }}
          />
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#101012] min-h-[440px] py-3">
          <PreviewStage
            doc={doc}
            previewProps={previewProps}
            durationInFrames={Math.max(30, docTotalFrames(doc))}
            aspect={aspect}
            onAspectChange={setAspect}
            safeZones={safeZones}
            onToggleSafeZones={() => setSafeZones((v) => !v)}
            playerRef={playerRef}
            selectedElement={selectedElement}
            onElementDrag={onElementDrag}
            onElementResize={onElementResizeCanvas}
          />
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#101012] overflow-hidden min-h-[440px]">
          <InspectorPanel
            tab={inspectorTab}
            onTabChange={setInspectorTab}
            doc={doc}
            selection={selection}
            onUpdateElement={updateElement}
            onUpdateScene={updateScene}
            onUpdateMusic={updateMusic}
            onRemoveMusic={removeMusic}
            onDeleteElement={deleteElement}
            onMoveElement={moveElement}
            onPickAssetImage={() => setRailTab('assets')}
            onSelectElement={(elIdx) => setSelection((st) => ({ ...st, elIdx }))}
            onAddText={onAddText}
            onAddImage={onAddImage}
            onAddSketch={onAddSketch}
            onAddWhiteboardScene={onAddWhiteboardScene}
            onAddScene={onAddScene}
            onConvertWhiteboard={onConvertWhiteboard}
            onVoiceChange={setVoice}
          />
        </div>
      </div>

      {/* خط الزمن */}
      <div className="rounded-xl border border-zinc-800 bg-[#101012] p-3">
        <TimelinePanel
          doc={doc}
          timelineData={timelineData}
          timelineRef={timelineRef}
          playing={playing}
          currentTime={currentTime}
          totalSec={totalSec}
          onPlayPause={onPlayPause}
          onSeek={onSeek}
          onSceneResize={onSceneResize}
          onTextMove={onTextMove}
          onTextResize={onTextResize}
          onSelectAction={onSelectAction}
          onSplit={onSplit}
          onDuplicateScene={duplicateScene}
          onDeleteSelection={deleteSelection}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          hasVideoSelection={hasVideoSelection}
        />
      </div>

      {/* خط الإنتاج (السكربت + الرندر) */}
      <PipelinePanel
        doc={doc}
        rendering={rendering}
        result={renderResult}
        renderError={renderError}
        onRender={onRender}
        onUpdateDoc={updateDoc}
        previewFrame={previewFrame}
      />

      {/* سجل الرندر الحي */}
      {renderLog.length > 0 && (
        <div className="rounded-xl border border-zinc-800 ad-studio-surface-40 p-3 space-y-2">
          <p className="text-xs flex items-center gap-1.5 text-zinc-300">
            <TerminalSquare className="w-4 h-4 text-teal-500" /> سجل الرندر الحي
            {rendering && <Loader2 className="w-3 h-3 animate-spin text-teal-500" />}
          </p>
          <div className="rounded-lg border border-zinc-800 bg-black/60 p-2 max-h-40 overflow-y-auto" dir="ltr">
            {renderLog.slice(-50).map((ev, i) => (
              <p key={i} className="text-[10px] font-mono text-zinc-400 leading-relaxed break-all">
                {ev.message_ar}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* تلميح الاختصارات */}
      <p className={cn('text-[10px] text-zinc-600 text-center')}>
        Space تشغيل · S تقسيم · Delete حذف · Ctrl+D تكرار · Ctrl+Z / Ctrl+Y تراجع وإعادة — التاريخ حتى {MAX_HISTORY} خطوة
      </p>
    </div>
  );
}
