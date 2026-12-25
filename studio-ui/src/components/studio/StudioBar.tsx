'use client';
/**
 * StudioBar.tsx — الشريط العلوي للاستوديو (CapCut-ستايل داكن RTL).
 * ============================================================================
 * مبدّل البراند (من الخلفية حصراً) + مبدّل المقاس (9:16 / 16:9 / 1:1) +
 * مؤشر VRAM حي (كل 3 ثوان — emerald/amber/rose + مرحلة عصا الـ VRAM) +
 * أزرار خط الإنتاج بالترتيب الإلزامي: سكريبت → صوت مصري → ريندر MP4 +
 * «إنتاج تلقائي كامل». كل الاستدعاءات عبر بروكسي /api/backend/*.
 */
import React from 'react';
import {
  Clapperboard, Factory, Film, Loader2, Sparkles, Volume2, Cpu, Palette,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { StudioPipeline } from '@/lib/use-studio-pipeline';
import { PresetSelectorRow } from './CommercialPresets';

const ASPECTS: { id: '9:16' | '16:9' | '1:1'; label: string }[] = [
  { id: '9:16', label: 'ريلز' },
  { id: '16:9', label: 'يوتيوب' },
  { id: '1:1', label: 'مربع' },
];

const BATON_LABELS: Record<string, string> = {
  idle: 'خامل',
  llm: 'عقل LLM',
  unloading: 'تفريغ VRAM',
  tts: 'صوت Habibi',
  rendering: 'ريندر Remotion',
};

function VramMeter({ p }: { p: StudioPipeline }) {
  const v = p.vram;
  const noGpu = !v || v.free_mb < 0;
  const free = noGpu ? -1 : v.free_mb;
  const tone = noGpu
    ? 'border-zinc-700 text-zinc-400 bg-zinc-800/40'
    : free >= p.minFreeForTts
      ? 'border-emerald-600/50 text-emerald-300 bg-emerald-500/10'
      : free >= 3000
        ? 'border-amber-600/50 text-amber-300 bg-amber-500/10'
        : 'border-rose-600/50 text-rose-300 bg-rose-500/10';
  const stage = p.baton?.stage || 'idle';
  return (
    <div className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px]', tone)}>
      <Cpu className="w-3.5 h-3.5" />
      <span dir="ltr" className="font-mono">
        {noGpu ? 'VRAM: بدون GPU' : `VRAM: ${free}MB`}
      </span>
      <Badge variant="outline" className="text-[9px] border-current/40 text-current">
        {BATON_LABELS[stage] || stage}
      </Badge>
    </div>
  );
}

export function StudioBar({ p }: { p: StudioPipeline }) {
  const busy = p.busy;
  const hasProject = Boolean(p.project);
  const autoRunning = p.autoJob?.status === 'running';

  return (
    <div className="border-b border-zinc-800 ad-studio-bg-soft" dir="rtl">
        {/* Wave 3 — صف القوالب التجارية (نسخة مضغوطة بنقرة واحدة — 0 كتابة) */}
        <div className="px-3 pt-2">
          <PresetSelectorRow
            activePresetId={p.activePresetId}
            disabled={busy}
            compact
            onApply={p.applyPreset}
          />
        </div>

        {/* الصف الأول: الهوية + البراند + المقاس + VRAM */}
        <div className="flex flex-wrap items-center gap-2.5 px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white shadow-md">
              <Film className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-extrabold text-zinc-100">ContentStudio</p>
              <p className="text-[9px] text-zinc-500">استوديو محلي متعدد البراندات — بلا تسجيل دخول</p>
            </div>
          </div>

          <span className="w-px h-6 bg-zinc-800" />

          {/* مبدّل البراند — من brand_registry عبر الخلفية */}
          <div className="flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-teal-500" />
            <Select value={p.brandId} onValueChange={p.setBrandId} disabled={busy}>
              <SelectTrigger className="h-8 w-[260px] text-xs ad-studio-surface border-zinc-800">
                <SelectValue placeholder="اختر البراند" />
              </SelectTrigger>
              <SelectContent>
                {p.brands.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name_ar || b.name_en || b.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* مبدّل المقاس */}
          <div className="flex rounded-lg border border-zinc-800 ad-studio-surface overflow-hidden">
            {ASPECTS.map((a) => (
              <button
                key={a.id}
                disabled={busy}
                onClick={() => p.setAspect(a.id)}
                className={cn(
                  'px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50',
                  p.aspect === a.id ? 'bg-teal-600/20 text-teal-300' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800',
                )}
                title={a.label}
              >
                <span dir="ltr">{a.id}</span>
              </button>
            ))}
          </div>

          <VramMeter p={p} />

          {p.health?.studio_name && (
            <span className="hidden xl:block text-[10px] text-zinc-600 truncate" dir="ltr">
              {p.health.studio_name} · :{p.health.ui_port ?? 4000}
            </span>
          )}
        </div>

        {/* الصف الثاني: الموضوع + خط الإنتاج بالترتيب */}
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
          <Input
            dir="rtl"
            placeholder="موضوع المحتوى (مثال: خمسات سريعة عن السيولة)"
            className="h-8 max-w-[320px] flex-1 text-xs ad-studio-surface border-zinc-800 text-zinc-100"
            value={p.topic}
            onChange={(e) => p.setTopic(e.target.value)}
            disabled={busy}
          />
          <Input
            dir="rtl"
            placeholder="تفاصيل إضافية (اختياري)"
            className="h-8 max-w-[240px] flex-1 text-xs ad-studio-surface border-zinc-800 text-zinc-100"
            value={p.brief}
            onChange={(e) => p.setBrief(e.target.value)}
            disabled={busy}
          />

          <span className="text-[10px] text-zinc-600">خط الإنتاج:</span>

          <Button
            size="sm"
            disabled={busy}
            onClick={() => { void p.generateScript(); }}
            className="h-8 gap-1.5 text-[11px] bg-teal-600 hover:bg-teal-700 text-white"
          >
            {p.scriptLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            1 · سكريبت
          </Button>
          <Button
            size="sm"
            disabled={busy || !hasProject}
            onClick={() => { void p.generateVoice(); }}
            className="h-8 gap-1.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
            title="تفريغ VRAM إلزامي ثم Habibi-TTS مصري"
          >
            {p.voiceLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
            2 · صوت مصري
          </Button>
          <Button
            size="sm"
            disabled={busy || !hasProject}
            onClick={() => { void p.startRender(); }}
            className="h-8 gap-1.5 text-[11px] bg-amber-600 hover:bg-amber-700 text-white"
            title="Remotion — آخر مرحلة على عصا الـ VRAM"
          >
            {p.renderJob?.status === 'running' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
            3 · ريندر MP4
          </Button>

          <span className="w-px h-6 bg-zinc-800" />

          <Button
            size="sm"
            disabled={busy}
            onClick={() => { void p.runAuto(); }}
            variant="outline"
            className="h-8 gap-1.5 border-teal-700/60 text-[11px] text-teal-300 hover:bg-teal-900/30"
          >
            {autoRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Factory className="w-3.5 h-3.5" />}
            إنتاج تلقائي كامل
          </Button>

          {p.project && (
            <span className="text-[10px] text-zinc-500 truncate max-w-[220px]">
              المشروع: {p.project.title}
            </span>
          )}
        </div>
      </div>
  );
}
