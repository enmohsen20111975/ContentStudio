'use client';
/**
 * use-sources.ts — غراء تبويب «مشاريعي والمصادر» (Wave 2).
 * ==========================================================================
 * كل الندقات عبر بروكسي الواجهة /api/backend/* حصراً (لا منافذ مكشوفة).
 * العقود مطابقة حرفياً لـ backend/routers/projects.py — لا بيانات مختلقة
 * (Rule 27): ما يعرضه المستخدم هو ما أعادته الخلفية بمراجعه الحقيقية.
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { trackJob, type JobEvent, type JobState } from '@/lib/use-studio-pipeline';

const BACKEND = '/api/backend';

// ── الأنواع (عقود الخلفية) ─────────────────────────────────────────────────

export type Aspect = '9:16' | '16:9' | '1:1';

export interface ProjectSource {
  id: string;
  name_ar: string;
  brand_id: string;
  description_ar?: string;
  workspace_path?: string;
  live_url?: string;
  capture_routes?: string[];
  default_aspect?: Aspect;
  created_at?: string;
  updated_at?: string;
}

export interface ScanDoc {
  rel_path: string; name: string; size: number; kind: 'doc';
  text?: string; truncated?: boolean; chars?: number; note_ar?: string;
}
export interface ScanImage {
  rel_path: string; name: string; size: number; kind: 'image';
  width: number; height: number;
}
export interface ScanPdf {
  rel_path: string; name: string; size: number; kind: 'pdf';
  pages: number; backend?: string | null; headings?: string[];
  text_head?: string; ok?: boolean; message_ar?: string;
}
export interface GitCommit { hash: string; date: string; subject: string; }

export interface ScanDigest {
  source_id?: string; brand_id?: string; name_ar?: string;
  workspace_path?: string; read_only?: boolean; scanned_at?: string;
  docs: ScanDoc[]; images: ScanImage[]; pdfs: ScanPdf[];
  git: { available: boolean; commits: GitCommit[]; message_ar?: string };
  warnings?: string[];
  stats?: { docs: number; images: number; pdfs: number; commits: number };
}

export interface StoryIdea {
  id: string;
  title_ar: string;
  hook_ar: string;
  recommended_aspect: Aspect;
  format_type: 'feature_ad' | 'walkthrough' | 'technical_explainer' | 'lesson';
  source_refs: string[];
  suggested_assets: Array<string | { rel_path: string; name: string }>;
  brief_ar: string;
}

export interface MineResult {
  mode: 'llm' | 'deterministic';
  model?: string;
  ideas: StoryIdea[];
  message_ar: string;
  digest_stats?: ScanDigest['stats'];
}

export interface CaptureItem {
  file: string; kind: 'image' | 'video' | 'manifest'; rel: string;
  url: string; size: number; mtime: string;
}
export interface CaptureSession { session: string; items: CaptureItem[]; }

export interface SourceCaptureResult {
  mode: string;
  files?: { route: string; file: string; url: string }[];
  video?: { file?: string; url?: string; note_ar?: string };
  capture_dir?: string;
}

async function backendJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BACKEND}${path}`, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body?.detail || body?.error || detail;
    } catch { /* رد غير JSON — نستخدم الحالة فقط */ }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

// ── الـ Hook ─────────────────────────────────────────────────────────────

export interface SourceFormState {
  id: string;
  name_ar: string;
  brand_id: string;
  description_ar: string;
  workspace_path: string;
  live_url: string;
  capture_routes: string;   // نص مفصول بفواصل/أسطر — يُحوَّل عند الحفظ
  default_aspect: Aspect;
}

export function useProjectSources(brands: { id: string }[]) {
  const [sources, setSources] = useState<ProjectSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [mining, setMining] = useState(false);
  const [digest, setDigest] = useState<ScanDigest | null>(null);
  const [mineResult, setMineResult] = useState<MineResult | null>(null);
  const [captureJob, setCaptureJob] = useState<JobState | null>(null);
  const [captureLogs, setCaptureLogs] = useState<JobEvent[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [captures, setCaptures] = useState<Record<string, CaptureSession[]>>({});

  const refresh = useCallback(async (): Promise<ProjectSource[]> => {
    try {
      const d = await backendJson<{ sources: ProjectSource[] }>('/sources');
      setSources(d.sources || []);
      return d.sources || [];
    } catch (e) {
      toast.error(`تعذر جلب المصادر: ${(e as Error).message}`);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  /** حفظ (إنشاء أو تعديل) — يعيد المصدر المحفوظ أو null */
  const saveSource = useCallback(async (form: SourceFormState, existingId?: string):
    Promise<ProjectSource | null> => {
    const routes = form.capture_routes
      .split(/[\n,]+/)
      .map((r) => r.trim())
      .filter(Boolean);
    const payload = {
      id: form.id.trim(),
      name_ar: form.name_ar.trim(),
      brand_id: form.brand_id,
      description_ar: form.description_ar.trim(),
      workspace_path: form.workspace_path.trim(),
      live_url: form.live_url.trim(),
      capture_routes: routes,
      default_aspect: form.default_aspect,
    };
    try {
      const d = existingId
        ? await backendJson<{ source: ProjectSource }>(`/sources/${existingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        : await backendJson<{ source: ProjectSource }>('/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      toast.success(existingId ? 'تم تحديث المشروع' : 'تمت إضافة المشروع');
      void refresh();
      return d.source;
    } catch (e) {
      toast.error((e as Error).message);
      return null;
    }
  }, [refresh]);

  const deleteSource = useCallback(async (id: string): Promise<boolean> => {
    try {
      await backendJson(`/sources/${id}`, { method: 'DELETE' });
      toast.success('تم حذف المشروع من السجل');
      void refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }, [refresh]);

  const scanSource = useCallback(async (id: string): Promise<ScanDigest | null> => {
    setScanning(true);
    setDigest(null);
    try {
      const d = await backendJson<ScanDigest>(`/sources/${id}/scan`, { method: 'POST' });
      setDigest(d);
      toast.success(
        `المسح اكتمل — ${d.stats?.docs ?? 0} مستند · ${d.stats?.commits ?? 0} إنجاز git · ` +
        `${d.stats?.images ?? 0} صورة · ${d.stats?.pdfs ?? 0} PDF`);
      return d;
    } catch (e) {
      toast.error(`فشل المسح: ${(e as Error).message}`);
      return null;
    } finally {
      setScanning(false);
    }
  }, []);

  const mineStories = useCallback(async (id: string, useLlm: boolean):
    Promise<MineResult | null> => {
    setMining(true);
    try {
      const d = await backendJson<MineResult>(`/sources/${id}/mine-stories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ use_llm: useLlm }),
      });
      setMineResult(d);
      if (d.mode === 'deterministic' && useLlm) {
        toast.warning(d.message_ar);
      } else {
        toast.success(d.message_ar);
      }
      return d;
    } catch (e) {
      toast.error(`فشل استخراج الأفكار: ${(e as Error).message}`);
      return null;
    } finally {
      setMining(false);
    }
  }, []);

  const importAsset = useCallback(async (id: string, relPath: string, page?: number):
    Promise<{ name: string; src: string } | null> => {
    try {
      const d = await backendJson<{ name: string; src: string }>(`/sources/${id}/import-asset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rel_path: relPath, page }),
      });
      toast.success(`تم الاستيراد إلى مكتبة الأصول: ${d.name}`);
      return d;
    } catch (e) {
      toast.error(`فشل الاستيراد: ${(e as Error).message}`);
      return null;
    }
  }, []);

  const refreshCaptures = useCallback(async (id: string): Promise<CaptureSession[]> => {
    try {
      const d = await backendJson<{ sessions: CaptureSession[] }>(`/sources/${id}/captures`);
      setCaptures((prev) => ({ ...prev, [id]: d.sessions || [] }));
      return d.sessions || [];
    } catch {
      return [];
    }
  }, []);

  const startCapture = useCallback(async (
    id: string,
    payload: { mode: 'screenshots' | 'walkthrough'; viewport: 'desktop' | 'mobile'; routes?: string[]; steps?: Record<string, unknown>[]; record_video?: boolean },
  ): Promise<void> => {
    setCapturing(true);
    setCaptureLogs([]);
    try {
      const d = await backendJson<{ job_id: string; events_url: string }>(`/sources/${id}/capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const job = await trackJob(d.job_id, 'capture', (ev) => {
        if (ev.type === 'stage' || ev.type === 'log') {
          setCaptureLogs((prev) => [...prev.slice(-80), ev]);
        }
      });
      setCaptureJob(job);
      if (job.status === 'done') {
        toast.success('اكتمل التصوير الحي — المعرض جاهز أدناه');
      } else {
        toast.error(job.error || 'فشل التصوير — راجع السجل الصادق');
      }
      await refreshCaptures(id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCapturing(false);
    }
  }, [refreshCaptures]);

  const importCapture = useCallback(async (id: string, rel: string):
    Promise<{ name: string; src: string } | null> => {
    try {
      const d = await backendJson<{ name: string; src: string }>(`/sources/${id}/import-capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rel }),
      });
      toast.success(`أُضيفت لمكتبة الأصول: ${d.name}`);
      return d;
    } catch (e) {
      toast.error(`فشل الاستيراد: ${(e as Error).message}`);
      return null;
    }
  }, []);

  return {
    sources, loading, brands,
    scanning, mining, digest, mineResult,
    capturing, captureJob, captureLogs, captures,
    refresh, saveSource, deleteSource,
    scanSource, mineStories, importAsset, importCapture, refreshCaptures, startCapture,
  };
}

export type SourcesHub = ReturnType<typeof useProjectSources>;

/** تعبئة مصنع اليوم من فكرة فيديو — العقد المشترك بين تبويب المشاريع والمصنع. */
export interface FactoryPrefill {
  brandId: string;
  aspect: Aspect;
  topic: string;
  brief: string;
  assets: { name: string; src: string }[];
}
