'use client';
/**
 * InspectorPanel.tsx — المفتش الأيمن: خصائص العنصر المحدد / المشهد / الموسيقى.
 * ==========================================================================
 * محرر خصائص كامل بنفس قدرات المحرر الأصلي: نص (خط/لون/خلفية/محاذاة/حركة)،
 * صورة (مصدر/أبعاد/fit/إطار/شارة)، رسمة يدوية (شكل/قلم/بذرة)، مشهد (خلفية/مدة/
 * whiteboard/عناصر)، موسيقى (مستوى/تلاشٍ). RTL بالكامل.
 */
import React from 'react';
import {
  Type, ImagePlus, PenTool, Trash2, ChevronUp, ChevronDown, Sparkles, Music, Volume2, BarChart3,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { buildSketchPaths } from '../../../../../remotion-studio/src/lib/sketchShapes';
import {
  AD_CANVAS, FONT_FAMILIES, ENTRANCES, SKETCH_SHAPE_OPTIONS, isDataWidgetElement,
  type AdElement, type AdTextElement, type AdImageElement, type AdSketchElement,
  type AdProjectDoc, type AdScene, type SketchShape, type AdElementEntrance,
  type AdDataWidgetType, DATA_WIDGET_LABELS_AR,
} from '@/lib/ad-project';
import { DataWidgetInspector } from './DataWidgetInspector';
import { VOICE_ENGINES } from './AssetRail';
import type { InspectorTab, StudioSelection } from './types';

// ── Number field صغير ────────────────────────────────────────────────
export const NumField: React.FC<{
  label: string; value: number | undefined; onChange: (v: number | undefined) => void;
  min?: number; max?: number; step?: number; placeholder?: number;
}> = ({ label, value, onChange, min, max, step = 1, placeholder }) => (
  <div className="space-y-1">
    <Label className="text-[10px] text-zinc-400">{label}</Label>
    <Input type="number" dir="ltr" className="h-7 text-xs ad-studio-surface border-zinc-800 text-zinc-100"
      value={value ?? ''} min={min} max={max} step={step}
      placeholder={placeholder != null ? String(placeholder) : ''}
      onChange={e => {
        const raw = e.target.value;
        if (raw === '') { onChange(undefined); return; }
        const n = Number(raw);
        if (Number.isFinite(n)) onChange(n);
      }} />
  </div>
);

const ColorField: React.FC<{ label: string; value: string | undefined; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <div className="space-y-1">
    <Label className="text-[10px] text-zinc-400">{label}</Label>
    <input type="color" dir="ltr" value={value || '#ffffff'}
      className="h-7 w-full rounded border border-zinc-800 cursor-pointer ad-studio-surface"
      onChange={e => onChange(e.target.value)} />
  </div>
);

interface InspectorPanelProps {
  tab: InspectorTab;
  onTabChange: (t: InspectorTab) => void;
  doc: AdProjectDoc;
  selection: StudioSelection;
  onUpdateElement: (patch: Partial<AdElement>) => void;
  onUpdateScene: (patch: Partial<AdScene>) => void;
  onUpdateMusic: (patch: { volume?: number; fadeInSec?: number; fadeOutSec?: number }) => void;
  onRemoveMusic: () => void;
  onDeleteElement: () => void;
  onMoveElement: (dir: -1 | 1) => void;
  onPickAssetImage: () => void;
  onSelectElement: (elIdx: number) => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddSketch: (shape?: SketchShape) => void;
  onAddWhiteboardScene: () => void;
  onAddScene: () => void;
  onConvertWhiteboard: () => void;
  onVoiceChange: (v: string) => void;
}

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'element', label: 'العنصر' },
  { id: 'scene', label: 'المشهد' },
  { id: 'music', label: 'الصوتيات' },
];

export function InspectorPanel(p: InspectorPanelProps) {
  const scene: AdScene | undefined = p.doc.scenes[Math.min(p.selection.sceneIdx, Math.max(0, p.doc.scenes.length - 1))];
  const el: AdElement | null = (scene && p.selection.elIdx != null && scene.elements[p.selection.elIdx]) || null;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="grid grid-cols-3 border-b border-zinc-800 shrink-0">
        {TABS.map(t => (
          <button key={t.id} onClick={() => p.onTabChange(t.id)}
            className={cn(
              'py-2 text-[11px] font-medium transition-colors',
              p.tab === t.id ? 'text-teal-300 border-b-2 border-teal-500' : 'text-zinc-400 hover:text-zinc-200',
            )}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3" dir="rtl">
        {/* ── العنصر ── */}
        {p.tab === 'element' && (
          !el ? (
            <div className="text-center py-10 text-xs text-zinc-500 space-y-2">
              <Sparkles className="w-5 h-5 mx-auto text-teal-500" />
              <p>اختر عنصراً من قائمة المشهد<br />أو أضف عنصراً من السكة اليسرى</p>
            </div>
          ) : isDataWidgetElement(el) ? <DataWidgetInspector el={el} onUpdateElement={p.onUpdateElement} onDeleteElement={p.onDeleteElement} onMoveElement={p.onMoveElement} /> : (
            <ElementInspector
              el={el}
              scene={scene}
              selection={p.selection}
              onUpdateElement={p.onUpdateElement}
              onDeleteElement={p.onDeleteElement}
              onMoveElement={p.onMoveElement}
              onPickAssetImage={p.onPickAssetImage}
            />
          )
        )}

        {/* ── المشهد ── */}
        {p.tab === 'scene' && (
          !scene ? (
            <p className="text-xs text-zinc-500 text-center py-6">أضف مشهداً أولاً</p>
          ) : (
            <SceneInspector
              scene={scene}
              sceneIdx={p.selection.sceneIdx}
              elIdx={p.selection.elIdx}
              doc={p.doc}
              onUpdateScene={p.onUpdateScene}
              onConvertWhiteboard={p.onConvertWhiteboard}
              onSelectElement={p.onSelectElement}
              onAddText={p.onAddText}
              onAddImage={p.onAddImage}
              onAddSketch={p.onAddSketch}
              onAddWhiteboardScene={p.onAddWhiteboardScene}
              onAddScene={p.onAddScene}
            />
          )
        )}

        {/* ── الصوتيات (موسيقى + تعليق صوتي) ── */}
        {p.tab === 'music' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <Label className="text-xs flex items-center gap-1.5 text-zinc-300"><Volume2 className="w-3.5 h-3.5 text-teal-500" /> التعليق الصوتي (TTS)</Label>
              <div className="space-y-1">
                <Label className="text-[10px] text-zinc-400">المحرك — يُستخدم عند الرندر النهائي (الخطوة 3)</Label>
                <Select value={p.doc.voice || 'habibi-eg'} onValueChange={p.onVoiceChange}>
                  <SelectTrigger className="h-8 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>{VOICE_ENGINES.map(v => <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <p className="text-[10px] text-zinc-500">نص التعليق يُكتب في لوحة السكربت (أسفل الاستوديو) — الصوت آخر خطوة في خط الإنتاج.</p>
            </div>

            <div className="h-px bg-zinc-800" />

            <div className="space-y-2.5">
              <Label className="text-xs flex items-center gap-1.5 text-zinc-300"><Music className="w-3.5 h-3.5 text-teal-500" /> الموسيقى الخلفية</Label>
              {p.doc.music ? (
                <>
                  <p className="text-[10px] text-zinc-400 truncate" dir="ltr">{p.doc.music.src}</p>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                      <Label className="text-[10px]">مستوى الصوت</Label>
                      <span dir="ltr">{Math.round((p.doc.music.volume ?? 0.15) * 100)}%</span>
                    </div>
                    <Slider value={[(p.doc.music.volume ?? 0.15) * 100]} min={1} max={25} step={1}
                      onValueChange={([v]) => p.onUpdateMusic({ volume: v / 100 })} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <NumField label="تلاشٍ دخول (ث)" value={p.doc.music.fadeInSec} min={0} max={10} step={0.5}
                      onChange={v => p.onUpdateMusic({ fadeInSec: v })} />
                    <NumField label="تلاشٍ خروج (ث)" value={p.doc.music.fadeOutSec} min={0} max={10} step={0.5}
                      onChange={v => p.onUpdateMusic({ fadeOutSec: v })} />
                  </div>
                  <Button variant="outline" size="sm" className="w-full text-[11px] border-rose-800 text-rose-400 hover:bg-rose-500/10"
                    onClick={p.onRemoveMusic}>
                    <Trash2 className="w-3 h-3" /> إزالة الموسيقى
                  </Button>
                  <p className="text-[9px] text-zinc-500">لإضافة موسيقى: ارفع ملفاً صوتياً من تبويب «موسيقى» في السكة اليسرى.</p>
                </>
              ) : (
                <p className="text-[11px] text-zinc-500">لا موسيقى في المشروع — أضفها من تبويب «موسيقى» في السكة اليسرى.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── مفتش العنصر ──────────────────────────────────────────────────────
function ElementInspector(p: {
  el: AdElement;
  scene: AdScene | undefined;
  selection: StudioSelection;
  onUpdateElement: (patch: Partial<AdElement>) => void;
  onDeleteElement: () => void;
  onMoveElement: (dir: -1 | 1) => void;
  onPickAssetImage: () => void;
}) {
  const el = p.el;
  const up = p.onUpdateElement;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-300">
          {el.type === 'text' ? <Type className="w-3 h-3 me-1" />
            : el.type === 'sketch' ? <PenTool className="w-3 h-3 me-1" />
            : <ImagePlus className="w-3 h-3 me-1" />}
          {el.type === 'text' ? 'نص' : el.type === 'sketch' ? 'رسمة يدوية' : 'صورة'}
        </Badge>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-zinc-400" title="إلى الخلف" onClick={() => p.onMoveElement(-1)}><ChevronUp className="w-3.5 h-3.5" /></Button>
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-zinc-400" title="إلى الأمام (فوق)" onClick={() => p.onMoveElement(1)}><ChevronDown className="w-3.5 h-3.5" /></Button>
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-rose-400" title="حذف" onClick={p.onDeleteElement}><Trash2 className="w-3.5 h-3.5" /></Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumField label="الموضع X" value={el.x} onChange={v => up({ x: v ?? 0 })} />
        <NumField label="الموضع Y" value={el.y} onChange={v => up({ y: v ?? 0 })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="الشفافية (0-1)" value={el.opacity} min={0} max={1} step={0.05} onChange={v => up({ opacity: v } as Partial<AdElement>)} />
        {(el.type === 'text' || el.type === 'image') && (
          <NumField label="الدوران (درجة)" value={el.rotation} min={-180} max={180} onChange={v => up({ rotation: v } as Partial<AdElement>)} />
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-[10px] text-zinc-400">حركة الدخول</Label>
          <Select value={el.entrance || 'none'} onValueChange={v => up({ entrance: v as AdElementEntrance } as Partial<AdElement>)}>
            <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
            <SelectContent>{ENTRANCES.map(en => <SelectItem key={en.value} value={en.value}>{en.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <NumField label="تأخير الظهور (فريم)" value={el.delay} min={0} max={600} onChange={v => up({ delay: v } as Partial<AdElement>)} />
      </div>
      {(el.type === 'text' || el.type === 'image') && (
        <div className="flex items-center justify-between rounded-lg border border-zinc-800 px-2.5 py-1.5">
          <Label className="text-[11px] text-zinc-300">ظل للعنصر</Label>
          <Switch checked={el.shadow ?? (el.type === 'image')} className="data-[state=checked]:bg-teal-600"
            onCheckedChange={v => up({ shadow: v } as Partial<AdElement>)} />
        </div>
      )}

      {el.type === 'text' && (() => {
        const t = el as AdTextElement;
        return (
          <>
            <div className="space-y-1">
              <Label className="text-[10px] text-zinc-400">النص (Enter = سطر جديد)</Label>
              <Textarea dir="rtl" rows={3} className="text-xs ad-studio-surface border-zinc-800 text-zinc-100" value={t.text}
                onChange={e => up({ text: e.target.value } as Partial<AdTextElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="حجم الخط" value={t.fontSize} min={8} max={300} onChange={v => up({ fontSize: v ?? 48 } as Partial<AdTextElement>)} />
              <NumField label="وزن الخط (100-900)" value={t.fontWeight} min={100} max={900} step={100} onChange={v => up({ fontWeight: v } as Partial<AdTextElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[10px] text-zinc-400">الخط</Label>
                <Select value={t.fontFamily || FONT_FAMILIES[0].value} onValueChange={v => up({ fontFamily: v } as Partial<AdTextElement>)}>
                  <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>{FONT_FAMILIES.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] text-zinc-400">المحاذاة</Label>
                <div className="flex gap-1">
                  {(['right', 'center', 'left'] as const).map(a => (
                    <Button key={a} variant={t.align === a ? 'default' : 'outline'} size="sm"
                      className={cn('h-7 flex-1 px-0 text-[10px]', t.align === a ? 'bg-teal-600 hover:bg-teal-700' : 'border-zinc-800 text-zinc-300')}
                      onClick={() => up({ align: a } as Partial<AdTextElement>)}>
                      {a === 'right' ? 'يمين' : a === 'center' ? 'وسط' : 'يسار'}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <ColorField label="لون النص" value={t.color || '#f8fafc'} onChange={v => up({ color: v } as Partial<AdTextElement>)} />
              <ColorField label="خلفية صندوق" value={t.bg || '#134e4a'} onChange={v => up({ bg: v } as Partial<AdTextElement>)} />
              <div className="flex items-end">
                <Button variant="outline" size="sm" className="h-7 w-full text-[10px] border-zinc-800 text-zinc-300"
                  onClick={() => up({ bg: undefined } as Partial<AdTextElement>)}>إزالة الخلفية</Button>
              </div>
            </div>
            {t.bg && (
              <div className="grid grid-cols-2 gap-2">
                <NumField label="حشو الصندوق" value={t.padding} min={0} max={120} onChange={v => up({ padding: v } as Partial<AdTextElement>)} />
                <NumField label="استدارة الصندوق" value={t.radius} min={0} max={80} onChange={v => up({ radius: v } as Partial<AdTextElement>)} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <NumField label="عرض الالتفاف" value={t.width} min={80} max={1080} onChange={v => up({ width: v } as Partial<AdTextElement>)} />
              <NumField label="ارتفاع السطر" value={t.lineHeight} min={0.8} max={3} step={0.1} onChange={v => up({ lineHeight: v } as Partial<AdTextElement>)} />
            </div>
            <NumField label="فريمات الظهور (قص من الخط الزمني)" value={t.visibleFrames} min={6} max={1800}
              placeholder={p.scene ? Math.max(1, Math.floor(p.scene.durationInFrames)) - Math.floor(t.delay || 0) : undefined}
              onChange={v => up({ visibleFrames: v } as Partial<AdTextElement>)} />
          </>
        );
      })()}

      {el.type === 'sketch' && (() => {
        const s = el as AdSketchElement;
        return (
          <>
            <div className="space-y-1">
              <Label className="text-[10px] text-zinc-400">شكل الرسمة (تُرسم تدريجياً في الفيديو)</Label>
              <Select value={s.shape} onValueChange={v => up({ shape: v as SketchShape } as Partial<AdSketchElement>)}>
                <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                <SelectContent>{SKETCH_SHAPE_OPTIONS.map(s2 => (
                  <SelectItem key={s2.value} value={s2.value}>{s2.label}</SelectItem>
                ))}</SelectContent>
              </Select>
              <div className="rounded-lg border border-zinc-800 ad-studio-bg h-14 flex items-center justify-center" dir="ltr">
                <svg width="70" height="34" viewBox={`0 0 ${s.width || 400} ${s.height || 220}`}>
                  {buildSketchPaths(s.shape, 0, 0, s.width || 400, s.height || 220, s.seed ?? 7)
                    .map((d, k) => <path key={k} d={d} fill="none" stroke={s.color || '#0f172a'} strokeWidth={(s.strokeWidth || 6) * 0.8} strokeLinecap="round" />)}
                </svg>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="العرض" value={s.width} min={40} max={1080} onChange={v => up({ width: v ?? 400 } as Partial<AdSketchElement>)} />
              <NumField label="الارتفاع" value={s.height} min={40} max={1920} onChange={v => up({ height: v ?? 220 } as Partial<AdSketchElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ColorField label="لون القلم" value={s.color || '#0f172a'} onChange={v => up({ color: v } as Partial<AdSketchElement>)} />
              <NumField label="سماكة القلم" value={s.strokeWidth} min={2} max={24} onChange={v => up({ strokeWidth: v ?? 6 } as Partial<AdSketchElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="مدة رسم كل مسار (فريم)" value={s.drawDuration} min={4} max={120}
                onChange={v => up({ drawDuration: Math.max(4, Math.min(120, Math.floor(v ?? 16))) } as Partial<AdSketchElement>)} />
              <NumField label="بذرة الشكل" value={s.seed} min={1} max={9999}
                onChange={v => up({ seed: Math.max(1, Math.floor(v ?? 7)) } as Partial<AdSketchElement>)} />
            </div>
          </>
        );
      })()}

      {el.type === 'image' && (() => {
        const img = el as AdImageElement;
        return (
          <>
            <div className="space-y-1">
              <Label className="text-[10px] text-zinc-400">مصدر الصورة</Label>
              <div className="flex gap-1.5">
                <Button variant="outline" size="sm" className="h-7 flex-1 text-[11px] border-zinc-800 text-zinc-300" onClick={p.onPickAssetImage}>
                  <ImagePlus className="w-3 h-3" /> من المكتبة
                </Button>
                <Input dir="ltr" className="h-7 flex-1 text-[11px] ad-studio-surface border-zinc-800" placeholder="https://..." value={img.src}
                  onChange={e => up({ src: e.target.value } as Partial<AdImageElement>)} />
              </div>
              {img.src && img.src.startsWith('/') && (
                <img src={img.src} alt="معاينة" className="mt-1 max-h-20 rounded border border-zinc-800 object-contain" />
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="العرض" value={img.width} min={20} max={1080} onChange={v => up({ width: v ?? 400 } as Partial<AdImageElement>)} />
              <NumField label="الارتفاع" value={img.height} min={20} max={1920} onChange={v => up({ height: v ?? 300 } as Partial<AdImageElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[10px] text-zinc-400">طريقة العرض</Label>
                <Select value={img.fit || 'cover'} onValueChange={v => up({ fit: v as 'cover' | 'contain' } as Partial<AdImageElement>)}>
                  <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cover">Cover — يملأ ويقص</SelectItem>
                    <SelectItem value="contain">Contain — كامل داخل الإطار</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <NumField label="استدارة الزوايا" value={img.radius} min={0} max={120} onChange={v => up({ radius: v } as Partial<AdImageElement>)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ColorField label="لون الإطار" value={img.borderColor || '#2dd4bf'} onChange={v => up({ borderColor: v } as Partial<AdImageElement>)} />
              <NumField label="سماكة الإطار" value={img.borderWidth} min={0} max={20} onChange={v => up({ borderWidth: v } as Partial<AdImageElement>)} />
            </div>
            <div className="space-y-1">
              <Label className="text-[10px] text-zinc-400">شارة المصدر (تتبع البيانات — اختياري)</Label>
              <Input dir="rtl" className="h-7 text-[11px] ad-studio-surface border-zinc-800" placeholder="مثال: جلسة 2026-12-17" value={img.badge || ''}
                onChange={e => up({ badge: e.target.value } as Partial<AdImageElement>)} />
            </div>
          </>
        );
      })()}
    </div>
  );
}

// ── مفتش المشهد ──────────────────────────────────────────────────────
function SceneInspector(p: {
  scene: AdScene;
  sceneIdx: number;
  elIdx: number | null;
  doc: AdProjectDoc;
  onUpdateScene: (patch: Partial<AdScene>) => void;
  onConvertWhiteboard: () => void;
  onSelectElement: (elIdx: number) => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddSketch: (shape?: SketchShape) => void;
  onAddWhiteboardScene: () => void;
  onAddScene: () => void;
}) {
  const scene = p.scene;
  const sec = Math.round((scene.durationInFrames / AD_CANVAS.fps) * 10) / 10;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <ColorField label="خلفية (بداية)" value={scene.background} onChange={v => p.onUpdateScene({ background: v })} />
        <ColorField label="تدرّج (نهاية)" value={scene.backgroundGradient || scene.background}
          onChange={v => p.onUpdateScene({ backgroundGradient: v })} />
        <div className="flex items-end">
          <Button variant="outline" size="sm" className="h-7 w-full text-[10px] border-zinc-800 text-zinc-300"
            onClick={() => p.onUpdateScene({ backgroundGradient: undefined })}>لون صافٍ</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 items-end">
        <NumField label="مدة المشهد (فريمات 30/ث)" value={scene.durationInFrames} min={10} max={900}
          onChange={v => p.onUpdateScene({ durationInFrames: Math.max(10, Math.min(900, Math.floor(v ?? 90))) })} />
        <div className="text-[10px] text-zinc-500 pb-2">≈ {sec} ثانية</div>
      </div>
      <div className="flex items-center justify-between rounded-lg border border-zinc-800 px-2.5 py-1.5">
        <div>
          <Label className="text-[11px] text-zinc-300">لوح أبيض (Whiteboard)</Label>
          <p className="text-[9px] text-zinc-500">خلفية ورق — النص بالآلة الكاتبة والرسومات تُرسم تدريجياً</p>
        </div>
        <Switch checked={scene.whiteboard === true} className="data-[state=checked]:bg-teal-600"
          onCheckedChange={() => p.onConvertWhiteboard()} />
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11px] text-zinc-300">عناصر المشهد ({scene.elements.length}) — الترتيب = الطبقات</Label>
        {scene.elements.length === 0 && (
          <p className="text-[10px] text-zinc-500 ad-studio-surface-60 rounded p-2">لا توجد عناصر — أضف نصاً أو صورة</p>
        )}
        <div className="space-y-1">
          {scene.elements.map((el, j) => (
            <button key={j} onClick={() => p.onSelectElement(j)}
              className={cn('w-full flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors text-right',
                p.elIdx === j ? 'border-teal-600/60 bg-teal-500/10 text-teal-200' : 'border-zinc-800 hover:bg-zinc-800/50 text-zinc-300')}>
              <span className="truncate">
                {el.type === 'text' ? <Type className="w-3 h-3 inline me-1.5 text-teal-500" />
                  : el.type === 'sketch' ? <PenTool className="w-3 h-3 inline me-1.5 text-teal-500" />
                  : el.type.startsWith('data-') ? <BarChart3 className="w-3 h-3 inline me-1.5 text-teal-500" />
                  : <ImagePlus className="w-3 h-3 inline me-1.5 text-teal-500" />}
                {el.type === 'text' ? (el as AdTextElement).text.slice(0, 26) || '(نص فارغ)'
                  : el.type === 'sketch' ? `رسمة: ${SKETCH_SHAPE_OPTIONS.find(s => s.value === (el as AdSketchElement).shape)?.label || ''}`
                  : el.type.startsWith('data-') ? DATA_WIDGET_LABELS_AR[el.type as AdDataWidgetType]
                  : (el as AdImageElement).src.split('/').pop() || '(بلا مصدر)'}
              </span>
              <span className="text-[9px] text-zinc-500 shrink-0 me-1">طبقة {j + 1}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button variant="outline" size="sm" className="text-[11px] border-zinc-800 text-zinc-300" onClick={p.onAddText}><Type className="w-3 h-3" /> نص</Button>
        <Button variant="outline" size="sm" className="text-[11px] border-zinc-800 text-zinc-300" onClick={p.onAddImage}><ImagePlus className="w-3 h-3" /> صورة</Button>
      </div>
      <div className="space-y-1.5 rounded-lg border border-dashed border-teal-700/40 bg-teal-500/5 p-2.5">
        <Label className="text-[10px] text-zinc-400 flex items-center gap-1">
          <PenTool className="w-3 h-3" /> إضافة رسمة يدوية (Whiteboard)
        </Label>
        <div className="flex flex-wrap gap-1">
          {SKETCH_SHAPE_OPTIONS.map(s => (
            <button key={s.value} onClick={() => p.onAddSketch(s.value)} title={s.label}
              className="px-2 py-1 rounded-md border border-zinc-800 text-[10px] text-zinc-300 hover:bg-zinc-800/60 transition-colors">
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button variant="outline" size="sm" className="text-[11px] border-zinc-800 text-zinc-300" onClick={p.onAddWhiteboardScene}>
          <PenTool className="w-3 h-3" /> مشهد لوح أبيض
        </Button>
        <Button variant="outline" size="sm" className="text-[11px] border-zinc-800 text-zinc-300" onClick={p.onAddScene}>
          <Sparkles className="w-3 h-3" /> مشهد عادي
        </Button>
      </div>
    </div>
  );
}
