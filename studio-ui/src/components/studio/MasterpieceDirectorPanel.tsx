'use client';
/**
 * MasterpieceDirectorPanel.tsx — غرفة «الفيديو المتقن» (Wave 6 — المخرج 6.4).
 * ============================================================================
 * بطاقة الوكالة المصرية أعلى تبويب «مدير التسويق» — 100% بالماوس:
 *  1) براند + توجل «أوتوماتيك كامل ⇄ وقفة مراجعة بعد السكريبت» + وضع العقل.
 *  2) زر «🏆 اصنع فيديو متقن» يبث المحطات الأربع حياً في الكونسول.
 *  3) بطاقة المراجعة: درجة الناقد + الهوكات الـ 5 كأزرار + تحرير نص المشاهد
 *     + «موافق — كمّل صوت وريندر».
 *  4) بطاقة النتيجة: معاينة الفيديو + توصية التوقيت المصري + تبويبات المنصات
 *     بما فيها «أول كومنت لفيسبوك» للنسخ بنقرة.
 *  5) لوحة Persona ↔ Voice لربط الأصوات + «جرّب نطق جملة» فوراً.
 * ألوان الهوية حصراً: emerald / teal / amber / rose على داكن RTL.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, CheckCheck, Mic, Pause, Play, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { trackJob, type JobEvent } from '@/lib/use-studio-pipeline';
import type { LiveConsoleController } from '@/lib/use-live-console';
import type { MarketingController, VisualStyleId } from '@/lib/use-marketing';
import { buildEditorDocFromDirectorPack, type DirectorSceneLite } from '@/lib/content-factory-storyboard';
import { cn } from '@/lib/utils';
import { VisualStyleSwitcher, styleLabelAr } from './CampaignStyleBar';

const BACKEND = '/api/backend';

interface DirectorScene { beat?: string; visual_type?: string; tts_text?: string; screen_text?: string; subtext_ar?: string; }
interface DirectorPackage {
  run_id: string; status: string; brand: string; column: string;
  persona_label_ar?: string; brief?: string; hooks_5?: string[]; winning_hook?: string;
  scenes?: DirectorScene[]; critic_score?: { score?: number | null; passed?: boolean | null; note_ar?: string };
  egypt_slot?: { label_ar?: string; platforms?: string[]; day_ar?: string };
  visual_style?: string; visual_style_label_ar?: string;
  result?: { mp4_url?: string; total_duration_sec?: number; captions_words?: number;
             srt_url?: string; mastering_mode?: string; render?: { engine?: string };
             visual_style?: string; visual_style_label_ar?: string };
  warnings?: string[];
}

interface PersonaVoice { id: string; label_ar: string; columns: string[]; }

const PLATFORM_TABS = [
  { id: 'facebook', label_ar: 'فيسبوك + أول كومنت' },
  { id: 'tiktok_reels', label_ar: 'تيك توك / ريلز' },
  { id: 'youtube', label_ar: 'يوتيوب' },
  { id: 'linkedin', label_ar: 'لينكدإن' },
  { id: 'telegram', label_ar: 'تليجرام' },
] as const;
type PlatformId = typeof PLATFORM_TABS[number]['id'];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BACKEND}${url}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((body as { detail?: string }).detail || `HTTP ${res.status}`));
  return body as T;
}

export function MasterpieceDirectorPanel({ c, consoleCtl, onOpenInEditor }: {
  c: MarketingController;
  consoleCtl?: LiveConsoleController;
  /** Wave 8 — زر الجسر: فتح الفكرة في المحرر اليدوي بكل مشاهدتها ونصوصها */
  onOpenInEditor?: (doc: import('@/lib/ad-project').AdProjectDoc) => void;
}) {
  const [brand, setBrand] = useState<'glm' | 'm2y'>('glm');
  const [llmMode, setLlmMode] = useState<'quality' | 'fast' | 'deterministic'>('quality');
  const [pauseAfterScript, setPauseAfterScript] = useState(false);
  const [voiceEngine, setVoiceEngine] = useState<'habibi_clone' | 'edge_tts'>('habibi_clone');
  const [visualStyle, setVisualStyle] = useState<VisualStyleId>('auto');
  const [busy, setBusy] = useState(false);
  const [awaiting, setAwaiting] = useState<DirectorPackage | null>(null);
  const [selectedHook, setSelectedHook] = useState<number>(0);
  const [sceneEdits, setSceneEdits] = useState<Record<number, string>>({});
  const [result, setResult] = useState<DirectorPackage | null>(null);
  const [platformTab, setPlatformTab] = useState<PlatformId>('facebook');
  const [kit, setKit] = useState<Record<string, Record<string, unknown>>>({});
  const [personas, setPersonas] = useState<PersonaVoice[]>([]);
  const [voiceMap, setVoiceMap] = useState<Record<string, string>>({});
  const [voiceOptions, setVoiceOptions] = useState<string[]>([]);
  const [voiceTranscripts, setVoiceTranscripts] = useState<Record<string, string>>({});
  const [trPersona, setTrPersona] = useState('');
  const [trDraft, setTrDraft] = useState('');
  const [savingTr, setSavingTr] = useState(false);
  const [auditioning, setAuditioning] = useState<string>('');
  const lastEventRef = useRef(0);
  const doneRef = useRef(false);
  const libraryVoices = (c.library?.voices || []).map((v) => v.name);

  useEffect(() => {
    api<{ personas: PersonaVoice[]; mapping: Record<string, string>; voices_available: string[];
          voices?: Array<{ name: string; transcript_ar: string }> }>('/marketing/personas/voices')
      .then((b) => {
        setPersonas(b.personas); setVoiceMap(b.mapping || {});
        setVoiceOptions(b.voices_available?.length ? b.voices_available
          : (c.library?.voices || []).map((v) => v.name));
        setVoiceTranscripts(Object.fromEntries((b.voices || []).map((v) => [v.name, v.transcript_ar || ''])));
      })
      .catch(() => setVoiceOptions(libraryVoices));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onJobEvent = useCallback((ev: JobEvent) => {
    consoleCtl?.onEvent(ev);
    const idx = lastEventRef.current++;
    void idx;
    if (ev.type === 'awaiting_approval' && ev.data?.run_id) {
      setAwaiting({ ...(ev.data as unknown as DirectorPackage) });
      setSelectedHook(0);
    }
  }, [consoleCtl]);

  const finishJob = useCallback((jobId: string) => {
    trackJob(jobId, 'director', onJobEvent).then(async (job) => {
      setBusy(false);
      if (job.status !== 'done') {
        toast.error(job.error || 'فشلت المهمة فعلياً — راجع الكونسول الحي');
        return;
      }
      const res = (job.result || {}) as { run_id?: string };
      if (res.run_id) {
        const run = await api<DirectorPackage>(`/marketing/director/${res.run_id}`);
        if (run.status === 'awaiting_approval') setAwaiting(run);
        else if (run.status === 'completed') {
          setResult(run); setAwaiting(null);
          try { setKit((await api<{ platforms: Record<string, Record<string, unknown>> }>(`/marketing/director/${res.run_id}`)).platforms); } catch { /* تقرير لاحق */ }
        }
      }
    }).catch((e: Error) => { setBusy(false); toast.error(e.message); });
  }, [onJobEvent]);

  const start = useCallback(async () => {
    setBusy(true); setAwaiting(null); setResult(null); setKit({});
    lastEventRef.current = 0; doneRef.current = false;
    try {
      const startRes = await api<{ job_id: string }>('/marketing/director/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand, llm_mode: llmMode, pause_after_script: pauseAfterScript,
          render_engine: 'hyperframes', voice_engine: voiceEngine,
          visual_style: visualStyle,
          voice_file: voiceMap[brand === 'glm' ? 'ibn_el_balad' : 'ostaz_shater'] || '',
        }),
      });
      consoleCtl?.attach(startRes.job_id);
      toast.info(pauseAfterScript
        ? 'وضع الوكالة بدأ — سيتوقف للمراجعة بعد السكريبت (الـ VRAM تُفرَّغ)'
        : 'وضع الوكالة بدأ — فيديو متقن واحد بجودة كاملة، تابعه حياً في الكونسول');
      finishJob(startRes.job_id);
    } catch (e) { setBusy(false); toast.error((e as Error).message); }
  }, [brand, llmMode, pauseAfterScript, voiceEngine, visualStyle, voiceMap, consoleCtl, finishJob]);

  const approve = useCallback(async () => {
    if (!awaiting?.run_id) return;
    setBusy(true);
    try {
      const scenes = (awaiting.scenes || []).map((sc, i) => ({
        beat: sc.beat, tts_text: sceneEdits[i] ?? sc.tts_text,
        screen_text: sc.screen_text, subtext_ar: sc.subtext_ar,
      }));
      const ap = await api<{ job_id: string }>(`/marketing/director/${awaiting.run_id}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selected_hook_index: selectedHook > 0 ? selectedHook : undefined,
          scenes: Object.keys(sceneEdits).length ? scenes : undefined,
        }),
      });
      consoleCtl?.attach(ap.job_id);
      toast.info('اعتمدت — الصوت المتزامن والريندر بدآ فعلاً');
      finishJob(ap.job_id);
    } catch (e) { setBusy(false); toast.error((e as Error).message); }
  }, [awaiting, selectedHook, sceneEdits, consoleCtl, finishJob]);

  const saveVoice = useCallback(async (persona: string, voiceFile: string) => {
    try {
      const b = await api<{ mapping: Record<string, string> }>('/marketing/personas/voices', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona, voice_file: voiceFile }),
      });
      setVoiceMap(b.mapping); toast.success('ربط الصوت محفوظ فعلاً');
    } catch (e) { toast.error((e as Error).message); }
  }, []);

  const audition = useCallback(async (persona: string) => {
    const vf = voiceMap[persona];
    if (!vf) { toast.error('اختر ملف صوت لهذه الشخصية أولاً'); return; }
    setAuditioning(persona);
    try {
      const b = await api<{ audio_url: string }>('/marketing/voices/audition', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona, voice_file: vf }),
      });
      const audioSrc = b.audio_url.startsWith('/api/')
        ? `${BACKEND}${b.audio_url.slice(4)}`
        : `${BACKEND}${b.audio_url}`;
      new Audio(audioSrc).play()
        .catch(() => toast.error('تعذر تشغيل العينة الصوتية'));
    } catch (e) { toast.error((e as Error).message); }
    finally { setAuditioning(''); }
  }, [voiceMap]);

  const openTranscript = useCallback((persona: string) => {
    const vf = voiceMap[persona] || '';
    setTrPersona((cur) => (cur === persona ? '' : persona));
    setTrDraft(vf ? (voiceTranscripts[vf] ?? '') : '');
  }, [voiceMap, voiceTranscripts]);

  const saveTranscript = useCallback(async (persona: string) => {
    const vf = voiceMap[persona];
    if (!vf) { toast.error('اختر ملف صوت للشخصية أولاً ثم اكتب نص عينته'); return; }
    if (!trDraft.trim()) { toast.error('النص فارغ — اكتب الجملة المنطوقة فعلاً في العينة'); return; }
    setSavingTr(true);
    try {
      await api<{ chars: number }>(`/marketing/voices/${encodeURIComponent(vf)}/transcript`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript_ar: trDraft }),
      });
      setVoiceTranscripts((p) => ({ ...p, [vf]: trDraft }));
      toast.success('نص العينة محفوظ فعلاً — الاستنساخ سيكون أسرع وأدق بلا Whisper');
    } catch (e) { toast.error((e as Error).message); }
    finally { setSavingTr(false); }
  }, [voiceMap, trDraft]);

  const copyText = useCallback((t: string) => {
    navigator.clipboard.writeText(t).then(() => toast.success('نُسخ للحافظة'))
      .catch(() => toast.error('المتصفح منع النسخ'));
  }, []);

  // ── Wave 8 — زر الجسر الذهبي إلى المحرر اليدوي ──
  const openInEditorFrom = useCallback((scenes: DirectorSceneLite[] | undefined, title: string) => {
    if (!scenes || !scenes.length) { toast.error('لا مشاهد لفتحها في المحرر بعد'); return; }
    const doc = buildEditorDocFromDirectorPack({ title, scenes });
    onOpenInEditor?.(doc);
    toast.success(`فُتحت الفكرة في المحرر اليدوي — ${scenes.length} مشهد جاهز للتحرير`);
  }, [onOpenInEditor]);

  const score = awaiting?.critic_score?.score ?? result?.critic_score?.score;
  const activeKit = kit[platformTab] || {};
  const chosenStyleLabel = result?.visual_style_label_ar
    || (result?.visual_style ? styleLabelAr(result.visual_style) : '');

  return (
    <div className="space-y-3" dir="rtl">
      {/* بطاقة التحكم الرئيسية */}
      <section className="rounded-xl border border-amber-700/50 bg-gradient-to-b from-amber-950/25 to-zinc-900/60 p-4">
        <header className="mb-3 flex flex-wrap items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h2 className="text-sm font-black text-amber-200">غرفة الفيديو المتقن — وضع الوكالة المصرية</h2>
          <span className="rounded-full border border-teal-700/60 px-2 py-0.5 text-[10px] font-bold text-teal-300">
            فيديو واحد متقن أفضل من 100 سطحي
          </span>
        </header>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex gap-1.5">
              {(['glm', 'm2y'] as const).map((b) => (
                <button key={b} type="button" onClick={() => setBrand(b)}
                  className={cn('rounded-lg border px-3 py-1.5 text-xs font-black transition',
                    brand === b ? 'border-emerald-600/70 bg-emerald-600/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60')}>
                  {b === 'glm' ? 'دليل الاستثمار' : 'M2Y Education'}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {(['quality', 'fast', 'deterministic'] as const).map((m) => (
                <button key={m} type="button" onClick={() => setLlmMode(m)}
                  className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                    llmMode === m ? 'border-amber-600/70 bg-amber-600/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60')}>
                  {m === 'quality' ? '🧠 جودة عالية' : m === 'fast' ? '⚡ سريع' : '⚙️ حتمي فوري'}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {(['habibi_clone', 'edge_tts'] as const).map((v) => (
                <button key={v} type="button" onClick={() => setVoiceEngine(v)}
                  className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                    voiceEngine === v ? 'border-teal-600/70 bg-teal-600/15 text-teal-200'
                      : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60')}>
                  {v === 'habibi_clone' ? '🎙️ Habibi استنساخ' : '⚡ Edge سريع'}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <VisualStyleSwitcher value={visualStyle} onChange={setVisualStyle} disabled={busy} />
            {/* التوجل الصغير — وقفة المراجعة */}
            <button type="button" onClick={() => setPauseAfterScript(!pauseAfterScript)}
              className={cn('flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-black transition',
                pauseAfterScript ? 'border-amber-600/70 bg-amber-600/15 text-amber-200'
                  : 'border-teal-700/60 bg-teal-600/10 text-teal-200')}>
              <span className="flex items-center gap-1.5">
                {pauseAfterScript ? <><Pause className="h-4 w-4" /> وقفة مراجعة بعد السكريبت</>
                  : <><Play className="h-4 w-4" /> أوتوماتيك كامل</>}
              </span>
              <span className={cn('h-4 w-8 rounded-full transition', pauseAfterScript ? 'bg-amber-500/70' : 'bg-teal-600/60')}>
                <span className={cn('block h-4 w-4 rounded-full bg-white transition-transform', pauseAfterScript ? 'translate-x-4' : '')} />
              </span>
            </button>
            <button type="button" disabled={busy} onClick={start}
              className="w-full rounded-lg bg-amber-600/90 px-4 py-2.5 text-sm font-black text-white transition hover:bg-amber-500 disabled:opacity-50">
              {busy ? 'الوكالة تعمل — تابع الكونسول الحي…' : '🏆 اصنع فيديو متقن (وضع الوكالة المصرية)'}
            </button>
          </div>
        </div>
      </section>

      {/* بطاقة المراجعة السريعة */}
      {awaiting && (
        <section className="rounded-xl border border-teal-700/60 bg-zinc-900/60 p-4 space-y-3">
          <header className="flex flex-wrap items-center gap-2">
            <Award className="h-5 w-5 text-teal-300" />
            <h3 className="text-sm font-black text-teal-200">مراجعة سريعة قبل الصوت والريندر</h3>
            <span className="rounded-full bg-amber-600/20 px-2.5 py-0.5 text-xs font-black text-amber-300">
              الناقد: {score ?? '—'}/100
            </span>
            {awaiting.egypt_slot?.label_ar && (
              <span className="text-[11px] text-zinc-400">توقيت النشر: {awaiting.egypt_slot.label_ar}</span>
            )}
          </header>
          <p className="text-xs leading-6 text-zinc-300">{awaiting.brief}</p>
          <div className="space-y-1.5">
            <p className="text-[11px] font-black text-zinc-400">الهوكات الـ 5 — اختر الفائز بنقرة:</p>
            {(awaiting.hooks_5 || []).map((h, i) => (
              <button key={i} type="button" onClick={() => setSelectedHook(i + 1)}
                className={cn('flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-start text-xs transition',
                  selectedHook === i + 1 || (!selectedHook && h === awaiting.winning_hook)
                    ? 'border-emerald-600/70 bg-emerald-600/15 text-emerald-100'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800/60')}>
                <span className="font-black text-amber-300">{i + 1}</span> {h}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] font-black text-zinc-400">تحرير سريع لنص أي مشهد (الطبقة المنطوقة):</p>
            {(awaiting.scenes || []).map((sc, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-20 shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-center text-[10px] font-bold text-teal-300">
                  {sc.beat || sc.visual_type}
                </span>
                <input value={sceneEdits[i] ?? sc.tts_text ?? ''}
                  onChange={(e) => setSceneEdits((p) => ({ ...p, [i]: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-1.5 text-xs text-zinc-200 focus:border-teal-700 focus:outline-none" />
              </div>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={approve}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600/90 px-4 py-2.5 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50">
            <CheckCheck className="h-4 w-4" /> {busy ? 'الصوت والريندر جاريان…' : 'موافق — كمّل صوت وريندر'}
          </button>
          {/* Wave 8 — زر الجسر الذهبي: افتح الفكرة في المحرر اليدوي */}
          <button type="button" onClick={() => openInEditorFrom(awaiting.scenes, awaiting.brief || 'فكرة من مدير التسويق')}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-700/70 bg-teal-600/10 px-4 py-2 text-xs font-black text-teal-200 hover:bg-teal-600/20">
            ✏️ افتح الفكرة في المحرر اليدوي — عدّل الكلام والصور والأماكن بنفسك
          </button>
        </section>
      )}

      {/* بطاقة النتيجة الجاهزة */}
      {result?.status === 'completed' && result.result?.mp4_url && (
        <section className="rounded-xl border border-emerald-700/60 bg-zinc-900/60 p-4 space-y-3">
          <h3 className="text-sm font-black text-emerald-200">الفيديو المتقن جاهز فعلياً 🏆</h3>
          <video src={`${BACKEND}${result.result.mp4_url}`} controls className="w-full max-w-sm rounded-xl border border-zinc-800" />
          <p className="text-xs text-zinc-300">
            ⏱️ {result.result.total_duration_sec?.toFixed(1)} ثانية · كلمات الترجمة: {result.result.captions_words} ·
            المعايرة: {result.result.mastering_mode} · المحرك: {result.result.render?.engine}
          </p>
          {chosenStyleLabel && (
            <p className="rounded-lg border border-teal-700/60 bg-teal-600/10 px-3 py-2 text-xs font-black text-teal-200">
              🎨 الستايل الذي اختاره المخرج: {chosenStyleLabel}
            </p>
          )}
          {result.egypt_slot?.label_ar && (
            <p className="rounded-lg border border-amber-700/50 bg-amber-600/10 px-3 py-2 text-xs font-black text-amber-200">
              🕐 {result.egypt_slot.label_ar} — المنصات: {(result.egypt_slot.platforms || []).join(' · ')}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {PLATFORM_TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => setPlatformTab(t.id)}
                className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                  platformTab === t.id ? 'border-teal-600/70 bg-teal-600/15 text-teal-200'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60')}>
                {t.label_ar}
              </button>
            ))}
          </div>
          <pre dir="auto" className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-[11px] leading-6 text-zinc-200">
            {String(activeKit.first_comment_ar ?? activeKit.caption ?? activeKit.post ?? activeKit.description ?? activeKit.title ?? '')}
          </pre>
          <button type="button" onClick={() => copyText(String(activeKit.first_comment_ar ?? activeKit.caption ?? activeKit.post ?? ''))}
            className="rounded-lg border border-teal-700/60 px-3 py-1.5 text-[11px] font-black text-teal-300 hover:bg-teal-900/30">
            📋 نسخ نص {platformTab === 'facebook' ? 'أول كومنت فيسبوك' : PLATFORM_TABS.find((t) => t.id === platformTab)?.label_ar}
          </button>
          <a href={`${BACKEND}/marketing/director/${result.run_id}/export-zip`} download
            className="rounded-lg bg-amber-600/90 px-3 py-1.5 text-[11px] font-black text-white hover:bg-amber-500">
            📦 تحميل باقة النشر (ZIP للموبايل)
          </a>
          {/* Wave 8 — زر الجسر الذهبي على بطاقة النتيجة الجاهزة */}
          <button type="button" onClick={() => openInEditorFrom(result.scenes, result.brief || 'الفيديو المتقن')}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-700/70 bg-teal-600/10 px-4 py-2 text-xs font-black text-teal-200 hover:bg-teal-600/20">
            ✏️ افتح الفكرة في المحرر اليدوي — عدّل المشاهد والانتقالات ثم صدّر
          </button>
        </section>
      )}

      {/* لوحة Persona ↔ Voice */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
        <h3 className="flex items-center gap-1.5 text-xs font-black text-teal-300">
          <Mic className="h-4 w-4" /> ربط الشخصيات بالأصوات + تجربة النطق
        </h3>
        {personas.map((p) => (
          <React.Fragment key={p.id}>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 px-2.5 py-2">
              <span className="w-44 shrink-0 text-[11px] font-black text-zinc-200">{p.label_ar}</span>
              <select value={voiceMap[p.id] || ''}
                onChange={(e) => saveVoice(p.id, e.target.value)}
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2 py-1 text-[11px] text-zinc-200 focus:border-teal-700 focus:outline-none">
                <option value="">— بلا ربط (الصوت الافتراضي) —</option>
                {(voiceOptions.length ? voiceOptions : libraryVoices).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <button type="button" onClick={() => openTranscript(p.id)}
                className={cn('rounded-lg border px-2.5 py-1 text-[11px] font-black transition',
                  trPersona === p.id ? 'border-teal-600/70 bg-teal-600/15 text-teal-200'
                    : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                📝 نص العينة {voiceMap[p.id] && voiceTranscripts[voiceMap[p.id]] ? '✓' : ''}
              </button>
              <button type="button" disabled={auditioning === p.id || !voiceMap[p.id]} onClick={() => audition(p.id)}
                className="rounded-lg border border-amber-700/60 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-900/25 disabled:opacity-40">
                {auditioning === p.id ? 'جارٍ التوليد…' : 'جرّب نطق جملة'}
              </button>
            </div>
            {trPersona === p.id && (
              <div className="space-y-1.5 rounded-lg border border-teal-800/50 bg-teal-950/20 px-3 py-2.5">
                <label className="text-[11px] font-black text-teal-200">
                  نص عينة الصوت (اختياري — لتسريع ودقة الاستنساخ){voiceMap[p.id] ? ` — ${voiceMap[p.id]}` : ''}
                </label>
                <textarea value={trDraft} onChange={(e) => setTrDraft(e.target.value)}
                  rows={2} maxLength={400} placeholder="اكتب الجملة المنطوقة فعلاً في العينة الصوتية كما نُطقت حرفياً"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950/70 px-2 py-1.5 text-[11px] leading-6 text-zinc-200 focus:border-teal-700 focus:outline-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-zinc-500">
                    يُحفظ بجانب العينة media/voices/&lt;اسم&gt;.txt — يوفّر استدعاء Whisper.
                  </span>
                  <button type="button" disabled={savingTr || !voiceMap[p.id]} onClick={() => saveTranscript(p.id)}
                    className="rounded-lg bg-teal-600/85 px-3 py-1 text-[11px] font-black text-white hover:bg-teal-500 disabled:opacity-40">
                    {savingTr ? 'جارٍ الحفظ…' : 'حفظ النص'}
                  </button>
                </div>
              </div>
            )}
          </React.Fragment>
        ))}
        <p className="text-[10px] leading-5 text-zinc-500">
          الربط يُحفظ فعلياً في config/voice_personas.local.json (مستبعد من Git — لا أسرار في المستودع).
        </p>
      </section>
    </div>
  );
}
