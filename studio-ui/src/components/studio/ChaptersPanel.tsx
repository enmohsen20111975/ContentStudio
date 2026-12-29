'use client';
/**
 * ChaptersPanel.tsx — فصول الفيديو للموقع التفاعلي (Wave 9C — المخرج 7).
 * ============================================================================
 * عرض/تحميل الملفات الثلاثة (<slug>.chapters.json / .chapters.vtt /
 * .youtube_timestamps.txt) من media/export عبر GET /api/lessons/chapters/{slug}
 * — الطالب يضغط أي فصل على منصة M2Y فينتقل الفيديو له مباشرة.
 * Rule 27: لا فصول = رسالة صادقة (صدّر الفيديو أولاً) — بلا بيانات مختلقة.
 */
import React, { useCallback, useState } from 'react';
import { Download, FileText, ListVideo, Loader2, Youtube } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const BACKEND = '/api/backend';

interface Chapter {
  id: string; index: number; kind: string;
  title_ar: string; title_en: string;
  start_sec: number; end_sec: number;
  start_mmss: string; end_mmss: string;
  key_terms: string[];
  thumbnail_time_sec: number;
}
interface ChaptersResponse {
  slug: string; found: boolean;
  files?: Record<string, { file: string; url: string; size_bytes: number }>;
  video_file?: string; total_duration_sec?: number; estimated?: boolean;
  chapters: Chapter[];
  detail?: string;
}

export function ChaptersPanel() {
  const [slug, setSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ChaptersResponse | null>(null);

  const load = useCallback(async () => {
    const s = slug.trim().toLowerCase();
    if (!s) return;
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND}/lessons/chapters/${encodeURIComponent(s)}`);
      const d = await res.json() as ChaptersResponse;
      if (!res.ok) throw new Error(d.detail || 'فشل جلب الفصول');
      setData(d);
      toast.success(`${d.chapters.length} فصلاً متطابقاً مع ${d.video_file}`);
    } catch (e) {
      setData(null);
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  const kindBadge = (kind: string) => {
    const map: Record<string, string> = {
      intro: 'border-teal-700/60 text-teal-300',
      outro: 'border-teal-700/60 text-teal-300',
      heading: 'border-emerald-700/60 text-emerald-300',
      formula: 'border-emerald-700/60 text-emerald-300',
      'worked-example': 'border-emerald-700/60 text-emerald-300',
      'exam-tip': 'border-amber-700/60 text-amber-300',
      quiz: 'border-rose-700/60 text-rose-300',
      answer: 'border-rose-700/60 text-rose-300',
    };
    return map[kind] || 'border-zinc-700 text-zinc-400';
  };

  return (
    <Card className="border-teal-800/40">
      <CardContent className="pt-4 space-y-3">
        <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
          <ListVideo className="w-4 h-4 text-teal-500" />
          فصول الفيديو (Chapters) — للرفع على منصة M2Y ويوتيوب
        </Label>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="space-y-1.5 flex-1 min-w-[220px]">
            <Label className="text-xs text-zinc-300">معرّف الدرس (slug) — مثل ohm-law-circuits</Label>
            <Input value={slug} onChange={(e) => setSlug(e.target.value)} dir="ltr"
              placeholder="ohm-law-circuits"
              className="text-xs ad-studio-surface border-zinc-800"
              onKeyDown={(e) => { if (e.key === 'Enter') load(); }} />
          </div>
          <Button className="gap-2 bg-teal-600 hover:bg-teal-500 text-white text-xs"
            disabled={loading || !slug.trim()} onClick={load}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ListVideo className="w-4 h-4" />}
            اعرض الفصول
          </Button>
        </div>

        {data?.found && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <Badge variant="outline" className="border-teal-700/60 text-teal-300">
                {data.video_file}
              </Badge>
              <Badge variant="outline" className="border-zinc-700 text-zinc-400">
                {data.total_duration_sec} ثانية
              </Badge>
              {data.estimated && (
                <Badge variant="outline" className="border-amber-700/60 text-amber-300">
                  توقيتات تقديرية (بلا رندر نهائي)
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {data.files?.json && (
                <a href={data.files.json.url} download className="flex items-center gap-1.5 text-[11px] text-emerald-300 border border-emerald-800/60 rounded-md px-2 py-1 hover:bg-emerald-900/20">
                  <FileText className="w-3.5 h-3.5" /> {data.files.json.file}
                </a>
              )}
              {data.files?.vtt && (
                <a href={data.files.vtt.url} download className="flex items-center gap-1.5 text-[11px] text-teal-300 border border-teal-800/60 rounded-md px-2 py-1 hover:bg-teal-900/20">
                  <Download className="w-3.5 h-3.5" /> {data.files.vtt.file}
                </a>
              )}
              {data.files?.youtube && (
                <a href={data.files.youtube.url} download className="flex items-center gap-1.5 text-[11px] text-rose-300 border border-rose-800/60 rounded-md px-2 py-1 hover:bg-rose-900/20">
                  <Youtube className="w-3.5 h-3.5" /> {data.files.youtube.file}
                </a>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1 p-1">
              {data.chapters.map((ch) => (
                <div key={ch.id}
                  className="flex items-center gap-2 rounded-md border border-zinc-800 bg-black/30 px-2 py-1.5">
                  <span className="text-[10px] font-mono text-teal-400 shrink-0" dir="ltr">
                    {ch.start_mmss}–{ch.end_mmss}
                  </span>
                  <Badge variant="outline" className={`text-[9px] ${kindBadge(ch.kind)}`}>
                    {ch.kind}
                  </Badge>
                  <span className="text-[11px] text-zinc-200 truncate">{ch.title_ar}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
