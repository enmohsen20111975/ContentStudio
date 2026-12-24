'use client';
/**
 * AssetRail.tsx — السكة اليسرى: مكتبة الوسائط + النصوص + الصوت + الموسيقى + القوالب.
 * ================================================================
 * تخطيط CapCut-ستايل: كل ما يُضاف للمشهد يبدأ من هنا (نقر = إضافة/تعيين).
 * الرفع يمر عبر /api/admin/remotion-studio/assets (admin-gated + laptop-only).
 */
import React, { useRef } from 'react';
import {
  Upload, Loader2, Trash2, Music, X, Type, Volume2, ImageIcon, LayoutTemplate,
  Radar, TrendingUp, Megaphone, PenTool, Plus, Wand2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  createTextElement, createWhiteboardScene, createScene,
  type AdProjectDoc, type AdTextElement,
} from '@/lib/ad-project';
import type { AssetItem, RailTab } from './types';
import type { AutoTemplateId } from '@/lib/ad-autostoryboard';

// محركات الصوت — نفس قائمة خط الإنتاج (لا تحويل تلقائي)
export const VOICE_ENGINES = [
  { value: 'habibi-eg', label: 'Habibi مصري (محلي)' },
  { value: 'ar-EG-ShakirNeural', label: 'شاكر (مصري — Edge)' },
  { value: 'ar-EG-SalmaNeural', label: 'سلمى (مصرية — Edge)' },
];

const RAIL_TABS: { id: RailTab; label: string; icon: React.ReactNode }[] = [
  { id: 'assets', label: 'الوسائط', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: 'text', label: 'نصوص', icon: <Type className="w-3.5 h-3.5" /> },
  { id: 'voice', label: 'الصوت', icon: <Volume2 className="w-3.5 h-3.5" /> },
  { id: 'music', label: 'موسيقى', icon: <Music className="w-3.5 h-3.5" /> },
  { id: 'templates', label: 'قوالب', icon: <LayoutTemplate className="w-3.5 h-3.5" /> },
];

// ── قوالب نصوص جاهزة (عربية RTL) ─────────────────────────────────────
const TEXT_PRESETS: { label: string; make: () => Partial<AdTextElement> }[] = [
  { label: 'عنوان رئيسي', make: () => ({ text: 'العنوان الرئيسي', fontSize: 72, fontWeight: 900, align: 'center', y: 300, color: '#ffffff' }) },
  { label: 'سطر فرعي', make: () => ({ text: 'سطر توضيحي قصير', fontSize: 38, fontWeight: 600, align: 'center', y: 500, color: '#94a3b8', delay: 8 }) },
  { label: 'شارة CTA', make: () => ({ text: 'جرّب مجاناً الآن', fontSize: 44, fontWeight: 800, align: 'center', y: 1500, color: '#ffffff', bg: '#0d9488', padding: 28, radius: 24 }) },
  { label: 'رقم إحصائي', make: () => ({ text: '+38% عائد موثّق', fontSize: 64, fontWeight: 900, align: 'center', y: 800, color: '#34d399', entrance: 'pop', delay: 4 }) },
  { label: 'تنبيه مخاطر', make: () => ({ text: 'هذا محتوى تحليلي وليس توصية', fontSize: 26, fontWeight: 600, align: 'center', y: 1780, color: '#fbbf24' }) },
  { label: 'آلة كاتبة (لوح أبيض)', make: () => ({ text: 'الفكرة تُكتب هنا...', fontSize: 56, fontWeight: 800, align: 'right', y: 300, color: '#0f172a', entrance: 'typewriter' }) },
];

// ── قوالب افتتاحية (بدون بيانات مختلقة — بنية جاهزة فقط) ─────────────
const TEMPLATES: {
  id: string; label: string; icon: React.ReactNode; desc: string;
  build: () => AdProjectDoc['scenes'];
}[] = [
  {
    id: 'radar', label: 'افتتاحية رادار السيولة', icon: <Radar className="w-4 h-4" />,
    desc: 'مشهدان: عنوان + لقطة شاشة الرادار',
    build: () => [
      createScene({
        background: '#060d18', backgroundGradient: '#0f172a', durationInFrames: 90,
        elements: [
          createTextElement({ text: 'رادار السيولة — أقوى الفرص اليوم', fontSize: 64, fontWeight: 900, align: 'center', y: 340 }),
          createTextElement({ text: 'فحص شامل للسوق في دقيقة', fontSize: 36, fontWeight: 600, color: '#94a3b8', align: 'center', y: 520, delay: 10 }),
        ],
      }),
      createScene({
        background: '#0a0f1a', durationInFrames: 120,
        elements: [
          createTextElement({ text: 'نتائج الفحص الفعلية من المنصة', fontSize: 40, fontWeight: 800, align: 'center', y: 200 }),
          { type: 'image', src: '', x: 90, y: 340, width: 900, height: 1300, fit: 'cover', radius: 20, entrance: 'fade', delay: 6, shadow: true },
        ],
      }),
    ],
  },
  {
    id: 'trade', label: 'توثيق صفقة رابحة', icon: <TrendingUp className="w-4 h-4" />,
    desc: 'دخول/خروج/عائد — عناصر جاهزة للتعبئة',
    build: () => [
      createScene({
        background: '#05140f', backgroundGradient: '#0a1f16', durationInFrames: 150,
        elements: [
          createTextElement({ text: 'صفقة موثّقة من السجل الفعلي', fontSize: 60, fontWeight: 900, align: 'center', y: 300 }),
          createTextElement({ text: 'الدخول: —', fontSize: 46, fontWeight: 800, align: 'center', y: 700, color: '#34d399', delay: 10 }),
          createTextElement({ text: 'الخروج: —', fontSize: 46, fontWeight: 800, align: 'center', y: 850, color: '#34d399', delay: 20 }),
          createTextElement({ text: 'العائد: —%', fontSize: 72, fontWeight: 900, align: 'center', y: 1020, color: '#fbbf24', entrance: 'pop', delay: 30 }),
          createTextElement({ text: 'الأرقام من سجل الصفقات — ليست توصية', fontSize: 26, fontWeight: 600, align: 'center', y: 1760, color: '#fbbf24', delay: 40 }),
        ],
      }),
    ],
  },
  {
    id: 'promo', label: 'إعلان CTA سريع', icon: <Megaphone className="w-4 h-4" />,
    desc: 'خطّاف + فائدة + دعوة لاتخاذ إجراء',
    build: () => [
      createScene({
        background: '#0d0b06', backgroundGradient: '#1c1508', durationInFrames: 90,
        elements: [
          createTextElement({ text: 'توقّف عن التخمين في السوق', fontSize: 68, fontWeight: 900, align: 'center', y: 420, entrance: 'zoom-in' }),
          createTextElement({ text: 'تحليل يومي بالبيانات لا بالعواطف', fontSize: 40, fontWeight: 700, color: '#e7e5e4', align: 'center', y: 640, delay: 12 }),
          createTextElement({ text: 'invist.m2y.net', fontSize: 54, fontWeight: 900, align: 'center', y: 900, color: '#2dd4bf', bg: '#134e4a', padding: 26, radius: 20, entrance: 'pop', delay: 24 }),
        ],
      }),
    ],
  },
  {
    id: 'whiteboard', label: 'درس لوح أبيض', icon: <PenTool className="w-4 h-4" />,
    desc: 'مشهد whiteboard جاهز — آلة كاتبة + رسمة',
    build: () => [createWhiteboardScene({ heading: 'الدرس الأول: قراءة الحجم' })],
  },
];

interface AssetRailProps {
  tab: RailTab;
  onTabChange: (t: RailTab) => void;
  assets: AssetItem[];
  studioAssets: AssetItem[];
  uploading: boolean;
  onUploadFile: (f: File) => void;
  onDeleteAsset: (name: string) => void;
  onPickImage: (src: string) => void;
  doc: AdProjectDoc;
  onSetMusic: (src: string) => void;
  onUpdateMusic: (patch: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => void;
  onRemoveMusic: () => void;
  onVoiceChange: (voice: string) => void;
  onAddTextPreset: (partial: Partial<AdTextElement>) => void;
  onApplyTemplate: (scenes: AdProjectDoc['scenes']) => void;
  /** قوالب تلقائية من بيانات المنصة الحية (Auto-Content Pipeline) */
  onApplyAutoTemplate?: (template: AutoTemplateId) => void;
  autoGenerating?: boolean;
}

export function AssetRail(p: AssetRailProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const imageAssets = p.assets.filter(a => a.media === 'image');
  const audioAssets = p.assets.filter(a => a.media === 'audio');

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* تبويبات السكة */}
      <div className="grid grid-cols-5 border-b border-zinc-800 ad-studio-bg-soft shrink-0">
        {RAIL_TABS.map(t => (
          <button key={t.id} title={t.label}
            onClick={() => p.onTabChange(t.id)}
            className={cn(
              'flex flex-col items-center gap-0.5 py-2 text-[9px] font-medium transition-colors',
              p.tab === t.id ? 'text-teal-400 bg-teal-500/10' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60',
            )}>
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3" dir="rtl">
        {/* ── الوسائط ── */}
        {p.tab === 'assets' && (
          <>
            <label className={cn(
              'flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 py-2.5 cursor-pointer hover:bg-zinc-800/50 transition-colors text-[11px] text-zinc-300',
              p.uploading && 'opacity-50 pointer-events-none',
            )}>
              {p.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {p.uploading ? 'جارٍ الرفع…' : 'رفع صورة / صوت'}
              <input ref={fileInputRef} type="file" accept=".png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.ogg" className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) p.onUploadFile(f);
                  e.currentTarget.value = '';
                }} />
            </label>
            <p className="text-[9px] text-zinc-500 leading-relaxed">
              صور ≤ 8MB — صوت ≤ 25MB. النقر على صورة يعيّنها للعنصر المحدد أو يضيف صورة جديدة؛ النقر على ملف صوت يجعله موسيقى خلفية.
            </p>
            <div>
              <p className="text-[10px] font-bold text-zinc-400 mb-1.5">صورك ({imageAssets.length})</p>
              {imageAssets.length === 0 ? (
                <p className="text-[10px] text-zinc-500 text-center py-2">لا صور مرفوعة بعد</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {imageAssets.map(a => (
                    <div key={a.name} className="group relative rounded-md border border-zinc-800 overflow-hidden">
                      <button className="w-full aspect-square bg-zinc-800/40" onClick={() => p.onPickImage(a.src)}>
                        <img src={a.src} alt={a.name} className="w-full h-full object-cover" />
                      </button>
                      <button title="حذف" onClick={() => p.onDeleteAsset(a.name)}
                        className="absolute top-0.5 end-0.5 p-0.5 rounded bg-black/70 text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity">
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="text-[10px] font-bold text-zinc-400 mb-1.5">أصول الاستوديو الجاهزة ({p.studioAssets.length}) — لقطات المنصة والشعار</p>
              {p.studioAssets.length === 0 ? (
                <p className="text-[10px] text-zinc-500 text-center py-2">لا أصول متاحة — استخدم «التقاط شاشة المنصة» من مركز التسويق</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {p.studioAssets.map(a => (
                    <div key={a.name} className="rounded-md border border-zinc-800 overflow-hidden">
                      <button className="w-full aspect-square bg-zinc-800/40" onClick={() => p.onPickImage(a.src)}>
                        <img src={a.src} alt={a.name} className="w-full h-full object-cover" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ── النصوص ── */}
        {p.tab === 'text' && (
          <>
            <p className="text-[10px] text-zinc-500">اضغط قالباً لإضافته للمشهد الحالي — كل الخصائص تُعدّل من المفتش الأيمن.</p>
            <div className="space-y-1.5">
              {TEXT_PRESETS.map(pr => (
                <button key={pr.label}
                  onClick={() => p.onAddTextPreset(pr.make())}
                  className="w-full flex items-center gap-2 rounded-lg border border-zinc-800 ad-studio-surface-60 px-2.5 py-2 text-[11px] text-zinc-200 hover:border-teal-600/50 hover:bg-zinc-800/60 transition-colors text-right">
                  <Type className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                  <span className="truncate">{pr.label}</span>
                  <Plus className="w-3 h-3 ms-auto text-zinc-500" />
                </button>
              ))}
            </div>
          </>
        )}

        {/* ── الصوت (TTS) ── */}
        {p.tab === 'voice' && (
          <div className="space-y-2.5">
            <p className="text-[10px] text-zinc-500 leading-relaxed">
              محرك التعليق الصوتي — يُستخدم في الخطوة 3 (الصوت أخيراً). النص يُدار من لوحة السكربت أسفل الاستوديو.
            </p>
            {VOICE_ENGINES.map(v => (
              <button key={v.value}
                onClick={() => p.onVoiceChange(v.value)}
                className={cn(
                  'w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] transition-colors text-right',
                  (p.doc.voice || 'habibi-eg') === v.value
                    ? 'border-teal-600/60 bg-teal-500/10 text-teal-300'
                    : 'border-zinc-800 ad-studio-surface-60 text-zinc-300 hover:bg-zinc-800/60',
                )}>
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>{v.label}</span>
                {(p.doc.voice || 'habibi-eg') === v.value && <Badge className="ms-auto text-[9px] bg-teal-600/20 text-teal-300 border-0">مُختار</Badge>}
              </button>
            ))}
          </div>
        )}

        {/* ── الموسيقى ── */}
        {p.tab === 'music' && (
          <div className="space-y-3">
            {p.doc.music ? (
              <div className="rounded-lg border border-teal-700/40 bg-teal-500/5 p-2.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Music className="w-3.5 h-3.5 text-teal-400" />
                  <p className="text-[11px] font-bold text-teal-300 truncate" dir="ltr">{p.doc.music.src.split('/').pop()}</p>
                  <Button variant="ghost" size="sm" className="ms-auto h-6 w-6 p-0 text-rose-400 hover:text-rose-300" onClick={p.onRemoveMusic} title="إزالة الموسيقى">
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                    <Label className="text-[10px]">مستوى الصوت</Label>
                    <span dir="ltr">{Math.round((p.doc.music.volume ?? 0.15) * 100)}%</span>
                  </div>
                  <Slider value={[(p.doc.music.volume ?? 0.15) * 100]} min={1} max={25} step={1}
                    onValueChange={([v]) => p.onUpdateMusic({ volume: v / 100 })} />
                  <p className="text-[9px] text-zinc-500 mt-0.5">السقف 25% لحماية وضوح التعليق الصوتي.</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <Label className="text-[10px]">تلاشٍ دخول</Label>
                      <span dir="ltr">{p.doc.music.fadeInSec ?? 0}s</span>
                    </div>
                    <Slider value={[p.doc.music.fadeInSec ?? 0]} min={0} max={8} step={0.5}
                      onValueChange={([v]) => p.onUpdateMusic({ fadeInSec: v })} />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <Label className="text-[10px]">تلاشٍ خروج</Label>
                      <span dir="ltr">{p.doc.music.fadeOutSec ?? 0}s</span>
                    </div>
                    <Slider value={[p.doc.music.fadeOutSec ?? 0]} min={0} max={8} step={0.5}
                      onValueChange={([v]) => p.onUpdateMusic({ fadeOutSec: v })} />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-zinc-500">لا موسيقى — اضغط ملفاً صوتياً من القائمة لجعله موسيقى خلفية.</p>
            )}
            <div>
              <p className="text-[10px] font-bold text-zinc-400 mb-1.5">مكتبة الصوت ({audioAssets.length})</p>
              {audioAssets.length === 0 ? (
                <p className="text-[10px] text-zinc-500 text-center py-2">لا ملفات صوت — ارفع MP3/WAV من تبويب الوسائط</p>
              ) : (
                <div className="space-y-1">
                  {audioAssets.map(a => (
                    <button key={a.name}
                      onClick={() => p.onSetMusic(a.src)}
                      className={cn(
                        'w-full flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[10px] transition-colors',
                        p.doc.music?.src === a.src
                          ? 'border-teal-600/60 bg-teal-500/10 text-teal-300'
                          : 'border-zinc-800 ad-studio-surface-60 text-zinc-300 hover:bg-zinc-800/60',
                      )}>
                      <Music className="w-3 h-3 shrink-0" />
                      <span className="truncate" dir="ltr">{a.name}</span>
                      <span className="ms-auto text-[9px] text-zinc-500">{Math.round(a.size / 1024)}KB</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className={cn(
              'flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 py-2 cursor-pointer hover:bg-zinc-800/50 transition-colors text-[11px] text-zinc-300',
              p.uploading && 'opacity-50 pointer-events-none',
            )}>
              {p.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              رفع ملف صوتي (MP3/WAV — ≤ 25MB)
              <input ref={audioInputRef} type="file" accept=".mp3,.wav,.m4a,.ogg" className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) {
                    if (!/\.(mp3|wav|m4a|ogg)$/i.test(f.name)) { toast.error('الملف ليس صوتاً — المسموح MP3/WAV/M4A/OGG'); e.currentTarget.value = ''; return; }
                    p.onUploadFile(f);
                  }
                  e.currentTarget.value = '';
                }} />
            </label>
          </div>
        )}

        {/* ── القوالب ── */}
        {p.tab === 'templates' && (
          <div className="space-y-1.5">
            {/* قوالب تلقائية من بيانات المنصة الحية (Auto-Content Pipeline) */}
            {typeof p.onApplyAutoTemplate === 'function' && (
              <div className="space-y-1.5 rounded-lg border border-teal-800/50 bg-teal-950/20 p-2">
                <p className="text-[10px] font-bold text-teal-300 flex items-center gap-1">
                  <Wand2 className="w-3 h-3" /> قوالب تلقائية من محتوى المنصة الحقيقي
                </p>
                {([
                  { id: 'radar' as AutoTemplateId, label: 'رادار السيولة (حية)', desc: 'الفرص الحية بأرقامها الفعلية' },
                  { id: 'pick' as AutoTemplateId, label: 'التوصيات اليومية (حية)', desc: 'دخول/هدف/وقف من الإشارات' },
                  { id: 'news' as AutoTemplateId, label: 'أهم الأخبار (حية)', desc: 'عناوين محللة من news.db' },
                  { id: 'edu' as AutoTemplateId, label: 'درس تعليمي', desc: '3 قواعد تداول في دقيقة' },
                ]).map(t => (
                  <button key={t.id} disabled={p.autoGenerating === true}
                    onClick={() => p.onApplyAutoTemplate?.(t.id)}
                    className="w-full flex items-start gap-2 rounded-lg border border-teal-800/40 ad-studio-surface-60 px-2.5 py-2 text-right hover:border-teal-500 hover:bg-teal-900/20 transition-colors disabled:opacity-50">
                    <span className="text-teal-400 mt-0.5"><Wand2 className="w-3.5 h-3.5" /></span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-bold text-zinc-200">{t.label}</span>
                      <span className="block text-[9px] text-zinc-500">{t.desc}</span>
                    </span>
                    {p.autoGenerating === true && <Loader2 className="w-3 h-3 animate-spin text-teal-400 mr-auto mt-1" />}
                  </button>
                ))}
              </div>
            )}
            <p className="text-[10px] text-zinc-500">قوالب بنية جاهزة (بلا بيانات مختلقة) — تعيد بناء المشاهد.</p>
            {TEMPLATES.map(t => (
              <button key={t.id}
                onClick={() => p.onApplyTemplate(t.build())}
                className="w-full flex items-start gap-2 rounded-lg border border-zinc-800 ad-studio-surface-60 px-2.5 py-2 text-right hover:border-teal-600/50 hover:bg-zinc-800/60 transition-colors">
                <span className="text-teal-500 mt-0.5">{t.icon}</span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-zinc-200">{t.label}</span>
                  <span className="block text-[9px] text-zinc-500">{t.desc}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
