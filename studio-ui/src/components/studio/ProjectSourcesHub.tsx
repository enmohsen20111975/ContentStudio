'use client';
/**
 * ProjectSourcesHub.tsx — تبويب «مشاريعي والمصادر» (Wave 2 المخرج 2.4).
 * ====================================================================
 * بطاقات المشاريع المرتبطة (Project Sources) + نموذج إضافة/تعديل +
 * لوحة المسح واستخراج الأفكار + التصوير الحي + معرض الوسائط المكتشفة.
 * القراءة من المشاريع الخارجية قراءة فقط، والألوان emerald/teal/amber/rose
 * على داكن RTL (دستور المادة 8).
 */
import React, { useMemo, useState } from 'react';
import {
  FolderKanban, Loader2, Pencil, Plus, Trash2, FolderOpen, Globe, ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { StudioPipeline } from '@/lib/use-studio-pipeline';
import {
  useProjectSources, type Aspect, type FactoryPrefill, type ProjectSource, type SourceFormState,
} from '@/lib/use-sources';
import { SourceStoryPanel } from './SourceStoryPanel';
import { SourceCapturePanel } from './SourceCapturePanel';
import { SourceMediaGallery } from './SourceMediaGallery';

const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1'];

function emptyForm(brands: { id: string }[]): SourceFormState {
  return {
    id: '', name_ar: '', brand_id: brands[0]?.id || '', description_ar: '',
    workspace_path: '', live_url: '', capture_routes: '/', default_aspect: '9:16',
  };
}

function formOf(s: ProjectSource): SourceFormState {
  return {
    id: s.id, name_ar: s.name_ar, brand_id: s.brand_id,
    description_ar: s.description_ar || '',
    workspace_path: s.workspace_path || '', live_url: s.live_url || '',
    capture_routes: (s.capture_routes || []).join('\n') || '/',
    default_aspect: s.default_aspect || '9:16',
  };
}

/** نموذج إضافة/تعديل مشروع — Modal بسيط متاح بلوحة المفاتيح (aria-modal). */
function SourceFormDialog({ open, editing, brands, onClose, onSave, saving }: {
  open: boolean;
  editing: ProjectSource | null;
  brands: { id: string; name_ar?: string }[];
  onClose: () => void;
  onSave: (form: SourceFormState) => void;
  saving: boolean;
}) {
  const [form, setForm] = useState<SourceFormState>(() =>
    editing ? formOf(editing) : emptyForm(brands));
  React.useEffect(() => {
    if (open) setForm(editing ? formOf(editing) : emptyForm(brands));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);
  if (!open) return null;
  const set = (patch: Partial<SourceFormState>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label="نموذج مشروع">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-3 ad-studio-surface">
        <div className="flex items-center justify-between">
          <Label className="text-sm text-zinc-100 flex items-center gap-1.5">
            <FolderKanban className="w-4 h-4 text-teal-500" />
            {editing ? `تعديل المشروع: ${editing.name_ar}` : 'إضافة مشروع جديد'}
          </Label>
          <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-500">قراءة فقط على المشروع الخارجي</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">المعرّف (slug لاتيني){editing && ' — ثابت'}</Label>
            <Input dir="ltr" value={form.id} disabled={Boolean(editing)}
              onChange={(e) => set({ id: e.target.value })}
              placeholder="my_project" className="text-xs ad-studio-surface border-zinc-800" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">الاسم العربي</Label>
            <Input value={form.name_ar} onChange={(e) => set({ name_ar: e.target.value })}
              placeholder="اسم المشروع كما يظهر في الاستوديو" className="text-xs ad-studio-surface border-zinc-800" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-zinc-300">البراند</Label>
          <Select value={form.brand_id} onValueChange={(v) => set({ brand_id: v })}>
            <SelectTrigger className="text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
            <SelectContent>
              {brands.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name_ar || b.id}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-zinc-300">الوصف (اختياري)</Label>
          <Input value={form.description_ar} onChange={(e) => set({ description_ar: e.target.value })}
            className="text-xs ad-studio-surface border-zinc-800" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300 flex items-center gap-1">
              <FolderOpen className="w-3.5 h-3.5 text-emerald-500" /> مجلد المشروع المحلي (قراءة فقط)
            </Label>
            <Input dir="ltr" value={form.workspace_path} onChange={(e) => set({ workspace_path: e.target.value })}
              placeholder="/home/USER/projects/my_app" className="text-xs font-mono ad-studio-surface border-zinc-800" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-amber-500" /> الرابط الحي (للتصوير)
            </Label>
            <Input dir="ltr" value={form.live_url} onChange={(e) => set({ live_url: e.target.value })}
              placeholder="http://localhost:3000 أو https://…" className="text-xs font-mono ad-studio-surface border-zinc-800" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">مسارات التصوير (مسار لكل سطر — يبدأ بـ /)</Label>
            <Textarea dir="ltr" rows={3} value={form.capture_routes}
              onChange={(e) => set({ capture_routes: e.target.value })}
              className="text-xs font-mono ad-studio-surface border-zinc-800" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">المقاس الافتراضي</Label>
            <Select value={form.default_aspect} onValueChange={(v) => set({ default_aspect: v as Aspect })}>
              <SelectTrigger className="text-xs ad-studio-surface border-zinc-800 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ASPECTS.map((a) => <SelectItem key={a} value={a} dir="ltr">{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-[10px] text-zinc-500 leading-relaxed">
          المسارات والروابط تُحفظ في config/project_sources.local.json المستبعد من Git — لا تُلتزم مساراتك الشخصية أبداً.
        </p>
        <div className="flex items-center gap-2 justify-end">
          <Button variant="outline" size="sm" className="h-8 border-zinc-700 text-zinc-300" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white"
            disabled={saving || !form.id.trim() || !form.name_ar.trim()}
            onClick={() => onSave(form)}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {editing ? 'حفظ التعديل' : 'إضافة المشروع'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function SourceCard({ s, selected, onSelect, onEdit, onDelete }: {
  s: ProjectSource; selected: boolean;
  onSelect: () => void; onEdit: () => void; onDelete: () => void;
}) {
  return (
    <div className={cn(
      'rounded-xl border p-3 space-y-2 transition-colors cursor-pointer',
      selected ? 'border-teal-600/60 bg-teal-600/10' : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700',
    )} onClick={onSelect} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(); }}
      aria-pressed={selected}>
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <p className="text-sm font-bold text-zinc-100 truncate">{s.name_ar}</p>
          <p className="text-[10px] text-zinc-500 font-mono truncate" dir="ltr">{s.id}</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-zinc-400 hover:text-amber-300"
            onClick={(e) => { e.stopPropagation(); onEdit(); }} aria-label={`تعديل ${s.name_ar}`}>
            <Pencil className="w-3.5 h-3.5" />
          </Button>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-zinc-400 hover:text-rose-300"
            onClick={(e) => { e.stopPropagation(); onDelete(); }} aria-label={`حذف ${s.name_ar}`}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400" dir="ltr">{s.brand_id}</Badge>
        {s.workspace_path && (
          <Badge variant="outline" className="text-[9px] border-emerald-700/50 text-emerald-300">مجلد محلي</Badge>
        )}
        {s.live_url && (
          <Badge variant="outline" className="text-[9px] border-amber-700/50 text-amber-300 flex items-center gap-1">
            <ExternalLink className="w-2.5 h-2.5" /> رابط حي
          </Badge>
        )}
        <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-500" dir="ltr">{s.default_aspect}</Badge>
      </div>
    </div>
  );
}

export function ProjectSourcesHub({ pipeline, onConvertToFactory }: {
  pipeline: StudioPipeline;
  onConvertToFactory: (prefill: FactoryPrefill) => void;
}) {
  const hub = useProjectSources(pipeline.brands);
  const [selectedId, setSelectedId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectSource | null>(null);
  const [saving, setSaving] = useState(false);
  const selected = useMemo(
    () => hub.sources.find((s) => s.id === selectedId) || null,
    [hub.sources, selectedId]);

  const onSave = async (form: SourceFormState) => {
    setSaving(true);
    const saved = await hub.saveSource(form, editing?.id);
    setSaving(false);
    if (saved) {
      setFormOpen(false);
      setEditing(null);
      setSelectedId(saved.id);
    }
  };

  const onDelete = async (s: ProjectSource) => {
    if (!window.confirm(`حذف «${s.name_ar}» من سجل المصادر؟ (لا يُحذف أي ملف من المشروع الخارجي)`)) return;
    await hub.deleteSource(s.id);
    if (selectedId === s.id) setSelectedId('');
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">
        {/* قائمة المشاريع */}
        <Card className="border-zinc-800 ad-studio-surface-40">
          <CardContent className="pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-zinc-200 flex items-center gap-1.5">
                <FolderKanban className="w-4 h-4 text-teal-500" /> المشاريع المرتبطة
              </Label>
              <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400">{hub.sources.length}</Badge>
            </div>
            <Button
              variant="outline" size="sm"
              className="w-full gap-1.5 h-8 border-emerald-700/50 text-emerald-300 hover:bg-emerald-500/10"
              onClick={() => { setEditing(null); setFormOpen(true); }}
            >
              <Plus className="w-3.5 h-3.5" /> إضافة مشروع
            </Button>
            <div className="space-y-2 max-h-[420px] overflow-y-auto p-0.5">
              {hub.loading && (
                <div className="flex items-center gap-2 text-xs text-zinc-500 py-4 justify-center">
                  <Loader2 className="w-4 h-4 animate-spin" /> جارٍ التحميل…
                </div>
              )}
              {!hub.loading && !hub.sources.length && (
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  لا مشاريع بعد — أضف مشروعك الأول بمجلده المحلي (workspace_path) أو رابطه الحي (live_url) وابدأ المسح.
                </p>
              )}
              {hub.sources.map((s) => (
                <SourceCard key={s.id} s={s} selected={s.id === selectedId}
                  onSelect={() => setSelectedId(s.id)}
                  onEdit={() => { setEditing(s); setFormOpen(true); }}
                  onDelete={() => void onDelete(s)} />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* اللوحات الرئيسية */}
        <div className="space-y-4 min-w-0">
          {!selected ? (
            <Card className="border-zinc-800 ad-studio-surface-40">
              <CardContent className="pt-6 pb-6 text-center space-y-2">
                <FolderKanban className="w-10 h-10 text-zinc-700 mx-auto" />
                <p className="text-sm text-zinc-300 font-bold">اختر مشروعاً من القائمة أو أضف مشروعاً جديداً</p>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  ContentStudio يقرأ مشاريعك قراءة فقط: مستندات + git + صور + PDF — ويصور شاشاتها الحية
                  عبر روابطها المسجلة (بحارس SSRF صارم) — ثم يحوّلها لأفكار فيديو بضغطة زر.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <SourceStoryPanel hub={hub} source={selected} onConvertToFactory={onConvertToFactory} />
              <SourceCapturePanel hub={hub} source={selected} />
              <SourceMediaGallery
                hub={hub} sourceId={selected.id}
                images={hub.digest && hub.digest.source_id === selected.id ? hub.digest.images : []} />
            </>
          )}
        </div>
      </div>

      <SourceFormDialog
        open={formOpen} editing={editing}
        brands={pipeline.brands.map((b) => ({ id: b.id, name_ar: b.name_ar }))}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSave={onSave} saving={saving} />
    </div>
  );
}
