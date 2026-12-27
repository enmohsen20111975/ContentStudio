'use client';
/**
 * CommercialPresets.tsx — مكوّنات اللمسة التجارية الرسومية (Wave 3 — مُخرَج 3.5).
 * ============================================================================
 * صف القوالب الثلاثة (نقرة واحدة — صفر كتابة) + حبوب مفاتيح اللمسة البصرية
 * (كاريوكي / صوت إذاعي / إطار Screen-Studio / B-Roll) + مبدّل الانتقالات.
 * يُستهلك من StudioBar (نسخة مضغوطة) وDailyFactoryHub (نسخة كاملة) — تعريف
 * واحد للمصدر في lib/commercial-presets.ts (Rule 28: لا نسخة ثانية).
 * ألوان الهوية حصراً: emerald / teal / amber / rose على داكن RTL.
 */
import React from 'react';
import { AudioLines, Captions, Camera, Film, Images, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  COMMERCIAL_PRESETS, LLM_MODES, TRANSITION_OPTIONS, type CommercialPreset, type StudioOptions,
} from '@/lib/commercial-presets';

/** بطاقة قالب تجاري واحدة — نقرة تطبّق المقاس + كل الخيارات مرة واحدة. */
const PresetCard: React.FC<{
  preset: CommercialPreset;
  active: boolean;
  disabled?: boolean;
  compact?: boolean;
  onApply: (p: CommercialPreset) => void;
}> = ({ preset, active, disabled, compact, onApply }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onApply(preset)}
    title={preset.description_ar}
    className={cn(
      'group rounded-xl border text-start transition-all disabled:opacity-50',
      compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5',
      active
        ? 'border-emerald-500/60 bg-emerald-500/10 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]'
        : 'border-zinc-800 bg-zinc-900/60 hover:border-teal-700/60 hover:bg-zinc-800/80',
    )}
  >
    <span className="flex items-center gap-1.5">
      <span className={compact ? 'text-sm' : 'text-lg'} aria-hidden>{preset.icon_ar}</span>
      <span className={cn(
        'font-bold text-zinc-100',
        compact ? 'text-[10px]' : 'text-xs',
      )}>{preset.label_ar}</span>
      {active && <Badge className="text-[8px] bg-emerald-600 text-white px-1 py-0">مُطبَّق</Badge>}
    </span>
    {!compact && (
      <span className="mt-1 block text-[9px] leading-relaxed text-zinc-500">
        {preset.description_ar}
      </span>
    )}
  </button>
);

/** صف القوالب الثلاثة — نقرة واحدة لكل نمط تجاري (0 كتابة). */
export function PresetSelectorRow({ activePresetId, disabled, compact, onApply }: {
  activePresetId: string | null;
  disabled?: boolean;
  compact?: boolean;
  onApply: (p: CommercialPreset) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" dir="rtl">
      <Label className={cn(
        'flex items-center gap-1.5 text-zinc-300 shrink-0',
        compact ? 'text-[10px]' : 'text-xs',
      )}>
        <Sparkles className={cn('text-amber-500', compact ? 'w-3 h-3' : 'w-3.5 h-3.5')} />
        قوالب تجارية بنقرة:
      </Label>
      <div className="flex flex-wrap gap-2">
        {COMMERCIAL_PRESETS.map((p) => (
          <PresetCard
            key={p.id}
            preset={p}
            active={activePresetId === p.id}
            disabled={disabled}
            compact={compact}
            onApply={onApply}
          />
        ))}
      </div>
    </div>
  );
}

/** حبّة مفتاح واحدة (ON/OFF) — نمط موحد بألوان الهوية. */
function TogglePill({ icon, label, on, disabled, onToggle }: {
  icon: React.ReactNode;
  label: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      role="switch"
      aria-checked={on}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50',
        on
          ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
          : 'border-zinc-700 bg-zinc-900/60 text-zinc-500 hover:text-zinc-300',
      )}
    >
      {icon}
      <span>{label}</span>
      <span className={cn(
        'rounded-full px-1.5 py-0.5 text-[8px]',
        on ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-500',
      )}>{on ? 'ON' : 'OFF'}</span>
    </button>
  );
}

/** صف مفاتيح اللمسة البصرية — كل خيارات Wave 3 رسومية بالكامل. */
export function PolishTogglePills({ opts, disabled, onPatch }: {
  opts: StudioOptions;
  disabled?: boolean;
  onPatch: (patch: Partial<StudioOptions>) => void;
}) {
  return (
    <div className="space-y-2" dir="rtl">
      <div className="flex flex-wrap items-center gap-2">
        <TogglePill
          icon={<Captions className="w-3.5 h-3.5" />}
          label="كاريوكي الكلمات"
          on={opts.karaoke}
          disabled={disabled}
          onToggle={() => onPatch({ karaoke: !opts.karaoke })}
        />
        <TogglePill
          icon={<AudioLines className="w-3.5 h-3.5" />}
          label="هندسة الصوت الإذاعية"
          on={opts.mastering}
          disabled={disabled}
          onToggle={() => onPatch({ mastering: !opts.mastering })}
        />
        <TogglePill
          icon={<Camera className="w-3.5 h-3.5" />}
          label="إطار Screen-Studio"
          on={opts.screenStudio}
          disabled={disabled}
          onToggle={() => onPatch({ screenStudio: !opts.screenStudio })}
        />
        <TogglePill
          icon={<Images className="w-3.5 h-3.5" />}
          label="B-Roll تلقائي"
          on={opts.broll}
          disabled={disabled}
          onToggle={() => onPatch({ broll: !opts.broll })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
          <Film className="w-3 h-3 text-teal-500" /> الانتقال:
        </Label>
        <div className="flex rounded-lg border border-zinc-800 bg-zinc-900/60 overflow-hidden">
          {TRANSITION_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={disabled}
              onClick={() => onPatch({ transition: t.id })}
              className={cn(
                'px-2.5 py-1.5 text-[10px] font-bold transition-colors disabled:opacity-50',
                opts.transition === t.id
                  ? 'bg-teal-600/20 text-teal-300'
                  : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800',
              )}
            >
              {t.label_ar}
            </button>
          ))}
        </div>
        {opts.broll && (
          <span className="text-[9px] text-amber-400/80">
            B-Roll يعمل فقط عند ضبط PEXELS_API_KEY أو PIXABAY_API_KEY في البيئة — وإلا يبقى معطّلاً بصدق.
          </span>
        )}
      </div>
    </div>
  );
}

/** زر تحميل ملف الترجمة SRT — بجانب زر تحميل MP4 (يختفي بصدق عند غياب الملف). */
export function SrtDownloadButton({ srtUrl, filename, size = 'sm' }: {
  srtUrl?: string | null;
  filename: string;
  size?: 'sm' | 'xs';
}) {
  if (!srtUrl) return null;
  return (
    <a href={srtUrl} download={filename}>
      <Button
        variant="outline"
        size={size === 'xs' ? 'sm' : 'sm'}
        className={cn(
          'gap-1.5 border-teal-800/60 text-teal-300 hover:bg-teal-900/30',
          size === 'xs' ? 'h-6 px-2 text-[9px]' : 'h-8',
        )}
      >
        <Captions className={size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        تحميل الترجمة SRT
      </Button>
    </a>
  );
}

/** Wave 5 — مبدّل سرعة العقل (100% رسومي): سريع ⚡ / جودة 🧠 / حتمي ⚙️.
 *  مشترك بين «مدير التسويق» و«مصنع اليوم» — تعريف واحد (Rule 28). */
export function LlmModeSwitcher({ value, disabled, onChange }: {
  value: StudioOptions['llmMode'];
  disabled?: boolean;
  onChange: (m: StudioOptions['llmMode']) => void;
}) {
  const active = LLM_MODES.find((m) => m.id === value);
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {LLM_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(m.id)}
            className={cn(
              'rounded-lg border px-2 py-1.5 text-[11px] font-black transition disabled:opacity-50',
              value === m.id
                ? 'border-amber-600/70 bg-amber-600/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/60',
            )}
          >
            {m.icon_ar} {m.label_ar}
          </button>
        ))}
      </div>
      {active && (
        <p className="text-[10px] leading-5 text-zinc-500">
          النموذج: <b className="text-amber-300">{active.hint_ar}</b>
        </p>
      )}
    </div>
  );
}
