'use client';
/**
 * page.tsx — غلاف الاستوديو: شريط علوي + 3 تبويبات نظيفة (Wave 9C — المخرج 7)
 * ============================================================================
 * 1. المصادر والمحتوى   — اختيار المشروع + إعدادات المصادر + تصفّح الدروس/الشاشات.
 * 2. مصنع الفيديو       — مبدّل واضح: درس تعليمي | جولة شاشة حية | إعلان تسويقي
 *                         (يجمع LessonsStudio + WalkthroughLab + Marketing/Daily).
 * 3. المحرر والتصدير    — المحرر اليدوي (Wave 8) + فصول الفيديو (chapters/vtt/youtube).
 * لا وظيفة حُذفت: كل مكوّن من الستة السابقة ما زال مستخدماً — الترتيب فقط أُبسّط.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, FolderKanban, GraduationCap, Megaphone, Compass } from 'lucide-react';
import { toast } from 'sonner';
import { StudioBar } from '@/components/studio/StudioBar';
import { StudioEditor } from '@/components/studio/StudioEditor';
import { DailyFactoryHub } from '@/components/studio/DailyFactoryHub';
import { LiveConsoleDrawer } from '@/components/studio/LiveConsoleDrawer';
import { MarketingDirectorHub } from '@/components/studio/MarketingDirectorHub';
import { ProjectSourcesHub } from '@/components/studio/ProjectSourcesHub';
import { WalkthroughLabPanel } from '@/components/studio/WalkthroughLabPanel';
import { LessonsStudioPanel } from '@/components/studio/LessonsStudioPanel';
import { ChaptersPanel } from '@/components/studio/ChaptersPanel';
import { useStudioPipeline } from '@/lib/use-studio-pipeline';
import { useLiveConsole } from '@/lib/use-live-console';
import { useMarketing } from '@/lib/use-marketing';
import { createScene, createTextElement, normalizeAdProjectDoc, type AdProjectDoc } from '@/lib/ad-project';
import type { FactoryPrefill } from '@/lib/use-sources';
import { cn } from '@/lib/utils';

type TabId = 'sources' | 'factory' | 'export';
type VideoMode = 'lesson' | 'walkthrough' | 'marketing';

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: 'sources', label: '1. المصادر والمحتوى', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'factory', label: '2. مصنع الفيديو', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'export', label: '3. المحرر والتصدير', icon: <Clapperboard className="w-4 h-4" /> },
];

const VIDEO_MODES: { id: VideoMode; label: string; icon: React.ReactNode }[] = [
  { id: 'lesson', label: 'درس تعليمي', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'walkthrough', label: 'جولة شاشة حية', icon: <Compass className="w-4 h-4" /> },
  { id: 'marketing', label: 'إعلان تسويقي', icon: <Megaphone className="w-4 h-4" /> },
];

/** مستند البداية — بنية جاهزة بلا أي بيانات مختلقة (نص تحريري فقط). */
function seedDoc(): AdProjectDoc {
  return normalizeAdProjectDoc({
    name: 'مشروع المحرر',
    voice: 'habibi-eg',
    voiceoverText: '',
    music: null,
    scenes: [
      createScene({
        durationInFrames: 90,
        elements: [
          createTextElement({
            text: 'مرحباً في المحرر اليدوي — حرّر النص من المفتش',
            fontSize: 56,
            fontWeight: 900,
            y: 420,
          }),
        ],
      }),
    ],
  });
}

export default function StudioPage() {
  const pipeline = useStudioPipeline();
  const marketing = useMarketing();
  const liveConsole = useLiveConsole(); // Wave 5 — الكونسول الحي الموحّد
  const [tab, setTab] = useState<TabId>('sources');
  const [videoMode, setVideoMode] = useState<VideoMode>('lesson');
  const [editorDoc, setEditorDoc] = useState<AdProjectDoc>(seedDoc);

  // الكونسول الحي: أي مهمة جارية (ريندر أو تلقائي) تفتح الدرج وتغذيه لحظياً
  const pipelineJobId = pipeline.renderJob?.id || pipeline.autoJob?.id || '';
  const evIndexRef = useRef(0);
  const pipelineEvents = pipeline.renderJob?.events || pipeline.autoJob?.events || [];
  useEffect(() => {
    if (pipelineJobId) liveConsole.attach(pipelineJobId);
  }, [pipelineJobId, liveConsole]);
  useEffect(() => {
    for (; evIndexRef.current < pipelineEvents.length; evIndexRef.current++) {
      liveConsole.onEvent(pipelineEvents[evIndexRef.current]);
    }
  }, [pipelineEvents.length, liveConsole, pipelineEvents]);

  const onEditorDocChange = useCallback((next: AdProjectDoc) => {
    setEditorDoc(next);
  }, []);

  const openInEditor = useCallback((doc: AdProjectDoc) => {
    setEditorDoc(doc);
    setTab('export');
  }, []);

  /** تحويل فكرة من «المصادر والمحتوى» إلى مشروع جاهز في مصنع اليوم. */
  const convertToFactory = useCallback((prefill: FactoryPrefill) => {
    pipeline.setBrandId(prefill.brandId);
    pipeline.setAspect(prefill.aspect);
    pipeline.setTopic(prefill.topic);
    pipeline.setBrief(prefill.brief);
    pipeline.setAttachedAssets(prefill.assets);
    setTab('factory');
    setVideoMode('marketing');
    toast.success(
      `جاهز في مصنع الفيديو: ${prefill.topic}\n` +
      (prefill.assets.length ? `أُرفقت ${prefill.assets.length} أصول من مكتبة المشروع` : 'بدون أصول مرفقة'));
  }, [pipeline]);

  const main = useMemo(() => {
    if (tab === 'sources') {
      return <ProjectSourcesHub pipeline={pipeline} onConvertToFactory={convertToFactory} />;
    }
    if (tab === 'factory') {
      // Wave 9C — لوحة موحّدة بمبدّل واضح: درس تعليمي | جولة شاشة حية | إعلان تسويقي
      return (
        <div className="space-y-4 max-w-6xl mx-auto">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-800 bg-black/30 p-1.5 w-fit">
            {VIDEO_MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setVideoMode(m.id)}
                aria-current={videoMode === m.id ? 'true' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors',
                  videoMode === m.id
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-700/60'
                    : 'text-zinc-400 border border-transparent hover:text-zinc-200 hover:bg-zinc-800/60',
                )}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
          {videoMode === 'lesson' && (
            // Wave 9B/9C — مصنع الدروس: يفتح الدرس في المحرر باللوجو والنبرات
            <LessonsStudioPanel onOpenInEditor={openInEditor} />
          )}
          {videoMode === 'walkthrough' && (
            // Wave 9A — معمل الجولات: يفتح نتاجه مباشرة في المحرر اليدوي
            <WalkthroughLabPanel onOpenInEditor={openInEditor} />
          )}
          {videoMode === 'marketing' && (
            <div className="space-y-4">
              <MarketingDirectorHub c={marketing} consoleCtl={liveConsole} onOpenInEditor={openInEditor} />
              <DailyFactoryHub pipeline={pipeline} onOpenInEditor={openInEditor} />
            </div>
          )}
        </div>
      );
    }
    // المحرر والتصدير — Wave 8 + فصول الفيديو (Wave 9C)
    return (
      <div className="space-y-4">
        <StudioEditor doc={editorDoc} onDocChange={onEditorDocChange} />
        <ChaptersPanel />
      </div>
    );
  }, [convertToFactory, editorDoc, liveConsole, marketing, onEditorDocChange, openInEditor, pipeline, tab, videoMode]);

  return (
    <div className="min-h-screen flex flex-col ad-studio-bg">
      {/* الشريط العلوي الثابت */}
      <header className="sticky top-0 z-40">
        <StudioBar p={pipeline} />
        {/* شريط التبويبات — 3 شاشات نظيفة */}
        <nav
          aria-label="تبويبات الاستوديو"
          className="flex items-center gap-1 px-3 py-1.5 border-b border-zinc-800 ad-studio-bg"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                tab === t.id
                  ? 'bg-teal-600/20 text-teal-300 border border-teal-700/60'
                  : 'text-zinc-400 border border-transparent hover:text-zinc-200 hover:bg-zinc-800/60',
              )}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
          {pipeline.health?.default_model && (
            <span className="ms-auto text-[10px] text-zinc-600 hidden md:block" dir="ltr">
              LLM: {pipeline.health.default_model} · TTS: {pipeline.health.tts_engine || '—'}
            </span>
          )}
        </nav>
      </header>

      {/* المحتوى */}
      <main className="flex-1 min-w-0 px-3 py-4">{main}</main>

      {/* الفوتر الثابت — يلتصق بأسفل الشاشة ويُدفع طبيعياً عند تجاوز المحتوى */}
      <footer
        className="mt-auto border-t border-zinc-800 ad-studio-bg-soft px-3 py-2.5"
        style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        dir="rtl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
          <span className="font-bold text-zinc-400">ContentStudio — استوديو محلي متعدد البراندات (MIT)</span>
          <span dir="ltr">UI :4000 → FastAPI :4001 · عصا VRAM: LLM → تفريغ → TTS → Remotion</span>
          <span>بدون تسجيل دخول · بدون بيانات مختلقة · النشر قرار المستخدم وحده</span>
        </div>
      </footer>

      {/* Wave 5 — الكونسول الحي: يفتح تلقائياً مع أي مهمة + إيقاف فوري يفرّغ الـ VRAM */}
      <LiveConsoleDrawer c={liveConsole} />
    </div>
  );
}
