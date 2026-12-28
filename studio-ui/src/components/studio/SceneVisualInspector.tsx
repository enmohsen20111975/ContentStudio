'use client';
/**
 * SceneVisualInspector.tsx — لوحة الخصائص البصرية الكاملة للمشهد (Wave 8).
 * ============================================================================
 * ثلاثة تبويبات واضحة للمشهد المحدد (100% بالماوس — صفر كتابة إجبارية):
 *  1) النص والصوت: نص الشاشة + نص النطق + حجم الخط + لون النص/الخلفية +
 *     حدود سوداء (stroke) + محاذاة + زر «ولّد الصوت المصري من النص (Habibi-TTS)»
 *     الذي يولّد صوتاً متزامناً عبر /api/pipeline/editor-tts ويحمّله على التايملاين.
 *  2) الصورة/الفيديو والحركة: رفع صورة أو فيديو للمشهد + cover/contain +
 *     شريط الزوم (100%–180%) + حركة الصورة (ثابت/زوم للداخل/للخارج/يمين/يسار).
 *  3) المؤثرات والانتقالات والخلفية: أي مؤثر من الـ 25 مصنّفة بالعربية +
 *     transitionIn (بدون/تلاشي/انزلاق/زوم/مسح) + مدته + bgStyle
 *     (لون صلب/تدرّج/مموّه من الصورة) مع منتقي ألوان وعينات سريعة.
 * ألوان الواجهة (إطار التطبيق): emerald/teal/amber/rose حصراً — منتقي ألوان
 * الفيديو داخل الكانفاس حر (ألوان محتوى الفيديو وليست ألوان الواجهة).
 */
import React, { useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Mic, Sparkles, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { type AdElement, type AdImageElement, type AdProjectDoc, type AdScene, type AdTextElement } from '@/lib/ad-project';
import { EFFECT_CATEGORY_LABELS_AR, EFFECTS_REGISTRY } from '../../../../remotion-engine/src/effects';

type InspectorVisualTab = 'text-voice' | 'media-motion' | 'fx-transition';

const TABS: { id: InspectorVisualTab; label: string }[] = [
  { id: 'text-voice', label: 'النص والصوت' },
  { id: 'media-motion', label: 'الصورة/الفيديو والحركة' },
  { id: 'fx-transition', label: 'المؤثرات والانتقالات والخلفية' },
];

/** حركات الصورة الحتمية — نفس قيم المحرك (SceneVisualLayer/GenericAdReel). */
const MOTION_OPTIONS: { value: NonNullable<AdImageElement['motion']>; label: string }[] = [
  { value: 'none', label: 'ثابت' },
  { value: 'ken-burns-in', label: 'زوم للداخل' },
  { value: 'ken-burns-out', label: 'زوم للخارج' },
  { value: 'pan-right', label: 'تحريك يمين' },
  { value: 'pan-left', label: 'تحريك يسار' },
];

/** انتقالات الدخول لكل مشهد (Wave 8). */
const TRANSITION_OPTIONS: { value: NonNullable<AdScene['transition']> & string; label: string }[] = [
  { value: 'none', label: 'بدون' },
  { value: 'fade', label: 'تلاشي (Fade)' },
  { value: 'slide-right', label: 'انزلاق يمين' },
  { value: 'slide-left', label: 'انزلاق يسار' },
  { value: 'zoom', label: 'زوم (Zoom)' },
  { value: 'wipe', label: 'مسح (Wipe)' },
];

/** عينات ألوان سريعة لمحتوى الفيديو داخل الكانفاس (حرّة — ليست ألوان واجهة التطبيق). */
const VIDEO_SWATCHES = [
  '#ffffff', '#0a0f0d', '#f4f1ea', '#10b981', '#14b8a6', '#f59e0b',
  '#f43f5e', '#064e3b', '#ef4444', '#eab308', '#2563eb', '#1e293b',
];

interface SceneVisualInspectorProps {
  doc: AdProjectDoc;
  sceneIdx: number;
  /** فهرس العنصر المحدد — إن كان نصاً يُحرَّر مباشرة من التبويب الأول. */
  selectedElIdx: number | null;
  onUpdateElement: (elIdx: number, patch: Partial<AdElement>) => void;
  onUpdateScene: (patch: Partial<AdScene>) => void;
  onAddElement: (el: AdElement) => void;
  onUploadSceneMedia: (file: File) => Promise<string | null>;
  uploadingMedia: boolean;
  voices: string[];
  ttsVoice: string;
  onTtsVoiceChange: (v: string) => void;
  onGenerateTts: () => void;
  ttsBusy: boolean;
}

export function SceneVisualInspector(p: SceneVisualInspectorProps) {
  const [tab, setTab] = useState<InspectorVisualTab>('text-voice');
  const fileRef = useRef<HTMLInputElement>(null);
  const scene: AdScene | undefined = p.doc.scenes[p.sceneIdx];

  // نص الشاشة الافتراضي للتحرير: العنصر المحدد إن كان نصاً وإلا أول عنصر نص
  const textElIdx = useMemo(() => {
    if (!scene) return null;
    const selEl = p.selectedElIdx != null ? scene.elements[p.selectedElIdx] : null;
    if (selEl && selEl.type === 'text') return p.selectedElIdx;
    return scene.elements.findIndex((el) => el.type === 'text');
  }, [scene, p.selectedElIdx]);
  const textEl = textElIdx != null && textElIdx >= 0 ? (scene?.elements[textElIdx] as AdTextElement | undefined) : undefined;
  const imageElIdx = useMemo(() => {
    if (!scene) return null;
    const selEl = p.selectedElIdx != null ? scene.elements[p.selectedElIdx] : null;
    if (selEl && selEl.type === 'image') return p.selectedElIdx;
    return scene.elements.findIndex((el) => el.type === 'image');
  }, [scene, p.selectedElIdx]);
  const imageEl = imageElIdx != null && imageElIdx >= 0 ? (scene?.elements[imageElIdx] as AdImageElement | undefined) : undefined;

  if (!scene) return <p className="p-3 text-xs text-zinc-500">لا مشهد محدد — أضف مشهداً أولاً.</p>;

  const patchText = (patch: Partial<AdTextElement>) => {
    if (textElIdx == null || textElIdx < 0) {
      toast.error('لا عنصر نص في هذا المشهد — أضف نصاً من السكة اليسرى أولاً');
      return;
    }
    p.onUpdateElement(textElIdx, patch as Partial<AdElement>);
  };

  const patchImage = (patch: Partial<AdImageElement>) => {
    if (imageElIdx == null || imageElIdx < 0) {
      toast.error('لا عنصر صورة/فيديو في هذا المشهد — ارفع واحداً من التبويب الثاني');
      return;
    }
    p.onUpdateElement(imageElIdx, patch as Partial<AdElement>);
  };

  const groupedEffects = EFFECT_CATEGORY_LABELS_AR;
  return (
    <section className="rounded-xl border border-zinc-800 bg-[#101012] p-3" dir="rtl">
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <Wand2 className="h-4 w-4 text-amber-400" />
        <h2 className="text-xs font-black text-amber-200">الخصائص البصرية للمشهد {p.sceneIdx + 1}</h2>
        <div className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={cn('rounded-lg border px-2.5 py-1 text-[11px] font-black transition',
                tab === t.id ? 'border-teal-600/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {/* ── التبويب 1: النص والصوت ── */}
      {tab === 'text-voice' && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <label className="text-[11px] font-black text-zinc-400">نص الشاشة</label>
            <textarea value={textEl?.text ?? ''} rows={3} maxLength={300}
              onChange={(e) => patchText({ text: e.target.value })}
              placeholder="اكتب النص الذي يظهر على الشاشة"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-1.5 text-xs text-zinc-200 focus:border-teal-700 focus:outline-none" />
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-black text-zinc-400">حجم الخط: <span dir="ltr">{textEl?.fontSize ?? 56}</span></label>
              <input type="range" min={24} max={140} step={2} value={textEl?.fontSize ?? 56}
                onChange={(e) => patchText({ fontSize: Number(e.target.value) })}
                className="w-40 accent-teal-500" aria-label="حجم الخط" />
              <label className="flex items-center gap-1 text-[11px] font-bold text-zinc-300">
                <input type="checkbox" checked={textEl?.stroke === true}
                  onChange={(e) => patchText({ stroke: e.target.checked })}
                  className="h-3.5 w-3.5 accent-amber-500" />
                حدود سوداء واضحة (stroke)
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-black text-zinc-400">لون النص:</label>
              <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(textEl?.color || '') ? textEl!.color : '#ffffff'}
                onChange={(e) => patchText({ color: e.target.value })}
                className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent" aria-label="لون النص" />
              <label className="text-[11px] font-black text-zinc-400">خلفية النص:</label>
              <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(textEl?.bg || '') ? textEl!.bg! : '#0a0f0d'}
                onChange={(e) => patchText({ bg: e.target.value })}
                className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent" aria-label="خلفية النص" />
              <button type="button" onClick={() => patchText({ bg: undefined })}
                className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-200">بدون خلفية</button>
              <div className="flex gap-1">
                {(['right', 'center', 'left'] as const).map((a) => (
                  <button key={a} type="button" onClick={() => patchText({ align: a })}
                    className={cn('rounded border px-1.5 py-0.5 text-[10px] font-bold transition',
                      (textEl?.align ?? 'center') === a ? 'border-teal-600/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400')}>
                    {a === 'right' ? 'يمين' : a === 'center' ? 'وسط' : 'يسار'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-[11px] font-black text-zinc-400">نص النطق (المشهد — مصدر الصوت المتزامن)</label>
            <textarea value={scene.narration ?? ''} rows={3} maxLength={600}
              onChange={(e) => p.onUpdateScene({ narration: e.target.value })}
              placeholder="اكتب ما يُنطق في هذا المشهد باللهجة المصرية"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-2 py-1.5 text-xs text-zinc-200 focus:border-teal-700 focus:outline-none" />
            <label className="block text-[11px] font-black text-zinc-400">الصوت المصري من media/voices/</label>
            <select value={p.ttsVoice} onChange={(e) => p.onTtsVoiceChange(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950/70 px-2 py-1.5 text-xs text-zinc-200 focus:border-teal-700 focus:outline-none">
              {(p.voices.length ? p.voices : ['default_egy.mp3']).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <button type="button" disabled={p.ttsBusy} onClick={p.onGenerateTts}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-600/90 px-3 py-2 text-xs font-black text-white transition hover:bg-teal-500 disabled:opacity-50">
              {p.ttsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
              {p.ttsBusy ? 'جارٍ توليد الصوت عبر عصا الـ VRAM…' : '🎙️ ولّد الصوت المصري من النص (Habibi-TTS)'}
            </button>
            <p className="text-[10px] leading-5 text-zinc-500">
              يولّد صوتاً لكل مشهد، يقيس المدد الفعلية بالميللي ثانية، يحدّث مدد المشاهد على التايملاين ويحمّل الصوت تلقائياً.
            </p>
          </div>
        </div>
      )}
      {tab === 'media-motion' && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <button type="button" disabled={p.uploadingMedia} onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-600/10 px-3 py-2 text-xs font-black text-emerald-300 transition hover:bg-emerald-600/20 disabled:opacity-50">
              {p.uploadingMedia ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              📤 ارفع صورة أو فيديو لهذا المشهد
            </button>
            <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void p.onUploadSceneMedia(f);
                e.target.value = '';
              }} />
            <p className="text-[10px] leading-5 text-zinc-500">
              يُرفع عبر مكتبة الوسائط المحلية ويُعيَّن للمشهد فوراً — يظهر في المعاينة والرندر النهائي بنفس الشكل.
            </p>
            {imageEl && (
              <p className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-2 py-1.5 text-[10px] text-zinc-400" dir="ltr">
                {imageEl.mediaKind === 'video' ? '🎬 ' : '🖼️ '}{imageEl.src || '—'}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex gap-1.5">
              {(['cover', 'contain'] as const).map((f) => (
                <button key={f} type="button" onClick={() => patchImage({ fit: f })}
                  className={cn('flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-black transition',
                    (imageEl?.fit ?? 'cover') === f ? 'border-teal-600/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                  {f === 'cover' ? 'ملء الشاشة (cover)' : 'احتواء (contain)'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-black text-zinc-400">
                الزوم: <span dir="ltr">{Math.round((imageEl?.zoom ?? 1) * 100)}%</span>
              </label>
              <input type="range" min={100} max={180} step={5}
                value={Math.round((imageEl?.zoom ?? 1) * 100)}
                onChange={(e) => patchImage({ zoom: Number(e.target.value) / 100 })}
                className="w-44 accent-amber-500" aria-label="زوم الصورة" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MOTION_OPTIONS.map((m) => (
                <button key={m.value} type="button" onClick={() => patchImage({ motion: m.value })}
                  className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                    (imageEl?.motion ?? 'none') === m.value ? 'border-amber-600/70 bg-amber-600/15 text-amber-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                  {m.label}
                </button>
              ))}
            </div>
            {!imageEl && (
              <p className="rounded-lg border border-dashed border-zinc-800 px-2 py-1.5 text-[10px] text-zinc-500">
                لا عنصر صورة/فيديو في المشهد — ارفع واحداً أولاً ثم اضبط الحركة.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── التبويب 3: المؤثرات والانتقالات والخلفية ── */}
      {tab === 'fx-transition' && (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black text-teal-300">
              <Sparkles className="h-3.5 w-3.5" /> مؤثر المشهد (من الـ {EFFECTS_REGISTRY.length} مؤثراً — مصنّفة بالعربية)
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => p.onUpdateScene({ effect: undefined })}
                className={cn('rounded-lg border px-2 py-1 text-[11px] font-black transition',
                  !scene.effect ? 'border-rose-600/70 bg-rose-600/15 text-rose-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                بدون مؤثر
              </button>
              {Object.entries(groupedEffects).map(([cat, label]) => (
                <span key={cat} className="inline-flex items-center gap-1">
                  <span className="text-[10px] font-bold text-zinc-500">{label}:</span>
                  {EFFECTS_REGISTRY.filter((e) => e.category === cat).map((e) => (
                    <button key={e.id} type="button" title={e.descriptionAr}
                      onClick={() => p.onUpdateScene({ effect: e.id })}
                      className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                        scene.effect === e.id ? 'border-teal-600/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                      {e.labelAr}
                    </button>
                  ))}
                </span>
              ))}
            </div>
            <p className="mt-1 text-[10px] leading-5 text-zinc-500">
              المؤثرات الرسومية تعرض الأرقام الحقيقية فقط — أضف بيانات للمشهد ليعمل المؤثر (Rule 27).
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-[11px] font-black text-zinc-400">انتقال دخول هذا المشهد (transitionIn)</p>
              <div className="flex flex-wrap gap-1.5">
                {TRANSITION_OPTIONS.map((t) => (
                  <button key={t.value} type="button" onClick={() => p.onUpdateScene({ transition: t.value })}
                    className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                      (scene.transition ?? 'fade') === t.value ? 'border-teal-600/70 bg-teal-600/15 text-teal-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-black text-zinc-400">
                  مدة الانتقال: <span dir="ltr">{(scene.transitionSec ?? 0.45).toFixed(2)} ث</span>
                </label>
                <input type="range" min={0.2} max={1.2} step={0.05} value={scene.transitionSec ?? 0.45}
                  onChange={(e) => p.onUpdateScene({ transitionSec: Number(e.target.value) })}
                  className="w-36 accent-teal-500" aria-label="مدة الانتقال" />
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="flex items-center gap-1 text-[11px] font-black text-zinc-400">
                <ImageIcon className="h-3.5 w-3.5" /> خلفية المشهد (bgStyle)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { v: undefined, label: 'تدرّج افتراضي' },
                  { v: 'solid', label: 'لون صلب' },
                  { v: 'gradient', label: 'تدرّج لوني' },
                  { v: 'blur-media', label: 'مموّهة من الصورة' },
                ] as const).map((o) => (
                  <button key={o.label} type="button"
                    onClick={() => p.onUpdateScene({ bgStyle: o.v ? { type: o.v, color: scene.bgStyle?.color ?? scene.background, color2: scene.bgStyle?.color2 ?? scene.backgroundGradient } : undefined })}
                    className={cn('rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                      (o.v ? scene.bgStyle?.type === o.v : !scene.bgStyle)
                        ? 'border-emerald-600/70 bg-emerald-600/15 text-emerald-200' : 'border-zinc-800 text-zinc-400 hover:bg-zinc-800/60')}>
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] font-black text-zinc-400">اللون 1:</label>
                <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(scene.bgStyle?.color || '') ? scene.bgStyle!.color : scene.background}
                  onChange={(e) => p.onUpdateScene({ bgStyle: { type: scene.bgStyle?.type ?? 'solid', color: e.target.value, color2: scene.bgStyle?.color2 } })}
                  className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent" aria-label="لون الخلفية 1" />
                <label className="text-[11px] font-black text-zinc-400">اللون 2:</label>
                <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(scene.bgStyle?.color2 || '') ? scene.bgStyle!.color2! : (scene.backgroundGradient || '#064e3b')}
                  onChange={(e) => p.onUpdateScene({ bgStyle: { type: scene.bgStyle?.type ?? 'gradient', color: scene.bgStyle?.color ?? scene.background, color2: e.target.value } })}
                  className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent" aria-label="لون الخلفية 2" />
                {VIDEO_SWATCHES.map((c) => (
                  <button key={c} type="button" title={c}
                    onClick={() => p.onUpdateScene({ bgStyle: { type: scene.bgStyle?.type ?? 'solid', color: c, color2: scene.bgStyle?.color2 } })}
                    className="h-6 w-6 rounded border border-zinc-600" style={{ background: c }} aria-label={`عينة لون ${c}`} />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
