'use client';
/**
 * page.tsx — غلاف الاستوديو: شريط علوي + تبويبان (المحرر اليدوي / مصنع اليوم)
 * + فوتر ثابت أسفل الشاشة (mt-auto) يُدفع طبيعياً عند طول المحتوى.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Clapperboard, Factory } from 'lucide-react';
import { StudioBar } from '@/components/studio/StudioBar';
import { StudioEditor } from '@/components/studio/StudioEditor';
import { DailyFactoryHub } from '@/components/studio/DailyFactoryHub';
import { useStudioPipeline } from '@/lib/use-studio-pipeline';
import { createScene, createTextElement, normalizeAdProjectDoc, type AdProjectDoc } from '@/lib/ad-project';
import { cn } from '@/lib/utils';

type TabId = 'factory' | 'editor';

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: 'factory', label: 'مصنع اليوم', icon: <Factory className="w-4 h-4" /> },
  { id: 'editor', label: 'المحرر اليدوي', icon: <Clapperboard className="w-4 h-4" /> },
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
  const [tab, setTab] = useState<TabId>('factory');
  const [editorDoc, setEditorDoc] = useState<AdProjectDoc>(seedDoc);

  const onEditorDocChange = useCallback((next: AdProjectDoc) => {
    setEditorDoc(next);
  }, []);

  const openInEditor = useCallback((doc: AdProjectDoc) => {
    setEditorDoc(doc);
    setTab('editor');
  }, []);

  const main = useMemo(() => {
    if (tab === 'editor') {
      return <StudioEditor doc={editorDoc} onDocChange={onEditorDocChange} />;
    }
    return <DailyFactoryHub pipeline={pipeline} onOpenInEditor={openInEditor} />;
  }, [editorDoc, onEditorDocChange, openInEditor, pipeline, tab]);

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
    </div>
  );
}
