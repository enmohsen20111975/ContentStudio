'use client';
/**
 * PublishKitCard.tsx — بطاقة «جاهز للنشر» (Wave 4).
 * ============================================================================
 * مشغل فيديو + معاينة الغلاف + تحميل بنقرة (MP4 · SRT · PNG) + تبويبات
 * المنصات بنسخ فوري + إرسال تليجرام بضغطة المالك الصريحة (المادة 10)
 * + تبديل حالة «تم النشر ✓» — كل شيء رسومي بلا كتابة.
 */
import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, Download, FileText, Image as ImageIcon, Send, Undo2, Video } from 'lucide-react';
import { toast } from 'sonner';
import type { CampaignItem, MarketingController } from '@/lib/use-marketing';
import { cn } from '@/lib/utils';

const BACKEND = '/api/backend';

const PLATFORM_TABS = [
  { id: 'tiktok_reels', label: 'TikTok/Reels' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook_linkedin', label: 'Facebook/LinkedIn' },
  { id: 'telegram', label: 'Telegram' },
] as const;

type PlatformId = (typeof PLATFORM_TABS)[number]['id'];

function backendUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return url.startsWith('/api/') ? `/api/backend${url.slice(4)}` : `/api/backend${url}`;
}

export function PublishKitCard({ item, c }: { item: CampaignItem; c: MarketingController }) {
  const [tab, setTab] = useState<PlatformId>('tiktok_reels');
  const project = item.project;
  const mp4Url = backendUrl(project?.mp4_url);
  const thumbUrl = backendUrl(project?.thumbnail_url);
  const srtUrl = backendUrl(project?.srt_url);
  // Wave 7 — باقة نشر ZIP للموبايل بضغطة واحدة (404 عربي صادق إن لم يُنتج بعد)
  const zipUrl = c.campaign?.id
    ? `${BACKEND}/marketing/campaigns/${c.campaign.id}/items/${item.id}/export-zip`
    : null;

  const kitText = useMemo(() => {
    const brand = item.brand;
    const cta = brand === 'glm'
      ? 'شاهد الرادار الحي على invest.m2y.net — تنبيه: محتوى تثقيفي وليس توصية.'
      : 'جرّب المنصة التعليمية الآن — محاكاة وحسابات تفاعلية تعمل كاملة في المتصفح.';
    const hashtags = brand === 'glm'
      ? '#البورصة_المصرية #دليل_الاستثمار #سيولة #invest'
      : '#تعليم_هندسي #محاكاة_تفاعلية #CMRP #PMP #M2Y';
    if (tab === 'youtube') return `${item.title_ar} | M2Y\n\n${cta}\n\n${hashtags}`;
    if (tab === 'facebook_linkedin') return `${item.title_ar}\n\n${cta}\n\n${hashtags}`;
    if (tab === 'telegram') return `${item.title_ar}\n\n${cta}\n\n${hashtags}`;
    return `${item.title_ar}\n\n${cta}\n${hashtags}`;
  }, [item, tab]);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(kitText);
      toast.success(`نُسخ نص ${PLATFORM_TABS.find((t) => t.id === tab)?.label} — الصقه في المنصة`);
    } catch { toast.error('تعذر النسخ — المتصفح منع الوصول للحافظة'); }
  };

  if (!project) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-sm text-zinc-400">
        هذا العنصر لم يُنتَج بعد — اضغط «أنتج المحدد بالتسلسل» ثم عد هنا.
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* المشغل + التحميلات */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black text-teal-300">
          <Video className="h-4 w-4" /> معاينة الفيديو ({project.engine})
        </h3>
        <video src={mp4Url || undefined} controls className="w-full rounded-lg border border-zinc-800" dir="auto" />
        <div className="mt-2 flex flex-wrap gap-1.5">
          <a href={mp4Url || undefined} download target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/80 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-emerald-500">
            <Download className="h-3.5 w-3.5" /> MP4
          </a>
          <a href={srtUrl || undefined} download target="_blank" rel="noreferrer" aria-disabled={!srtUrl}
            className={cn('inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-black',
              srtUrl ? 'border-teal-700/60 text-teal-300 hover:bg-teal-600/10' : 'border-zinc-800 text-zinc-600 pointer-events-none')}>
            <FileText className="h-3.5 w-3.5" /> SRT
          </a>
          <a href={thumbUrl || undefined} download target="_blank" rel="noreferrer" aria-disabled={!thumbUrl}
            className={cn('inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-black',
              thumbUrl ? 'border-amber-700/60 text-amber-300 hover:bg-amber-600/10' : 'border-zinc-800 text-zinc-600 pointer-events-none')}>
            <ImageIcon className="h-3.5 w-3.5" /> Thumbnail
          </a>
          <a href={zipUrl || undefined} download target="_blank" rel="noreferrer" aria-disabled={!zipUrl}
            className={cn('inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-black',
              zipUrl ? 'bg-amber-600/90 text-white hover:bg-amber-500' : 'border border-zinc-800 text-zinc-600 pointer-events-none')}>
            📦 تحميل باقة النشر (ZIP للموبايل)
          </a>
        </div>
        {thumbUrl && (
          <div className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2">
            <p className="mb-1 text-[10px] font-bold text-zinc-500">معاينة الغلاف</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl} alt="غلاف الفيديو" className="h-40 w-auto rounded-md border border-zinc-800" />
          </div>
        )}
      </section>

      {/* باقة النشر */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
        <div className="mb-2 flex flex-wrap gap-1">
          {PLATFORM_TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn(
              'rounded-lg border px-2.5 py-1 text-[11px] font-black transition',
              tab === t.id ? 'border-teal-700/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60',
            )}>{t.label}</button>
          ))}
        </div>
        <textarea readOnly value={kitText} dir="auto"
          className="h-40 w-full rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-xs leading-6 text-zinc-300" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={copyText}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-600/80 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-teal-500">
            <Copy className="h-3.5 w-3.5" /> نسخ نص {PLATFORM_TABS.find((t) => t.id === tab)?.label}
          </button>
          <button type="button" onClick={() => c.sendTelegram(item.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600/80 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-rose-500">
            <Send className="h-3.5 w-3.5" /> إرسال لتليجرام
          </button>
          {item.status === 'published' ? (
            <button type="button" onClick={() => c.patchItem(item.id, { status: 'ready' })}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-600/10 px-2.5 py-1.5 text-[11px] font-black text-emerald-300">
              <Undo2 className="h-3.5 w-3.5" /> إرجاع لجاهز
            </button>
          ) : (
            <button type="button" onClick={() => c.patchItem(item.id, { status: 'published' })}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/60 bg-emerald-600/15 px-2.5 py-1.5 text-[11px] font-black text-emerald-300 hover:bg-emerald-600/25">
              <CheckCircle2 className="h-3.5 w-3.5" /> تم النشر ✓
            </button>
          )}
        </div>
        <p className="mt-2 text-[10px] leading-5 text-zinc-500">
          النشر قرارك أنت وحده — لا يُرسل أي شيء تلقائياً (دستور المادة 10)، وتليجرام يتطلب TELEGRAM_BOT_TOKEN/CHAT_ID في .env وإلا ستصلك رسالة صادقة.
        </p>
      </section>
    </div>
  );
}
