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
  FolderKanban, Loader2, Pencil, Plus, Trash2, ExternalLink,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { StudioPipeline } from '@/lib/use-studio-pipeline';
import {
  useProjectSources, type FactoryPrefill, type ProjectSource, type SourceFormState,
} from '@/lib/use-sources';
import { SourceStoryPanel } from './SourceStoryPanel';
import { SourceCapturePanel } from './SourceCapturePanel';
import { SourceMediaGallery } from './SourceMediaGallery';
import { SourcePickerDialog } from './SourcePickerDialog';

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

      <SourcePickerDialog
        open={formOpen} editing={editing}
        brands={pipeline.brands.map((b) => ({ id: b.id, name_ar: b.name_ar }))}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSave={onSave} saving={saving} />
    </div>
  );
}
