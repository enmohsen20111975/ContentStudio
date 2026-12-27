'use client';
/**
 * use-studio-pipeline.ts — غراء خط الإنتاج للواجهة (حالة + استدعاءات + SSE).
 * ============================================================================
 * كل الندقات تمر عبر بروكسي الواجهة /api/backend/* فقط (لا منافذ مكشوفة).
 * الحالة الصادقة: نقص الجهاز (بدون GPU / بدون LMStudio) يُعرض كما هو — Rule 27.
 * SSE: EventSource على /api/backend/jobs/{id}/events — يتغلق عند close/error.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ScriptPackage } from '@/lib/content-factory-storyboard';
import {
  DEFAULT_OPTIONS, type CommercialPreset, type StudioOptions,
} from '@/lib/commercial-presets';

// ── أنواع الـ API (مطابقة لعقود backend/server.py) ───────────────────────

export interface BrandItem {
  id: string;
  name_ar?: string;
  name_en?: string;
  formats?: string[];
  dialect?: string;
  palette?: Record<string, string>;
  default_cta?: string;
  disclaimer_ar?: string;
}

export interface VramInfo {
  used_mb: number;
  free_mb: number;
  total_mb: number;
}

export interface BatonSnapshot {
  stage: 'idle' | 'llm' | 'unloading' | 'tts' | 'rendering';
  job_id?: string | null;
  updated_at?: string;
}

export interface HealthInfo {
  ok?: boolean;
  studio_name?: string;
  version?: string;
  lmstudio_base_url?: string;
  default_model?: string;
  tts_engine?: string;
  ui_port?: number;
  brands_count?: number;
}

export interface JobEvent {
  type: 'stage' | 'log' | 'stdout' | 'token' | 'gpu' | 'cancelled'
    | 'awaiting_approval' | 'done' | 'error' | 'close';
  stage?: string;
  message_ar?: string;
  pct?: number | null;
  ts?: string;
  data?: Record<string, unknown>;
}

export interface JobState {
  id: string;
  kind: string;
  status: 'running' | 'done' | 'error';
  events: JobEvent[];
  result?: Record<string, unknown> | null;
  error?: string | null;
}

/** حزمة مشروع كامل بعد توليد السكريبت (يجمع استجابة السكريبت + تفاصيل المشروع). */
export interface StudioProject {
  projectId: string;
  brandId: string;
  aspect: string;
  topic: string;
  title: string;
  narrationScript: string;
  scenes: ScriptPackage['scenes'];
  socialKit?: Record<string, string>;
  composition?: string;
  warnings?: string[];
  model?: string;
  factPackAvailable?: boolean;
  audioUrl?: string;
  audioDurationSec?: number;
  mp4Url?: string;
  /** ترجمة SRT للمشروع — زر التحميل بجانب MP4. */
  srtUrl?: string;
  /** الصوت الإذاعي المُعايَر متاح؟ (mastered). */
  mastered?: boolean;
  /** كاريوكي كلمة بكلمة — من captions_words.json حصراً (Rule 27). */
  captionWords?: { word: string; startMs: number; endMs: number }[];
}

const BACKEND = '/api/backend';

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

export interface StudioPipeline {
  brands: BrandItem[];
  brandId: string;
  setBrandId: (id: string) => void;
  aspect: '9:16' | '16:9' | '1:1';
  setAspect: (a: '9:16' | '16:9' | '1:1') => void;
  topic: string;
  setTopic: (t: string) => void;
  brief: string;
  setBrief: (b: string) => void;
  health: HealthInfo | null;
  vram: VramInfo | null;
  baton: BatonSnapshot | null;
  minFreeForTts: number;
  project: StudioProject | null;
  scriptLoading: boolean;
  voiceLoading: boolean;
  renderJob: JobState | null;
  autoJob: JobState | null;
  busy: boolean;
  generateScript: () => Promise<StudioProject | null>;
  generateVoice: (text?: string) => Promise<boolean>;
  startRender: () => Promise<void>;
  runAuto: () => Promise<void>;
  refreshOutputs: () => void;
  outputsVersion: number;
  /** أصول مرفقة من تبويب «مشاريعي والمصادر» — تظهر في مصنع اليوم (Rule 27: من مصادر حقيقية) */
  attachedAssets: { name: string; src: string; source?: string }[];
  setAttachedAssets: (assets: { name: string; src: string; source?: string }[]) => void;
  /** خيارات اللمسة التجارية (Wave 3) + تطبيق القوالب بنقرة. */
  options: StudioOptions;
  activePresetId: string | null;
  applyPreset: (p: CommercialPreset) => void;
  patchOptions: (patch: Partial<StudioOptions>) => void;
}

function useVramPoll(): { vram: VramInfo | null; baton: BatonSnapshot | null; minFree: number } {
  const [vram, setVram] = useState<VramInfo | null>(null);
  const [baton, setBaton] = useState<BatonSnapshot | null>(null);
  const [minFree, setMinFree] = useState(6000);
  useEffect(() => {
    let alive = true;
    const tick = () => {
      fetch(`${BACKEND}/vram`)
        .then((r) => r.json())
        .then((d) => {
          if (!alive) return;
          setVram(d?.vram ?? null);
          setBaton(d?.baton ?? null);
          if (d?.min_free_vram_mb_for_tts) setMinFree(d.min_free_vram_mb_for_tts);
        })
        .catch(() => { alive && setVram(null); });
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return { vram, baton, minFree };
}

function useHealth(): HealthInfo | null {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  useEffect(() => {
    fetch(`${BACKEND}/health`)
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);
  return health;
}

/** يفتح SSE لمهمة ويجمع الأحداث حتى done/error/close — يعيد JobState نهائياً.
 *  مُصدَّر ليُعاد استخدامه حصراً (مثل use-sources.ts) — لا نسخة ثانية (Rule 28). */
export function trackJob(
  jobId: string,
  kind: string,
  onEvent: (ev: JobEvent) => void,
): Promise<JobState> {
  return new Promise((resolve, reject) => {
    const events: JobEvent[] = [];
    const es = new EventSource(`${BACKEND}/jobs/${jobId}/events`);
    const job: JobState = { id: jobId, kind, status: 'running', events };
    es.onmessage = (msg) => {
      let ev: JobEvent;
      try { ev = JSON.parse(msg.data) as JobEvent; } catch { return; }
      events.push(ev);
      onEvent(ev);
      if (ev.type === 'done') {
        job.status = 'done';
        job.result = ev.data || null;
        es.close();
        resolve(job);
      } else if (ev.type === 'error') {
        job.status = 'error';
        job.error = ev.message_ar || 'فشل بدون تفاصيل';
        es.close();
        resolve(job);
      } else if (ev.type === 'close' && ev.data?.status === 'error') {
        job.status = 'error';
        job.error = 'فشل المهمة — راجع السجل';
        es.close();
        resolve(job);
      }
    };
    es.onerror = () => {
      es.close();
      if (job.status === 'running') {
        reject(new Error('انقطع اتصال سجل المهمة (SSE) — راجع سجلات الخلفية في outputs/'));
      } else {
        resolve(job);
      }
    };
  });
}

export function useStudioPipeline(): StudioPipeline {
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [brandId, setBrandId] = useState('');
  const [aspect, setAspect] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [topic, setTopic] = useState('');
  const [brief, setBrief] = useState('');
  const [project, setProject] = useState<StudioProject | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [renderJob, setRenderJob] = useState<JobState | null>(null);
  const [autoJob, setAutoJob] = useState<JobState | null>(null);
  const [outputsVersion, setOutputsVersion] = useState(0);
  const [attachedAssets, setAttachedAssets] = useState<{ name: string; src: string; source?: string }[]>([]);
  const [options, setOptions] = useState<StudioOptions>({ ...DEFAULT_OPTIONS });
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const { vram, baton, minFree } = useVramPoll();
  const health = useHealth();

  // البراندات — من الخلفية حصراً (لا قائمة مختلقة في الواجهة)
  useEffect(() => {
    backendJson<{ brands: BrandItem[] }>('/brands')
      .then((d) => {
        setBrands(d.brands || []);
        setBrandId((cur) => cur || d.brands?.[0]?.id || '');
      })
      .catch((e) => toast.error(`تعذر جلب البراندات: ${e.message}`));
  }, []);

  const refreshOutputs = useCallback(() => setOutputsVersion((v) => v + 1), []);

  /** يجمع حزمة المشروع من استجابة السكريبت + تفاصيل project.json الكاملة. */
  const composeProject = useCallback(
    async (
      base: { project_id: string; brand_id?: string; title: string; narration_script: string; scenes: ScriptPackage['scenes']; warnings?: string[]; model?: string; fact_pack_available?: boolean },
      fallbackAspect: string,
      fallbackTopic: string,
    ): Promise<StudioProject> => {
      let socialKit: Record<string, string> | undefined;
      let composition: string | undefined;
      let captionWords: StudioProject['captionWords'];
      let srtUrl: string | undefined;
      try {
        const detail = await backendJson<Record<string, unknown>>(`/projects/${base.project_id}`);
        socialKit = (detail.social_kit as Record<string, string>) || undefined;
        composition = (detail.composition as string) || undefined;
        captionWords = (detail.caption_words as StudioProject['captionWords']) || undefined;
        srtUrl = (detail.srt_url as string) || undefined;
      } catch { /* التفاصيل اختيارية — الاستجابة الأساسية تكفي */ }
      return {
        projectId: base.project_id,
        brandId: base.brand_id || brandId,
        aspect: fallbackAspect,
        topic: fallbackTopic,
        title: base.title || fallbackTopic,
        narrationScript: base.narration_script || '',
        scenes: base.scenes || [],
        socialKit,
        composition,
        warnings: base.warnings,
        model: base.model,
        factPackAvailable: base.fact_pack_available,
        captionWords,
        srtUrl,
      };
    },
    [brandId],
  );

  const generateScript = useCallback(async (): Promise<StudioProject | null> => {
    if (!brandId) { toast.error('اختر براند أولاً'); return null; }
    if (!topic.trim()) { toast.error('اكتب موضوع المحتوى أولاً'); return null; }
    setScriptLoading(true);
    try {
      const res = await backendJson<Record<string, unknown>>('/pipeline/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_id: brandId, aspect, topic: topic.trim(), brief: brief.trim(),
          llm_mode: options.llmMode, // Wave 5 — مبدّل سرعة العقل
        }),
      });
      const proj = await composeProject(
        {
          project_id: String(res.project_id),
          brand_id: brandId,
          title: String(res.title || ''),
          narration_script: String(res.narration_script || ''),
          scenes: (res.scenes as ScriptPackage['scenes']) || [],
          warnings: res.warnings as string[] | undefined,
          model: res.model as string | undefined,
          fact_pack_available: Boolean(res.fact_pack_available),
        },
        aspect,
        topic.trim(),
      );
      setProject(proj);
      toast.success(`السكريبت جاهز: ${proj.title}`);
      refreshOutputs();
      return proj;
    } catch (e) {
      toast.error(`فشل توليد السكريبت: ${(e as Error).message}`);
      return null;
    } finally {
      setScriptLoading(false);
    }
  }, [aspect, brandId, brief, composeProject, options, refreshOutputs, topic]);

  const generateVoice = useCallback(async (text?: string): Promise<boolean> => {
    if (!project) { toast.error('ولّد السكريبت أولاً — الصوت يعمل على مشروع قائم'); return false; }
    setVoiceLoading(true);
    try {
      const res = await backendJson<{ audio_url?: string; duration_sec?: number; mastered?: boolean; srt_url?: string; captions_words?: StudioProject['captionWords']; warnings_ar?: string[] }>('/pipeline/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: project.projectId,
          text: (text || '').trim(),
          master_audio: options.mastering,
          karaoke_captions: options.karaoke,
        }),
      });
      setProject((p) => (p ? {
        ...p,
        audioUrl: res.audio_url,
        audioDurationSec: res.duration_sec,
        mastered: res.mastered,
        srtUrl: res.srt_url,
        captionWords: res.captions_words || undefined,
      } : p));
      const warn = (res.warnings_ar || []).join(' ');
      if (warn) toast.warning(`الصوت جاهز مع تنبيهات: ${warn}`);
      else toast.success(res.mastered
        ? 'الصوت المصري جاهز ومعايَر إذاعياً (EBU R128) — يمكنك الريندر الآن'
        : 'الصوت المصري جاهز — يمكنك الريندر الآن');
      refreshOutputs();
      return true;
    } catch (e) {
      toast.error(`فشل توليد الصوت: ${(e as Error).message}`);
      return false;
    } finally {
      setVoiceLoading(false);
    }
  }, [project, refreshOutputs]);

  const startRender = useCallback(async (): Promise<void> => {
    if (!project) { toast.error('ولّد السكريبت أولاً'); return; }
    try {
      const res = await backendJson<{ job_id: string }>('/pipeline/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: project.projectId,
          options: {
            karaoke_captions: options.karaoke,
            master_audio: options.mastering,
            auto_broll: options.broll,
            transition: options.transition,
            screen_studio_frame: options.screenStudio,
          },
        }),
      });
      const job = await trackJob(res.job_id, 'render', (ev) => {
        setRenderJob((j) => (j && j.id === res.job_id ? { ...j, events: [...j.events] } : j));
      });
      setRenderJob(job);
      if (job.status === 'done') {
        const mp4 = String(job.result?.mp4_url || '');
        setProject((p) => (p ? { ...p, mp4Url: mp4 || p.mp4Url } : p));
        toast.success('الفيديو النهائي جاهز — حمّله من مصنع اليوم');
      } else {
        toast.error(job.error || 'فشل الرندر — راجع السجل');
      }
      refreshOutputs();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [project, options, refreshOutputs]);

  const runAuto = useCallback(async (): Promise<void> => {
    if (!brandId) { toast.error('اختر براند أولاً'); return; }
    if (!topic.trim()) { toast.error('اكتب موضوع المحتوى أولاً'); return; }
    try {
      const res = await backendJson<{ job_id: string }>('/pipeline/auto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_id: brandId,
          aspect,
          topic: topic.trim(),
          brief: brief.trim(),
          llm_mode: options.llmMode, // Wave 5 — مبدّل سرعة العقل
          options: {
            karaoke_captions: options.karaoke,
            master_audio: options.mastering,
            auto_broll: options.broll,
            transition: options.transition,
            screen_studio_frame: options.screenStudio,
          },
        }),
      });
      const job = await trackJob(res.job_id, 'auto', (ev) => {
        if (ev.type === 'stage' || ev.type === 'log') {
          setAutoJob((j) => (j && j.id === res.job_id ? { ...j, events: [...j.events] } : j));
        }
      });
      setAutoJob(job);
      if (job.status === 'done' && job.result) {
        const r = job.result as Record<string, unknown>;
        if (r.needs_approval) {
          const proj = await composeProject(
            {
              project_id: String(r.project_id),
              brand_id: brandId,
              title: String(r.title || ''),
              narration_script: String(r.narration_script || ''),
              scenes: (r.scenes as ScriptPackage['scenes']) || [],
              warnings: r.warnings as string[] | undefined,
              model: r.model as string | undefined,
              fact_pack_available: Boolean(r.fact_pack_available),
            },
            aspect,
            topic.trim(),
          );
          setProject(proj);
          toast.info('السكريبت جاهز للمراجعة — راجعه ثم «صوت مصري» ثم «ريندر MP4»');
        } else {
          const proj = await composeProject(
            {
              project_id: String(r.project_id),
              brand_id: brandId,
              title: String(r.title || ''),
              narration_script: String(r.narration_script || ''),
              scenes: (r.scenes as ScriptPackage['scenes']) || [],
              warnings: r.warnings as string[] | undefined,
              model: r.model as string | undefined,
              fact_pack_available: Boolean(r.fact_pack_available),
            },
            aspect,
            topic.trim(),
          );
          const voice = r.voice as { audio_url?: string; duration_sec?: number } | undefined;
          const render = r.render as { mp4_url?: string } | undefined;
          setProject({
            ...proj,
            audioUrl: voice?.audio_url,
            audioDurationSec: voice?.duration_sec,
            mp4Url: render?.mp4_url,
          });
          toast.success('الإنتاج التلقائي اكتمل — الفيديو جاهز');
        }
      } else {
        toast.error(job.error || 'فشل الإنتاج التلقائي — راجع السجل');
      }
      refreshOutputs();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [aspect, brandId, brief, composeProject, options, refreshOutputs, topic]);

  /** تطبيق قالب تجاري بنقرة — يضبط المقاس + كل خيارات اللمسة دفعة واحدة. */
  const applyPreset = useCallback((p: CommercialPreset): void => {
    if (p.aspect) setAspect(p.aspect);
    setOptions((o) => ({ ...o, ...p.opts }));
    setActivePresetId(p.id);
    toast.success(`تم تطبيق قالب «${p.label_ar}» — ${p.description_ar}`);
  }, []);

  /** تعديل يدوي لأي مفتاح — يُلغي تمييز القالب المطبّق بصدق. */
  const patchOptions = useCallback((patch: Partial<StudioOptions>): void => {
    setOptions((o) => ({ ...o, ...patch }));
    setActivePresetId(null);
  }, []);

  const busy = scriptLoading || voiceLoading
    || renderJob?.status === 'running' || autoJob?.status === 'running';

  return useMemo(() => ({
    brands,
    brandId,
    setBrandId,
    aspect,
    setAspect,
    topic,
    setTopic,
    brief,
    setBrief,
    health,
    vram,
    baton,
    minFreeForTts: minFree,
    project,
    scriptLoading,
    voiceLoading,
    renderJob,
    autoJob,
    busy,
    generateScript,
    generateVoice,
    startRender,
    runAuto,
    refreshOutputs,
    outputsVersion,
    attachedAssets,
    setAttachedAssets,
    options,
    activePresetId,
    applyPreset,
    patchOptions,
  }), [
    aspect, autoJob, baton, brandId, brands, brief, busy, composeProject,
    generateScript, generateVoice, health, minFree, options, activePresetId,
    applyPreset, patchOptions, outputsVersion, project, refreshOutputs,
    renderJob, runAuto, scriptLoading, startRender, topic, vram, voiceLoading,
  ]);
}
