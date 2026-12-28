'use client';
/**
 * CampaignStyleBar.tsx — شريط الإستايل والصوت والمحرك (Wave 4) + مبدّل الستايلات
 * البصرية الأربعة الرسمية (Wave 7.5).
 * ============================================================================
 * اختيار 100% رسومي: فيديو مرجعي + تحليل إستايل + صوت مذيع (معاينة صوتية)
 * + موسيقى + محرك ريندر — صفر كتابة يدوية، ألوان هوية الاستوديو حصراً.
 * Wave 7.5: صف «الستايل البصري» — 🎲 تلقائي (بدون تكرار) يفوّض محرك التدوير
 * الذكي (pick_next_visual_style: لا يتكرر نفس الستايل مرتين متتاليتين لنفس
 * البراند) أو أحد الستايلات الأربعة حصراً (emerald/teal/amber/rose — بلا
 * indigo/blue/violet/purple) + VisualStyleSwitcher لغرفة الفيديو المتقن.
 */
import React, { useRef, useState } from 'react';
import { AudioLines, Film, Image as ImageIcon, Music4, Play, Sparkles, Upload, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import type { LibraryItem, MarketingController, MediaFolder, VisualStyleId } from '@/lib/use-marketing';
import { LlmModeSwitcher } from '@/components/studio/CommercialPresets';
import { cn } from '@/lib/utils';

// ── Wave 7.5 — السجل الرسمي للستايلات البصرية (نفس ترتيب backend) ──────────
export interface VisualStyleOption {
  id: VisualStyleId;
  label_ar: string;
  hint_ar: string;
}

export const VISUAL_STYLE_OPTIONS: VisualStyleOption[] = [
  { id: 'auto', label_ar: '🎲 تلقائي (بدون تكرار)', hint_ar: 'المخرج يبدّل الستايل بذكاء — لا تكرار مرتين متتاليتين لنفس البراند' },
  { id: 'viral_photo_clean', label_ar: '🖼️ ريل بصري نظيف', hint_ar: 'الصورة ملء الشاشة بلا علب + عنوان أبيض ضخم بحدود سوداء + زوم سينمائي' },
  { id: 'editorial_infographic', label_ar: '📊 إنفوجرافيك تحليلي', hint_ar: 'خطوط قطرية فخمة + أيقونات كهرمانية + بطاقات مقارنة + سطر مصدر صادق' },
  { id: 'browser_spotlight', label_ar: '🌐 متصفح شرح تفاعلي', hint_ar: 'موك-أب متصفح بعنوان حقيقي + خلفيات متناوبة + كاريوكي Pill سطر واحد' },
  { id: 'agency_kinetic', label_ar: '⚡ وكالة حركي', hint_ar: 'القالب الوكيل الأصلي: تايبوغرافي حركي + إطار Screen-Studio + كاريوكي هرموزي' },
];

export function styleLabelAr(id: string): string {
  return VISUAL_STYLE_OPTIONS.find((o) => o.id === id)?.label_ar || String(id);
}

/** مبدّل الستايل البصري المُتحكَّم به — تستهلكه غرفة الفيديو المتقن (المخرج). */
export function VisualStyleSwitcher({ value, onChange, disabled }: {
  value: VisualStyleId;
  onChange: (id: VisualStyleId) => void;
  disabled?: boolean;
}) {
  const active = VISUAL_STYLE_OPTIONS.find((o) => o.id === value) || VISUAL_STYLE_OPTIONS[0];
  return (
    <div className="space-y-1.5" dir="rtl">
      <p className="text-[11px] font-black text-teal-300">الستايل البصري — اختر بنقرة أو اترك المخرج يبدّل بلا تكرار:</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="اختيار الستايل البصري">
        {VISUAL_STYLE_OPTIONS.map((o) => (
          <button key={o.id} type="button" disabled={disabled} onClick={() => onChange(o.id)}
            title={o.hint_ar}
            className={cn('rounded-lg border px-2.5 py-1.5 text-[11px] font-black transition disabled:opacity-50',
              value === o.id
                ? 'border-amber-600/70 bg-amber-600/15 text-amber-200 shadow-[0_0_18px_rgba(245,158,11,.18)]'
                : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200')}>
            {o.label_ar}
          </button>
        ))}
      </div>
      <p className="text-[10px] leading-5 text-zinc-500">{active.hint_ar}</p>
    </div>
  );
}

function FolderUploadButton({ folder, onUpload, busy }: {
  folder: MediaFolder; onUpload: (folder: MediaFolder, file: File) => Promise<void>; busy: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-1 rounded-lg border border-teal-800/60 bg-teal-600/10 px-2 py-1 text-[11px] font-bold text-teal-300 transition hover:bg-teal-600/20 disabled:opacity-50"
      >
        <Upload className="h-3.5 w-3.5" /> رفع
      </button>
      <input
        ref={inputRef} type="file" hidden accept={
          folder === 'style-reference' || folder === 'raw-video'
            ? 'video/mp4,video/webm,video/quicktime' : 'audio/mpeg,audio/wav,audio/x-m4a,audio/ogg'}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(folder, f);
          e.target.value = '';
        }}
      />
    </>
  );
}

const ACCENT_SELECTED: Record<string, string> = {
  emerald: 'border-emerald-600/70 bg-emerald-600/15 text-emerald-300',
  teal: 'border-teal-600/70 bg-teal-600/15 text-teal-300',
  rose: 'border-rose-600/70 bg-rose-600/15 text-rose-300',
};

function ItemGrid({ items, selectedName, onSelect, accent }: {
  items: LibraryItem[]; selectedName: string; onSelect: (name: string) => void; accent: string;
}) {
  if (!items.length) {
    return <p className="col-span-full text-[11px] text-zinc-500">لا عناصر بعد — استخدم زر «رفع» لإضافة أول عنصر.</p>;
  }
  return (
    <>
      {items.map((it) => (
        <button
          key={it.name} type="button" onClick={() => onSelect(it.name)}
          className={cn(
            'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-start text-xs font-bold transition',
            selectedName === it.name
              ? ACCENT_SELECTED[accent] || ACCENT_SELECTED.emerald
              : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/60',
          )}
          title={`${it.name} (${Math.round(it.size_bytes / 1024)} KB)`}
        >
          <span className="truncate max-w-[190px]" dir="auto">{it.name}</span>
        </button>
      ))}
    </>
  );
}

export function CampaignStyleBar({ c }: { c: MarketingController }) {
  const [previewing, setPreviewing] = useState<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const voices = c.library?.voices || [];
  const styleRefs = c.library?.['style-reference'] || [];
  const music = c.library?.music || [];

  const previewVoice = (item: LibraryItem) => {
    if (previewing === item.name) {
      audioRef.current?.pause();
      setPreviewing('');
      return;
    }
    const src = item.url.startsWith('/api/') ? `/api/backend${item.url.slice(4)}` : `/api/backend${item.url}`;
    audioRef.current = new Audio(src);
    audioRef.current.play().then(() => setPreviewing(item.name)).catch(() => toast.error('تعذر تشغيل المعاينة الصوتية'));
    audioRef.current.onended = () => setPreviewing('');
  };

  return (
    <div className="grid gap-3 lg:grid-cols-4">
      {/* Wave 7.5 — الستايل البصري الأربعة + التدوير الذكي بلا تكرار */}
      <section className="rounded-xl border border-amber-800/50 bg-gradient-to-b from-amber-950/20 to-zinc-900/60 p-3 lg:col-span-4">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-amber-300">
          <Sparkles className="h-4 w-4" /> الستايل البصري (Wave 7.5) — أربعة ستايلات مصرية + تدوير بلا تكرار
        </h3>
        <VisualStyleSwitcher value={c.options.visual_style}
          onChange={(id) => c.setOption('visual_style', id)}
          disabled={c.busy === 'run'} />
        <p className="mt-1.5 text-[10px] leading-5 text-zinc-500">
          «تلقائي» يختار من ترتيب مناسب لعمود المحتوى ويستبعد ستايل آخر فيديو لنفس البراند من الذاكرة التسويقية —
          والستايل الذي اختاره المخرج يظهر في تقرير النتيجة.
        </p>
      </section>

      {/* مبدّل سرعة العقل (Wave 5) — 100% رسومي */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-amber-300">
          <Sparkles className="h-4 w-4" /> سرعة العقل
        </h3>
        <LlmModeSwitcher value={c.options.llm_mode} onChange={(m) => c.setOption('llm_mode', m)} />
        <p className="mt-1.5 text-[10px] leading-5 text-zinc-500">
          يُستخدم في سكريبتات الطابور التسلسلي — التوكنات تُبث لحظياً في الكونسول الحي.
        </p>
      </section>

      {/* الإستايل المرجعي */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <header className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
            <Film className="h-4 w-4" /> الإستايل المرجعي
          </h3>
          <FolderUploadButton folder="style-reference" onUpload={c.upload} busy={c.busy === 'upload:style-reference'} />
        </header>
        <div className="grid grid-cols-1 gap-1.5">
          <ItemGrid items={styleRefs} selectedName={c.options.style_ref} accent="emerald"
            onSelect={(name) => { c.setOption('style_ref', name); c.setStyleDna(null); }} />
        </div>
        <button
          type="button" disabled={!c.options.style_ref || c.busy === 'analyze'}
          onClick={() => c.analyzeStyle(c.options.style_ref)}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600/80 px-3 py-1.5 text-xs font-black text-white transition hover:bg-emerald-500 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {c.busy === 'analyze' ? 'جارٍ القياس الفعلي…' : 'تحليل الإستايل'}
        </button>
        {c.styleDna && (
          <div className="mt-2 rounded-lg border border-emerald-800/50 bg-emerald-600/10 p-2 text-[11px] leading-5 text-emerald-200">
            <p>إيقاع: <b>{c.styleDna.pacing}</b> · متوسط القطع: <b dir="ltr">{c.styleDna.avg_cut_sec}s</b> · النسبة: <b dir="ltr">{c.styleDna.aspect}</b></p>
            <p className="text-emerald-300/80">المصدر: {c.styleDna.source || 'قياس فعلي'} — Style DNA محفوظ لإعادة الاستخدام</p>
          </div>
        )}
      </section>

      {/* صوت المذيع + المحرك */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <header className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-black text-amber-300">
            <Volume2 className="h-4 w-4" /> صوت المذيع
          </h3>
          <FolderUploadButton folder="voices" onUpload={c.upload} busy={c.busy === 'upload:voices'} />
        </header>
        <div className="grid gap-1.5">
          {voices.length === 0 && <p className="text-[11px] text-zinc-500">لا كليبات — ارفع مقطعاً صافياً 8–15 ثانية.</p>}
          {voices.map((it) => (
            <div key={it.name} className={cn(
              'flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-bold transition',
              c.options.voice_file === it.name ? 'border-amber-600/70 bg-amber-600/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800/60',
            )}>
              <button type="button" onClick={() => { c.setOption('voice_file', it.name); }} className="flex-1 truncate text-start" dir="auto">
                {it.name}{it.name === 'default_egy.mp3' ? ' (الافتراضي)' : ''}
              </button>
              <button type="button" aria-label="معاينة" onClick={() => previewVoice(it)}
                className="rounded-md border border-zinc-700 p-1 text-zinc-400 hover:text-amber-300">
                {previewing === it.name ? <AudioLines className="h-3.5 w-3.5 animate-pulse" /> : <Play className="h-3.5 w-3.5" />}
              </button>
            </div>
          ))}
        </div>
        {/* محرك الصوت */}
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => c.setOption('voice_engine', 'habibi_clone')} className={cn(
            'rounded-lg border px-2 py-1.5 text-[11px] font-black transition',
            c.options.voice_engine === 'habibi_clone' ? 'border-amber-600/70 bg-amber-600/20 text-amber-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
          )}>Habibi استنساخ مصري</button>
          <button type="button" onClick={() => c.setOption('voice_engine', 'edge_tts')} className={cn(
            'rounded-lg border px-2 py-1.5 text-[11px] font-black transition',
            c.options.voice_engine === 'edge_tts' ? 'border-amber-600/70 bg-amber-600/20 text-amber-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
          )}>Edge-TTS سريع 0-VRAM</button>
        </div>
      </section>

      {/* الموسيقى */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <header className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-black text-rose-300">
            <Music4 className="h-4 w-4" /> موسيقى الخلفية
          </h3>
          <FolderUploadButton folder="music" onUpload={c.upload} busy={c.busy === 'upload:music'} />
        </header>
        <div className="grid grid-cols-1 gap-1.5">
          <ItemGrid items={music} selectedName={c.options.music_file} accent="rose"
            onSelect={(name) => c.setOption('music_file', c.options.music_file === name ? '' : name)} />
        </div>
        <p className="mt-2 text-[10px] leading-5 text-zinc-500">تُدمج مع هندسة الصوت الإذاعية بكتم تلقائي (Auto-Ducking).</p>
      </section>

      {/* محرك الريندر */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-teal-300">
          <ImageIcon className="h-4 w-4" /> محرك الريندر
        </h3>
        <div className="grid gap-1.5">
          <button type="button" onClick={() => c.setOption('render_engine', 'remotion')} className={cn(
            'rounded-lg border px-3 py-2 text-xs font-black transition',
            c.options.render_engine === 'remotion' ? 'border-teal-600/70 bg-teal-600/20 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
          )}>Remotion (قوالب تفاعلية + محرر)</button>
          <button type="button" onClick={() => c.setOption('render_engine', 'hyperframes')} className={cn(
            'rounded-lg border px-3 py-2 text-xs font-black transition',
            c.options.render_engine === 'hyperframes' ? 'border-teal-600/70 bg-teal-600/20 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
          )}>HyperFrames HTML/GSAP (مستوحى من Style DNA)</button>
        </div>
        <p className="mt-2 text-[10px] leading-5 text-zinc-500">
          كلاهما محلي بالكامل عبر chrome-headless-shell الموجود — صفر تحميل متصفح.
        </p>
      </section>
    </div>
  );
}
