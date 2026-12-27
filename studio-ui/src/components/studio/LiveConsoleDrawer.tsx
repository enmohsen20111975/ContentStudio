'use client';
/**
 * LiveConsoleDrawer.tsx — الكونسول الحي القابل للطي (Wave 5 — المخرج 5.1).
 * ============================================================================
 * درج أسفل الشاشة يفتح تلقائياً مع أي مهمة إنتاج ويعرض لحظياً: بث التوكنات
 * أثناء كتابتها + سرعة tok/s + GPU%/VRAM + مرحلة عصا الـ VRAM + سجل stdout
 * (تقدم الفريمات/الصوت). زر rose بارز «إيقاف فوري وتفريغ الـ VRAM» يفرّغ
 * الكارت فعلياً عبر /api/jobs/{id}/force-stop (أو /vram/force-unload طوارئاً).
 * ألوان الهوية حصراً (emerald/teal/amber/rose) — RTL كامل.
 */
import React from 'react';
import {
  ChevronDown, ChevronUp, Copy, Cpu, Eraser, Gauge, Zap,
} from 'lucide-react';
import type { LiveConsoleController } from '@/lib/use-live-console';
import { cn } from '@/lib/utils';

const STAGE_LABEL: Record<string, string> = {
  idle: 'خامل', llm: 'العقل يكتب…', unloading: 'تفريغ VRAM…',
  tts: 'الصوت المصري…', rendering: 'الريندر…', queued: 'في الانتظار',
  cancelled: 'أُوقِف فوراً',
};

function Metric({ icon, label, value, accent }: {
  icon: React.ReactNode; label: string; value: string; accent: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400" dir="ltr">
      <span className={accent}>{icon}</span>
      {label}: <b className="text-zinc-200">{value}</b>
    </span>
  );
}

export function LiveConsoleDrawer({ c }: { c: LiveConsoleController }) {
  if (!c.open) {
    return (
      <button
        type="button"
        onClick={() => { c.setOpen(true); c.setMinimized(false); }}
        className="fixed bottom-3 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-teal-800/60 bg-zinc-900/90 px-3 py-1.5 text-[11px] font-black text-teal-300 shadow-lg hover:bg-zinc-800"
      >
        <Gauge className="h-3.5 w-3.5" /> الكونسول الحي
      </button>
    );
  }

  const stageLabel = STAGE_LABEL[c.stage] || c.stage;
  const gpuText = c.gpu ? `${c.gpu.used_mb}/${c.gpu.total_mb < 0 ? '?' : c.gpu.total_mb} MB` : '—';

  return (
    <div className="fixed bottom-0 inset-x-0 z-50 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur">
      {/* شريط الحالة المضغوط */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        <button
          type="button" aria-label={c.minimized ? 'توسيع' : 'تصغير'}
          onClick={() => c.setMinimized(!c.minimized)}
          className="rounded-md border border-zinc-800 p-1 text-zinc-400 hover:text-teal-300"
        >
          {c.minimized ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <span className={cn(
          'rounded-full border px-2 py-0.5 text-[11px] font-black',
          c.stage === 'rendering' || c.stage === 'tts' || c.stage === 'llm'
            ? 'border-teal-700/60 text-teal-300 animate-pulse'
            : 'border-zinc-700 text-zinc-400',
        )}>{stageLabel}</span>
        <Metric icon={<Zap className="h-3.5 w-3.5" />} label="tok/s"
          value={c.tokPerSec != null ? String(c.tokPerSec) : '—'} accent="text-amber-400" />
        <Metric icon={<Gauge className="h-3.5 w-3.5" />} label="VRAM" value={gpuText} accent="text-emerald-400" />
        <Metric icon={<Cpu className="h-3.5 w-3.5" />} label="GPU"
          value={c.gpu ? `${c.gpu.gpu_util_pct < 0 ? '?' : c.gpu.gpu_util_pct}%` : '—'} accent="text-teal-400" />
        <div className="ms-auto flex items-center gap-1.5">
          <button type="button" onClick={c.copyLog} aria-label="نسخ السجل"
            className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 hover:text-teal-300" title="نسخ السجل">
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={c.clear} aria-label="مسح السجل"
            className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 hover:text-amber-300" title="مسح">
            <Eraser className="h-3.5 w-3.5" />
          </button>
          {/* الزر البارز المطلوب — إيقاف فوري حقيقي يفرّغ الـ VRAM */}
          <button
            type="button"
            onClick={async () => {
              if (c.jobId) await c.forceStop(); else await c.forceUnload();
            }}
            disabled={c.stopping}
            className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-[11px] font-black text-white transition hover:bg-rose-500 disabled:opacity-50"
          >
            {c.stopping ? 'جارٍ التفريغ…' : 'إيقاف فوري وتفريغ الـ VRAM'}
          </button>
        </div>
      </div>

      {/* المحتوى الموسّع: بث التوكنات + السجل */}
      {!c.minimized && (
        <div className="max-h-[42vh] space-y-2 overflow-y-auto border-t border-zinc-800/70 px-3 py-2">
          {c.tokens && (
            <div>
              <p className="mb-1 text-[10px] font-black text-amber-300">
                بث التوكنات الحي — {c.tokCount} قطعة · {c.tokPerSec ?? '—'} tok/s
              </p>
              <pre dir="auto" className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-[12px] leading-6 text-zinc-200">
                {c.tokens}
              </pre>
            </div>
          )}
          <div>
            <p className="mb-1 text-[10px] font-black text-teal-300">سجل العمليات الحي (stdout)</p>
            <div dir="rtl" className="space-y-0.5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-2">
              {c.logs.length === 0 && (
                <p className="text-[11px] text-zinc-500">لا أحداث بعد — ابدأ أي مهمة إنتاج وستبث هنا لحظياً.</p>
              )}
              {c.logs.slice(-40).map((l, i) => (
                <p key={`${i}-${l.slice(0, 12)}`} className="break-words text-[11px] leading-5 text-zinc-400" dir="auto">{l}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
