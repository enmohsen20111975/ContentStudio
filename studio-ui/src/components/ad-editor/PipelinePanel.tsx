'use client';
/**
 * PipelinePanel.tsx — لوحة خط الإنتاج المعتمد (3 خطوات — الصوت أخيراً).
 * ===================================================================
 * 0) التوليد التلقائي بنقرة واحدة: مشروع كامل من محتوى المنصة الحقيقي
 *    (رادار السيولة / التوصيات اليومية / الأخبار المحللة) — Auto-Storyboard
 *    بتوقيت محسوب من طول النص + CTA + إخلاء مسؤولية (لا بيانات وهمية — Rule 27).
 * 1) السكربت المكتوب + مسودة صامتة MP4 (mode='draft' — بلا صوت)
 * 2) التحرير CapCut-ستايل (الاستوديو فوق)
 * 3) الصوت أخيراً: محرك TTS + رندر MP4 نهائي (صوت + ترجمة متزامنة)
 * لا نشر تلقائي — التحميل قرار المستخدم.
 */
import React, { useState } from 'react';
import {
  FileText, Volume2, Loader2, AlertTriangle, Download, Check, Copy,
  Film, Wand2, Clapperboard, ImagePlus, Radar, Newspaper, TrendingUp, GraduationCap,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { buildScriptFromScenes, type AdProjectDoc } from '@/lib/ad-project';
import { VOICE_ENGINES } from './AssetRail';
import type { AutoTemplateId } from '@/lib/ad-autostoryboard';
import type { RenderResult } from './types';

interface PipelinePanelProps {
  doc: AdProjectDoc;
  rendering: boolean;
  result: RenderResult | null;
  renderError: string | null;
  onRender: (mode: 'video' | 'still' | 'draft') => void;
  onUpdateDoc: (patch: Partial<AdProjectDoc>) => void;
  previewFrame: number;
  autoGenerating?: boolean;
  onGenerateAuto?: (template: AutoTemplateId, market?: string) => void;
}

// قوالب التوليد التلقائي — ألوان المشروع المعتمدة فقط (Rule 30)
const AUTO_TEMPLATES: { id: AutoTemplateId; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'radar', label: 'رادار السيولة', icon: <Radar className="w-3.5 h-3.5" />, desc: 'أبرز الفرص الحية بأرقام المنصة' },
  { id: 'pick', label: 'التوصيات اليومية', icon: <TrendingUp className="w-3.5 h-3.5" />, desc: 'الدخول/الهدف/الوقف من الإشارات الفعالة' },
  { id: 'news', label: 'أهم الأخبار', icon: <Newspaper className="w-3.5 h-3.5" />, desc: 'العناوين المحللة من مصادر موثقة' },
  { id: 'edu', label: 'درس تعليمي', icon: <GraduationCap className="w-3.5 h-3.5" />, desc: '3 قواعد تداول في دقيقة' },
];

const AUTO_MARKETS = [
  { value: 'EGX', label: 'مصر' },
  { value: 'TADAWUL', label: 'السعودية' },
  { value: 'US', label: 'أمريكا' },
  { value: 'KSE', label: 'الكويت' },
  { value: 'QSE', label: 'قطر' },
  { value: 'CRYPTO', label: 'كريبتو' },
];

export function PipelinePanel(p: PipelinePanelProps) {
  const [copied, setCopied] = useState(false);
  const [autoTemplate, setAutoTemplate] = useState<AutoTemplateId>('radar');
  const [autoMarket, setAutoMarket] = useState('EGX');
  const rendering = p.rendering;
  const result = p.result;
  const generating = p.autoGenerating === true;
  const canGenerate = typeof p.onGenerateAuto === 'function';

  const copyCaption = () => {
    if (result?.caption) {
      navigator.clipboard.writeText(result.caption);
      setCopied(true);
      toast.success('تم نسخ النص');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="space-y-4">
      {/* ═══ التوليد التلقائي بنقرة واحدة (Auto-Content Pipeline) ═══ */}
      <Card className="border-teal-800/50 bg-gradient-to-l from-teal-950/40 to-zinc-950/40 ad-studio-surface-40">
        <CardContent className="pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
              <Wand2 className="w-4 h-4 text-teal-500" />
              التوليد التلقائي — فيديو كامل من محتوى المنصة الحقيقي
            </Label>
            <Badge variant="outline" className="text-[10px] border-teal-700/50 text-teal-300">Hook + مشاهد + CTA + كابشن</Badge>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {AUTO_TEMPLATES.map(t => (
              <button key={t.id} type="button" disabled={!canGenerate || generating}
                onClick={() => setAutoTemplate(t.id)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border px-3 py-2 text-right transition-colors disabled:opacity-50',
                  autoTemplate === t.id
                    ? 'border-teal-500 bg-teal-500/10 shadow-md'
                    : 'border-zinc-800 ad-studio-surface hover:bg-zinc-800/60',
                )}>
                <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                  <span className={autoTemplate === t.id ? 'text-teal-300' : 'text-zinc-400'}>{t.icon}</span>
                  {t.label}
                </span>
                <span className="text-[10px] text-zinc-500 leading-snug">{t.desc}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-zinc-800 ad-studio-surface overflow-hidden">
              {AUTO_MARKETS.map(m => (
                <button key={m.value} type="button" disabled={!canGenerate || generating}
                  onClick={() => setAutoMarket(m.value)}
                  className={cn(
                    'px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50',
                    autoMarket === m.value ? 'bg-teal-600/20 text-teal-300' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800',
                  )}>
                  {m.label}
                </button>
              ))}
            </div>
            <Button
              onClick={() => p.onGenerateAuto?.(autoTemplate, autoMarket)}
              disabled={!canGenerate || generating}
              size="sm"
              className="gap-1.5 text-xs bg-teal-600 hover:bg-teal-700 text-white">
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              {generating ? 'جارٍ بناء المشروع…' : 'إنشاء فيديو تلقائي من المحتوى'}
            </Button>
            <span className="text-[10px] text-zinc-500">
              الأرقام من البيانات الحية فقط — إن فَرَغَ المصدر لن يُبنى فيديو (لا بيانات وهمية)
            </span>
          </div>
        </CardContent>
      </Card>

      {/* شريط الخطوات */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {[
          { n: 1, label: 'السكربت + المسودة الصامتة', desc: 'اكتب السكربت وشاهد الفيديو بلا صوت' },
          { n: 2, label: 'التحرير (استوديو CapCut-ستايل)', desc: 'خط زمن + عناصر + تأثيرات — فوق' },
          { n: 3, label: 'الصوت أخيراً + الرندر النهائي', desc: 'توليد الصوت من السكربت المعتمد' },
        ].map(step => (
          <div key={step.n} className="flex items-start gap-2 rounded-xl border border-zinc-800 ad-studio-surface-50 px-3 py-2">
            <div className="w-7 h-7 rounded-full bg-teal-600 text-white flex items-center justify-center text-xs font-bold shrink-0">{step.n}</div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-zinc-100">{step.label}</p>
              <p className="text-[10px] text-zinc-500">{step.desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* الخطوة 1: السكربت + المسودة */}
        <Card className="border-teal-800/40 ad-studio-surface-40">
          <CardContent className="pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm flex items-center gap-1.5 text-zinc-200"><FileText className="w-4 h-4 text-teal-500" /> الخطوة 1 — السكربت المكتوب (مصدر الصوت لاحقاً)</Label>
              <Button variant="outline" size="sm" className="h-7 text-xs border-zinc-800 text-zinc-300"
                onClick={() => {
                  const script = buildScriptFromScenes(p.doc);
                  if (!script.trim()) { toast.error('لا توجد نصوص في المشاهد — أضف نصاً أولاً'); return; }
                  p.onUpdateDoc({ voiceoverText: script });
                  toast.success('تم بناء السكربت من نصوص المشاهد — عدّله كما تريد');
                }}>
                <Wand2 className="w-3 h-3" /> بناء السكربت من المشاهد
              </Button>
            </div>
            <Textarea dir="rtl" rows={4} className="text-xs ad-studio-bg border-zinc-800 text-zinc-100"
              placeholder="اكتب السكربت الذي سيقرأه محرك الصوت في الخطوة 3 — أو اضغط «بناء السكربت من المشاهد» ثم عدّل…"
              value={p.doc.voiceoverText} onChange={e => p.onUpdateDoc({ voiceoverText: e.target.value })} />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => p.onRender('draft')} disabled={rendering} variant="outline" size="sm" className="gap-1.5 text-xs border-zinc-800 text-zinc-200">
                {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                إنتاج مسودة صامتة MP4 (بلا صوت — للمراجعة)
              </Button>
              {result?.draft && result.script && (
                <Badge variant="outline" className="text-[10px] gap-1 border-teal-700/50 text-teal-300"><Check className="w-3 h-3" /> مسودة جاهزة — عدّل ثم انتقل للخطوة 3</Badge>
              )}
            </div>
          </CardContent>
        </Card>

        {/* الخطوة 3: الصوت أخيراً */}
        <Card className="border-emerald-800/40 ad-studio-surface-40">
          <CardContent className="pt-4 space-y-2.5">
            <Label className="text-sm flex items-center gap-1.5 text-zinc-200"><Volume2 className="w-4 h-4 text-emerald-500" /> الخطوة 3 — الصوت أخيراً ثم الرندر النهائي</Label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-400">محرّك الصوت (إلزامي للفيديو النهائي — لا تحوّل تلقائي)</Label>
                <p className="text-xs font-bold text-teal-300">
                  {VOICE_ENGINES.find(v => v.value === (p.doc.voice || 'habibi-eg'))?.label || p.doc.voice}
                </p>
                <p className="text-[10px] text-zinc-500">تغيير المحرك من تبويب «الصوت» في السكة اليسرى أو المفتش الأيمن.</p>
              </div>
              <div className="flex items-end gap-2">
                <Button onClick={() => p.onRender('video')} disabled={rendering} size="lg"
                  className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex-1">
                  {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
                  {rendering ? 'جارٍ الإنتاج…' : 'رندر نهائي MP4 (صوت + ترجمة)'}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => p.onRender('still')} disabled={rendering} variant="outline" size="sm" className="gap-1.5 text-xs border-zinc-800 text-zinc-300">
                {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                صورة PNG (فريم المعاينة {p.previewFrame})
              </Button>
              {result?.downloadUrl && (
                <a href={result.downloadUrl} download={result.filename}>
                  <Button variant="outline" size="sm" className="gap-1.5 text-xs border-zinc-800 text-zinc-300">
                    <Download className="w-3.5 h-3.5" /> تحميل {result.filename?.endsWith('.png') ? 'PNG' : result.draft ? 'المسودة MP4' : 'MP4 النهائي'}
                  </Button>
                </a>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {rendering && (
        <Card className="border-dashed border-zinc-800 ad-studio-surface-30"><CardContent className="py-6 flex flex-col items-center text-center gap-2">
          <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
          <p className="text-sm text-zinc-400">
            {result?.draft ? 'جارٍ رندر المسودة الصامتة محلياً…' : 'جارٍ توليد الصوت ثم رندر MP4 النهائي محلياً…'}
          </p>
          <p className="text-[10px] text-zinc-500">الإنتاج محلي على اللابتوب — لا نشر تلقائي</p>
        </CardContent></Card>
      )}

      {!rendering && result && result.ok && (
        <div className="space-y-3">
          <div className="rounded-xl overflow-hidden bg-black/60 max-w-sm mx-auto border border-zinc-800">
            {result.filename?.endsWith('.png')
              ? <img src={result.downloadUrl} alt="الصورة المنتجة" className="w-full h-auto" />
              : <video controls className="w-full max-h-[420px]" src={result.downloadUrl} />}
          </div>
          {result.caption && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-xs text-zinc-300">نص البوست</Label>
                <Button variant="ghost" size="sm" onClick={copyCaption} className="gap-1 h-7 text-xs text-zinc-300">
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} نسخ</Button>
              </div>
              <textarea readOnly value={result.caption} rows={4} className="w-full text-xs ad-studio-surface-60 rounded p-2 resize-none border border-zinc-800 text-zinc-200" dir="rtl" />
            </div>
          )}
          <p className="text-[11px] text-zinc-500 text-center">راجع الناتج قبل القبول — التحميل قرارك وحدك</p>
        </div>
      )}

      {!rendering && p.renderError && (
        <Card className="border-rose-800/50 bg-rose-500/5"><CardContent className="py-4 flex flex-col items-center text-center gap-1.5">
          <AlertTriangle className="w-6 h-6 text-rose-500" />
          <p className="text-sm text-rose-400 font-medium">فشل الإنتاج</p>
          <p className="text-xs text-zinc-400 max-w-md">{p.renderError}</p>
        </CardContent></Card>
      )}
    </div>
  );
}
