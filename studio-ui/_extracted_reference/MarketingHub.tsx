'use client';
/**
 * MarketingHub — المحرك الموحّد لإنتاج المحتوى (Remotion)
 * ====================================================================
 * محرك واحد داخل الأدمن (publish → إنتاج المحتوى) لإنتاج كل أنواع المحتوى:
 *  1. فيديو إعلاني / ريلز   — MP4 1080×1920 (PromoAdReel/RadarPulse/...).
 *  2. صورة وتصميم           — PNG من فريم Remotion (still).
 *  3. شرح تعليمي            — LessonReel (whiteboard: محتوى درس كامل + رسومات + اختبار).
 *  4. تحليل تداول           — TradingAnalysisReel (بيانات رادار فعلية: entry/TP/stop + momentum).
 *
 * الصوت: محرك محلي مصري (Habibi-TTS EGY) كمرشح أول + Edge TTS. لا تحوّل تلقائي.
 * الإنتاج محلي. القرار النهائي للمستخدم — لا نشر تلقائي.
 */
import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Film, Image as ImageIcon, GraduationCap, TrendingUp, Download, Loader2,
  Play, AlertCircle, Clapperboard, Sparkles, Volume2, Copy, Check, ShieldCheck,
  PencilRuler, FileText, BarChart3,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { WidgetCard } from '@/components/shared/WidgetCard';
import { cn } from '@/lib/utils';
import type { AdProjectDoc } from '@/lib/ad-project';
// الاستوديو الثقيل (@remotion/player + خط الزمن OSS) — lazy-load بلا SSR
// حتى لا يحمّل زوار الإنتاج أي حزمة محرر (heavy-media isolation).
const AdEditor = dynamic(
  () => import('@/modules/admin/components/AdEditor').then(m => ({ default: m.AdEditor })),
  { ssr: false, loading: () => (
    <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
      <Loader2 className="w-4 h-4 animate-spin" /> جارٍ تحميل استوديو الفيديو…
    </div>
  ) },
);
const FactoryHub = dynamic(() => import('./DailyFactoryHub').then(m => ({ default: m.DailyFactoryHub })), { ssr: false });

type Mode = 'factory' | 'video' | 'still' | 'lesson' | 'trading' | 'editor' | 'brief';

const MODES: { id: Mode; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'factory', label: 'مصنع اليوم — 10 دقائق', icon: <Clapperboard className="w-4 h-4" />, desc: 'باقة اليوم كاملة: سكربت + صوت + نشر' },
  { id: 'editor', label: 'محرر إعلان حر', icon: <PencilRuler className="w-4 h-4" />, desc: 'مشاهد وعناصر — تحكم كامل' },
  { id: 'brief', label: 'تقارير ذكية ← سكربتات', icon: <BarChart3 className="w-4 h-4" />, desc: 'نتائج المنصة الحقيقية → محتوى' },
  { id: 'video', label: 'فيديو إعلاني / ريلز', icon: <Film className="w-4 h-4" />, desc: 'MP4 1080×1920 — صوت + ترجمة' },
  { id: 'still', label: 'صورة وتصميم', icon: <ImageIcon className="w-4 h-4" />, desc: 'PNG من فريم Remotion' },
  { id: 'lesson', label: 'شرح تعليمي', icon: <GraduationCap className="w-4 h-4" />, desc: 'درس كامل + whiteboard + اختبار' },
  { id: 'trading', label: 'تحليل تداول', icon: <TrendingUp className="w-4 h-4" />, desc: 'بيانات رادار فعلية: entry/TP/stop' },
];

const TEMPLATES = [
  { value: 'PromoAdReel', label: 'إعلان ترويجي شامل', desc: 'نص + صوت + CTA', dims: '1080×1920' },
  { value: 'RadarPulseReel', label: 'ريل رادار السيولة', desc: 'رادار + أقوى 5 أسهم', dims: '1080×1920' },
  { value: 'TikTokRadarAdReel', label: 'إعلان TikTok رادار', desc: 'صوت + بيانات رادار', dims: '1080×1920' },
  { value: 'WinningTradeReel', label: 'توثيق صفقة رابحة', desc: 'صفقة فعلية + العائد', dims: '1080×1920' },
];

const CAMPAIGN_SOURCES = [
  { value: 'platform_promo_egx', label: 'ترويج المنصة — رادار EGX', desc: 'لقطات رادار حقيقية' },
  { value: 'predictions_proof', label: 'توقعات موثّقة', desc: 'محتوى تعريفي صادق' },
];

const MARKETS = [
  { code: 'EGX', label: '🇪🇬 مصر' }, { code: 'TADAWUL', label: '🇸🇦 السعودية' },
  { code: 'KSE', label: '🇰🇼 الكويت' }, { code: 'QSE', label: '🇶🇦 قطر' },
  { code: 'US', label: '🇺🇸 أمريكا' }, { code: 'CRYPTO', label: '🪙 الكريبتو' },
];

// محركات الصوت: Habibi مصري محلي (مرشح أول) + Edge TTS. لا تحوّل تلقائي.
const VOICE_ENGINES = [
  { value: 'habibi-eg', label: 'Habibi مصري (محلي — Apache 2.0)', group: 'محلي' },
  { value: 'ar-EG-ShakirNeural', label: 'شاكر (مصري — Edge)', group: 'Edge' },
  { value: 'ar-EG-SalmaNeural', label: 'سلمى (مصرية — Edge)', group: 'Edge' },
  { value: 'ar-SA-HamedNeural', label: 'حامد (خليجي — Edge)', group: 'Edge' },
  { value: 'ar-AE-FatimaNeural', label: 'فاطمة (إماراتية — Edge)', group: 'Edge' },
];

const FRAME_PRESETS = [
  { value: 30, label: 'مشهد الافتتاح' }, { value: 100, label: 'المشهد الأول' },
  { value: 200, label: 'المشهد الأوسط' }, { value: 400, label: 'مشهد الـ CTA' },
];

interface LessonOpt { slug: string; title: string; icon: string; level: string; }
interface TradingOpt { ticker: string; nameAr: string; classificationAr: string; }
interface RenderResult { ok: boolean; filename?: string; downloadUrl?: string; caption?: string; error?: string; }
interface SmartBriefScript { type: string; titleAr: string; script: string; caption: string; hasData: boolean; missingReason?: string; }
interface SmartBrief {
  market: string; marketNameAr: string; generatedAt: string;
  stats: {
    radar: { available: boolean; dateStr?: string; scannedCount?: number; activeLiquidityCount?: number; trapsCount?: number; nearCorrectionEndCount?: number; top5?: { ticker: string; nameAr: string; score: number; tagAr: string }[] };
    verifiedTrade: { available: boolean; ticker?: string; returnPct?: number; entryDate?: string; exitDate?: string; holdingDays?: number };
  };
  scripts: SmartBriefScript[];
}

export function MarketingHub() {
  const [mode, setMode] = useState<Mode>('video');
  const [template, setTemplate] = useState('PromoAdReel');
  const [campaignSource, setCampaignSource] = useState('platform_promo_egx');
  const [lessonSlug, setLessonSlug] = useState('');
  const [lessons, setLessons] = useState<LessonOpt[]>([]);
  const [ticker, setTicker] = useState('');
  const [tradingStocks, setTradingStocks] = useState<TradingOpt[]>([]);
  const [market, setMarket] = useState('EGX');
  const [voice, setVoice] = useState('habibi-eg');
  const [frame, setFrame] = useState(100);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [editorProject, setEditorProject] = useState<AdProjectDoc | null>(null); // Wave 4: مشروع مصنع اليوم
  // التقارير الذكية ← سكربتات (Phase 3)
  const [briefLoading, setBriefLoading] = useState(false);
  const [brief, setBrief] = useState<SmartBrief | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // جلب الخيارات (دروس + أسهم تحليل) عند الحاجة
  const fetchOptions = useCallback((mkt: string) => {
    fetch(`/api/admin/remotion-studio/render?market=${mkt}`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) {
          if (d.lessons?.length) { setLessons(d.lessons); if (!lessonSlug) setLessonSlug(d.lessons[0].slug); }
          if (d.tradingStocks?.length) { setTradingStocks(d.tradingStocks); if (!ticker) setTicker(d.tradingStocks[0].ticker); }
        }
      })
      .catch(() => {});
  }, [lessonSlug, ticker]);

  useEffect(() => {
    if ((mode === 'lesson' || mode === 'trading') && (!lessons.length || !tradingStocks.length)) fetchOptions(market);
  }, [mode, market, lessons.length, tradingStocks.length, fetchOptions]);

  useEffect(() => { setResult(null); setError(null); }, [mode]);

  const buildRequestBody = useCallback(() => {
    if (mode === 'lesson') {
      if (!lessonSlug) return null;
      return { template: 'LessonReel', market, voice, campaignConfig: `lesson:${lessonSlug}`, mode: 'video' };
    }
    if (mode === 'trading') {
      if (!ticker) return null;
      return { template: 'TradingAnalysisReel', market, voice, ticker, mode: 'video' };
    }
    if (mode === 'still') {
      const body: any = { template, market, mode: 'still', frame };
      if (template === 'PromoAdReel') body.campaignConfig = campaignSource;
      return body;
    }
    const body: any = { template, market, voice, mode: 'video' };
    if (template === 'PromoAdReel') body.campaignConfig = campaignSource;
    return body;
  }, [mode, template, market, voice, campaignSource, lessonSlug, ticker, frame]);

  const handleRender = useCallback(async () => {
    const body = buildRequestBody();
    if (!body) { toast.error(mode === 'lesson' ? 'اختر درساً' : 'اختر سهماً'); return; }
    setGenerating(true); setError(null); setResult(null);
    try {
      const res = await fetch('/api/admin/remotion-studio/render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setError(data.error || 'فشل الإنتاج'); toast.error(data.error || 'فشل الإنتاج'); return; }
      setResult(data);
      toast.success(mode === 'still' ? 'تم إنتاج الصورة' : 'تم إنتاج الفيديو');
    } catch (e: any) { setError(e.message || 'خطأ في الاتصال'); toast.error('خطأ في الاتصال'); }
    finally { setGenerating(false); }
  }, [buildRequestBody, mode]);

  const copyCaption = () => {
    if (result?.caption) { navigator.clipboard.writeText(result.caption); setCopied(true); toast.success('تم نسخ النص'); setTimeout(() => setCopied(false), 1800); }
  };

  // التقارير الذكية ← سكربتات: جلب الملخص من بيانات المنصة الحقيقية
  const fetchBrief = useCallback((mkt: string) => {
    setBriefLoading(true); setBriefError(null);
    fetch(`/api/admin/remotion-studio/smart-brief?market=${mkt}`)
      .then(r => r.json())
      .then(d => {
        if (d.ok) { setBrief(d.brief); }
        else { setBriefError(d.error || 'فشل توليد الملخص'); setBrief(null); }
      })
      .catch(() => { setBriefError('خطأ في الاتصال'); })
      .finally(() => setBriefLoading(false));
  }, []);

  useEffect(() => {
    if (mode === 'brief' && !brief && !briefError && !briefLoading) fetchBrief(market);
  }, [mode, market, brief, briefError, briefLoading, fetchBrief]);

  const copyBrief = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success('تم النسخ — الصقه في السكربت (محرر الإعلان ← الخطوة 1) أو في منصة النشر');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const isStill = mode === 'still';
  const showCampaign = (mode === 'video' || mode === 'still') && template === 'PromoAdReel';
  const showVoice = mode !== 'still' && mode !== 'editor';
  const showFrame = mode === 'still';
  const showTemplate = mode === 'video' || mode === 'still';
  const isHabibi = voice === 'habibi-eg';

  // ── شبكة اختيار نوع المحتوى — مشتركة بين كل الأوضاع (حتى المستقلة) ──
  // كانت تختفي في وضعي «محرر إعلان حر» و«تقارير ذكية» فلا سبيل للرجوع غير إعادة تحميل الصفحة.
  const modeGrid = (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-2.5">
      {MODES.map(m => (
        <button key={m.id} onClick={() => setMode(m.id)}
          className={cn('flex items-center gap-2.5 p-3 rounded-2xl border-2 text-right transition-all active:scale-95',
            mode === m.id ? 'border-teal-500 bg-teal-500/5 shadow-md' : 'border-border bg-card hover:bg-accent/30')}>
          <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
            mode === m.id ? 'bg-teal-600 text-white' : 'bg-muted')}>{m.icon}</div>
          <div className="min-0">
            <p className="text-xs font-bold truncate">{m.label}</p>
            <p className="text-[11px] text-muted-foreground truncate">{m.desc}</p>
          </div>
        </button>
      ))}
    </div>
  );

  // ── Wave 4: مصنع اليوم — 10 دقائق (مسار 3 خطوات كامل) ──
  if (mode === 'factory') {
    return <FactoryHub onOpenInEditor={d => { setEditorProject(d); setMode('editor'); }} />;
  }

  // ── التقارير الذكية ← سكربتات محتوى (Phase 3) ──
  if (mode === 'brief') {
    return (
      <div className="space-y-4">
        <WidgetCard title="محرك إنتاج المحتوى — التقارير الذكية ← سكربتات" icon={Sparkles} className="border-teal-500/15"
          headerClassName="pb-0" contentClassName="hidden"
          badge={<Badge variant="outline" className="text-xs gap-1"><ShieldCheck className="w-3 h-3" /> نتائج المنصة الحقيقية فقط</Badge>} hideRefresh />
        {modeGrid}
        <Card>
          <CardContent className="space-y-4 pt-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-2 min-w-48">
                <Label className="text-sm">السوق</Label>
                <Select value={market} onValueChange={v => { setMarket(v); setBrief(null); }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{MARKETS.map(m => <SelectItem key={m.code} value={m.code}>{m.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Button onClick={() => fetchBrief(market)} disabled={briefLoading} size="lg"
                className="gap-2 bg-teal-600 hover:bg-teal-700 text-white shadow-md">
                {briefLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
                {briefLoading ? 'جارٍ الجمع من بيانات المنصة…' : 'توليد السكربتات من التقرير الذكي'}
              </Button>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed rounded-lg bg-muted/40 border border-border px-3 py-2">
              يجمع محرك المحتوى نتائج المنصة الحقيقية (جلسة رادار السيولة + الصفقات الموثقة) ويبني منها سكربتات صوت
              وكابشنات جاهزة. انسخ السكربت ← افتح «محرر إعلان حر» ← الصقه في «الخطوة 1: السكربت المكتوب».
              ما لا تتوفر بياناته يظهر سبب نقصه صراحةً — لا اختراع أرقام (القاعدة 27).
            </p>

            {briefLoading && (
              <Card className="border-dashed"><CardContent className="py-8 flex flex-col items-center gap-2">
                <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
                <p className="text-sm text-muted-foreground">جارٍ قراءة بيانات الرادار وسجل الصفقات…</p>
              </CardContent></Card>
            )}

            {briefError && !briefLoading && (
              <Card className="border-rose-500/40 bg-rose-500/5"><CardContent className="py-5 flex flex-col items-center text-center gap-2">
                <AlertCircle className="w-7 h-7 text-rose-500" />
                <p className="text-sm text-rose-500 font-medium">فشل توليد الملخص</p>
                <p className="text-xs text-muted-foreground" dir="rtl">{briefError}</p>
              </CardContent></Card>
            )}

            {brief && !briefLoading && (
              <div className="space-y-4">
                {/* بطاقات الإحصائيات الحقيقية */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border border-border bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">جلسة الرادار</p>
                    <p className="text-lg font-bold">{brief.stats.radar.available ? (brief.stats.radar.dateStr || 'متاحة') : 'غير متاحة'}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">أسهم مفحوصة</p>
                    <p className="text-lg font-bold">{brief.stats.radar.available ? brief.stats.radar.scannedCount : '—'}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">سيولة نشطة / فخاخ</p>
                    <p className="text-lg font-bold">{brief.stats.radar.available ? `${brief.stats.radar.activeLiquidityCount} / ${brief.stats.radar.trapsCount}` : '—'}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">أحدث صفقة موثقة</p>
                    <p className="text-lg font-bold">{brief.stats.verifiedTrade.available ? `${brief.stats.verifiedTrade.ticker} ${brief.stats.verifiedTrade.returnPct && brief.stats.verifiedTrade.returnPct >= 0 ? '+' : ''}${brief.stats.verifiedTrade.returnPct?.toFixed(1)}%` : 'لا يوجد'}</p>
                  </div>
                </div>

                {/* السكربتات */}
                {brief.scripts.map(s => (
                  <div key={s.type} className={cn('rounded-xl border p-3 space-y-2.5', s.hasData ? 'border-teal-500/30 bg-teal-500/5' : 'border-amber-500/40 bg-amber-500/5')}>
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold flex items-center gap-1.5">
                        <FileText className={cn('w-4 h-4', s.hasData ? 'text-teal-600' : 'text-amber-500')} /> {s.titleAr}
                      </p>
                      {s.hasData ? (
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="sm" className="h-7 text-xs gap-1"
                            onClick={() => copyBrief(`${s.type}-script`, s.script)}>
                            {copiedKey === `${s.type}-script` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} نسخ السكربت (صوت)
                          </Button>
                          <Button variant="outline" size="sm" className="h-7 text-xs gap-1"
                            onClick={() => copyBrief(`${s.type}-caption`, s.caption)}>
                            {copiedKey === `${s.type}-caption` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} نسخ الكابشن
                          </Button>
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40">بيانات غير متوفرة</Badge>
                      )}
                    </div>
                    {s.hasData ? (
                      <>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">سكربت التعليق الصوتي — الصقه في الخطوة 1 بالمحرر الحر</Label>
                          <textarea readOnly rows={3} dir="rtl" value={s.script}
                            className="w-full text-xs bg-background rounded p-2 resize-none border border-border mt-1" />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">كابشن البوست الاجتماعي</Label>
                          <textarea readOnly rows={3} dir="rtl" value={s.caption}
                            className="w-full text-xs bg-background rounded p-2 resize-none border border-border mt-1" />
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">{s.missingReason}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // محرر الإعلان الحر: واجهة مستقلة كاملة — بلا قوالب/سوق/صوت مشتركة
  if (mode === 'editor') {
    return (
      <div className="space-y-4">
        <WidgetCard title="محرك إنتاج المحتوى — محرر الإعلان الحر" icon={Sparkles} className="border-teal-500/15"
          headerClassName="pb-0" contentClassName="hidden"
          badge={<Badge variant="outline" className="text-xs gap-1"><ShieldCheck className="w-3 h-3" /> Remotion · محلي · Phase 1</Badge>} hideRefresh />
        {modeGrid}
        <AdEditor externalProject={editorProject} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <WidgetCard title="محرك إنتاج المحتوى" icon={Sparkles} className="border-teal-500/15"
        headerClassName="pb-0" contentClassName="hidden"
        badge={<Badge variant="outline" className="text-xs gap-1"><ShieldCheck className="w-3 h-3" /> Remotion · محلي</Badge>} hideRefresh />

      {modeGrid}

      <Card>
        <CardContent className="space-y-4 pt-4">
          {/* القالب + السوق */}
          {showTemplate && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-sm">قالب المحتوى</Label>
                <Select value={template} onValueChange={setTemplate}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{TEMPLATES.map(t => (
                    <SelectItem key={t.value} value={t.value}>
                      <div className="flex flex-col"><span className="font-medium">{t.label}</span>
                      <span className="text-[10px] text-muted-foreground">{t.desc} · {t.dims}</span></div>
                    </SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">السوق</Label>
                <Select value={market} onValueChange={v => setMarket(v)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{MARKETS.map(m => <SelectItem key={m.code} value={m.code}>{m.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* الدرس (شرح تعليمي) */}
          {mode === 'lesson' && (
            <div className="space-y-2">
              <Label className="text-sm">الدرس (مصدر المحتوى — محتوى كامل + whiteboard)</Label>
              <Select value={lessonSlug} onValueChange={setLessonSlug}>
                <SelectTrigger className="w-full"><SelectValue placeholder="اختر درساً" /></SelectTrigger>
                <SelectContent>{lessons.map(l => (
                  <SelectItem key={l.slug} value={l.slug}>
                    <span className="me-1">{l.icon}</span> {l.title} <span className="text-[10px] text-muted-foreground">· {l.level}</span>
                  </SelectItem>))}</SelectContent>
              </Select>
            </div>
          )}

          {/* السهم (تحليل تداول) */}
          {mode === 'trading' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-sm">السهم (له مستويات دخول/خروج فعلية)</Label>
                <Select value={ticker} onValueChange={setTicker}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="اختر سهماً" /></SelectTrigger>
                  <SelectContent>{tradingStocks.map(s => (
                    <SelectItem key={s.ticker} value={s.ticker}>
                      {s.ticker} — {s.nameAr} <span className="text-[10px] text-muted-foreground">· {s.classificationAr}</span>
                    </SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">السوق</Label>
                <Select value={market} onValueChange={v => { setMarket(v); setTicker(''); setTradingStocks([]); }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{MARKETS.map(m => <SelectItem key={m.code} value={m.code}>{m.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* مصدر الحملة (PromoAdReel) */}
          {showCampaign && (
            <div className="space-y-2">
              <Label className="text-sm">مصدر المحتوى الحقيقي</Label>
              <Select value={campaignSource} onValueChange={setCampaignSource}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{CAMPAIGN_SOURCES.map(c => (
                  <SelectItem key={c.value} value={c.value}>
                    <div className="flex flex-col"><span className="font-medium">{c.label}</span>
                    <span className="text-[10px] text-muted-foreground">{c.desc}</span></div>
                  </SelectItem>))}</SelectContent>
              </Select>
            </div>
          )}

          {/* الصوت + الفريم */}
          {showVoice && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-sm">محرّك الصوت (إلزامي — لا تحوّل تلقائي)</Label>
                <Select value={voice} onValueChange={setVoice}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{VOICE_ENGINES.map(v => (
                    <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>))}</SelectContent>
                </Select>
              </div>
              {showFrame && (
                <div className="space-y-2">
                  <Label className="text-sm">المشهد (الفريم)</Label>
                  <Select value={String(frame)} onValueChange={v => setFrame(Number(v))}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{FRAME_PRESETS.map(f => <SelectItem key={f.value} value={String(f.value)}>{f.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          {/* وصف المادة */}
          <div className="rounded-lg bg-muted/40 border border-border px-3 py-2 text-[11px] text-muted-foreground leading-relaxed">
            {mode === 'lesson' && '📚 محتوى الدرس كاملاً (أقسام + نصوص + رسومات + نقاط + اختبار) — whiteboard animation تزامن مع الصوت.'}
            {mode === 'trading' && '📈 بيانات رادار فعلية: entry/TP1/TP2/stop + momentum (ROC) + volume + تصنيف — لا اختراع لشموع/أسعار غير موجودة.'}
            {mode === 'still' && '🖼️ صورة PNG من فريم Remotion (لقطات/بيانات حقيقية).'}
            {mode === 'video' && template === 'PromoAdReel' && '🎬 لقطات/بيانات حقيقية + صوت + ترجمة متزامنة.'}
            {mode === 'video' && template === 'RadarPulseReel' && '🎬 بيانات رادار EGX الفعلية (top 5 أسهم مكتشفة).'}
            {mode === 'video' && template === 'TikTokRadarAdReel' && '🎬 بيانات رادار فعلية — إعلان TikTok.'}
            {mode === 'video' && template === 'WinningTradeReel' && '🎬 صفقة رابحة موثّقة من predictions DB.'}
          </div>

          {/* زر الإنتاج */}
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleRender} disabled={generating} size="lg" className="gap-2 bg-teal-600 hover:bg-teal-700 text-white shadow-md">
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
              {generating ? 'جارٍ الإنتاج محلياً...' : isStill ? 'إنتاج صورة PNG' : 'إنتاج فيديو MP4 (1080×1920)'}
            </Button>
            {result && (
              <a href={result.downloadUrl} download={result.filename}>
                <Button variant="outline" size="lg" className="gap-2"><Download className="w-4 h-4" /> تحميل {isStill ? 'PNG' : 'MP4'}</Button>
              </a>
            )}
          </div>

          {generating && (
            <Card className="border-dashed"><CardContent className="py-6 flex flex-col items-center text-center gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
              <p className="text-sm text-muted-foreground">
                {isStill ? 'جارٍ رندر صورة PNG...' : isHabibi ? 'جارٍ توليد الصوت المصري المحلي (Habibi — قد يستغرق دقائق) ثم رندر MP4...' : 'جارٍ توليد الصوت ثم رندر MP4 (1080×1920)...'}
              </p>
              <p className="text-[10px] text-muted-foreground">الإنتاج محلي على اللابتوب</p>
            </CardContent></Card>
          )}

          {/* النتيجة */}
          {!generating && result && (
            <div className="space-y-3">
              <div className="rounded-xl overflow-hidden bg-black/50 max-w-sm mx-auto">
                {isStill ? <img src={result.downloadUrl} alt="الصورة" className="w-full h-auto" /> :
                  <video controls className="w-full max-h-[420px]" src={result.downloadUrl} />}
              </div>
              {!isStill && result.caption && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label className="text-xs">نص البوست</Label>
                    <Button variant="ghost" size="sm" onClick={copyCaption} className="gap-1 h-7 text-xs">
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} نسخ</Button>
                  </div>
                  <textarea readOnly value={result.caption} rows={4} className="w-full text-xs bg-muted/30 rounded p-2 resize-none border border-border" dir="rtl" />
                </div>
              )}
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground justify-center">
                {isStill ? <ImageIcon className="w-3.5 h-3.5" /> : <><Volume2 className="w-3.5 h-3.5 text-emerald-500" /><Play className="w-3.5 h-3.5" /></>}
                <span>راجع الناتج بالصوت قبل القبول — التحميل قرارك وحدك</span>
              </div>
            </div>
          )}

          {!generating && !result && !error && (
            <Card className="border-dashed"><CardContent className="py-6 flex flex-col items-center text-center gap-2">
              <Sparkles className="w-7 h-7 text-teal-500" />
              <p className="text-sm text-muted-foreground">اختر نوع المحتوى والمصدر ثم اضغط زر الإنتاج</p>
              <p className="text-[10px] text-muted-foreground">القرار النهائي لك — لا نشر تلقائي · نجاح الرندر ليس موافقة على الجودة</p>
            </CardContent></Card>
          )}

          {!generating && error && (
            <Card className="border-rose-500/40 bg-rose-500/5"><CardContent className="py-5 flex flex-col items-center text-center gap-2">
              <AlertCircle className="w-7 h-7 text-rose-500" />
              <p className="text-sm text-rose-500 font-medium">فشل الإنتاج</p>
              <p className="text-xs text-muted-foreground max-w-md" dir="rtl">{error}</p>
            </CardContent></Card>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// hmr-trigger: mode grid shared across modes
