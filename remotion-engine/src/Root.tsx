/**
 * Root.tsx — Remotion composition registry.
 */
import React from 'react';
import { Composition, staticFile } from 'remotion';
import { RadarPulseReel } from './compositions/RadarPulseReel';
import { WinningTradeReel } from './compositions/WinningTradeReel';
import { TikTokRadarAdReel, type TikTokRadarAdProps } from './compositions/TikTokRadarAdReel';
import { PromoAdReel, type PromoAdReelProps } from './compositions/PromoAdReel';
import { LessonReel } from './compositions/LessonReel';
import { TradingAnalysisReel } from './compositions/TradingAnalysisReel';
import { GenericAdReel, type GenericAdReelProps } from './compositions/GenericAdReel';
import { SceneReel, type SceneReelProps } from './compositions/SceneReel';
import type {
  RadarPulseReelProps, WinningTradeReelProps, LessonReelProps, TradingAnalysisReelProps,
} from './types';

const LOGO = staticFile('logo-square.png');

// بيانات العرض في الاستوديو فقط (sample) — البيانات الحقيقية تُحقن عند الرندر
// من buildRadarReelPropsFromCache. لا أرقام دعائية مختلقة هنا.
const sampleRadar: RadarPulseReelProps = {
  marketCode: 'EGX', marketNameAr: 'البورصة المصرية',
  filterTitle: 'رادار السيولة', dateStr: '',
  scannedCount: 0, activeLiquidityCount: 0, trapsCount: 0, nearCorrectionEndCount: 0,
  top5: [],
  logoUrl: LOGO,
};

const sampleWin: WinningTradeReelProps = {
  marketCode: 'EGX', marketNameAr: 'البورصة المصرية',
  ticker: 'COMI', nameAr: 'البنك التجاري الدولي',
  entryDate: '2026-11-20', exitDate: '2026-12-10',
  entryPrice: 22.5, exitPrice: 25.5, returnPct: 13.3,
  holdingDays: 14, statusLabelAr: 'هدف محقق',
  logoUrl: LOGO,
};

// ── Wave 1 (ContentStudio): قوالب المقاسات الأفقية والمربعة ──────────────
// المشاهد أدناه عيّنات معاينة في الاستوديو فقط (بنية جاهزة — بلا أي أرقام
// سوق مختلقة). البيانات الحقيقية تُحقن عند الرندر من خط الإنتاج
// (backend/server.py → render-props.json). كل القوالب تستخدم نفس حاوية
// SceneReel عبر getAspectLayout() لتخطيط متجاوب حسب المقاس.
const sceneReelMetadata = ({ props }: { props: SceneReelProps }) => ({
  // المدة = مجموع durationSec للمشاهد × fps (نفس معادلة produce_ad.py).
  durationInFrames:
    props.durationInFrames
    || Math.max(
      30,
      (props.scenes || []).reduce(
        (sum, s) => sum + Math.max(Math.round((s.durationSec ?? 3) * 30), 1), 0,
      ),
    ),
});

const LECTURE_16X9_SAMPLE: SceneReelProps = {
  scenes: [
    { id: 'lec1', type: 'hook', effect: 'typewriter-subtitle', text: 'درس اليوم: كيف تعمل الأشياء من الداخل؟', durationSec: 3 },
    { id: 'lec2', type: 'list', effect: 'animated-list', text: 'خريطة الدرس', data: [
      { label: 'المفهوم الأساسي', value: 1 },
      { label: 'مثال تطبيقي', value: 2 },
      { label: 'خلاصة + تمرين', value: 3 },
    ], durationSec: 4 },
    { id: 'lec3', type: 'chart', effect: 'line-chart', text: 'تطور الفكرة خطوة بخطوة', data: [
      { label: 'البداية', value: 10 }, { label: 'الخطوة 2', value: 35 },
      { label: 'الخطوة 3', value: 55 }, { label: 'النهاية', value: 80 },
    ], durationSec: 4 },
    { id: 'lec4', type: 'cta', effect: 'end-card', text: 'تابع السلسلة كاملة', subtext: 'درس جديد في كل حلقة', durationSec: 3 },
  ],
  settings: { brandName: 'استوديو التعليم', palette: 'dark', font: 'cairo' },
  subtitles: [],
};

const ENGINEERING_16X9_SAMPLE: SceneReelProps = {
  scenes: [
    { id: 'eng1', type: 'hook', effect: 'typewriter-subtitle', text: 'شرح هندسي: من الفكرة إلى المخطط التنفيذي', durationSec: 3 },
    { id: 'eng2', type: 'comparison', effect: 'comparison-chart', text: 'قبل وبعد التحسين', data: [
      { label: 'قبل', value: 40 }, { label: 'بعد', value: 85 },
    ], durationSec: 3.5 },
    { id: 'eng3', type: 'proof', effect: 'stat-counter', text: 'كفاءة النظام بعد التعديل', data: [
      { label: 'الكفاءة ٪', value: 85 },
    ], subtext: 'مثال توضيحي — الأرقام الحقيقية تُحقن من المشروع', durationSec: 3 },
    { id: 'eng4', type: 'text', effect: 'text-highlight', text: 'المخططات والكول أوت تُرسم من بيانات المشروع الفعلية', durationSec: 3.5 },
    { id: 'eng5', type: 'cta', effect: 'end-card', text: 'تواصل لتنفيذ مشروعك', subtext: 'استشارة هندسية متخصصة', durationSec: 3 },
  ],
  settings: { brandName: 'استوديو الهندسة', palette: 'dark', font: 'cairo' },
  subtitles: [],
};

const WHITEBOARD_16X9_SAMPLE: SceneReelProps = {
  scenes: [
    { id: 'wb1', type: 'hook', effect: 'whiteboard-reveal', text: 'الدرس على السبورة: نظرة قبل البدء', durationSec: 4 },
    { id: 'wb2', type: 'text', effect: 'whiteboard-reveal', text: 'الفكرة تُرسم خطوة بخطوة على السبورة', durationSec: 4.5 },
    { id: 'wb3', type: 'quote', effect: 'quote-card', text: 'التعلم يتراكم مثل الخطوط على السبورة', subtext: 'قاعدة الجلسة', durationSec: 3 },
    { id: 'wb4', type: 'cta', effect: 'end-card', text: 'الحصة القادمة: تطبيق عملي', subtext: 'اشترك في السلسلة', durationSec: 3 },
  ],
  settings: { brandName: 'سبورة الشرح', palette: 'light', font: 'cairo' },
  subtitles: [],
};

const SQUARE_1X1_SAMPLE: SceneReelProps = {
  scenes: [
    { id: 'sq1', type: 'hook', effect: 'typewriter-subtitle', text: 'فكرة واحدة تكفي لمنشور اليوم', durationSec: 2.5 },
    { id: 'sq2', type: 'proof', effect: 'stat-counter', text: 'الرقم اللي يوقف التمرير', data: [
      { label: 'المؤشر', value: 0 },
    ], subtext: 'يُحقن من بيانات البراند الحقيقية', durationSec: 2.5 },
    { id: 'sq3', type: 'cta', effect: 'end-card', text: 'اقرأ المنشور كاملاً', subtext: 'الرابط في البايو', durationSec: 2.5 },
  ],
  settings: { brandName: 'استوديو المحتوى', palette: 'dark', font: 'cairo' },
  subtitles: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="RadarPulseReel"
        component={RadarPulseReel}
        durationInFrames={540}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: RadarPulseReelProps }) => ({
          durationInFrames: props.durationInFrames || 540,
        })}
        defaultProps={sampleRadar}
      />
      <Composition
        id="WinningTradeReel"
        component={WinningTradeReel}
        durationInFrames={450}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: WinningTradeReelProps }) => ({
          durationInFrames: props.durationInFrames || 450,
        })}
        defaultProps={sampleWin}
      />
      <Composition
        id="TikTokRadarAdReel"
        component={TikTokRadarAdReel}
        durationInFrames={570}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: TikTokRadarAdProps }) => ({
          durationInFrames: props.durationInFrames || 570,
        })}
        defaultProps={{
          // بيانات العرض في الاستوديو فقط — البيانات الحقيقية تُحقن من رادار GLMinvestment.
          marketCode: 'EGX',
          marketNameAr: 'البورصة المصرية',
          hookTitle: 'فين الفلوس الذكية داخلة اليوم؟',
          dateStr: '',
          scannedCount: 0,
          activeCount: 0,
          trapsCount: 0,
          top3: [],
          durationInFrames: 570,
          subtitles: [],
        }}
      />
      <Composition
        id="PromoAdReel"
        component={PromoAdReel}
        durationInFrames={450}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: PromoAdReelProps }) => ({
          durationInFrames: props.durationInFrames || 450,
        })}
        defaultProps={{
          brandName: 'دليل الاستثمار',
          logoUrl: LOGO,
          headline: 'اكتشف أين تتدفق الأموال الذكية',
          subheadline: 'رادار سيولة لحظي للأسواق العربية',
          scenes: [
            { headline: 'رادار السيولة', subtext: 'تتبع حركة الأموال لحظة بلحظة' },
            { headline: 'تحليل احترافي', subtext: 'تحليل متكامل لكل سهم' },
            { headline: 'تنبيهات ذكية', subtext: 'قبل الاختراق وقبل الفخاخ' },
          ],
          ctaText: 'جرّب مجاناً الآن',
          ctaUrl: 'invist.m2y.net',
          disclaimer: 'إخلاء مسؤولية: المحتوى إرشادي فقط',
          voiceoverUrl: undefined,
          subtitles: [],
          durationInFrames: 450,
        }}
      />
      <Composition
        id="LessonReel"
        component={LessonReel}
        durationInFrames={900}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: LessonReelProps }) => ({
          durationInFrames: props.durationInFrames || 900,
        })}
        defaultProps={{
          brandName: 'أكاديمية دليل الاستثمار',
          logoUrl: LOGO,
          lessonTitle: 'ما هي البورصة؟',
          lessonSummary: 'درس تعليمي',
          lessonIcon: '🏛️',
          scenes: [],
          ctaText: 'تابع الدروس',
          ctaUrl: 'invist.m2y.net',
          disclaimer: 'إخلاء مسؤولية: المحتوى تعليمي إرشادي فقط',
          subtitles: [],
          durationInFrames: 900,
        }}
      />
      <Composition
        id="TradingAnalysisReel"
        component={TradingAnalysisReel}
        durationInFrames={600}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: TradingAnalysisReelProps }) => ({
          durationInFrames: props.durationInFrames || 600,
        })}
        defaultProps={{
          brandName: 'دليل الاستثمار',
          logoUrl: LOGO,
          marketCode: 'EGX',
          marketNameAr: 'البورصة المصرية',
          dateStr: '',
          ticker: '',
          nameAr: '',
          currentPrice: 0,
          changePct: 0,
          prevClose: 0,
          classification: '',
          classificationAr: '',
          liquidityScore: 0,
          volumeRatio: 0,
          atr20Pct: 0,
          roc10d: null,
          roc30d: null,
          tradeLevels: null,
          whoState: '',
          ctaText: 'جرّب رادار دليل الاستثمار',
          ctaUrl: 'invist.m2y.net',
          disclaimer: 'إخلاء مسؤولية: تحليل آلي إرشادي فقط',
          subtitles: [],
          durationInFrames: 600,
        }}
      />
      <Composition
        id="GenericAdReel"
        component={GenericAdReel}
        durationInFrames={270}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: GenericAdReelProps }) => ({
          durationInFrames: Math.max(
            30,
            (props.scenes || []).reduce((sum, s) => sum + Math.max(1, Math.floor(s.durationInFrames || 90)), 0)
            || props.durationInFrames || 270,
          ),
        })}
        defaultProps={{
          // عيّنة العرض في الاستوديو فقط — المحرر/الرندر يحقنان المشاهد الحقيقية.
          scenes: [
            {
              id: 'sample-hook',
              background: '#060d18',
              backgroundGradient: '#0f172a',
              durationInFrames: 90,
              elements: [
                { type: 'text', text: 'مثال: اكتب عنوانك هنا', x: 80, y: 320, width: 920, fontSize: 64, fontWeight: 900, color: '#f8fafc', align: 'center', entrance: 'rise' },
                { type: 'text', text: 'حرّر النص والحجم واللون من المحرر', x: 80, y: 480, width: 920, fontSize: 36, fontWeight: 600, color: '#94a3b8', align: 'center', entrance: 'fade', delay: 8 },
              ],
            },
            {
              id: 'sample-image',
              background: '#0b1220',
              backgroundGradient: '#122033',
              durationInFrames: 90,
              elements: [
                { type: 'image', src: LOGO, x: 240, y: 560, width: 600, height: 600, fit: 'contain', radius: 28, entrance: 'pop' },
                { type: 'text', text: 'أضف صوراً من المكتبة', x: 80, y: 1280, width: 920, fontSize: 44, fontWeight: 800, color: '#2dd4bf', align: 'center', entrance: 'rise', delay: 6 },
              ],
            },
            {
              id: 'sample-cta',
              background: '#042f2e',
              backgroundGradient: '#0f172a',
              durationInFrames: 90,
              elements: [
                { type: 'text', text: 'CTA — اكتب دعوة الحركة', x: 140, y: 820, width: 800, fontSize: 58, fontWeight: 900, color: '#ffffff', align: 'center', bg: 'rgba(13,148,136,0.28)', padding: 36, radius: 26, entrance: 'pop' },
              ],
            },
          ],
          subtitles: [],
          durationInFrames: 270,
        }}
      />
      <Composition
        id="SceneReel"
        component={SceneReel}
        durationInFrames={360}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }: { props: SceneReelProps }) => ({
          // المدة = مجموع durationSec للمشاهد × fps (نفس معادلة produce_ad.py).
          durationInFrames:
            props.durationInFrames
            || Math.max(
              30,
              (props.scenes || []).reduce(
                (sum, s) => sum + Math.max(Math.round((s.durationSec ?? 3) * 30), 1), 0,
              ),
            ),
        })}
        defaultProps={{
          // عيّنة معاينة في الاستوديو فقط — المحرر/الرندر يحقن المشاهد الحقيقية.
          scenes: [
            { id: 'sc1', type: 'hook', effect: 'typewriter-subtitle', text: 'رادار السيولة اللحظي', durationSec: 3 },
            { id: 'sc2', type: 'chart', effect: 'line-chart', text: 'تدفق الأموال', data: [
              { label: 'الأحد', value: 30 }, { label: 'الاثنين', value: 45 },
              { label: 'الثلاثاء', value: 40 }, { label: 'الأربعاء', value: 62 },
            ], durationSec: 4 },
            { id: 'sc3', type: 'proof', effect: 'stat-counter', text: 'أسهم تحت المراقبة', data: [
              { label: 'عدد', value: 14 },
            ], durationSec: 2.5 },
            { id: 'sc4', type: 'cta', effect: 'end-card', text: 'جرّب مجاناً', subtext: 'invist.m2y.net', durationSec: 2.5 },
          ],
          settings: { brandName: 'دليل الاستثمار', palette: 'dark' },
          subtitles: [],
        }}
      />
      {/* ── Wave 1 (ContentStudio): مقاسات 16:9 و 1:1 بنفس حاوية SceneReel ── */}
      <Composition
        id="LectureVideo16x9"
        component={SceneReel}
        durationInFrames={600}
        fps={30}
        width={1920}
        height={1080}
        calculateMetadata={sceneReelMetadata}
        defaultProps={LECTURE_16X9_SAMPLE}
      />
      <Composition
        id="EngineeringExplain16x9"
        component={SceneReel}
        durationInFrames={600}
        fps={30}
        width={1920}
        height={1080}
        calculateMetadata={sceneReelMetadata}
        defaultProps={ENGINEERING_16X9_SAMPLE}
      />
      <Composition
        id="WhiteboardLesson16x9"
        component={SceneReel}
        durationInFrames={600}
        fps={30}
        width={1920}
        height={1080}
        calculateMetadata={sceneReelMetadata}
        defaultProps={WHITEBOARD_16X9_SAMPLE}
      />
      <Composition
        id="SquarePost1x1"
        component={SceneReel}
        durationInFrames={240}
        fps={30}
        width={1080}
        height={1080}
        calculateMetadata={sceneReelMetadata}
        defaultProps={SQUARE_1X1_SAMPLE}
      />
    </>
  );
};
