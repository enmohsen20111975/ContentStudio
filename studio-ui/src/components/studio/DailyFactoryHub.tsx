'use client';
/**
 * DailyFactoryHub — «مصنع اليوم» مُكيَّف مع خط إنتاج ContentStudio المحلي.
 * ============================================================================
 * الجاهزية الصادقة (Rule 27): الخلفية / GPU / LMStudio / محرك الصوت — كل نقص
 * يُعرض كما هو ولا يُخفى. المسار الثلاثي الالتزام بعصا الـ VRAM:
 * 1) معاينة SceneReel حية + تعديل السكربت المنطوق → 2) صوت مصري (تفريغ إلزامي)
 * → 3) ريندر MP4 مع سجل حي (SSE) + حزمة النشر + فتح في المحرر اليدوي.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import {
  Factory, Loader2, CheckCircle2, XCircle, Volume2, Clapperboard, PencilRuler,
  Download, FolderOpen, TerminalSquare, FileText, Sparkles, Images, X,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { AD_CANVAS, type AdProjectDoc } from '@/lib/ad-project';
import type { StudioPipeline, JobState } from '@/lib/use-studio-pipeline';
import { buildRichStoryboardFromScriptPackage } from '@/lib/content-factory-storyboard';
import { SceneReel, type SceneReelProps } from '../../../../remotion-engine/src/compositions/SceneReel';
import type { UnifiedScene as EngineScene, SceneType as EngineSceneType } from '../../../../remotion-engine/src/schemas/scene.schema';
import { DailyFactorySocialKitCard } from './DailyFactorySocialKitCard';
import { PolishTogglePills, PresetSelectorRow, SrtDownloadButton, LlmModeSwitcher } from './CommercialPresets';

const ASPECT_DIMS: Record<string, { w: number; h: number }> = {
  '9:16': { w: 1080, h: 1920 },
  '16:9': { w: 1920, h: 1080 },
  '1:1': { w: 1080, h: 1080 },
};

const ENGINE_TYPES = new Set<string>([
  'hook', 'chart', 'proof', 'text', 'image', 'screenshot', 'list', 'comparison', 'quote', 'cta',
]);

const ENGINE_EFFECTS = new Set<string>([
  'line-chart', 'area-chart', 'donut-chart', 'stat-counter', 'comparison-chart',
  'progress-bars', 'ken-burns', 'parallax-pan', 'zoom-pulse',
  'typewriter-subtitle', 'text-highlight', 'animated-list', 'glitch-text',
  'camera-shake', 'cross-dissolve', 'clock-wipe', 'slide-wipe',
  'lower-third', 'end-card', 'subscribe-reminder', 'quote-card',
  'whiteboard-reveal', 'screenshot-frame', 'screen-studio',
]);

/** يحوّل مشاهد خط الإنتاج إلى مشاهد المحرك بأمان — القيم كما وردت (لا اختلاق). */
function toEngineScenes(
  scenes: NonNullable<StudioPipeline['project']>['scenes'],
): SceneReelProps['scenes'] {
  return scenes.map((s, i) => {
    const type: EngineSceneType = ENGINE_TYPES.has(s.type) ? (s.type as EngineSceneType) : 'text';
    const data = (s.data || [])
      .map((d) => ({ label: String(d?.label ?? '').slice(0, 40), value: Number(d?.value) }))
      .filter((d) => d.label && Number.isFinite(d.value))
      .slice(0, 20);
    return {
      id: s.id && s.id.trim() ? s.id.slice(0, 60) : `sc${i + 1}`,
      type,
      effect: ENGINE_EFFECTS.has(String(s.effect || '')) ? (s.effect as EngineScene['effect']) : undefined,
      text: String(s.text || '').slice(0, 300) || undefined,
      subtext: s.subtext ? String(s.subtext).slice(0, 500) : undefined,
      data: data.length ? data : undefined,
      durationSec: Math.max(0.5, Math.min(60, Number(s.durationSec) || 3)),
      image: s.image ? String(s.image).slice(0, 500) : undefined,
      focus: (s.focus && typeof s.focus === 'object' ? s.focus : undefined) as never,
    };
  });
}

interface OutputProject {
  project_id: string;
  brand_id?: string;
  aspect?: string;
  title?: string;
  created_at?: string;
  rel_dir: string;
  has_video: boolean;
  has_audio: boolean;
  has_mastered?: boolean;
  has_srt?: boolean;
  srt_url?: string | null;
  files: { name: string; size_bytes: number; url: string }[];
}

function ReadinessBadge({ ok, label, detail }: { ok: boolean | undefined; label: string; detail?: string }) {
  return (
    <div className={cn(
      'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs',
      ok ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-300' : 'border-rose-500/40 bg-rose-500/5 text-rose-300',
    )}>
      {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
      <span className="font-bold">{label}</span>
      {detail && <span className="text-zinc-500" dir="ltr">{detail}</span>}
    </div>
  );
}

function JobLog({ job, title }: { job: JobState | null; title: string }) {
  const logRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(
    () => (job?.events || []).filter((e) => e.type === 'stage' || e.type === 'log'),
    [job],
  );
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [lines.length]);
  if (!job) return null;
  return (
    <Card className="border-zinc-800 ad-studio-surface-40">
      <CardContent className="pt-4 space-y-2">
        <Label className="text-xs flex items-center gap-1.5 text-zinc-300">
          <TerminalSquare className="w-4 h-4 text-teal-500" /> سجل حي — {title}
          <Badge variant="outline" className="text-[9px] ms-1 border-zinc-700 text-zinc-400">
            {job.status === 'running' ? 'يعمل…' : job.status === 'done' ? 'اكتمل' : 'فشل'}
          </Badge>
        </Label>
        <div ref={logRef} className="rounded-lg border border-zinc-800 bg-black/60 p-2 max-h-48 overflow-y-auto" dir="ltr">
          {lines.slice(-60).map((ev, i) => (
            <p key={i} className="text-[10px] font-mono text-zinc-400 leading-relaxed break-all">
              <span className="text-teal-600">{String(ev.pct ?? '')}{ev.pct != null ? '%' : ''} </span>
              {ev.message_ar}
            </p>
          ))}
          {lines.length === 0 && <p className="text-[10px] text-zinc-600">في انتظار الأحداث…</p>}
        </div>
        {job.error && <p className="text-xs text-rose-400">{job.error}</p>}
      </CardContent>
    </Card>
  );
}

export function DailyFactoryHub({ pipeline, onOpenInEditor }: {
  pipeline: StudioPipeline;
  onOpenInEditor: (doc: AdProjectDoc) => void;
}) {
  const project = pipeline.project;
  const brand = pipeline.brands.find((b) => b.id === pipeline.brandId);
  const [narrationDraft, setNarrationDraft] = useState('');
  const [outputs, setOutputs] = useState<OutputProject[]>([]);
  const [outputsLoading, setOutputsLoading] = useState(false);

  // مزامنة مسودة السكربت مع المشروع النشط (لا تلوث مشروع آخر)
  useEffect(() => { setNarrationDraft(project?.narrationScript || ''); }, [project?.projectId, project?.narrationScript]);

  // سجل المخرجات — يُحدَّث مع كل عملية خط إنتاج
  useEffect(() => {
    setOutputsLoading(true);
    fetch('/api/backend/outputs')
      .then((r) => r.json())
      .then((d) => setOutputs(d?.projects || []))
      .catch(() => setOutputs([]))
      .finally(() => setOutputsLoading(false));
  }, [pipeline.outputsVersion]);

  const dims = ASPECT_DIMS[pipeline.aspect] || ASPECT_DIMS['9:16'];

  const previewProps: SceneReelProps | null = useMemo(() => {
    if (!project || !project.scenes.length) return null;
    return {
      scenes: toEngineScenes(project.scenes),
      settings: {
        brandName: brand?.name_en || brand?.name_ar || project.brandId,
        palette: 'dark',
        disclaimer: brand?.disclaimer_ar,
        transition: pipeline.options.transition,
      },
      subtitles: [],
      captionWords: pipeline.options.karaoke ? project.captionWords : undefined,
    };
  }, [project, brand, pipeline.options.transition, pipeline.options.karaoke]);

  const openInEditor = () => {
    if (!project) return;
    const built = buildRichStoryboardFromScriptPackage({
      title: project.title,
      narration_script: narrationDraft,
      scenes: project.scenes,
      social_kit: project.socialKit as never,
      project_id: project.projectId,
      aspect: project.aspect,
    });
    onOpenInEditor(built.doc);
    toast.success('تم نقل المشروع إلى المحرر اليدوي — تحكم كامل');
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Wave 3 — القوالب التجارية بنقرة واحدة (0 كتابة) */}
      <Card className="border-amber-800/40">
        <CardContent className="pt-4 space-y-3">
          <PresetSelectorRow
            activePresetId={pipeline.activePresetId}
            disabled={pipeline.busy}
            onApply={pipeline.applyPreset}
          />
          <div className="border-t border-zinc-800/70 pt-3">
            <PolishTogglePills
              opts={pipeline.options}
              disabled={pipeline.busy}
              onPatch={pipeline.patchOptions}
            />
          </div>
          {/* Wave 5 — مبدّل سرعة العقل (100% رسومي) */}
          <div className="border-t border-zinc-800/70 pt-3">
            <p className="mb-1.5 text-[11px] font-black text-amber-300">سرعة العقل (مبدّل Wave 5)</p>
            <LlmModeSwitcher
              value={pipeline.options.llmMode}
              disabled={pipeline.busy}
              onChange={(m) => pipeline.patchOptions({ llmMode: m })}
            />
          </div>
          <p className="text-[10px] text-zinc-500 leading-relaxed">
            كل الخيارات رسومية بالكامل — تُطبّق تلقائياً على الصوت والريندر القادمين
            (كاريوكي من ملف الترجمة الحقيقي، والصوت الإذاعي EBU R128 بـ FFmpeg صفر VRAM).
          </p>
        </CardContent>
      </Card>

      {/* الجاهزية الصادقة — لا إخفاء لأي نقص (Rule 27) */}
      <Card className="border-teal-800/40">
        <CardContent className="pt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
              <Factory className="w-4 h-4 text-teal-500" /> الجاهزية الصادقة للجهاز
            </Label>
            <ReadinessBadge ok={Boolean(pipeline.health?.ok)} label="الخلفية :4001" />
            <ReadinessBadge
              ok={Boolean(pipeline.vram && pipeline.vram.free_mb >= 0)}
              label="كارت الرسوم"
              detail={pipeline.vram && pipeline.vram.free_mb >= 0 ? `${pipeline.vram.free_mb}MB فاضي` : 'بدون GPU — الرندر يعمل على المعالج'}
            />
            <ReadinessBadge ok={Boolean(pipeline.health?.lmstudio_base_url)} label="LMStudio" detail={pipeline.health?.lmstudio_base_url} />
            <ReadinessBadge ok={Boolean(pipeline.health?.tts_engine)} label="محرك الصوت" detail={pipeline.health?.tts_engine} />
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            توليد السكريبت/الصوت/الرندر الفعلي يعمل على لابتوب المالك (LMStudio + .venv-gpu + remotion-engine).
            أي نقص يظهر هنا بوضوح — لا فشل صامت.
          </p>
        </CardContent>
      </Card>

      {/* الأصول المرفقة من «مشاريعي والمصادر» — مصادر حقيقية مستوردة (Rule 27) */}
      {pipeline.attachedAssets.length > 0 && (
        <Card className="border-amber-700/40">
          <CardContent className="pt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs flex items-center gap-1.5 text-amber-300">
                <Images className="w-4 h-4 text-amber-500" />
                أصول مرفقة من «مشاريعي والمصادر» ({pipeline.attachedAssets.length})
              </Label>
              <Button
                variant="ghost" size="sm"
                className="h-7 gap-1 text-[10px] text-zinc-400 hover:text-rose-300"
                onClick={() => pipeline.setAttachedAssets([])}
              >
                <X className="w-3 h-3" /> إزالة الكل
              </Button>
            </div>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
              {pipeline.attachedAssets.map((a) => (
                <div key={a.src} className="rounded-lg border border-zinc-800 bg-black/40 overflow-hidden w-28">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.src} alt={a.name} className="h-16 w-full object-cover" loading="lazy" />
                  <p className="text-[9px] text-zinc-500 px-1.5 py-1 truncate" dir="ltr" title={a.name}>{a.name}</p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-zinc-500">
              هذه الصور في مكتبة الأصول أيضاً — اسحبها داخل مشاهد «المحرر اليدوي» أو استخدمها في مشاهد screenshot.
            </p>
          </CardContent>
        </Card>
      )}

      {/* الخطوة 1 — المعاينة الحية + السكربت */}
      {project && previewProps && (
        <Card className="border-teal-600/30">
          <CardContent className="pt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
                <Sparkles className="w-4 h-4 text-teal-500" />
                الخطوة 1 — {project.title} ({project.scenes.length} مشاهد · {pipeline.aspect})
              </Label>
              {project.model && (
                <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400" dir="ltr">
                  {project.model}
                </Badge>
              )}
            </div>
            {project.factPackAvailable === false && (
              <p className="text-[11px] text-amber-400">
                Fact Pack غير متاح — السكريبت بدون أي أرقام (قاعدة Zero Fake Data مطبقة).
              </p>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className={cn(
                  'rounded-xl overflow-hidden bg-black mx-auto border border-zinc-800',
                  pipeline.aspect === '9:16' ? 'max-w-[240px]' : pipeline.aspect === '1:1' ? 'max-w-[340px]' : 'max-w-full',
                )}>
                  <Player
                    component={SceneReel}
                    inputProps={previewProps}
                    durationInFrames={Math.max(30, project.scenes.reduce((a, s) => a + Math.round((s.durationSec || 3) * 30), 0))}
                    compositionWidth={dims.w}
                    compositionHeight={dims.h}
                    fps={AD_CANVAS.fps}
                    style={{ width: '100%' }}
                    controls
                    acknowledgeRemotionLicense
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 justify-center">
                  <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={openInEditor}>
                    <PencilRuler className="w-3 h-3" /> فتح في المحرر اليدوي
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">السكربت المنطوق (مصدر الصوت في الخطوة 2 — عدّله بحرية)</Label>
                <Textarea
                  dir="rtl"
                  rows={10}
                  className="text-xs ad-studio-surface border-zinc-800 text-zinc-100"
                  placeholder="السكربت المنطوق بالعامية المصرية…"
                  value={narrationDraft}
                  onChange={(e) => setNarrationDraft(e.target.value)}
                />
                <p className="text-[10px] text-zinc-500">
                  الصوت يعمل على نص هذا المربع — إن تركته كما هو سيُستخدم نص المشروع المعتمد.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* الخطوات 2 و 3 — الصوت ثم الريندر */}
      {project && (
        <Card className="border-emerald-800/40">
          <CardContent className="pt-4 space-y-3">
            <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
              <Volume2 className="w-4 h-4 text-emerald-500" /> الخطوة 2 — صوت مصري (Habibi-TTS بعد تفريغ VRAM إلزامياً)
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="lg"
                disabled={pipeline.busy}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md"
                onClick={() => { void pipeline.generateVoice(narrationDraft.trim()); }}
              >
                {pipeline.voiceLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                {pipeline.voiceLoading ? 'جارٍ توليد الصوت المصري (~20 ثانية بعد التفريغ)…' : 'توليد الصوت المصري'}
              </Button>
              {project.audioUrl && (
                <audio controls src={project.audioUrl} className="h-10" />
              )}
            </div>

            <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
              <Clapperboard className="w-4 h-4 text-amber-500" /> الخطوة 3 — ريندر MP4 (Remotion — آخر مرحلة على العصا)
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="lg"
                disabled={pipeline.busy}
                className="gap-2 bg-amber-600 hover:bg-amber-700 text-white shadow-md"
                onClick={() => { void pipeline.startRender(); }}
              >
                {pipeline.renderJob?.status === 'running' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
                {pipeline.renderJob?.status === 'running' ? 'جارٍ الرندر (راجع السجل الحي)…' : 'ريندر MP4 نهائي'}
              </Button>
              {project.mp4Url && (
                <a href={project.mp4Url} download={`${project.projectId}.mp4`}>
                  <Button variant="outline" size="sm" className="gap-1.5 h-8 border-zinc-800 text-zinc-300">
                    <Download className="w-3.5 h-3.5" /> تحميل آخر MP4
                  </Button>
                </a>
              )}
              {project.mp4Url && (
                <SrtDownloadButton srtUrl={project.srtUrl} filename={`${project.projectId}.srt`} />
              )}
            </div>
            {project.mp4Url && (
              <div className="rounded-xl overflow-hidden bg-black/60 max-w-md mx-auto border border-zinc-800">
                <video controls className="w-full max-h-[420px]" src={project.mp4Url} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* السجلات الحية */}
      <JobLog job={pipeline.autoJob} title="الإنتاج التلقائي الكامل" />
      <JobLog job={pipeline.renderJob} title="ريندر MP4" />

      {/* حزمة النشر */}
      <DailyFactorySocialKitCard
        kit={project?.socialKit ? {
          title: String(project.socialKit.title || ''),
          caption: String(project.socialKit.caption || ''),
          hashtags: String(project.socialKit.hashtags || ''),
          pinned_comment: String(project.socialKit.pinned_comment || ''),
          format: project.socialKit.format,
          market: project.socialKit.market,
        } : null}
        mp4={project?.mp4Url ? { downloadUrl: project.mp4Url, filename: `${project.projectId}.mp4` } : null}
      />

      {/* سجل المخرجات */}
      <Card>
        <CardContent className="pt-4 space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
              <FolderOpen className="w-4 h-4 text-teal-500" /> سجل المخرجات (outputs/)
            </Label>
            {outputsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-500" />}
          </div>
          {outputs.length === 0 && !outputsLoading && (
            <p className="text-xs text-zinc-500 py-3 text-center">لا مخرجات بعد — ولّد أول مشروع من الشريط العلوي.</p>
          )}
          <div className="space-y-1.5 max-h-96 overflow-y-auto pe-1">
            {outputs.map((o) => (
              <div key={o.rel_dir} className="rounded-lg border border-zinc-800 ad-studio-surface-60 p-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                  <span className="text-xs font-bold text-zinc-200 truncate">{o.title || o.project_id}</span>
                  {o.brand_id && <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400">{o.brand_id}</Badge>}
                  {o.aspect && <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400" dir="ltr">{o.aspect}</Badge>}
                  {o.has_video && <Badge className="text-[9px] bg-emerald-600/90 text-white">MP4</Badge>}
                  {o.has_mastered && <Badge className="text-[9px] bg-teal-600/90 text-white">صوت إذاعي</Badge>}
                  {o.has_audio && !o.has_mastered && <Badge className="text-[9px] bg-teal-600/90 text-white">صوت</Badge>}
                  {o.has_srt && <Badge variant="outline" className="text-[9px] border-teal-700 text-teal-400">SRT</Badge>}
                  {o.has_srt && (
                    <SrtDownloadButton
                      srtUrl={o.srt_url}
                      filename={`${o.project_id}.srt`}
                      size="xs"
                    />
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {o.files.map((f) => (
                    <a key={f.name} href={f.url} download={f.name}
                      className="text-[10px] text-teal-400 hover:text-teal-300 underline underline-offset-2" dir="ltr">
                      {f.name} ({Math.round(f.size_bytes / 1024)}KB)
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* الحالة الفارغة */}
      {!project && (
        <Card className="border-dashed border-zinc-800">
          <CardContent className="py-8 flex flex-col items-center text-center gap-2">
            <Sparkles className="w-7 h-7 text-teal-500" />
            <p className="text-sm text-zinc-400 max-w-md">
              اكتب موضوعاً في الشريط العلوي واضغط «سكريبت» — أو أطلق «إنتاج تلقائي كامل».
              المسار يلتزم عصا الـ VRAM: سكريبت → صوت مصري → ريندر MP4.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
