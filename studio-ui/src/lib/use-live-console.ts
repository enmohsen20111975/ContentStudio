'use client';
/**
 * use-live-console.ts — غراء الكونسول الحي (Wave 5 — المخرج 5.1).
 * ============================================================================
 * حالة لحظية موحّدة لكل مهام الإنتاج: بث التوكنات (tok/s)، لقطات GPU/VRAM،
 * مرحلة عصا الـ VRAM، سجل stdout للعمليات، وزر الإيقاف الفوري الذي يفرّغ
 * الـ VRAM فعلياً (POST /api/jobs/{id}/force-stop أو /api/vram/force-unload).
 * كل الندقات عبر بروكسي /api/backend/* حصراً — ما يُعرض هو ما أرجعته الخلفية.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const BACKEND = '/api/backend';

export interface ConsoleEvent {
  type?: string; stage?: string; message_ar?: string;
  pct?: number | null; ts?: string; data?: Record<string, unknown>;
}

export interface GpuSnapshot {
  used_mb: number; free_mb: number; total_mb: number; gpu_util_pct: number;
}

const MAX_TOKENS_CHARS = 4000;
const MAX_LOGS = 250;

export function useLiveConsole() {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [jobId, setJobId] = useState<string>('');
  const [tokens, setTokens] = useState('');
  const [tokPerSec, setTokPerSec] = useState<number | null>(null);
  const [tokCount, setTokCount] = useState(0);
  const [stage, setStage] = useState<string>('idle');
  const [gpu, setGpu] = useState<GpuSnapshot | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [stopping, setStopping] = useState(false);
  const lastGpuAtRef = useRef(0);

  const pushLog = useCallback((line: string) => {
    setLogs((prev) => [...prev.slice(-MAX_LOGS), line]);
  }, []);

  /** تسجيل مهمة جارية — يفتح الدرج تلقائياً (سلوك 5.1). */
  const attach = useCallback((id: string) => {
    setJobId(id);
    setOpen(true);
    setMinimized(false);
  }, []);

  /** نقطة الدخول الوحيدة لأحداث SSE (token/stdout/gpu/stage/cancelled/done/error). */
  const onEvent = useCallback((ev: ConsoleEvent) => {
    const kind = ev.type || 'stage';
    if (kind === 'token') {
      const d = (ev.data || {}) as { chunk?: string; tok_per_sec?: number; tokens?: number };
      if (d.chunk) setTokens((prev) => (prev + d.chunk).slice(-MAX_TOKENS_CHARS));
      if (d.tok_per_sec != null) setTokPerSec(d.tok_per_sec);
      if (d.tokens != null) setTokCount(d.tokens);
      return;
    }
    if (kind === 'gpu') {
      const d = (ev.data || {}) as Partial<GpuSnapshot>;
      if (d.used_mb != null) {
        setGpu({
          used_mb: Number(d.used_mb), free_mb: Number(d.free_mb ?? -1),
          total_mb: Number(d.total_mb ?? -1), gpu_util_pct: Number(d.gpu_util_pct ?? -1),
        });
        lastGpuAtRef.current = Date.now();
      }
    }
    if (ev.stage) setStage(ev.stage);
    if (ev.message_ar) pushLog(`[${kind}] ${ev.stage || ''} ${ev.message_ar}`);
  }, [pushLog]);

  /** استطلاع GPU/المرحلة كل 3 ثوانٍ (يوقف عند الإخفاء تماماً). */
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const poll = async () => {
      try {
        const res = await fetch(`${BACKEND}/vram`);
        const body = await res.json() as {
          telemetry?: GpuSnapshot; vram?: GpuSnapshot;
          baton?: { stage?: string };
        };
        if (stop) return;
        const t = body.telemetry || body.vram;
        if (t && t.used_mb != null) {
          setGpu({
            used_mb: t.used_mb, free_mb: t.free_mb, total_mb: t.total_mb,
            gpu_util_pct: t.gpu_util_pct ?? -1,
          });
          lastGpuAtRef.current = Date.now();
        }
        if (body.baton?.stage) setStage(body.baton.stage);
      } catch { /* الخلفية غير مشغّلة — مؤشرات تتوقف بأمانة */ }
    };
    poll();
    const iv = setInterval(poll, 3000);
    return () => { stop = true; clearInterval(iv); };
  }, [open]);

  /** الإيقاف الفوري: ينهي العمليات الفرعية ويفرّغ LMStudio من الـ VRAM فعلاً. */
  const forceStop = useCallback(async (): Promise<boolean> => {
    if (!jobId) return false;
    setStopping(true);
    try {
      const res = await fetch(`${BACKEND}/jobs/${jobId}/force-stop`, { method: 'POST' });
      const body = await res.json() as {
        ok?: boolean; terminated_processes?: number;
        telemetry?: GpuSnapshot; detail?: string;
      };
      if (!res.ok || !body.ok) {
        pushLog(`[force-stop] فشل فعلياً: ${body.detail || `HTTP ${res.status}`}`);
        return false;
      }
      const t = body.telemetry;
      if (t) setGpu({ used_mb: t.used_mb, free_mb: t.free_mb, total_mb: t.total_mb, gpu_util_pct: t.gpu_util_pct ?? -1 });
      pushLog(`[force-stop] نُهيت ${body.terminated_processes ?? 0} عملية وفُرّغت الـ VRAM — الحرة الآن: ${t?.free_mb ?? '?'} MiB`);
      setStage('idle');
      return true;
    } catch (e) {
      pushLog(`[force-stop] خطأ فعلي: ${(e as Error).message}`);
      return false;
    } finally {
      setStopping(false);
    }
  }, [jobId, pushLog]);

  /** طوارئ بدون مهمة جارية: تفريغ LMStudio مباشرة. */
  const forceUnload = useCallback(async (): Promise<boolean> => {
    setStopping(true);
    try {
      const res = await fetch(`${BACKEND}/vram/force-unload`, { method: 'POST' });
      const body = await res.json() as { ok?: boolean; message_ar?: string; telemetry?: GpuSnapshot; detail?: string };
      if (!res.ok || !body.ok) {
        pushLog(`[force-unload] فشل فعلياً: ${body.detail || `HTTP ${res.status}`}`);
        return false;
      }
      const t = body.telemetry;
      if (t) setGpu({ used_mb: t.used_mb, free_mb: t.free_mb, total_mb: t.total_mb, gpu_util_pct: t.gpu_util_pct ?? -1 });
      pushLog(`[force-unload] ${body.message_ar || 'فُرّغت الـ VRAM'}`);
      setStage('idle');
      return true;
    } catch (e) {
      pushLog(`[force-unload] خطأ فعلي: ${(e as Error).message}`);
      return false;
    } finally {
      setStopping(false);
    }
  }, [pushLog]);

  const clear = useCallback(() => {
    setTokens(''); setLogs([]); setTokCount(0); setTokPerSec(null);
  }, []);

  const copyLog = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(logs.join('\n') || 'لا سجل بعد');
    } catch { /* المتصفح منع الحافظة — بلا ادعاء نجاح */ }
  }, [logs]);

  return {
    open, setOpen, minimized, setMinimized, jobId, attach, onEvent,
    tokens, tokPerSec, tokCount, stage, gpu, logs, stopping,
    forceStop, forceUnload, clear, copyLog,
    running: Boolean(jobId),
  };
}

export type LiveConsoleController = ReturnType<typeof useLiveConsole>;
