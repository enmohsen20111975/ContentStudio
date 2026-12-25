'use client';
/**
 * SourcePickerDialog.tsx — اختيار وربط المشاريع رسومياً بالكامل (بالأزرار والنقرات فقط).
 * ====================================================================================
 * بدلاً من كتابة المسارات والـ slug والروابط يدوياً:
 *  1) متصفح مجلدات رسومي مع اكتشاف تلقائي لمشاريع القرص (قراءة فقط).
 *  2) أزرار مرئية لاختيار البراند والمقاس (9:16 | 16:9 | 1:1).
 *  3) اكتشاف تلقائي للسيرفرات الحية الشغالة على localhost + أزرار جاهزة.
 *  4) شرائح قابلة للنقر لمسارات التصوير المكتشفة تلقائياً من المشروع.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUp, Check, ChevronDown, ChevronLeft, FolderKanban, FolderOpen,
  Globe, Loader2, Monitor, Plus, RefreshCw, Smartphone, Square, Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { Aspect, ProjectSource, SourceFormState } from '@/lib/use-sources';

interface FsEntry {
  name: string;
  path: string;
  is_project: boolean;
  tags: string[];
  is_self: boolean;
}
interface FsBrowse {
  current_path: string;
  parent_path: string | null;
  shortcuts: { label: string; path: string }[];
  entries: FsEntry[];
}
interface LiveServer {
  url: string;
  label: string;
  active: boolean;
}

const ASPECT_OPTIONS: { id: Aspect; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: '9:16', label: '9:16 ريلز', sub: 'عمودي', icon: <Smartphone className="w-4 h-4" /> },
  { id: '16:9', label: '16:9 شرح', sub: 'أفقي', icon: <Monitor className="w-4 h-4" /> },
  { id: '1:1', label: '1:1 منشور', sub: 'مربع', icon: <Square className="w-4 h-4" /> },
];

function emptyForm(brands: { id: string }[]): SourceFormState {
  return {
    id: '', name_ar: '', brand_id: brands[0]?.id || '', description_ar: '',
    workspace_path: '', live_url: '', capture_routes: '/', default_aspect: '16:9',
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

export function SourcePickerDialog({ open, editing, brands, onClose, onSave, saving }: {
  open: boolean;
  editing: ProjectSource | null;
  brands: { id: string; name_ar?: string }[];
  onClose: () => void;
  onSave: (form: SourceFormState) => void;
  saving: boolean;
}) {
  const [form, setForm] = useState<SourceFormState>(() =>
    editing ? formOf(editing) : emptyForm(brands));
  const [fs, setFs] = useState<FsBrowse | null>(null);
  const [loadingFs, setLoadingFs] = useState(false);
  const [servers, setServers] = useState<LiveServer[]>([]);
  const [discoveredRoutes, setDiscoveredRoutes] = useState<string[]>(['/']);
  const [selectedRoutes, setSelectedRoutes] = useState<string[]>(['/']);
  const [showManual, setShowManual] = useState(false);

  const loadDir = useCallback(async (dirPath?: string) => {
    setLoadingFs(true);
    try {
      const q = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
      const r = await fetch(`/api/backend/sources/discover/fs${q}`);
      if (r.ok) setFs(await r.json());
    } finally {
      setLoadingFs(false);
    }
  }, []);

  const loadPorts = useCallback(async () => {
    try {
      const r = await fetch('/api/backend/sources/discover/ports');
      if (r.ok) {
        const d = await r.json();
        setServers([...(d.live_local || []), ...(d.presets || [])]);
      }
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    if (!open) return;
    const init = editing ? formOf(editing) : emptyForm(brands);
    setForm(init);
    const routes = init.capture_routes.split('\n').map((x) => x.trim()).filter(Boolean);
    setSelectedRoutes(routes.length ? routes : ['/']);
    setDiscoveredRoutes(routes.length ? routes : ['/']);
    setShowManual(false);
    loadDir(editing?.workspace_path || undefined);
    loadPorts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const pickFolder = async (folderPath: string) => {
    try {
      const r = await fetch(`/api/backend/sources/discover/inspect?path=${encodeURIComponent(folderPath)}`);
      if (!r.ok) return;
      const info = await r.json();
      if (!info.ok) return;
      const routes: string[] = info.suggested_routes?.length ? info.suggested_routes : ['/'];
      setDiscoveredRoutes(routes);
      setSelectedRoutes(routes.slice(0, 4));
      setForm((prev) => ({
        ...prev,
        id: editing ? prev.id : (info.suggested_id || prev.id),
        name_ar: editing ? prev.name_ar : (info.suggested_name_ar || prev.name_ar),
        description_ar: prev.description_ar || info.suggested_description_ar || '',
        brand_id: brands.some((b) => b.id === info.suggested_brand_id) ? info.suggested_brand_id : prev.brand_id,
        default_aspect: (info.suggested_aspect as Aspect) || prev.default_aspect,
        workspace_path: info.workspace_path,
        capture_routes: routes.slice(0, 4).join('\n'),
      }));
    } catch { /* silent */ }
  };

  const toggleRoute = (rt: string) => {
    setSelectedRoutes((prev) => {
      const next = prev.includes(rt) ? prev.filter((x) => x !== rt) : [...prev, rt];
      const finalRoutes = next.length ? next : ['/'];
      setForm((f) => ({ ...f, capture_routes: finalRoutes.join('\n') }));
      return finalRoutes;
    });
  };

  if (!open) return null;
  const set = (patch: Partial<SourceFormState>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3" role="dialog" aria-modal="true" aria-label="اختيار مشروع رسومياً">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-4 ad-studio-surface">
        {/* الرأس */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-teal-400" />
            <span className="text-sm font-bold text-zinc-100">
              {editing ? `تعديل المشروع: ${editing.name_ar}` : 'ربط مشروع جديد (اختيار بالضغط)'}
            </span>
          </div>
          <Badge variant="outline" className="text-[9px] border-emerald-700/50 text-emerald-300">
            قراءة فقط · بلا كتابة يدوية
          </Badge>
        </div>

        {/* 1) متصفح المجلدات الرسومي */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
              1) اختر مجلد المشروع بالماوس
            </Label>
            <div className="flex flex-wrap items-center gap-1">
              {fs?.shortcuts.map((sc) => (
                <button key={sc.path} type="button" onClick={() => loadDir(sc.path)}
                  className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-teal-600/60 hover:text-teal-300">
                  {sc.label}
                </button>
              ))}
              {fs?.parent_path && (
                <button type="button" onClick={() => loadDir(fs.parent_path!)}
                  className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-800 flex items-center gap-0.5">
                  <ArrowUp className="w-3 h-3" /> للأعلى
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5">
            <span className="text-[10px] font-mono text-zinc-400 truncate" dir="ltr">
              {fs?.current_path || '…'}
            </span>
            {fs?.current_path && (
              <Button type="button" size="sm" variant="outline"
                className="h-6 text-[10px] border-emerald-700/50 text-emerald-300 hover:bg-emerald-500/10 shrink-0"
                onClick={() => pickFolder(fs.current_path)}>
                <Check className="w-3 h-3" /> اختيار هذا المجلد
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
            {loadingFs && (
              <div className="col-span-2 py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-teal-400" /> جاري قراءة المجلدات…
              </div>
            )}
            {!loadingFs && fs?.entries.map((entry) => {
              const active = form.workspace_path === entry.path;
              return (
                <div key={entry.path} className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors',
                  active ? 'border-emerald-500/70 bg-emerald-500/15' : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700',
                )}>
                  <button type="button" onClick={() => loadDir(entry.path)}
                    className="flex items-center gap-2 min-w-0 text-start flex-1">
                    <FolderOpen className={cn('w-4 h-4 shrink-0', entry.is_project ? 'text-teal-400' : 'text-zinc-500')} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-100 truncate" dir="ltr">{entry.name}</p>
                      {entry.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {entry.tags.map((t) => (
                            <span key={t} className="text-[9px] text-zinc-400 bg-zinc-800/80 rounded px-1">{t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                  <Button type="button" size="sm"
                    className={cn('h-7 text-[10px] shrink-0', active
                      ? 'bg-emerald-600 text-white' : 'bg-zinc-800 hover:bg-teal-600 text-zinc-200')}
                    onClick={() => pickFolder(entry.path)}>
                    {active ? <><Check className="w-3 h-3" /> محدد</> : 'اختيار'}
                  </Button>
                </div>
              );
            })}
          </div>
          {form.workspace_path && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-700/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="font-bold">تم الاختيار:</span>
              <span className="truncate font-mono" dir="ltr">{form.name_ar} ({form.workspace_path})</span>
            </div>
          )}
        </div>

        {/* 2) اختيار البراند والمقاس بالأزرار */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-200">2) البراند</Label>
            <div className="flex flex-col gap-1.5">
              {brands.map((b) => {
                const active = form.brand_id === b.id;
                return (
                  <button key={b.id} type="button" onClick={() => set({ brand_id: b.id })}
                    className={cn(
                      'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors text-start',
                      active ? 'border-teal-500 bg-teal-500/15 text-teal-200' : 'border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:text-zinc-200',
                    )}>
                    <span className="truncate">{b.name_ar || b.id}</span>
                    {active && <Check className="w-3.5 h-3.5 text-teal-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-200">3) المقاس الافتراضي</Label>
            <div className="grid grid-cols-3 gap-1.5">
              {ASPECT_OPTIONS.map((a) => {
                const active = form.default_aspect === a.id;
                return (
                  <button key={a.id} type="button" onClick={() => set({ default_aspect: a.id })}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1 rounded-lg border py-2.5 px-1 text-center transition-colors',
                      active ? 'border-amber-500 bg-amber-500/15 text-amber-200' : 'border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:text-zinc-200',
                    )}>
                    {a.icon}
                    <span className="text-[11px] font-bold">{a.label}</span>
                    <span className="text-[9px] text-zinc-500">{a.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3) الرابط الحي (اكتشاف تلقائي للسيرفرات الشغالة) + مسارات التصوير */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-amber-400" />
              4) الرابط الحي للتصوير (اضغط للاختيار)
            </Label>
            <button type="button" onClick={loadPorts}
              className="text-[10px] text-zinc-400 hover:text-teal-300 flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> تحديث السيرفرات
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => set({ live_url: '' })}
              className={cn(
                'rounded-lg border px-2.5 py-1 text-[11px] transition-colors',
                !form.live_url ? 'border-teal-500 bg-teal-500/15 text-teal-200' : 'border-zinc-800 bg-zinc-900/50 text-zinc-400',
              )}>
              بلا رابط حي (ملفات فقط)
            </button>
            {servers.map((srv) => {
              const active = form.live_url === srv.url;
              return (
                <button key={srv.url} type="button" onClick={() => set({ live_url: srv.url })}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[11px] transition-colors flex items-center gap-1.5',
                    active ? 'border-amber-500 bg-amber-500/15 text-amber-200' : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700',
                  )}>
                  <span className={cn('w-2 h-2 rounded-full', srv.active ? 'bg-emerald-400' : 'bg-zinc-500')} />
                  <span>{srv.label}</span>
                  <span className="font-mono text-[10px] text-zinc-400" dir="ltr">{srv.url}</span>
                </button>
              );
            })}
          </div>

          {form.live_url && (
            <div className="space-y-1.5 pt-1">
              <Label className="text-[11px] text-zinc-400">مسارات الشاشات للتصوير (اضغط لتفعيل/إلغاء):</Label>
              <div className="flex flex-wrap gap-1.5">
                {discoveredRoutes.map((rt) => {
                  const on = selectedRoutes.includes(rt);
                  return (
                    <button key={rt} type="button" onClick={() => toggleRoute(rt)} dir="ltr"
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-[11px] font-mono transition-colors',
                        on ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300' : 'border-zinc-800 bg-zinc-900/50 text-zinc-500',
                      )}>
                      {on ? '✓ ' : '+ '}{rt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* خيار تعديل يدوي مطوي اختياري فقط لمن يريد */}
        <div className="border-t border-zinc-800 pt-2">
          <button type="button" onClick={() => setShowManual((v) => !v)}
            className="text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1">
            {showManual ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            تخصيص الاسم أو رابط مخصص (اختياري)
          </button>
          {showManual && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
              <Input value={form.name_ar} onChange={(e) => set({ name_ar: e.target.value })}
                placeholder="اسم المشروع" className="text-xs ad-studio-surface border-zinc-800" />
              <Input dir="ltr" value={form.id} disabled={Boolean(editing)}
                onChange={(e) => set({ id: e.target.value })}
                placeholder="slug" className="text-xs font-mono ad-studio-surface border-zinc-800" />
              <Input dir="ltr" value={form.live_url} onChange={(e) => set({ live_url: e.target.value })}
                placeholder="https://..." className="text-xs font-mono ad-studio-surface border-zinc-800" />
            </div>
          )}
        </div>

        {/* أزرار الحفظ */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10px] text-zinc-500">يُحفظ محلياً في config/project_sources.local.json</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-8 border-zinc-700 text-zinc-300" onClick={onClose} disabled={saving}>
              إلغاء
            </Button>
            <Button size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white"
              disabled={saving || !form.id.trim() || !form.name_ar.trim()}
              onClick={() => onSave(form)}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              {editing ? 'حفظ التعديل' : 'ربط المشروع الآن'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
