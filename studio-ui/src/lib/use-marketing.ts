'use client';
/**
 * use-marketing.ts — غراء تبويب «مدير التسويق» (Wave 4).
 * ============================================================================
 * كل الندقات عبر بروكسي الواجهة /api/backend/* حصراً (لا منافذ مكشوفة) —
 * العقود مطابقة حرفياً لـ backend/routers/marketing.py. الحالة الصادقة:
 * ما يعرضه المالك هو ما أعادته الخلفية بمراجعها الحقيقية (Rule 27).
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { trackJob, type JobEvent, type JobState } from '@/lib/use-studio-pipeline';
import type { LiveConsoleController } from '@/lib/use-live-console';

const BACKEND = '/api/backend';

// ── الأنواع (عقود الخلفية) ─────────────────────────────────────────────────

export interface LibraryItem {
  name: string; folder: string; size_bytes: number; url: string;
  mtime?: string; style_dna?: string | null;
}
export type MediaFolder = 'style-reference' | 'voices' | 'music' | 'raw-video' | 'export';

export interface Overview {
  m2y_education: {
    available: boolean; workspace: string; certifications_available: number;
    certifications_total: number; school_lessons: number; simulators: number;
    free_tools: number; missing_reason: string;
  };
  glm_investment: {
    available: boolean; workspace: string; market_pulse_live: boolean;
    milestones: number; canonical_cta: string; missing_reason: string;
  };
  library: { style_reference: number; voices: number; music: number; raw_video: number; export: number };
  campaigns: number;
}

export interface CampaignItem {
  id: string; brand: 'm2y' | 'glm'; column: string; column_ar: string;
  title_ar: string; aspect: string; status: 'draft' | 'ready' | 'published';
  source_ref?: string; params?: Record<string, unknown>;
  honesty_ok?: boolean; honesty_violations?: string[];
  project?: { project_id: string; rel_dir: string; mp4_url: string; thumbnail_url: string; srt_url?: string; engine: string };
}

export interface Campaign {
  id: string; created_at: string; mode: string;
  facts_summary: Record<string, number | boolean>;
  items: CampaignItem[];
}

export interface StyleDna {
  duration_sec: number; aspect: string; avg_cut_sec: number;
  pacing: string; palette: string; motion_style: string; caption_zone: string; source?: string;
}

async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BACKEND}${url}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((body as { detail?: string }).detail || `HTTP ${res.status}`));
  return body as T;
}

export type VisualStyleId = 'auto' | 'viral_photo_clean' | 'editorial_infographic' | 'browser_spotlight' | 'agency_kinetic';

export interface MarketingOptions {
  render_engine: 'remotion' | 'hyperframes';
  voice_engine: 'habibi_clone' | 'edge_tts';
  style_ref: string;
  voice_file: string;
  music_file: string;
  llm_mode: 'fast' | 'quality' | 'deterministic'; // Wave 5 — مبدّل سرعة العقل
  visual_style: VisualStyleId; // Wave 7.5 — الستايل البصري (تدوير بلا تكرار أو ستايل محدد)
}

export function useMarketing() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [library, setLibrary] = useState<Record<MediaFolder, LibraryItem[]> | null>(null);
  const [campaigns, setCampaigns] = useState<Array<{ id: string; created_at: string; items_count: number; ready: number; published: number }>>([]);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [runningJob, setRunningJob] = useState<JobState | null>(null);
  const [busy, setBusy] = useState<string>('');
  const [styleDna, setStyleDna] = useState<StyleDna | null>(null);
  const [options, setOptions] = useState<MarketingOptions>({
    render_engine: 'remotion', voice_engine: 'habibi_clone',
    style_ref: '', voice_file: 'default_egy.mp3', music_file: '',
    llm_mode: 'fast', visual_style: 'auto',
  });

  const refreshOverview = useCallback(async () => {
    try {
      setOverview(await jfetch<Overview>('/marketing/overview'));
    } catch (e) { toast.error(`تعذر جلب الجرد: ${(e as Error).message}`); }
  }, []);

  const refreshLibrary = useCallback(async () => {
    try {
      const data = await jfetch<Record<MediaFolder, LibraryItem[]>>('/marketing/library');
      setLibrary(data);
    } catch (e) { toast.error(`تعذر جلب المكتبة: ${(e as Error).message}`); }
  }, []);

  const refreshCampaigns = useCallback(async () => {
    try {
      const data = await jfetch<{ campaigns: typeof campaigns }>('/marketing/campaigns');
      setCampaigns(data.campaigns);
    } catch (e) { toast.error(`تعذر جلب الحملات: ${(e as Error).message}`); }
  }, []);

  const loadCampaign = useCallback(async (id: string) => {
    try {
      const c = await jfetch<Campaign>(`/marketing/campaigns/${id}`);
      setCampaign(c);
      setSelected(new Set(c.items.filter((i) => i.status === 'draft').map((i) => i.id)));
    } catch (e) { toast.error((e as Error).message); }
  }, []);

  useEffect(() => {
    refreshOverview(); refreshLibrary(); refreshCampaigns();
  }, [refreshOverview, refreshLibrary, refreshCampaigns]);

  const upload = useCallback(async (folder: MediaFolder, file: File) => {
    setBusy(`upload:${folder}`);
    try {
      const form = new FormData();
      form.append('file', file);
      await jfetch<{ ok: boolean; name: string }>(`/marketing/library/upload?folder=${folder}`, {
        method: 'POST', body: form,
      });
      toast.success(`تم الرفع إلى ${folder} — جاهز للاستخدام`);
      await refreshLibrary(); await refreshOverview();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }, [refreshLibrary, refreshOverview]);

  const analyzeStyle = useCallback(async (name: string) => {
    setBusy('analyze');
    try {
      const res = await jfetch<{ ok: boolean; style_dna: StyleDna }>('/marketing/library/analyze-style', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      setStyleDna(res.style_dna);
      toast.success(`تحليل الإستايل جاهز: إيقاع ${res.style_dna.pacing} · قطع ${res.style_dna.avg_cut_sec}s`);
      await refreshLibrary();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }, [refreshLibrary]);

  const generateCampaign = useCallback(async (targetItems: number) => {
    setBusy('generate');
    try {
      const res = await jfetch<{ ok: boolean; campaign: Campaign }>('/marketing/campaigns/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_items: targetItems }),
      });
      setCampaign(res.campaign);
      setSelected(new Set(res.campaign.items.map((i) => i.id)));
      toast.success(`خطة أسبوعية جاهزة: ${res.campaign.items.length} عنصر متوازن`);
      await refreshCampaigns(); await refreshOverview();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }, [refreshCampaigns, refreshOverview]);

  const deleteCampaign = useCallback(async (id: string) => {
    try {
      await jfetch(`/marketing/campaigns/${id}`, { method: 'DELETE' });
      if (campaign?.id === id) { setCampaign(null); setSelected(new Set()); }
      toast.success('حُذفت الحملة');
      await refreshCampaigns();
    } catch (e) { toast.error((e as Error).message); }
  }, [campaign, refreshCampaigns]);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const setOption = useCallback(<K extends keyof MarketingOptions>(key: K, value: MarketingOptions[K]) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  }, []);

  /** Wave 5 — التشغيل مع تغذية الكونسول الحي: attach + تمرير كل أحداث SSE. */
  const runSelected = useCallback(async (consoleCtl?: LiveConsoleController) => {
    if (!campaign || selected.size === 0) {
      toast.error('اختر عنصراً واحداً على الأقل من لوحة الحملة');
      return;
    }
    try {
      const start = await jfetch<{ job_id: string; events_url: string }>(`/marketing/campaigns/${campaign.id}/run`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_ids: [...selected], ...options }),
      });
      consoleCtl?.attach(start.job_id);
      toast.info(`بدأ الطابور التسلسلي (${options.llm_mode}) — عنصر واحد في كل لحظة (عصا VRAM آمنة)`);
      await trackJob(start.job_id, 'marketing-batch', (ev: JobEvent) => {
        consoleCtl?.onEvent(ev);
        if (ev.message_ar) setRunningJob((prev) => prev ?? { id: start.job_id, kind: 'marketing-batch', status: 'running', events: [ev] });
        setRunningJob((prev) => prev ? { ...prev, events: [...prev.events, ev] } : prev);
      }).then(async (job: JobState) => {
        setRunningJob(job);
        const res = (job.result || {}) as { ok?: number; failed?: number };
        if (job.status === 'done') {
          toast.success(`اكتمل الطابور: ${res.ok ?? 0} جاهز · ${res.failed ?? 0} فاشل (سجل صادق)`);
        } else {
          toast.error(job.error || 'فشل الطابور');
        }
        await loadCampaign(campaign.id); await refreshOverview();
      });
    } catch (e) { toast.error((e as Error).message); }
  }, [campaign, options, refreshOverview, loadCampaign, selected]);

  const cancelRun = useCallback(async () => {
    if (!campaign) return;
    try {
      await jfetch(`/marketing/campaigns/${campaign.id}/cancel`, { method: 'POST' });
      toast.info('إيقاف آمن: يكتمل العنصر الجاري ولا يبدأ ما بعده');
    } catch (e) { toast.error((e as Error).message); }
  }, [campaign]);

  const patchItem = useCallback(async (itemId: string, patch: { status?: string; aspect?: string }) => {
    if (!campaign) return;
    try {
      await jfetch(`/marketing/campaigns/${campaign.id}/items/${itemId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      await loadCampaign(campaign.id);
    } catch (e) { toast.error((e as Error).message); }
  }, [campaign, loadCampaign]);

  const sendTelegram = useCallback(async (itemId: string, message?: string) => {
    if (!campaign) return;
    try {
      const res = await jfetch<{ ok: boolean; sent: boolean; message_ar: string }>(
        `/marketing/campaigns/${campaign.id}/items/${itemId}/publish-telegram`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message || '' }),
      });
      if (res.sent) { toast.success('أُرسل إلى تليجرام فعلياً'); await patchItem(itemId, { status: 'published' }); }
      else toast.warning(res.message_ar || 'لم يُرسل شيء فعلاً');
    } catch (e) { toast.error((e as Error).message); }
  }, [campaign, patchItem]);

  return {
    overview, library, campaigns, campaign, selected, runningJob, busy, styleDna, options,
    setSelected, toggleSelect, setOption, setStyleDna,
    refreshOverview, refreshLibrary, refreshCampaigns, loadCampaign,
    upload, analyzeStyle, generateCampaign, deleteCampaign, runSelected, cancelRun,
    patchItem, sendTelegram,
  };
}

export type MarketingController = ReturnType<typeof useMarketing>;
