'use client';
/**
 * page.tsx — غلاف الاستوديو: شريط علوي + ستة تبويبات
 * (مدير التسويق / مصنع اليوم / مشاريعي والمصادر / المحرر اليدوي / معمل الجولات 9A / مصنع الدروس 9B)
 * + فوتر ثابت أسفل الشاشة (mt-auto) يُدفع طبيعياً عند طول المحتوى.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Compass, Factory, FolderKanban, GraduationCap, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { StudioBar } from '@/components/studio/StudioBar';
import { StudioEditor } from '@/components/studio/StudioEditor';
import { DailyFactoryHub } from '@/components/studio/DailyFactoryHub';
import { LiveConsoleDrawer } from '@/components/studio/LiveConsoleDrawer';
import { MarketingDirectorHub } from '@/components/studio/MarketingDirectorHub';
import { ProjectSourcesHub } from '@/components/studio/ProjectSourcesHub';
import { WalkthroughLabPanel } from '@/components/studio/WalkthroughLabPanel';
import { LessonsStudioPanel } from '@/components/studio/LessonsStudioPanel';
import { useStudioPipeline } from '@/lib/use-studio-pipeline';
import { useLiveConsole } from '@/lib/use-live-console';
import { useMarketing } from '@/lib/use-marketing';
import { createScene, createTextElement, normalizeAdProjectDoc, type AdProjectDoc } from '@/lib/ad-project';
import type { FactoryPrefill } from '@/lib/use-sources';
import { cn } from '@/lib/utils';

type TabId = 'marketing' | 'factory' | 'sources' | 'editor' | 'walkthrough' | 'lessons';

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: 'marketing', label: 'مدير التسويق', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'factory', label: 'مصنع اليوم', icon: <Factory className="w-4 h-4" /> },
  { id: 'sources', label: 'مشاريعي والمصادر', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'editor', label: 'المحرر اليدوي', icon: <Clapperboard className="w-4 h-4" /> },
  // Wave 9A — معمل الجولات الحية من الكود (قراءة فقط + تصوير — دون كسر أي تبويب موجود)
  { id: 'walkthrough', label: 'معمل الجولات', icon: <Compass className="w-4 h-4" /> },
  // Wave 9B — مصنع الدروس: الدروس الحقيقية → فيديوهات مكتوبة على الشاشة بنبرات وهوية كاملة
  { id: 'lessons', label: 'مصنع الدروس', icon: <GraduationCap className="w-4 h-4" /> },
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
  const [tab, setTab] = useState<TabId>('marketing');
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
    setTab('editor');
  }, []);

  /** تحويل فكرة من «مشاريعي والمصادر» إلى مشروع جاهز في مصنع اليوم. */
  const convertToFactory = useCallback((prefill: FactoryPrefill) => {
    pipeline.setBrandId(prefill.brandId);
    pipeline.setAspect(prefill.aspect);
    pipeline.setTopic(prefill.topic);
    pipeline.setBrief(prefill.brief);
    pipeline.setAttachedAssets(prefill.assets);
    setTab('factory');
    toast.success(
      `جاهز في مصنع اليوم: ${prefill.topic}\n` +
      (prefill.assets.length ? `أُرفقت ${prefill.assets.length} أصول من مكتبة المشروع` : 'بدون أصول مرفقة'));
  }, [pipeline]);

  const main = useMemo(() => {
    if (tab === 'marketing') {
      // Wave 8 — زر الجسر الذهبي: «افتح الفكرة في المحرر اليدوي» من غرفة المخرج
      return <MarketingDirectorHub c={marketing} consoleCtl={liveConsole} onOpenInEditor={openInEditor} />;
    }
    if (tab === 'editor') {
      return <StudioEditor doc={editorDoc} onDocChange={onEditorDocChange} />;
    }
    if (tab === 'sources') {
      return <ProjectSourcesHub pipeline={pipeline} onConvertToFactory={convertToFactory} />;
    }
    if (tab === 'walkthrough') {
      // Wave 9A — معمل الجولات: يفتح نتاجه مباشرة في المحرر اليدوي (openInEditor موجود)
      return <WalkthroughLabPanel onOpenInEditor={openInEditor} />;
    }
    if (tab === 'lessons') {
      // Wave 9B — مصنع الدروس: يفتح الدرس في المحرر اليدوي باللوجو والنبرات
      return <LessonsStudioPanel onOpenInEditor={openInEditor} />;
    }
    return <DailyFactoryHub pipeline={pipeline} onOpenInEditor={openInEditor} />;
  }, [convertToFactory, editorDoc, liveConsole, marketing, onEditorDocChange, openInEditor, pipeline, tab]); // tab يغطي walkthrough أيضاً

  return (
    <div className="min-h-screen flex flex-col ad-studio-bg">
      {/* الشريط العلوي الثابت */}
      <header className="sticky top-0 z-40">
        <StudioBar p={pipeline} />
        {/* شريط التبويبات */}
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
