'use client';
/**
 * LessonsStudioPanel.tsx — مصنع الدروس (Wave 9B — المخرج 5).
 * ============================================================================
 * المسار بضغطات: اختيار المشروع → بطاقة هوية حية (لوجو + اسم + رابط + ألوان
 * من brand.json الحقيقي) → فهرس الدروس الحقيقية (الشهادات / الأكاديمية
 * الهندسية / الثانوية / أكاديمية GLM) بشارات جاهزية اللغة والأسئلة والمعادلات
 * → بناء الـ Storyboard (لغة + مقاس + أسئلة + ربط محاكي اختياري) → تحرير
 * المشاهد (نص النطق + النص على الشاشة + نبرة لكل مشهد من النبرات الثمانية)
 * → «افتح الدرس في المحرر اليدوي (مع اللوجو والنبرات)» — عقد Wave 8 حرفياً.
 * Rule 27: كل ما يُعرض من الخلفية فعلياً — الفشل والتحذيرات صادقة وواضحة.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle, BookOpen, ExternalLink, GraduationCap, Loader2, Scale, Sparkles,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { normalizeAdProjectDoc, type AdProjectDoc } from '@/lib/ad-project';

const BACKEND = '/api/backend';

/** عقود الخلفية — كما تعيدها backend/routers/lessons.py حرفياً. */
interface LessonMeta {
  lesson_id: string; slug: string; title_ar: string; title_en: string;
  group_ar: string; section: string; has_ar: boolean; has_en: boolean;
  estimated_minutes: number; question_count: number; block_types: string[];
  has_formula: boolean; has_exam_tip: boolean; has_worked_example: boolean; file: string;
}
interface CatalogGroup { label_ar: string; lessons: LessonMeta[] }
interface CatalogSection { key: string; label_ar: string; groups: CatalogGroup[] }
interface CatalogResponse {
  source_id: string; total: number;
  stats: { with_en: number; with_questions: number; formulas: number; exam_tips: number };
  sections: CatalogSection[]; warnings_ar: string[];
}
interface Identity {
  source_id: string; brand_id: string; name_ar: string; name_en: string;
  website: string; display_url: string;
  palette: { primary?: string; secondary?: string; warning?: string; danger?: string; bg?: string };
  logo_url: string; logo_note_ar: string;
  default_cta: string; disclaimer_ar: string;
}
interface LessonScene {
  id: string; kind: string; tone_preset: string; tts_text: string;
  screen_text: string; screen_lines: string[]; formula: string;
  steps?: { key: string; title_ar: string; title_en: string; text: string }[];
  options: string[]; correct_index: number; explanation: string; reference: string;
  duration_hint_sec: number; warnings_ar: string[]; lang: string;
}
interface Storyboard {
  lesson_id: string; source_id: string; brand_id: string; lang: string; aspect: string;
  title: string; title_en: string; voice: string; scenes: LessonScene[]; warnings_ar: string[];
  tone_presets_used: string[]; question_count: number; estimated_minutes: number;
  simulator_route: string; source_file: string;
}
interface TonePreset {
  name: string; note_ar: string; speed: number; cfg_strength: number;
  pause_before_ms: number; pause_after_ms: number;
}
const KIND_LABEL: Record<string, string> = {
  intro: 'افتتاحية', outro: 'ختام', heading: 'كارت فصل', paragraph: 'شرح',
  formula: 'معادلة', 'worked-example': 'مثال محلول', 'exam-tip': 'فخ امتحان',
  'key-points': 'نقاط رئيسية', list: 'قائمة', callout: 'توضيح', quiz: 'سؤال',
  answer: 'إجابة', mind_map: 'خريطة ذهنية', diagram: 'مخطط',
};

/** Wave 9C — محركا الصوت بخيارات صادقة واضحة (بلا تحويل صامت): */
const VOICE_OPTIONS = [
  { id: 'habibi-eg', label: 'habibi-eg — محلي GPU (يستخدم media/voices/tone_<preset>.mp3 إن وُجد)' },
  { id: 'edge-tts', label: 'edge-tts — ShakirNeural/SalmaNeural للعربية، AndrewNeural للإنجليزية' },
];

export function LessonsStudioPanel({ onOpenInEditor }: {
  onOpenInEditor: (doc: AdProjectDoc) => void;
}) {
  const [sources, setSources] = useState<{ id: string; name_ar: string; workspace_path?: string }[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [selected, setSelected] = useState<LessonMeta | null>(null);
  const [lang, setLang] = useState<'ar' | 'en' | 'both'>('ar');
  const [voice, setVoice] = useState<'habibi-eg' | 'edge-tts'>('habibi-eg');
  const [aspect, setAspect] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [includeQuestions, setIncludeQuestions] = useState(true);
  const [simRoute, setSimRoute] = useState('');
  const [building, setBuilding] = useState(false);
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [tones, setTones] = useState<TonePreset[]>([]);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${BACKEND}/sources`);
        const d = await res.json() as { sources?: typeof sources };
        const usable = (d.sources || []).filter((s) => s.workspace_path);
        setSources(usable);
        if (usable.length) setSourceId(usable[0].id);
        const t = await fetch(`${BACKEND}/lessons/tones`);
        const td = await t.json() as { presets?: TonePreset[] };
        setTones(td.presets || []);
      } catch (e) {
        toast.error(`تعذر جلب المصادر: ${(e as Error).message}`);
      }
    })();
  }, []);

  const loadCatalog = useCallback(async (sid: string) => {
    if (!sid) return;
    setLoadingCatalog(true); setCatalog(null); setSelected(null); setStoryboard(null);
    try {
      const [cRes, iRes] = await Promise.all([
        fetch(`${BACKEND}/lessons/catalog/${encodeURIComponent(sid)}`),
        fetch(`${BACKEND}/lessons/identity/${encodeURIComponent(sid)}`),
      ]);
      const c = await cRes.json() as CatalogResponse & { detail?: string };
      if (!cRes.ok) throw new Error(c.detail || 'فشل الفهرسة');
      const i = await iRes.json() as Identity & { detail?: string };
      if (!iRes.ok) throw new Error(i.detail || 'فشل الهوية');
      setCatalog(c);
      setIdentity(i);
      toast.success(`تُقرأ فعلياً ${c.total} درساً من ملفات المشروع (قراءة فقط)` +
        (c.warnings_ar.length ? ` — ${c.warnings_ar.length} تحذير صادق` : ''));
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setLoadingCatalog(false); }
  }, []);

  useEffect(() => { if (sourceId) loadCatalog(sourceId); }, [sourceId, loadCatalog]);

  const build = useCallback(async () => {
    if (!selected || !sourceId) return;
    setBuilding(true);
    try {
      const res = await fetch(`${BACKEND}/lessons/storyboard`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source_id: sourceId, lesson_id: selected.lesson_id, lang, voice, aspect,
          include_questions: includeQuestions, simulator_route: simRoute,
        }),
      });
      const d = await res.json() as { storyboard?: Storyboard; detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل بناء الـ Storyboard');
      setStoryboard(d.storyboard || null);
      const w = d.storyboard?.warnings_ar?.length || 0;
      toast.success(`جاهز: ${d.storyboard?.scenes.length} مشهد` +
        (w ? ` — ${w} تحذير صادق` : ''));
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBuilding(false); }
  }, [selected, sourceId, lang, voice, aspect, includeQuestions, simRoute]);

  const updateScene = (idx: number, patch: Partial<LessonScene>) => {
    if (!storyboard) return;
    const scenes = storyboard.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    setStoryboard({ ...storyboard, scenes });
  };

  const openInEditor = useCallback(async () => {
    if (!storyboard || !sourceId) return;
    setOpening(true);
    try {
      const res = await fetch(`${BACKEND}/lessons/open-in-editor`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source_id: sourceId, storyboard }),
      });
      const d = await res.json() as { editor_doc?: Record<string, unknown>; warnings_ar?: string[]; detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل الفتح في المحرر');
      onOpenInEditor(normalizeAdProjectDoc(d.editor_doc));
      toast.success('فُتح في المحرر اليدوي — اللوجو والاسم والرابط والنبرات محفوظة في المشاهد');
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setOpening(false); }
  }, [storyboard, sourceId, onOpenInEditor]);

  const pal = identity?.palette || {};
  const sectionIcon = (key: string) =>
    key === 'certifications' ? '🏅' : key === 'engineering' ? '⚙️' : key === 'school' ? '🎓' : '📈';

  const toneSelect = (scene: LessonScene, idx: number) => (
    <Select value={scene.tone_preset || 'calm_explain'}
      onValueChange={(v) => updateScene(idx, { tone_preset: v })}>
      <SelectTrigger className="h-7 text-[10px] ad-studio-surface border-zinc-800 w-[150px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {tones.map((t) => (
          <SelectItem key={t.name} value={t.name} className="text-[10px]">
            {t.name} — {t.note_ar}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const lessonCard = (les: LessonMeta) => (
    <button key={les.lesson_id} onClick={() => setSelected(les)}
      className={cn('text-start rounded-lg border p-2.5 space-y-1 transition-colors',
        selected?.lesson_id === les.lesson_id
          ? 'border-emerald-600 bg-emerald-500/10'
          : 'border-zinc-800 hover:border-teal-700/60 bg-black/30')}>
      <div className="flex items-start justify-between gap-1.5">
        <span className="text-xs font-bold text-zinc-100 leading-snug">{les.title_ar}</span>
      </div>
      <div className="flex flex-wrap gap-1">
        {les.has_en && (
          <Badge variant="outline" className="text-[9px] border-teal-700/60 text-teal-300">EN جاهز</Badge>
        )}
        <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400">AR جاهز</Badge>
        {les.question_count > 0 && (
          <Badge variant="outline" className="text-[9px] border-amber-700/60 text-amber-300">
            {les.question_count} سؤال
          </Badge>
        )}
        {les.has_formula && (
          <Badge variant="outline" className="text-[9px] border-emerald-700/60 text-emerald-300">معادلات</Badge>
        )}
        {les.has_exam_tip && (
          <Badge variant="outline" className="text-[9px] border-rose-700/60 text-rose-300">فخاخ امتحان</Badge>
        )}
        {les.estimated_minutes > 0 && (
          <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-500">
            {les.estimated_minutes} د
          </Badge>
        )}
      </div>
    </button>
  );

  const scenesEditor = useMemo(() => {
    if (!storyboard) return null;
    return (
      <div className="space-y-2">
        {storyboard.warnings_ar.length > 0 && (
          <div className="rounded-lg border border-amber-700/40 bg-amber-500/5 p-2 space-y-1">
            {storyboard.warnings_ar.map((w, i) => (
              <p key={i} className="text-[10px] text-amber-400 leading-relaxed flex gap-1">
                <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" /> {w}
              </p>
            ))}
          </div>
        )}
        {storyboard.scenes.map((s, i) => (
          <div key={s.id} className="rounded-lg border border-zinc-800 bg-black/30 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="text-[9px] border-teal-700/60 text-teal-300">
                  {KIND_LABEL[s.kind] || s.kind}
                </Badge>
                {s.kind === 'exam-tip' && <span className="text-amber-400 text-xs">⚠</span>}
              </div>
              {toneSelect(s, i)}
            </div>
            {s.formula ? (
              <p className="text-sm font-bold text-emerald-300 font-mono text-center py-2" dir="ltr">
                {s.formula}
              </p>
            ) : (
              <Input value={s.screen_text} onChange={(e) => updateScene(i, { screen_text: e.target.value })}
                placeholder="النص على الشاشة" className="text-xs ad-studio-surface border-zinc-800 text-zinc-100" />
            )}
            <Textarea rows={2} value={s.tts_text}
              onChange={(e) => updateScene(i, { tts_text: e.target.value })}
              placeholder="نص النطق (يُقرأ بالصوت)"
              className="text-[11px] ad-studio-surface border-zinc-800 text-zinc-100 leading-relaxed" />
            <div className="flex items-center justify-between text-[9px] text-zinc-500">
              <span>النبرة: {s.tone_preset} · {s.duration_hint_sec} ث تقديرية · {s.lang === 'en' ? 'EN' : 'AR'}</span>
              {s.reference && <span className="truncate max-w-[40%]">المرجع: {s.reference}</span>}
            </div>
            {s.warnings_ar.length > 0 && (
              <p className="text-[9px] text-amber-400/80">⚠ {s.warnings_ar[0]}</p>
            )}
          </div>
        ))}
        <Button className="w-full gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm"
          disabled={opening} onClick={openInEditor}>
          {opening ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
          افتح الدرس في المحرر اليدوي (مع اللوجو والنبرات)
        </Button>
      </div>
    );
  }, [storyboard, tones, opening, openInEditor]);

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      {/* اختيار المشروع + بطاقة الهوية الحية */}
      <Card className="border-teal-800/40">
        <CardContent className="pt-4 space-y-3">
          <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
            <GraduationCap className="w-4 h-4 text-teal-500" />
            مصنع الدروس — من الدرس الحقيقي إلى فيديو مكتوب على الشاشة (Wave 9B)
          </Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">المشروع (سجل مشاريعي — قراءة فقط)</Label>
              <Select value={sourceId} onValueChange={setSourceId}>
                <SelectTrigger className="text-xs ad-studio-surface border-zinc-800">
                  <SelectValue placeholder="اختر مشروعاً مسجّلاً" />
                </SelectTrigger>
                <SelectContent>
                  {sources.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name_ar} ({s.id})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {identity && (
              <div className="rounded-lg border border-zinc-800 bg-black/30 p-2.5 flex items-center gap-3">
                {identity.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={identity.logo_url} alt={identity.name_ar}
                    className="w-12 h-12 rounded-lg object-contain bg-black/60 border border-zinc-800" />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-zinc-800 bg-black/60 flex items-center justify-center text-lg">🏷️</div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-100 truncate">{identity.name_ar}</p>
                  <p className="text-[10px] text-zinc-500 font-mono truncate" dir="ltr">
                    {identity.display_url || '— بلا رابط معتمد'}
                  </p>
                  <div className="flex gap-1 mt-1">
                    {(['primary', 'secondary', 'warning', 'danger'] as const).map((k) => (
                      <span key={k} className="w-3 h-3 rounded-full border border-zinc-700"
                        style={{ background: pal[k] || '#334155' }} title={k} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          {identity && !identity.logo_url && identity.logo_note_ar && (
            <p className="text-[10px] text-amber-400/80">⚠ {identity.logo_note_ar}</p>
          )}
        </CardContent>
      </Card>

      {/* شجرة الدروس */}
      {loadingCatalog && (
        <Card className="border-zinc-800"><CardContent className="pt-4 flex items-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin" /> يقرأ ملفات المشروع فعلياً…
        </CardContent></Card>
      )}
      {catalog && catalog.sections.length > 0 && (
        <Card className="border-emerald-800/40">
          <CardContent className="pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs text-zinc-300 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-emerald-500" />
                الدروس المقرأة من الملفات — {catalog.total} درساً (اختر واحداً)
              </Label>
              <div className="flex gap-1.5 text-[9px]">
                <Badge variant="outline" className="border-teal-700/60 text-teal-300">EN: {catalog.stats.with_en}</Badge>
                <Badge variant="outline" className="border-amber-700/60 text-amber-300">أسئلة: {catalog.stats.with_questions}</Badge>
                <Badge variant="outline" className="border-emerald-700/60 text-emerald-300">معادلات: {catalog.stats.formulas}</Badge>
                <Badge variant="outline" className="border-rose-700/60 text-rose-300">فخاخ: {catalog.stats.exam_tips}</Badge>
              </div>
            </div>
            {catalog.warnings_ar.map((w, i) => (
              <p key={i} className="text-[10px] text-amber-400">⚠ {w}</p>
            ))}
            <div className="space-y-3 max-h-96 overflow-y-auto p-1">
              {catalog.sections.map((sec) => (
                <div key={sec.key} className="space-y-1.5">
                  <p className="text-[11px] font-bold text-teal-300">{sectionIcon(sec.key)} {sec.label_ar}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {sec.groups.flatMap((g) =>
                      g.lessons.map((les) => lessonCard({ ...les, group_ar: g.label_ar })))}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* بناء الـ Storyboard + تحرير المشاهد */}
      {selected && (
        <Card className="border-amber-800/40">
          <CardContent className="pt-4 space-y-3">
            <Label className="text-xs flex items-center gap-1.5 text-zinc-200">
              <Sparkles className="w-4 h-4 text-amber-500" />
              بناء فيديو الدرس: «{selected.title_ar}»
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">اللغة</Label>
                <Select value={lang} onValueChange={(v) => setLang(v as 'ar' | 'en' | 'both')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ar">AR — عربي مصري</SelectItem>
                    <SelectItem value="en">EN — تجربة سريعة</SelectItem>
                    <SelectItem value="both">AR+EN — عربي وإنجليزي معاً</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">الصوت</Label>
                <Select value={voice} onValueChange={(v) => setVoice(v as 'habibi-eg' | 'edge-tts')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {VOICE_OPTIONS.map((v) => (
                      <SelectItem key={v.id} value={v.id} className="text-[10px]">{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">المقاس</Label>
                <Select value={aspect} onValueChange={(v) => setAspect(v as '16:9' | '9:16' | '1:1')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="16:9">16:9 — يوتيوب</SelectItem>
                    <SelectItem value="9:16">9:16 — ريلز</SelectItem>
                    <SelectItem value="1:1">1:1 — منشور مربع</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">الأسئلة</Label>
                <Select value={includeQuestions ? 'yes' : 'no'} onValueChange={(v) => setIncludeQuestions(v === 'yes')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="yes">مع سؤالين ووقفة تفكير</SelectItem>
                    <SelectItem value="no">بدون أسئلة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300 flex items-center gap-1">
                  <Scale className="w-3 h-3" /> ربط محاكي حي (اختياري)
                </Label>
                <Input value={simRoute} onChange={(e) => setSimRoute(e.target.value)}
                  placeholder="مسار محاكي من معمل الجولات"
                  className="text-xs ad-studio-surface border-zinc-800" dir="ltr" />
              </div>
            </div>
            <Button className="w-full gap-2 bg-amber-600 hover:bg-amber-500 text-white"
              disabled={building} onClick={build}>
              {building ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              ابنِ مشاهد الدرس (Storyboard بالخريطة القانونية والنبرات)
            </Button>
            {scenesEditor}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
