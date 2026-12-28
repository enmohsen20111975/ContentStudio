'use client';
/**
 * MarketingDirectorHub.tsx — غرفة قيادة «مدير التسويق» (Wave 4 — المخرج 4.5).
 * ============================================================================
 * التبويب الأول في الاستوديو: بطاقتا المشروعين بحالة الاتصال الحية + مولّد
 * حملة الأسبوع بضغطة + شريط الإستايل/الصوت/المحرك + لوحة حملة أسبوعية
 * (فلاتر + checkboxes) + طابور إنتاج تسلسلي آمن مع بث حي وإيقاف آمن
 * + مركز «جاهز للنشر» — كل شيء رسومي بنقرة، صفر كتابة يدوية (Rule 27).
 */
import React, { useMemo, useState } from 'react';
import {
  Activity, BadgeCheck, Building2, GraduationCap, Layers, ListChecks,
  RefreshCw, Rocket, Square, Trash2, Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { CampaignItem, MarketingController } from '@/lib/use-marketing';
import type { LiveConsoleController } from '@/lib/use-live-console';
import type { AdProjectDoc } from '@/lib/ad-project';
import { MasterpieceDirectorPanel } from '@/components/studio/MasterpieceDirectorPanel';
import { CampaignStyleBar } from '@/components/studio/CampaignStyleBar';
import { PublishKitCard } from '@/components/studio/PublishKitCard';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'glm' | 'm2y' | 'ready' | 'published';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'glm', label: 'دليل الاستثمار' },
  { id: 'm2y', label: 'M2Y Education' },
  { id: 'ready', label: 'جاهز للنشر' },
  { id: 'published', label: 'تم النشر' },
];

const STATUS_CHIP: Record<string, string> = {
  draft: 'border-zinc-700 text-zinc-400',
  ready: 'border-emerald-700/60 bg-emerald-600/10 text-emerald-300',
  published: 'border-teal-700/60 bg-teal-600/15 text-teal-300',
};
const STATUS_LABEL: Record<string, string> = {
  draft: 'مسودة', ready: 'جاهز للنشر', published: 'تم النشر ✓',
};

function ProjectCard({ title, icon, online, stats, missing, accent }: {
  title: string; icon: React.ReactNode; online: boolean;
  stats: string[]; missing?: string; accent: string;
}) {
  return (
    <div className={cn('flex-1 rounded-xl border bg-zinc-900/50 p-3',
      online ? 'border-emerald-800/50' : 'border-amber-800/40')}>
      <div className="flex items-center justify-between">
        <h3 className={cn('flex items-center gap-1.5 text-sm font-black', accent)}>{icon}{title}</h3>
        <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold',
          online ? 'border-emerald-700/60 text-emerald-300' : 'border-amber-700/60 text-amber-300')}>
          {online ? 'متصل حياً' : 'غير مسجّل'}
        </span>
      </div>
      {online ? (
        <ul className="mt-2 space-y-0.5 text-[11px] leading-5 text-zinc-400">
          {stats.map((s) => <li key={s}>• {s}</li>)}
        </ul>
      ) : (
        <p className="mt-2 text-[11px] leading-5 text-amber-300/90">{missing}</p>
      )}
    </div>
  );
}

export function MarketingDirectorHub({ c, consoleCtl, onOpenInEditor }: {
  c: MarketingController;
  consoleCtl?: LiveConsoleController; // Wave 5 — الكونسول الحي (يفتح مع الطابور تلقائياً)
  /** Wave 8 — زر الجسر: فتح فكرة المخرج في المحرر اليدوي */
  onOpenInEditor?: (doc: AdProjectDoc) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openItemId, setOpenItemId] = useState<string>('');
  const [target, setTarget] = useState<number>(10);

  const o = c.overview;
  const items: CampaignItem[] = useMemo(() => {
    const list = c.campaign?.items || [];
    if (filter === 'all') return list;
    if (filter === 'glm' || filter === 'm2y') return list.filter((i) => i.brand === filter);
    return list.filter((i) => i.status === filter);
  }, [c.campaign, filter]);

  const openItem = c.campaign?.items.find((i) => i.id === openItemId) || null;
  const liveEvents = (c.runningJob?.events || []).filter((e) => e.message_ar).slice(-8);

  return (
    <div className="space-y-4">
      {/* Wave 6 — غرفة الفيديو المتقن (وضع الوكالة المصرية) أعلى التبويب */}
      <MasterpieceDirectorPanel c={c} consoleCtl={consoleCtl} onOpenInEditor={onOpenInEditor} />

      {/* بطاقتا المشروعين + مولّد الحملة */}
      <section className="grid gap-3 lg:grid-cols-3">
        <ProjectCard
          title="دليل الاستثمار" icon={<Activity className="h-4 w-4" />} accent="text-teal-300"
          online={Boolean(o?.glm_investment.available)}
          stats={[
            `نبض السوق الحي: ${o?.glm_investment.market_pulse_live ? 'متاح' : 'غير متاح الآن'}`,
            `منجزات worklog: ${o?.glm_investment.milestones ?? 0}`,
            `CTA القانوني: ${o?.glm_investment.canonical_cta || 'invest.m2y.net'}`,
          ]}
          missing={o?.glm_investment.missing_reason || 'سجّل GLMinvestment في مشاريعي والمصادر'}
        />
        <ProjectCard
          title="M2Y Education Platform" icon={<GraduationCap className="h-4 w-4" />} accent="text-emerald-300"
          online={Boolean(o?.m2y_education.available)}
          stats={[
            `شهادات دولية: ${o?.m2y_education.certifications_available ?? 0}/${o?.m2y_education.certifications_total ?? 7}`,
            `دروس ثانوية: ${o?.m2y_education.school_lessons ?? 0}`,
            `محاكيات: ${o?.m2y_education.simulators ?? 0} · أدوات مجانية: ${o?.m2y_education.free_tools ?? 0}`,
          ]}
          missing={o?.m2y_education.missing_reason || 'سجّل M2Y-Education-Platform في مشاريعي والمصادر'}
        />
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-black text-rose-300">
            <Wand2 className="h-4 w-4" /> خطة أسبوع متوازنة
          </h3>
          <div className="mt-2 flex gap-1.5" role="group" aria-label="عدد عناصر الحملة">
            {[7, 10, 14].map((n) => (
              <button key={n} type="button" onClick={() => setTarget(n)} className={cn(
                'flex-1 rounded-lg border px-2 py-1.5 text-xs font-black transition',
                target === n ? 'border-rose-600/70 bg-rose-600/15 text-rose-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
              )}>{n} عنصر</button>
            ))}
          </div>
          <button type="button" disabled={c.busy === 'generate'} onClick={() => c.generateCampaign(target)}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600/80 px-3 py-2 text-xs font-black text-white transition hover:bg-rose-500 disabled:opacity-40">
            <Rocket className="h-4 w-4" />
            {c.busy === 'generate' ? 'جارٍ الجرد الحي والتخطيط…' : 'ولّد خطة حملة الأسبوع'}
          </button>
          <button type="button" onClick={() => { c.refreshOverview(); c.refreshLibrary(); }}
            className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 px-3 py-1.5 text-[11px] font-bold text-zinc-400 hover:bg-zinc-800/60">
            <RefreshCw className="h-3.5 w-3.5" /> تحديث الجرد الحي
          </button>
        </div>
      </section>

      {/* تاريخ الحملات */}
      {c.campaigns.length > 0 && (
        <section className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-2.5">
          <span className="text-[11px] font-black text-zinc-500">الحملات المحفوظة:</span>
          {c.campaigns.slice(0, 6).map((k) => (
            <span key={k.id} className="inline-flex overflow-hidden rounded-lg border border-zinc-800">
              <button type="button" onClick={() => c.loadCampaign(k.id)}
                className={cn('px-2 py-1 text-[11px] font-bold', c.campaign?.id === k.id ? 'bg-teal-600/20 text-teal-200' : 'text-zinc-300 hover:bg-zinc-800/60')}>
                {k.id.slice(0, 16)}… ({k.items_count})
              </button>
              <button type="button" aria-label="حذف" onClick={() => c.deleteCampaign(k.id)}
                className="border-e border-zinc-800 px-1.5 py-1 text-zinc-500 hover:text-rose-400">
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </section>
      )}

      {/* شريط الإستايل والصوت والمحرك */}
      <CampaignStyleBar c={c} />

      {/* الفلاتر + لوحة العناصر */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Layers className="h-4 w-4 text-zinc-500" />
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={cn(
              'rounded-lg border px-2.5 py-1 text-[11px] font-black transition',
              filter === f.id ? 'border-teal-700/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
            )}>{f.label}</button>
          ))}
          <span className="ms-auto text-[11px] text-zinc-500">
            {c.campaign ? `${items.length} من ${c.campaign.items.length} عنصر` : 'لا حملة محمّلة — ولّد خطة أولاً'}
          </span>
        </div>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {!c.campaign && (
            <p className="col-span-full rounded-lg border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              اضغط «ولّد خطة حملة الأسبوع» أعلاه — ستُبنى الخطة من محتوى مشروعيك المكتشَف قراءة فقط.
            </p>
          )}
          {items.map((it) => (
            <div key={it.id} className={cn(
              'rounded-xl border p-3 transition',
              c.selected.has(it.id) ? 'border-teal-700/60 bg-teal-600/5' : 'border-zinc-800 bg-zinc-950/40',
            )}>
              <div className="flex items-start gap-2">
                <input type="checkbox" checked={c.selected.has(it.id)} onChange={() => c.toggleSelect(it.id)}
                  aria-label={`اختيار ${it.title_ar}`}
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-teal-500" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-black text-zinc-200" dir="auto">{it.title_ar}</p>
                  <p className="mt-0.5 text-[10px] text-zinc-500" dir="auto">
                    <Building2 className="mr-0.5 inline h-3 w-3" />{it.column_ar} · {it.aspect}
                  </p>
                  <p className="truncate text-[10px] text-zinc-600" dir="ltr">{it.source_ref}</p>
                </div>
                <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold', STATUS_CHIP[it.status])}>
                  {STATUS_LABEL[it.status]}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setOpenItemId(openItemId === it.id ? '' : it.id)}
                  className="rounded-lg border border-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-300 hover:bg-zinc-800/60">
                  {it.project ? 'جاهز للنشر — افتح الباقة' : 'تفاصيل'}
                </button>
                {it.honesty_violations?.length ? (
                  <span className="rounded-lg border border-rose-800/60 bg-rose-600/10 px-2 py-1 text-[10px] font-bold text-rose-300">
                    حارس الصدق: {it.honesty_violations.length} مخالفة
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-800/50 px-2 py-1 text-[10px] font-bold text-emerald-400/90">
                    <BadgeCheck className="h-3 w-3" /> صدق ✓
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* شريط الطابور + البث الحي */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={c.selected.size === 0 || Boolean(c.runningJob && c.runningJob.status === 'running')}
            onClick={() => c.runSelected(consoleCtl)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/85 px-4 py-2 text-xs font-black text-white transition hover:bg-emerald-500 disabled:opacity-40">
            <ListChecks className="h-4 w-4" />
            أنتج المحدد بالتسلسل (طابور VRAM آمن) — {c.selected.size}
          </button>
          <button type="button" onClick={c.cancelRun} disabled={!c.runningJob || c.runningJob.status !== 'running'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800/60 px-3 py-2 text-xs font-black text-rose-300 transition hover:bg-rose-600/10 disabled:opacity-30">
            <Square className="h-3.5 w-3.5" /> إيقاف آمن
          </button>
          {c.runningJob && (
            <span className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold',
              c.runningJob.status === 'running' ? 'border-teal-700/60 text-teal-300' :
              c.runningJob.status === 'done' ? 'border-emerald-700/60 text-emerald-300' : 'border-rose-800/60 text-rose-300')}>
              الطابور: {c.runningJob.status === 'running' ? 'يعمل الآن' : c.runningJob.status === 'done' ? 'اكتمل' : 'خطأ'}
            </span>
          )}
        </div>
        {liveEvents.length > 0 && (
          <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/70 p-2" dir="rtl">
            {liveEvents.map((ev, i) => (
              <p key={`${ev.ts}-${i}`} className="text-[11px] leading-5 text-zinc-400">
                <span className="text-teal-600 font-bold">{ev.pct != null ? `${ev.pct}%` : '·'} </span>
                <span className="text-zinc-500">[{ev.stage}]</span> {ev.message_ar}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* مركز جاهز للنشر */}
      {openItem && (
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
          <h2 className="mb-2 text-sm font-black text-zinc-200" dir="auto">
            مركز الجاهز للنشر — {openItem.title_ar}
          </h2>
          <PublishKitCard item={openItem} c={c} />
        </section>
      )}
      {!openItem && c.campaign?.items.some((i) => i.status === 'ready') && (
        <button type="button" onClick={() => setOpenItemId(c.campaign!.items.find((i) => i.status === 'ready')!.id)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-emerald-600/10 px-3 py-2 text-xs font-black text-emerald-300">
          افتح أول عنصر جاهز للنشر →
        </button>
      )}
    </div>
  );
}
