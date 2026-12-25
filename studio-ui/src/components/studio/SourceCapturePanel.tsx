'use client';
/**
 * SourceCapturePanel.tsx — التصوير الحي للشاشة وجولات الـ Walkthrough (Wave 2).
 * ===========================================================================
 * وضعا التصوير: لقطات سريعة للمسارات أو جولة تفاعلية (goto/click/scroll/wait)
 * مع فيديو شاشة اختياري — مقاس desktop 1920×1080 أو mobile 1080×1920.
 * سجل حي (SSE) + معرض فوري للقطات/الفيديو + إضافة لمكتبة الأصول.
 * Rule 27: الفشل صادق وصريح (تطبيق غير متاح / playwright غائب / مسار مرفوض SSRF).
 */
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Camera, Loader2, MonitorPlay, PlusSquare, TerminalSquare, Smartphone, Monitor,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { CaptureSession, ProjectSource, SourcesHub } from '@/lib/use-sources';

const MODE_LABEL: Record<string, string> = {
  image: 'لقطة', video: 'فيديو', manifest: 'مانيفست',
};

export function SourceCapturePanel({ hub, source }: {
  hub: SourcesHub;
  source: ProjectSource;
}) {
  const sourceId = source.id;
  const [mode, setMode] = useState<'screenshots' | 'walkthrough'>('screenshots');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>(
    source.default_aspect === '9:16' ? 'mobile' : 'desktop');
  const [routesText, setRoutesText] = useState(
    (source.capture_routes && source.capture_routes.length
      ? source.capture_routes : ['/']).join('\n'));
  const [stepsText, setStepsText] = useState(
    JSON.stringify([
      { action: 'goto', path: '/', wait_ms: 2000 },
      { action: 'scroll', delta_y: 600, duration_sec: 2 },
    ], null, 2));
  const [recordVideo, setRecordVideo] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const sessions = hub.captures[sourceId] || [];

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [hub.captureLogs.length]);

  useEffect(() => {
    void hub.refreshCaptures(sourceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId]);

  const start = async () => {
    if (mode === 'screenshots') {
      const routes = routesText.split(/[\n,]+/).map((r) => r.trim()).filter(Boolean);
      if (!routes.length) return;
      await hub.startCapture(sourceId, { mode, viewport, routes });
    } else {
      let steps: Record<string, unknown>[];
      try {
        steps = JSON.parse(stepsText) as Record<string, unknown>[];
        if (!Array.isArray(steps) || !steps.length) throw new Error('steps فارغة');
      } catch {
        toast.error('صيغة خطوات الجولة غير صالحة — JSON Array من goto/click/scroll/wait');
        return;
      }
      await hub.startCapture(sourceId, { mode, viewport, steps, record_video: recordVideo });
    }
  };

  const importOne = async (rel: string) => {
    // اللقطات تُنسخ من مخرجات ContentStudio نفسها (وليس من المشروع الخارجي)
    await hub.importCapture(sourceId, rel);
  };

  if (!source.live_url) {
    return (
      <Card className="border-zinc-800 ad-studio-surface-40">
        <CardContent className="pt-4 pb-4">
          <Label className="text-xs flex items-center gap-1.5 text-zinc-400">
            <Camera className="w-4 h-4 text-teal-500" /> التصوير الحي للشاشة
          </Label>
          <p className="text-[11px] text-amber-400 mt-2 leading-relaxed">
            المصدر بلا live_url — أضف رابطاً حياً (http://localhost:PORT أو https://…) من نموذج
            تعديل المشروع لتفعيل التصوير الحي والجولات.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-teal-800/40">
      <CardContent className="pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
            <Camera className="w-4 h-4 text-teal-500" /> التصوير الحي — لقطات وجولات الشاشة
          </Label>
          <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400" dir="ltr">
            {source.live_url}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">وضع التصوير</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as 'screenshots' | 'walkthrough')}>
              <SelectTrigger className="text-xs ad-studio-surface border-zinc-800">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="screenshots">لقطات شاشة سريعة</SelectItem>
                <SelectItem value="walkthrough">جولة تفاعلية + فيديو شاشة</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">المقاس</Label>
            <Select value={viewport} onValueChange={(v) => setViewport(v as 'desktop' | 'mobile')}>
              <SelectTrigger className="text-xs ad-studio-surface border-zinc-800">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desktop">
                  <span className="flex items-center gap-1.5"><Monitor className="w-3 h-3" /> 16:9 سطح مكتب (1920×1080)</span>
                </SelectItem>
                <SelectItem value="mobile">
                  <span className="flex items-center gap-1.5"><Smartphone className="w-3 h-3" /> 9:16 موبايل (1080×1920)</span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {mode === 'screenshots' ? (
          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">المسارات (مسار في كل سطر — يبدأ بـ / حصراً)</Label>
            <Textarea dir="ltr" rows={3} value={routesText}
              onChange={(e) => setRoutesText(e.target.value)}
              className="text-xs font-mono ad-studio-surface border-zinc-800 text-zinc-100" />
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-zinc-300">خطوات الجولة (JSON — goto/click/scroll/wait)</Label>
              <div className="flex items-center gap-2">
                <Switch id="rec-video" checked={recordVideo} onCheckedChange={setRecordVideo} />
                <Label htmlFor="rec-video" className={cn('text-[11px] cursor-pointer', recordVideo ? 'text-emerald-300' : 'text-zinc-400')}>
                  تسجيل فيديو الشاشة (MP4)
                </Label>
              </div>
            </div>
            <Textarea dir="ltr" rows={6} value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              className="text-[11px] font-mono ad-studio-surface border-zinc-800 text-zinc-100" />
          </div>
        )}

        <Button
          className="w-full gap-2 bg-teal-600 hover:bg-teal-500 text-white"
          disabled={hub.capturing}
          onClick={start}
        >
          {hub.capturing ? <Loader2 className="w-4 h-4 animate-spin" />
            : mode === 'screenshots' ? <Camera className="w-4 h-4" /> : <MonitorPlay className="w-4 h-4" />}
          تصوير الشاشة الآن
        </Button>

        {(hub.captureLogs.length > 0 || hub.captureJob) && (
          <div className="space-y-1.5">
            <Label className="text-xs flex items-center gap-1.5 text-zinc-300">
              <TerminalSquare className="w-4 h-4 text-teal-500" /> سجل حي (SSE)
              {hub.captureJob && (
                <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-400">
                  {hub.captureJob.status === 'running' ? 'يعمل…' : hub.captureJob.status === 'done' ? 'اكتمل' : 'فشل'}
                </Badge>
              )}
            </Label>
            <div ref={logRef} className="rounded-lg border border-zinc-800 bg-black/60 p-2 max-h-44 overflow-y-auto" dir="rtl">
              {hub.captureLogs.slice(-50).map((ev, i) => (
                <p key={i} className="text-[10px] font-mono text-zinc-400 leading-relaxed break-words">
                  {ev.message_ar}
                </p>
              ))}
              {!hub.captureLogs.length && <p className="text-[10px] text-zinc-600">في انتظار الأحداث…</p>}
            </div>
            {hub.captureJob?.error && (
              <p className="text-xs text-rose-400 leading-relaxed">{hub.captureJob.error}</p>
            )}
          </div>
        )}

        {sessions.length > 0 && (
          <div className="space-y-2">
            <Label className="text-xs text-zinc-300">معرض اللقطات والفيديو ({sessions.length} جلسة)</Label>
            <div className="max-h-96 overflow-y-auto space-y-3 p-1">
              {sessions.map((s: CaptureSession) => (
                <div key={s.session} className="space-y-2">
                  <p className="text-[10px] text-zinc-500 font-mono" dir="ltr">{s.session}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {s.items.filter((it) => it.kind !== 'manifest').map((it) => (
                      <div key={it.rel} className="rounded-lg border border-zinc-800 bg-black/40 overflow-hidden space-y-1.5">
                        {it.kind === 'image' ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.url} alt={`لقطة ${it.file}`} className="h-24 w-full object-cover" loading="lazy" />
                        ) : (
                          <div className="h-24 flex items-center justify-center bg-zinc-900/60 text-teal-400">
                            <MonitorPlay className="w-6 h-6" />
                          </div>
                        )}
                        <div className="px-2 pb-2 space-y-1">
                          <p className="text-[10px] text-zinc-400 truncate" dir="ltr" title={it.file}>{it.file}</p>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[9px] border-zinc-700 text-zinc-500">
                              {MODE_LABEL[it.kind] || it.kind}
                            </Badge>
                            {it.kind === 'image' && (
                              <Button
                                variant="outline" size="sm"
                                className="h-6 gap-1 text-[10px] border-emerald-700/50 text-emerald-300 hover:bg-emerald-500/10"
                                onClick={() => importOne(it.rel)}
                                aria-label={`إضافة ${it.file} لمكتبة الأصول`}
                              >
                                <PlusSquare className="w-3 h-3" /> إضافة لمكتبة الأصول
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
