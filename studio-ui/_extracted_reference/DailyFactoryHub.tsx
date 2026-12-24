'use client';
/**
 * DailyFactoryHub — شاشة «مصنع اليوم (10 دقائق)» (Wave 4).
 * تربط Wave 1 (عقل Python + LMStudio) + Wave 2 (الويدجت) + Wave 3 (صوت Habibi)
 * في مسار واحد: 1) الفيديو والسكربت أولاً (معاينة حية + مسودة صامتة + فتح بالمحرر)
 * 2) الصوت المصري habibi-eg-* مع مزامنة المدد من scene_timings المقاسة
 * 3) تحميل MP4 + نسخ حزمة النشر. Rule 27: كل نقص يُعرض صادقاً — لا إخفاء.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import {
  Factory, Loader2, AlertCircle, Sparkles, Volume2, Download, PencilRuler,
  CheckCircle2, XCircle, RefreshCw, Clapperboard,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WidgetCard } from '@/components/shared/WidgetCard';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { AD_CANVAS, normalizeAdProjectDoc, buildGenericAdProps, type AdProjectDoc } from '@/lib/ad-project';
import { estimateCaptionsFromScenes, CTA_TEXT } from '@/lib/ad-autostoryboard';
import {
  buildRichStoryboardFromScriptPackage,
  type ScriptPackage, type RichStoryboardResult,
} from '@/lib/content-factory-storyboard';
import type { AdSocialKit } from '@/lib/ad-project';
import { GenericAdReel } from '../../../../remotion-studio/src/compositions/GenericAdReel';
import { DailyFactorySocialKitCard } from './DailyFactorySocialKitCard';

const MARKETS = [
  { code: 'EGX', label: '🇪🇬 البورصة المصرية' }, { code: 'TADAWUL', label: '🇸🇦 السعودية' },
  { code: 'KSE', label: '🇰🇼 الكويت' }, { code: 'QSE', label: '🇶🇦 قطر' },
  { code: 'US', label: '🇺🇸 أمريكا' }, { code: 'CRYPTO', label: '🪙 الكريبتو' },
];
const VOICE_MODES = [
  { id: 'solo_male', label: 'مذيع مصري (صوت واحد)' }, { id: 'solo_female', label: 'مذيعة مصرية (صوت واحد)' },
  { id: 'podcast', label: 'بودكاست حواري (مذيع + مذيعة)' },
];
/** وضع الصوت → محرك Habibi (عقد Wave 3: habibi-eg-male/female/podcast). */
const VOICE_BY_MODE: Record<string, string> = { solo_male: 'habibi-eg-male', solo_female: 'habibi-eg-female', podcast: 'habibi-eg-podcast' };
const PROGRAMS = [
  { id: 'daily_recap', label: 'نشرة البورصة اليومية' }, { id: 'radar_charts', label: 'رادار الفرص بالشارت' },
  { id: 'winning_proof', label: 'إثبات الصفقات المحققة' }, { id: 'academy_capsule', label: 'كبسولة الأكاديمية', needsLesson: true },
];

interface LessonOpt { slug: string; title: string; icon: string; level: string; }
interface FormatPack { available: boolean; scriptPackage?: ScriptPackage; socialKit?: AdSocialKit; missingReason?: string; }
interface HealthView {
  dal_ok?: boolean;
  investor_flows?: { present?: boolean; egx_data_as_of?: string | null; error?: string };
  lmstudio?: { available?: boolean; models?: string[]; base_url_configured?: boolean };
  formats?: string[];
}
interface RenderOut { downloadUrl: string; filename: string; }

/** يبني حزمة البرنامج النشط مع تعديلات السكربت السريعة (voiceover + حوار + كابشن). */
function applyQuickEdits(built: RichStoryboardResult, scripts?: string[]): RichStoryboardResult {
  if (!scripts || !scripts.length) return built;
  const narrationOf = (i: number): string =>
    i < scripts.length ? (scripts[i].trim() || '') : CTA_TEXT;
  const voiceoverText = built.doc.scenes.map((_, i) => narrationOf(i)).filter(Boolean).join('\n');
  const subtitles = estimateCaptionsFromScenes(built.doc.scenes.map((s, i) => ({
    durationInFrames: s.durationInFrames, narration: narrationOf(i),
  })));
  const dialogueScenes = built.dialogueScenes
    ? built.doc.scenes.map((_, i) => ({
        speaker: built.dialogueScenes![i]?.speaker || 'host_m', text: narrationOf(i),
      })).filter(d => d.text.trim())
    : undefined;
  return { ...built, doc: { ...built.doc, voiceoverText }, subtitles, ...(dialogueScenes ? { dialogueScenes } : {}) };
}

export function DailyFactoryHub({ onOpenInEditor }: {
  onOpenInEditor: (doc: AdProjectDoc) => void;
}) {
  const [market, setMarket] = useState('EGX');
  const [voiceMode, setVoiceMode] = useState('solo_male');
  const [useLlm, setUseLlm] = useState(true);
  const [health, setHealth] = useState<HealthView | null>(null);
  const [voiceReady, setVoiceReady] = useState<{ ready?: boolean; failed?: string[] } | null>(null);
  const [lessons, setLessons] = useState<LessonOpt[]>([]);
  const [lessonSlug, setLessonSlug] = useState('');
  const [packs, setPacks] = useState<Record<string, FormatPack>>({});
  const [activeFormat, setActiveFormat] = useState<string | null>(null);
  const [scriptEdits, setScriptEdits] = useState<Record<string, string[]>>({});
  const [generating, setGenerating] = useState<string | null>(null); // 'daily' | format id
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<RenderOut | null>(null);
  const [renderingVoice, setRenderingVoice] = useState(false);
  const [finalMp4, setFinalMp4] = useState<RenderOut | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  // الجاهزية الصادقة: مصنع Python (health) + جاهزية صوت Habibi + دروس الأكاديمية
  const fetchHealth = useCallback(() => {
    fetch('/api/admin/content-factory').then(r => r.json()).then(d => setHealth(d)).catch(() => setHealth({ dal_ok: false }));
  }, []);
  const fetchStudioOptions = useCallback(() => {
    fetch('/api/admin/remotion-studio/render?market=EGX').then(r => r.json()).then(d => {
      if (d.ok) {
        if (Array.isArray(d.lessons)) setLessons(d.lessons);
        const failed = (d.voiceReadiness?.checks || []).filter((c: { ok: boolean }) => !c.ok)
          .map((c: { name: string }) => c.name);
        setVoiceReady({ ready: d.voiceReadiness?.ready, failed });
      } else setVoiceReady({ ready: false, failed: [d.error || 'تعذر فحص الصوت'] });
    }).catch(() => setVoiceReady({ ready: false, failed: ['تعذر الاتصال بفحص الصوت'] }));
  }, []);
  useEffect(() => { fetchHealth(); fetchStudioOptions(); }, [fetchHealth, fetchStudioOptions]);

  const applyPack = (format: string, pack: FormatPack) => {
    setPacks(p => ({ ...p, [format]: pack }));
    if (!pack.available) return;
    setActiveFormat(format);
    const built = buildRichStoryboardFromScriptPackage(pack.scriptPackage!);
    setScriptEdits(e => ({ ...e, [format]: built.doc.scenes.map((_, i) => {
      const sp = pack.scriptPackage?.scenes[i];
      return sp?.spoken_text_tts || sp?.spoken_text || '';
    }) }));
    setDraft(null); setFinalMp4(null); setRenderError(null);
  };

  const generateProgram = useCallback(async (format: string) => {
    setGenerating(format);
    try {
      const res = await fetch('/api/admin/content-factory', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', format, market, voice_mode: voiceMode, use_llm: useLlm,
          lesson_slug: format === 'academy_capsule' ? (lessonSlug || undefined) : undefined }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        applyPack(format, { available: true, scriptPackage: d.script_package, socialKit: d.social_kit || undefined });
        toast.success('تم توليد السكربت والقصة — راجع الخطوة 1');
      } else {
        applyPack(format, { available: false, missingReason: d.missing_reason || d.error || `فشل (${res.status})` });
        toast.warning(d.missing_reason || d.error || 'الباقة غير متاحة الآن');
      }
    } catch (e: any) { toast.error(e?.message || 'خطأ في الاتصال'); }
    finally { setGenerating(null); }
  }, [market, voiceMode, useLlm, lessonSlug]);

  const generateDailyPack = useCallback(async () => {
    setGenerating('daily');
    try {
      const res = await fetch('/api/admin/content-factory', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'daily-pack', market, voice_mode: voiceMode, use_llm: useLlm }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) { toast.error(d.error || d.missing_reason || `فشل (${res.status})`); return; }
      const items = d.items || {};
      const next: Record<string, FormatPack> = {};
      for (const p of PROGRAMS) {
        const it = items[p.id];
        next[p.id] = it?.available
          ? { available: true, scriptPackage: it.script_package, socialKit: it.script_package?.social_kit }
          : { available: false, missingReason: it?.missing_reason || 'غير متاح' };
      }
      setPacks(prev => ({ ...prev, ...next }));
      const first = PROGRAMS.find(p => next[p.id]?.available);
      if (first) applyPack(first.id, next[first.id]); else toast.warning('لا توجد باقة متاحة الآن — راجع أسباب النقص المعروضة');
    } catch (e: any) { toast.error(e?.message || 'خطأ في الاتصال'); }
    finally { setGenerating(null); }
  }, [market, voiceMode, useLlm]);

  const activePack = activeFormat ? packs[activeFormat] : null;
  const activeResult = useMemo(() => {
    if (!activeFormat || !activePack?.available || !activePack.scriptPackage) return null;
    const built = buildRichStoryboardFromScriptPackage(activePack.scriptPackage);
    return applyQuickEdits(built, scriptEdits[activeFormat]);
  }, [activeFormat, activePack, scriptEdits]);

  const previewProps = useMemo(() => activeResult
    ? buildGenericAdProps(activeResult.doc, { subtitles: activeResult.subtitles }) : null, [activeResult]);
  const editScript = (idx: number, text: string) => {
    if (!activeFormat) return;
    setScriptEdits(e => {
      const arr = [...(e[activeFormat] || [])]; arr[idx] = text;
      return { ...e, [activeFormat]: arr };
    });
  };

  const renderVideo = async (mode: 'draft' | 'video') => {
    if (!activeResult?.doc) return;
    const isDraft = mode === 'draft';
    (isDraft ? setDrafting : setRenderingVoice)(true);
    setRenderError(null);
    try {
      const res = await fetch('/api/admin/remotion-studio/render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template: 'GenericAdReel', mode, market,
          ...(isDraft ? {} : { voice: VOICE_BY_MODE[voiceMode] || 'habibi-eg', voiceMode,
            dialogueScenes: activeResult.dialogueScenes }),
          project: activeResult.doc,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) { setRenderError(d.error || 'فشل الرندر'); toast.error(d.error || 'فشل الرندر'); return; }
      const out: RenderOut = { downloadUrl: d.downloadUrl, filename: d.filename };
      if (isDraft) { setDraft(out); toast.success('المسودة الصامتة جاهزة — راجعها قبل الصوت'); }
      else { setFinalMp4(out); toast.success('الفيديو النهائي بالصوت جاهز'); }
    } catch (e: any) { setRenderError(e?.message || 'خطأ في الاتصال'); }
    finally { isDraft ? setDrafting(false) : setRenderingVoice(false); }
  };

  const openInEditor = () => {
    if (!activeResult) return;
    onOpenInEditor(normalizeAdProjectDoc(activeResult.doc));
    toast.success('تم نقل المشروع إلى المحرر اليدوي — تحكم كامل');
  };
  const healthBadge = (ok: boolean | undefined, label: string, detail?: string) => (
    <div className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs',
      ok ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-600' : 'border-rose-500/40 bg-rose-500/5 text-rose-600')}>
      {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
      <span className="font-bold">{label}</span>
      {detail && <span className="text-muted-foreground" dir="ltr">{detail}</span>}
    </div>
  );
  return (
    <div className="space-y-4" dir="rtl">
      <WidgetCard title="مصنع اليوم — 10 دقائق" icon={Factory} className="border-teal-500/15"
        headerClassName="pb-0" contentClassName="hidden"
        badge={<Badge variant="outline" className="text-xs gap-1"><Sparkles className="w-3 h-3" /> Wave 1 + 2 + 3 مربوطة</Badge>} hideRefresh />

      {/* التحكم: السوق + وضع الصوت + LMStudio + باقة اليوم */}
      <Card><CardContent className="space-y-4 pt-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label className="text-sm">السوق</Label>
            <Select value={market} onValueChange={setMarket}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{MARKETS.map(m => <SelectItem key={m.code} value={m.code}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-sm">وضع الصوت المصري (Habibi-TTS)</Label>
            <Select value={voiceMode} onValueChange={setVoiceMode}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{VOICE_MODES.map(v => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-sm">عقل LMStudio (سكربت محلي)</Label>
            <div className="flex h-10 items-center gap-3 rounded-md border border-border px-3">
              <Switch checked={useLlm} onCheckedChange={setUseLlm} aria-label="استخدام LMStudio" />
              <span className="text-xs text-muted-foreground">{useLlm ? 'مفعّل — سكربت مولّد محلياً' : 'معطّل — قوالب جاهزة فقط'}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={generateDailyPack} disabled={generating !== null} size="lg"
            className="gap-2 bg-teal-600 hover:bg-teal-700 text-white shadow-md">
            {generating === 'daily' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Factory className="w-4 h-4" />}
            {generating === 'daily' ? 'جارٍ توليد الباقة (4 برامج)...' : `توليد باقة اليوم (${MARKETS.find(m => m.code === market)?.label || market})`}
          </Button>
          {/* الجاهزية الصادقة — لا إخفاء لأي نقص (Rule 27) */}
          {healthBadge(health?.dal_ok, 'قاعدة البيانات DAL')}
          {healthBadge(health?.investor_flows?.present, 'تدفقات المستثمرين', health?.investor_flows?.egx_data_as_of || undefined)}
          {healthBadge(health?.lmstudio?.available, 'LMStudio')}
          {healthBadge(voiceReady?.ready, 'صوت Habibi', voiceReady?.ready ? undefined : (voiceReady?.failed || []).join('، '))}
        </div>
        {!voiceReady?.ready && voiceReady?.failed?.length ? (
          <p className="text-[11px] text-rose-500" dir="rtl">صوت Habibi غير جاهز ({voiceReady.failed.join('، ')}) — رندر الصوت سيفشل بوضوح حتى إكمال التثبيت.</p>
        ) : null}
      </CardContent></Card>

      {/* البرامج الأربعة — توليد فردي + حالة كل برنامج */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {PROGRAMS.map(p => {
          const pk = packs[p.id];
          return (
            <div key={p.id} onClick={() => { if (pk?.available && activeFormat !== p.id) setActiveFormat(p.id); }}
              className={cn('rounded-xl border-2 p-3 space-y-2 cursor-pointer',
              activeFormat === p.id ? 'border-teal-500 bg-teal-500/5' : 'border-border bg-card')}>
              <p className="text-xs font-bold">{p.label}</p>
              <div className="flex items-center gap-1 flex-wrap">
                {pk ? (pk.available
                  ? <Badge className="text-[10px] bg-emerald-600 text-white">جاهز</Badge>
                  : <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40">ناقص</Badge>)
                  : <Badge variant="outline" className="text-[10px] text-muted-foreground">لم يُولّد</Badge>}
                {pk?.available && activeFormat !== p.id && <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2" onClick={() => setActiveFormat(p.id)}>عرض</Button>}
              </div>
              {p.needsLesson && (
                <div onClick={e => e.stopPropagation()}>
                  <Select value={lessonSlug} onValueChange={setLessonSlug}>
                    <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="اختر الدرس" /></SelectTrigger>
                    <SelectContent>{lessons.map(l => <SelectItem key={l.slug} value={l.slug}>{l.icon} {l.title}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              {!pk?.available && pk?.missingReason && <p className="text-[10px] text-muted-foreground leading-snug">{pk.missingReason}</p>}
              <Button variant="outline" size="sm" className="w-full h-8 text-xs gap-1"
                disabled={generating !== null || (p.needsLesson && !lessonSlug)}
                onClick={e => { e.stopPropagation(); generateProgram(p.id); }}>
                {generating === p.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} توليد
              </Button>
            </div>
          );
        })}
      </div>

      {/* الخطوة 1 — الفيديو والسكربت أولاً */}
      {activeResult && previewProps && (
        <Card className="border-teal-500/30"><CardContent className="space-y-4 pt-4">
          <p className="text-sm font-bold">الخطوة 1 — {activeResult.doc.name} ({activeResult.doc.scenes.length} مشاهد · {Math.round(activeResult.doc.scenes.reduce((a, s) => a + s.durationInFrames, 0) / AD_CANVAS.fps)} ث)</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
              {activeResult.doc.scenes.map((s, i) => (
                <div key={s.id} className="rounded-lg border border-border p-2 space-y-1.5">
                  <p className="text-[11px] font-bold text-teal-600">مشهد {i + 1} · {Math.round(s.durationInFrames / AD_CANVAS.fps * 10) / 10} ث · {s.elements.length} عنصر</p>
                  <textarea rows={2} dir="rtl" value={scriptEdits[activeFormat!]?.[i] ?? ''}
                    onChange={e => editScript(i, e.target.value)} placeholder="سكربت المشهد (المنطوق المصري)"
                    className="w-full text-xs bg-background rounded p-2 resize-none border border-border" />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="rounded-xl overflow-hidden bg-black max-w-[240px] mx-auto">
                <Player component={GenericAdReel} inputProps={previewProps}
                  durationInFrames={previewProps.durationInFrames}
                  compositionWidth={AD_CANVAS.width} compositionHeight={AD_CANVAS.height}
                  fps={AD_CANVAS.fps} style={{ width: '100%' }} controls acknowledgeRemotionLicense />
              </div>
              <div className="flex flex-wrap items-center gap-2 justify-center">
                <Button variant="outline" size="sm" className="gap-1.5 h-8" disabled={drafting} onClick={() => renderVideo('draft')}>
                  {drafting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Clapperboard className="w-3 h-3" />} مسودة MP4 صامتة
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={openInEditor}>
                  <PencilRuler className="w-3 h-3" /> فتح في المحرر اليدوي
                </Button>
              </div>
            </div>
          </div>
          {draft && (
            <div className="rounded-xl overflow-hidden bg-black/60 max-w-xs mx-auto">
              <video controls className="w-full max-h-[420px]" src={draft.downloadUrl} />
            </div>
          )}
        </CardContent></Card>
      )}

      {/* الخطوة 2 — الصوت المصري النهائي */}
      {activeResult && (
        <Card><CardContent className="space-y-3 pt-4">
          <p className="text-sm font-bold">الخطوة 2 — توليد الصوت المصري ورندر MP4 النهائي (مدد المشاهد تتزامن مع scene_timings المقاسة)</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="lg" disabled={renderingVoice || !voiceReady?.ready}
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md" onClick={() => renderVideo('video')}>
              {renderingVoice ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
              {renderingVoice ? 'جارٍ توليد الصوت المصري ثم الرندر (دقائق)...'
                : `رندر الفيديو النهائي بالصوت (${VOICE_BY_MODE[voiceMode]})`}
            </Button>
          </div>
          {renderError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/5 p-2.5">
              <AlertCircle className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />
              <p className="text-xs text-rose-600" dir="rtl">{renderError}</p>
            </div>
          )}
        </CardContent></Card>
      )}

      {/* الخطوة 3 — تحميل MP4 + حزمة النشر */}
      <DailyFactorySocialKitCard kit={activeResult?.socialKit || null} mp4={finalMp4} />
      {activeResult && !activeResult.socialKit && (
        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
          <Download className="w-3 h-3" /> حزمة النشر غير متاحة لهذا البرنامج (لم يرسلها عقل Python) — عدّل سكربت المشاهد من الخطوة 1 أو راجع عقل Python.
        </p>
      )}

      {!activeResult && (
        <Card className="border-dashed"><CardContent className="py-6 flex flex-col items-center text-center gap-2">
          <Sparkles className="w-7 h-7 text-teal-500" />
          <p className="text-sm text-muted-foreground">اضغط «توليد باقة اليوم» أو ولّد برنامجاً واحداً لبدء مسار الـ 10 دقائق — السكربت والفيديو أولاً، الصوت أخيراً.</p>
        </CardContent></Card>
      )}
    </div>
  );
}

export default DailyFactoryHub;