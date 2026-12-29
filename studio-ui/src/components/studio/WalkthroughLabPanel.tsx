'use client';
/**
 * WalkthroughLabPanel.tsx — معمل الجولات الحية من الكود (Wave 9A — المخرج 5).
 * ============================================================================
 * المسار المتكامل بضغطات: اختيار المشروع → «استكشف الشاشات من الكود»
 * (ScreenBlueprint من الكود فعلياً — قراءة فقط / 0 VRAM) → اختيار شاشة →
 * «خطّط السكريبت + الحركات» (ShotList حتمي أو LLM عبر عصا VRAM) مع تعديل النص
 * → «سجّل الشاشة الحية» (Playwright + فيديو + events.json صادق) →
 * «افتح في المحرر اليدوي» (مستند Wave 8 بتوقيتات حقيقية + مقاطع اللقطات).
 * Rule 27: كل ما يُعرض هو ما أعادته الخلفية بمراجعه الحقيقية — الفشل صادق واضح.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Compass, ExternalLink, Loader2, MonitorPlay, Route, Video, Wand2, XCircle, CheckCircle2,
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

/** أنواع عقود الخلفية — كما تعيدها backend/routers/walkthrough.py حرفياً. */
interface InteractiveControl { role: string; label: string; selector_hint: string; action_type: string }
interface ScreenBlueprint {
  screen_id: string; title_ar: string; route_or_hash: string; kind: string;
  visible_texts_ar?: string[]; interactive_controls?: InteractiveControl[];
  visual_features?: string[]; note_ar?: string;
}
interface BlueprintsResponse {
  source_id: string; stats?: { screens: number; kinds?: Record<string, number> };
  blueprints: ScreenBlueprint[];
}
interface Shot {
  id: string; tts_text: string; screen_text: string;
  actions: { action: string; path?: string; selector?: string; label?: string; delta_y?: number; duration_sec?: number }[];
  zoom_target?: string | null; duration_sec?: number; warnings_ar?: string[];
}
interface ShotList {
  shotlist_id: string; screen_id: string; title_ar: string; aspect: string; mode: string;
  shots: Shot[]; warnings_ar: string[];
}
interface RecordPayload {
  dir: string; video?: { file: string | null; url: string | null; codec: string | null };
  events_count: number; ok_count: number; failed_count: number;
  events: { shot_id: string; action: string; ok: boolean; t_ms: number; note_ar: string }[];
}
interface EditorBridge {
  editor_doc: Record<string, unknown>; zoom_points: { shot_id: string; selector: string }[];
  warnings_ar: string[]; video_url: string;
}
const KIND_LABEL: Record<string, string> = {
  spa_view: 'شاشة SPA', app_route: 'مسار Next.js', simulator: 'محاكي', calculator: 'حاسبة',
};
const ACTION_LABEL: Record<string, string> = {
  goto: 'فتح', click: 'نقر', hover: 'تحويم', fill: 'تعبئة', scroll: 'تمرير', wait: 'انتظار',
};

export function WalkthroughLabPanel({ onOpenInEditor }: {
  onOpenInEditor: (doc: AdProjectDoc) => void;
}) {
  const [sources, setSources] = useState<{ id: string; name_ar: string; workspace_path?: string; live_url?: string }[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [blueprints, setBlueprints] = useState<ScreenBlueprint[]>([]);
  const [stats, setStats] = useState<BlueprintsResponse['stats'] | null>(null);
  const [exploring, setExploring] = useState(false);
  const [selected, setSelected] = useState<ScreenBlueprint | null>(null);
  const [goal, setGoal] = useState('');
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9');
  const [mode, setMode] = useState<'deterministic' | 'llm'>('deterministic');
  const [shotlist, setShotlist] = useState<ShotList | null>(null);
  const [planning, setPlanning] = useState(false);
  const [recording, setRecording] = useState(false);
  const [record, setRecord] = useState<RecordPayload | null>(null);
  const [bridging, setBridging] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${BACKEND}/sources`);
        const d = await res.json() as { sources?: typeof sources };
        const usable = (d.sources || []).filter((s) => s.workspace_path);
        setSources(usable);
        if (usable.length) setSourceId(usable[0].id);
      } catch (e) {
        toast.error(`تعذر جلب المصادر: ${(e as Error).message}`);
      }
    })();
  }, []);

  const explore = useCallback(async () => {
    if (!sourceId) return;
    setExploring(true); setBlueprints([]); setSelected(null); setShotlist(null); setRecord(null);
    try {
      const res = await fetch(`${BACKEND}/walkthrough/blueprints/${encodeURIComponent(sourceId)}`);
      const d = await res.json() as BlueprintsResponse & { detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل الاستكشاف');
      setBlueprints(d.blueprints || []);
      setStats(d.stats || null);
      toast.success(`اكتُشفت ${(d.stats?.screens ?? d.blueprints.length)} شاشة من الكود فعلياً`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setExploring(false); }
  }, [sourceId]);

  const plan = useCallback(async () => {
    if (!selected || !sourceId) return;
    setPlanning(true);
    try {
      const res = await fetch(`${BACKEND}/walkthrough/plan`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source_id: sourceId, screen_id: selected.screen_id, goal_ar: goal, aspect, mode }),
      });
      const d = await res.json() as { shotlist?: ShotList; detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل التخطيط');
      setShotlist(d.shotlist || null);
      toast.success(`خطة جاهزة: ${(d.shotlist?.shots || []).length} لقطات` +
        (d.shotlist?.warnings_ar?.length ? ` — ${d.shotlist.warnings_ar.length} تحذير صادق` : ''));
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setPlanning(false); }
  }, [selected, sourceId, goal, aspect, mode]);

  const recordNow = useCallback(async () => {
    if (!shotlist || !sourceId) return;
    setRecording(true);
    try {
      const res = await fetch(`${BACKEND}/walkthrough/record`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source_id: sourceId, shotlist, viewport: aspect === '9:16' ? 'mobile' : 'desktop' }),
      });
      const d = await res.json() as RecordPayload & { detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل التسجيل');
      setRecord(d);
      toast.success(`التسجيل اكتمل: ${d.ok_count} نجاح / ${d.failed_count} فشل صادق — ${d.video?.file || 'بلا فيديو'}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setRecording(false); }
  }, [shotlist, sourceId, aspect]);

  const openInEditor = useCallback(async () => {
    if (!record?.dir) return;
    setBridging(true);
    try {
      const res = await fetch(`${BACKEND}/walkthrough/open-in-editor`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ record_dir: record.dir, cut_clips: true }),
      });
      const d = await res.json() as EditorBridge & { detail?: string };
      if (!res.ok) throw new Error(d.detail || 'فشل الجسر للمحرر');
      onOpenInEditor(normalizeAdProjectDoc(d.editor_doc));
      toast.success(`فُتح في المحرر اليدوي: ${d.zoom_points.length} نقطة زوم — ` +
        (d.warnings_ar.length ? d.warnings_ar[0] : 'بدون تحذيرات'));
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBridging(false); }
  }, [record, onOpenInEditor]);

  const updateShotText = (idx: number, text: string) => {
    if (!shotlist) return;
    const shots = shotlist.shots.map((s, i) => (i === idx ? { ...s, tts_text: text } : s));
    setShotlist({ ...shotlist, shots });
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <Card className="border-teal-800/40">
        <CardContent className="pt-4 space-y-3">
          <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
            <Compass className="w-4 h-4 text-teal-500" /> معمل الجولات — من كود الشاشة إلى فيديو شرح حي (Wave 9A)
          </Label>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">المشروع (سجل مشاريعي — قراءة فقط)</Label>
              <Select value={sourceId} onValueChange={setSourceId}>
                <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue placeholder="اختر مشروعاً مسجّلاً" /></SelectTrigger>
                <SelectContent>
                  {sources.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name_ar} ({s.id})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button className="self-end gap-2 bg-teal-600 hover:bg-teal-500 text-white"
              disabled={!sourceId || exploring} onClick={explore}>
              {exploring ? <Loader2 className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
              استكشف الشاشات من الكود
            </Button>
          </div>
          {stats && (
            <p className="text-[11px] text-zinc-500">
              {stats.screens} شاشة —{' '}
              {Object.entries(stats.kinds || {}).map(([k, v]) => `${KIND_LABEL[k] || k}: ${v}`).join(' · ')}
            </p>
          )}
        </CardContent>
      </Card>

      {blueprints.length > 0 && (
        <Card className="border-emerald-800/40">
          <CardContent className="pt-4 space-y-3">
            <Label className="text-xs text-zinc-300">الشاشات المكتشفة — اختر واحدة للتخطيط</Label>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto p-1">
              {blueprints.map((bp) => (
                <button key={bp.screen_id} onClick={() => setSelected(bp)}
                  className={cn('text-start rounded-lg border p-2.5 space-y-1 transition-colors',
                    selected?.screen_id === bp.screen_id
                      ? 'border-emerald-600 bg-emerald-500/10'
                      : 'border-zinc-800 hover:border-teal-700/60 bg-black/30')}>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-zinc-100 truncate">{bp.title_ar}</span>
                    <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400 shrink-0">
                      {KIND_LABEL[bp.kind] || bp.kind}
                    </Badge>
                  </div>
                  <p className="text-[10px] text-zinc-500 font-mono truncate" dir="ltr">{bp.route_or_hash}</p>
                  <p className="text-[10px] text-zinc-600">
                    {bp.interactive_controls?.length || 0} عنصر تفاعلي
                    {bp.visual_features?.length ? ` · ${bp.visual_features.join(' / ')}` : ''}
                  </p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {selected && (
        <Card className="border-amber-800/40">
          <CardContent className="pt-4 space-y-3">
            <Label className="text-xs flex items-center gap-1.5 text-zinc-200">
              <Wand2 className="w-4 h-4 text-amber-500" /> تخطيط السكريبت + الحركات للشاشة «{selected.title_ar}»
            </Label>
            {selected.note_ar && <p className="text-[10px] text-amber-400/90 leading-relaxed">{selected.note_ar}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 sm:col-span-1">
                <Label className="text-xs text-zinc-300">هدف الفيديو</Label>
                <Input value={goal} onChange={(e) => setGoal(e.target.value)}
                  placeholder="مثال: شرح شاشة الرادار للعملاء" className="text-xs ad-studio-surface border-zinc-800" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">المقاس</Label>
                <Select value={aspect} onValueChange={(v) => setAspect(v as '16:9' | '9:16')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="16:9">16:9 — شرح أفقي</SelectItem>
                    <SelectItem value="9:16">9:16 — ريلز موبايل</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">وضع التخطيط</Label>
                <Select value={mode} onValueChange={(v) => setMode(v as 'deterministic' | 'llm')}>
                  <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deterministic">حتمي — 0 ثانية / 0 VRAM</SelectItem>
                    <SelectItem value="llm">عقل محلي — عبر عصا VRAM</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button className="w-full gap-2 bg-amber-600 hover:bg-amber-500 text-white"
              disabled={planning} onClick={plan}>
              {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Route className="w-4 h-4" />}
              خطّط السكريبت + الحركات (ShotList)
            </Button>
            {shotlist && (
              <div className="space-y-2">
                {shotlist.warnings_ar.length > 0 && (
                  <div className="rounded-lg border border-amber-700/40 bg-amber-500/5 p-2 space-y-1">
                    {shotlist.warnings_ar.map((w, i) => (
                      <p key={i} className="text-[10px] text-amber-400 leading-relaxed">⚠ {w}</p>
                    ))}
                  </div>
                )}
                {shotlist.shots.map((s, i) => (
                  <div key={s.id} className="rounded-lg border border-zinc-800 bg-black/30 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-teal-300">{s.screen_text}</span>
                      <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-500">{s.duration_sec} ث</Badge>
                    </div>
                    <Textarea rows={2} value={s.tts_text}
                      onChange={(e) => updateShotText(i, e.target.value)}
                      className="text-[11px] ad-studio-surface border-zinc-800 text-zinc-100 leading-relaxed" />
                    <p className="text-[10px] text-zinc-500" dir="rtl">
                      {s.actions.map((a) => ACTION_LABEL[a.action] || a.action).join(' ← ')}
                      {s.zoom_target ? ' · زوم على العنصر المُنقر' : ''}
                    </p>
                  </div>
                ))}
                <Button className="w-full gap-2 bg-rose-600 hover:bg-rose-500 text-white"
                  disabled={recording} onClick={recordNow}>
                  {recording ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
                  سجّل الشاشة الحية (Playwright — فيديو + أحداث)
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {record && (
        <Card className="border-emerald-800/40">
          <CardContent className="pt-4 space-y-3">
            <Label className="text-xs flex items-center gap-1.5 text-zinc-200">
              <MonitorPlay className="w-4 h-4 text-emerald-500" /> نتيجة التسجيل الحي — {record.events_count} حدث مسجّل فعلياً
            </Label>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <Badge className="bg-emerald-600/20 text-emerald-300 border border-emerald-700/40">
                <CheckCircle2 className="w-3 h-3" /> نجاح {record.ok_count}
              </Badge>
              <Badge className="bg-rose-600/20 text-rose-300 border border-rose-700/40">
                <XCircle className="w-3 h-3" /> فشل صادق {record.failed_count}
              </Badge>
              {record.video?.codec && (
                <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400" dir="ltr">{record.video.codec}</Badge>
              )}
            </div>
            {record.video?.url ? (
              <video src={record.video.url} controls className="w-full max-h-80 rounded-lg border border-zinc-800 bg-black" />
            ) : (
              <p className="text-[11px] text-amber-400">{record.video?.file ? 'الفيديو بقي webm — حوّله لاحقاً' : 'بلا فيديو — الأحداث محفوظة بصدق'}</p>
            )}
            <div className="max-h-40 overflow-y-auto rounded-lg border border-zinc-800 bg-black/60 p-2 space-y-1">
              {record.events.filter((e) => e.action !== 'shot_end').map((e, i) => (
                <p key={i} className={cn('text-[10px] font-mono leading-relaxed break-words',
                  e.ok ? 'text-zinc-400' : 'text-rose-400')}>
                  [{(e.t_ms / 1000).toFixed(1)}s] {e.shot_id} ← {ACTION_LABEL[e.action] || e.action}
                  {e.ok ? ' ✓' : ` ✗ ${e.note_ar}`}
                </p>
              ))}
            </div>
            <Button className="w-full gap-2 bg-emerald-600 hover:bg-emerald-500 text-white"
              disabled={bridging || !record.dir} onClick={openInEditor}>
              {bridging ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
              افتح في المحرر اليدوي (توقيتات حقيقية + مقاطع اللقطات)
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
