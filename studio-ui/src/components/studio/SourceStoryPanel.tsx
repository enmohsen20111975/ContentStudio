'use client';
/**
 * SourceStoryPanel.tsx — مسح المشروع + استخراج أفكار الفيديوهات (Wave 2).
 * ======================================================================
 * زر «مسح المشروع واستخراج أفكار الفيديوهات» بمفتاحي وضع:
 *   - ذكاء محلي gpt-oss-20b (عبر عصا VRAM كاملة)
 *   - سريع أوفلاين (حتمي — صفر ادعاءات، Rule 27)
 * البطاقات الناتجة تعرض مراجعها الحقيقية (source_refs) وزر
 * «حوّل لفيديو في مصنع اليوم» يعبّئ مصنع اليوم ويبدّل التبويب.
 */
import React from 'react';
import {
  GitCommitHorizontal, Loader2, ScanSearch, Sparkles, Film, FileText,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { FactoryPrefill, ProjectSource, ScanDigest, SourcesHub, StoryIdea } from '@/lib/use-sources';

const FORMAT_LABEL: Record<string, string> = {
  feature_ad: 'إعلان ميزة',
  walkthrough: 'جولة حية',
  technical_explainer: 'شرح تقني',
  lesson: 'درس',
};

function StatChip({ n, label }: { n: number; label: string }) {
  return (
    <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-300">
      {label}: {n}
    </Badge>
  );
}

function DigestSummary({ digest }: { digest: ScanDigest }) {
  const stats = digest.stats || { docs: 0, images: 0, pdfs: 0, commits: 0 };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatChip n={stats.docs} label="مستندات" />
        <StatChip n={stats.commits} label="إنجازات git" />
        <StatChip n={stats.images} label="صور" />
        <StatChip n={stats.pdfs} label="PDF" />
        <Badge variant="outline" className="text-[10px] border-emerald-700/50 text-emerald-300">
          قراءة فقط — لم يُلمس المشروع الخارجي
        </Badge>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg border border-zinc-800 bg-black/40 p-2 max-h-44 overflow-y-auto space-y-1">
          <Label className="text-[10px] text-zinc-500 flex items-center gap-1">
            <FileText className="w-3 h-3" /> المستندات المفتاحية
          </Label>
          {digest.docs.slice(0, 12).map((d) => (
            <p key={d.rel_path} className="text-[10px] text-zinc-400 truncate" dir="ltr" title={d.rel_path}>
              {d.rel_path}
            </p>
          ))}
        </div>
        <div className="rounded-lg border border-zinc-800 bg-black/40 p-2 max-h-44 overflow-y-auto space-y-1">
          <Label className="text-[10px] text-zinc-500 flex items-center gap-1">
            <GitCommitHorizontal className="w-3 h-3" /> أحدث الإنجازات
          </Label>
          {digest.git.commits.slice(0, 12).map((c) => (
            <p key={c.hash} className="text-[10px] text-zinc-400 truncate" dir="ltr">
              <span className="text-teal-400 font-mono">{c.hash}</span> {c.date} — {c.subject}
            </p>
          ))}
          {!digest.git.available && (
            <p className="text-[10px] text-zinc-500">{digest.git.message_ar || 'بلا git'}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function IdeaCard({ idea, busy, onConvert }: {
  idea: StoryIdea;
  busy: boolean;
  onConvert: (idea: StoryIdea) => void;
}) {
  const assets = idea.suggested_assets || [];
  const assetNames = assets.map((a) => (typeof a === 'string' ? a : a.rel_path));
  return (
    <Card className="border-zinc-800 ad-studio-surface-40">
      <CardContent className="pt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-[10px] border-teal-700/60 text-teal-300">
            {FORMAT_LABEL[idea.format_type] || idea.format_type}
          </Badge>
          <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400" dir="ltr">
            {idea.recommended_aspect}
          </Badge>
        </div>
        <p className="text-sm font-bold text-zinc-100 leading-snug">{idea.title_ar}</p>
        <p className="text-xs text-amber-300/90 leading-relaxed">{idea.hook_ar}</p>
        {idea.brief_ar && (
          <p className="text-[11px] text-zinc-400 leading-relaxed">{idea.brief_ar}</p>
        )}
        <div className="space-y-1">
          <Label className="text-[10px] text-zinc-500">مراجع حقيقية من المسح</Label>
          <div className="flex flex-wrap gap-1">
            {idea.source_refs.slice(0, 4).map((ref) => (
              <span key={ref} className="rounded border border-zinc-800 bg-black/50 px-1.5 py-0.5 text-[9px] font-mono text-zinc-400" dir="ltr">
                {ref}
              </span>
            ))}
          </div>
        </div>
        {assetNames.length > 0 && (
          <p className="text-[10px] text-zinc-500" dir="ltr">
            assets: {assetNames.slice(0, 3).join(', ')}{assetNames.length > 3 ? '…' : ''}
          </p>
        )}
        <Button
          size="sm"
          className="w-full gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white"
          disabled={busy}
          onClick={() => onConvert(idea)}
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
          حوّل لفيديو في مصنع اليوم
        </Button>
      </CardContent>
    </Card>
  );
}

export function SourceStoryPanel({ hub, source, onConvertToFactory }: {
  hub: SourcesHub;
  source: ProjectSource;
  onConvertToFactory: (prefill: FactoryPrefill) => void;
}) {
  const sourceId = source.id;
  const sourceName = source.name_ar;
  const [useLlm, setUseLlm] = React.useState(false);
  const [converting, setConverting] = React.useState<string | null>(null);
  const digest = hub.digest?.source_id === sourceId || !hub.digest ? hub.digest : null;
  const ideas = hub.mineResult?.ideas || [];

  const scanAndMine = async () => {
    const d = await hub.scanSource(sourceId);
    if (!d) return;
    await hub.mineStories(sourceId, useLlm);
  };

  const convertIdea = async (idea: StoryIdea) => {
    setConverting(idea.id);
    try {
      // استيراد الأصول المقترحة الصورية فعلياً إلى مكتبة الأصول (نسخة قراءة فقط)
      const imported: { name: string; src: string }[] = [];
      for (const a of (idea.suggested_assets || []).slice(0, 4)) {
        const rel = typeof a === 'string' ? a : a.rel_path;
        if (/\.(png|jpe?g|webp)$/i.test(rel)) {
          const res = await hub.importAsset(sourceId, rel);
          if (res) imported.push(res);
        }
      }
      const refs = idea.source_refs.length ? idea.source_refs.join(' · ') : '—';
      const brief = `${idea.brief_ar || idea.hook_ar}\n\nالمصادر الحقيقية: ${refs}` +
        (imported.length ? `\nصور مستوردة لمكتبة الأصول: ${imported.length}` : '');
      onConvertToFactory({
        brandId: source.brand_id,
        aspect: idea.recommended_aspect,
        topic: idea.title_ar,
        brief,
        assets: imported,
      });
    } finally {
      setConverting(null);
    }
  };

  return (
    <Card className="border-teal-800/40">
      <CardContent className="pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-sm flex items-center gap-1.5 text-zinc-200">
            <ScanSearch className="w-4 h-4 text-teal-500" /> مسح المشروع واستخراج أفكار الفيديوهات
          </Label>
          <div className="flex items-center gap-2">
            <Switch
              id="use-llm"
              checked={useLlm}
              onCheckedChange={setUseLlm}
              aria-label="تفعيل الذكاء المحلي"
            />
            <Label htmlFor="use-llm" className={cn('text-[11px] cursor-pointer', useLlm ? 'text-emerald-300' : 'text-zinc-400')}>
              {useLlm ? 'ذكاء محلي gpt-oss-20b (عصا VRAM)' : 'سريع أوفلاين (حتمي)'}
            </Label>
          </div>
        </div>
        <Button
          className="w-full gap-2 bg-teal-600 hover:bg-teal-500 text-white"
          disabled={hub.scanning || hub.mining || !sourceId}
          onClick={scanAndMine}
        >
          {hub.scanning || hub.mining
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : <Sparkles className="w-4 h-4" />}
          {hub.scanning ? 'جارٍ المسح القراءة فقط…' : hub.mining ? 'جارٍ استخراج الأفكار…' : 'مسح المشروع واستخراج أفكار الفيديوهات'}
        </Button>

        {digest && <DigestSummary digest={digest} />}
        {digest?.warnings?.length ? (
          <p className="text-[10px] text-amber-400" dir="ltr">{digest.warnings.slice(0, 3).join(' — ')}</p>
        ) : null}

        {ideas.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-zinc-300">أفكار الفيديوهات ({ideas.length})</Label>
              <Badge
                variant="outline"
                className={cn('text-[10px]',
                  hub.mineResult?.mode === 'llm'
                    ? 'border-emerald-700/50 text-emerald-300'
                    : 'border-amber-700/50 text-amber-300')}
              >
                {hub.mineResult?.mode === 'llm' ? `وضع LLM (${hub.mineResult.model || ''})` : 'وضع حتمي أوفلاين'}
              </Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {ideas.map((idea) => (
                <IdeaCard key={idea.id} idea={idea} busy={converting === idea.id} onConvert={convertIdea} />
              ))}
            </div>
          </div>
        )}
        {!ideas.length && (
          <p className="text-[11px] text-zinc-500">
            امسح «{sourceName}» ليظهر ما وُجد فعلياً: مستندات + إنجازات git + PDFs + صور — وأفكار فيديو مبنية عليها حصراً.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
