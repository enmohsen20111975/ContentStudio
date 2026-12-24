/**
 * POST /api/admin/remotion-studio/render
 * ======================================
 * Laptop-only content renderer (Remotion). المحرك الموحّد لإنتاج المحتوى.
 * Admin-gated. Returns 503 on production unless ENABLE_LOCAL_VIDEO_STUDIO=true.
 *
 * Body: { template, market, campaignConfig?, voice?, rate?, mode?, frame?, ticker?, project? }
 *   template: PromoAdReel | LessonReel | TradingAnalysisReel | RadarPulseReel | TikTokRadarAdReel | WinningTradeReel | GenericAdReel
 *   mode: 'video' (default) | 'still' (PNG) | 'draft' (MP4 صامت — سكربت+فيديو أولاً، الصوت أخيراً)
 *   voice: 'habibi-eg' (مصري محلي، افتراضي) | 'ar-EG-ShakirNeural' (edge) | ...
 *   campaignConfig: 'platform_promo_egx' | 'predictions_proof' | 'lesson:<slug>'
 *   ticker: for TradingAnalysisReel
 *   project: AdProjectDoc (لـ GenericAdReel — محرر الإعلان الحر، من src/lib/ad-project.ts)
 *
 * خط الإنتاج المعتمد (قرار المالك): 1) سكربت + مسودة صامتة ← 2) تحرير CapCut-ستايل ← 3) الصوت أخيراً.
 *   draft: لا TTS ولا فحص جاهزية صوت — رندر سريع للمراجعة البصرية فقط.
 *   video: التعليق الصوتي إلزامي. لا تحوّل تلقائي بين المحركات — فشل TTS يوقف الرندر.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import {
  buildRadarReelPropsFromCache, buildWinningTradeReelProps, buildReelSocialCaption,
  buildLessonReelProps, buildTradingAnalysisReelProps,
} from '@/lib/remotion-reel-props';
import { normalizeAdProjectDoc, validateAdProject, buildGenericAdProps } from '@/lib/ad-project';
import type { AdProjectDoc } from '@/lib/ad-project';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';


import {
  OUTPUT_DIR, STUDIO_DIR, buildGenericCaption, checkVoiceReadiness,
  cleanupRenderArtifacts, generateDialogueVoiceover, generateVoiceover, newRenderId, prepareGenericAssets,
  prepareGenericMusic, voiceoverFileOf,
  type DialogueScene,
} from './render-pipeline';
import { applySceneTimings } from '@/lib/content-factory-storyboard';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';


export async function POST(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  // Production Media Guard (مرحلة الإنقاذ 1): 503 فوري قبل لمس أي subprocess أو ملف
  // عندما يكون الرندر الثقيل معطلاً على السيرفر الحي (ENABLE_HEAVY_MEDIA_RENDER).
  const mediaBlock = guardHeavyMedia();
  if (mediaBlock) return mediaBlock;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط (ENABLE_LOCAL_VIDEO_STUDIO=true)' }, { status: 503 });
  }
  if (!fs.existsSync(path.join(STUDIO_DIR, 'node_modules'))) {
    return NextResponse.json({ ok: false, error: 'نفّذ cd remotion-studio && npm install مرة واحدة' }, { status: 503 });
  }

  // ── عزل العملية (إصلاح مراجعة Phase 1): معرّف فريد لكل رندر + تنظيف مضمون ──
  // عند كل مسارات الخروج عبر finally — لا يحذف ملفات عملية متزامنة أخرى.
  const renderId = newRenderId();
  const voFile = voiceoverFileOf(renderId);
  try {
    const body = await req.json();
    const template = body.template as string;
    const market = String(body.market || 'EGX').toUpperCase();
    const campaignConfig = body.campaignConfig as string | undefined;
    const ticker = body.ticker as string | undefined;
    const voice = (body.voice as string) || 'habibi-eg';
    const rate = (body.rate as string) || '+0%';
    const mode = (body.mode as 'video' | 'still' | 'draft') || 'video';
    const frame = Number(body.frame) >= 0 ? Math.floor(Number(body.frame)) : 100;
    const isStill = mode === 'still';
    const isDraft = mode === 'draft'; // مسودة صامتة: سكربت+فيديو أولاً — الصوت آخر خطوة

    const VALID = ['PromoAdReel', 'LessonReel', 'TradingAnalysisReel', 'RadarPulseReel', 'TikTokRadarAdReel', 'WinningTradeReel', 'GenericAdReel'];
    if (!VALID.includes(template)) {
      return NextResponse.json({ ok: false, error: `template must be one of: ${VALID.join(', ')}` }, { status: 400 });
    }

    // ── Build campaign (voiceoverText + content fields) for campaign-based templates ──
    // PromoAdReel: JSON config. LessonReel: lesson:<slug>. TradingAnalysisReel: ticker.
    let campaign: any = null;
    let prebuiltProps: any = null;
    let genericDoc: AdProjectDoc | null = null;
    let comp = template;
    if (template === 'PromoAdReel') {
      const configsDir = path.join(STUDIO_DIR, 'configs');
      const configPath = campaignConfig
        ? path.join(configsDir, campaignConfig.endsWith('.json') ? campaignConfig : `${campaignConfig}.json`)
        : path.join(configsDir, 'platform_promo_egx.json');
      if (!fs.existsSync(configPath)) return NextResponse.json({ ok: false, error: `campaign config not found: ${campaignConfig}` }, { status: 404 });
      campaign = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      comp = 'PromoAdReel';
    } else if (template === 'LessonReel') {
      const lessonSlug = (campaignConfig && campaignConfig.startsWith('lesson:'))
        ? campaignConfig.slice('lesson:'.length)
        : (campaignConfig || '');
      campaign = buildLessonReelProps(lessonSlug);
      if (!campaign) return NextResponse.json({ ok: false, error: `الدرس غير موجود: ${lessonSlug}` }, { status: 404 });
      comp = 'LessonReel';
    } else if (template === 'TradingAnalysisReel') {
      if (!ticker) return NextResponse.json({ ok: false, error: 'ticker مطلوب لتحليل التداول' }, { status: 400 });
      campaign = buildTradingAnalysisReelProps(ticker, market);
      if (!campaign) return NextResponse.json({ ok: false, error: `لا توجد بيانات رادار لـ ${ticker} في ${market}` }, { status: 404 });
      comp = 'TradingAnalysisReel';
    } else if (template === 'RadarPulseReel' || template === 'TikTokRadarAdReel') {
      prebuiltProps = buildRadarReelPropsFromCache(market);
      if (!prebuiltProps) return NextResponse.json({ ok: false, error: `لا توجد بيانات رادار لـ ${market}` }, { status: 404 });
      const featured = prebuiltProps.top5.slice(0, template === 'TikTokRadarAdReel' ? 3 : 5);
      const stockText = featured.map((stock: any, i: number) =>
        `السهم ${stock.ticker}، درجة السيولة ${stock.score}، ${stock.tagAr}.`
      ).join(' ');
      campaign = {
        voiceoverText: `تقرير رادار السيولة في ${prebuiltProps.marketNameAr} بتاريخ ${prebuiltProps.dateStr}. تم فحص ${prebuiltProps.scannedCount} سهم. عدد الأسهم ذات السيولة النشطة ${prebuiltProps.activeLiquidityCount}، وعدد حالات التصريف ${prebuiltProps.trapsCount}. ${stockText} تابع رادار دليل الاستثمار على invist.m2y.net. هذا محتوى تحليلي وليس توصية شراء أو بيع.`,
      };
    } else if (template === 'WinningTradeReel') {
      prebuiltProps = buildWinningTradeReelProps(market);
      if (!prebuiltProps) return NextResponse.json({ ok: false, error: `لا توجد صفقات رابحة موثّقة لـ ${market}` }, { status: 404 });
      campaign = {
        voiceoverText: `توثيق صفقة رابحة في ${prebuiltProps.marketNameAr}. السهم ${prebuiltProps.ticker}. سعر الدخول ${prebuiltProps.entryPrice}، وسعر الخروج ${prebuiltProps.exitPrice}. العائد المحقق ${prebuiltProps.returnPct.toFixed(1)} بالمئة خلال ${prebuiltProps.holdingDays} جلسة. تاريخ الدخول ${prebuiltProps.entryDate}، وتاريخ الخروج ${prebuiltProps.exitDate}. ${prebuiltProps.statusLabelAr}. الأرقام من سجل الصفقات الفعلية في النظام. تابع دليل الاستثمار على invist.m2y.net.`,
      };
    } else if (template === 'GenericAdReel') {
      // ── محرر الإعلان الحر: مشروع (مشاهد + عناصر) من الواجهة ──
      if (!body.project || typeof body.project !== 'object') {
        return NextResponse.json({ ok: false, error: 'project مطلوب لقالب GenericAdReel (مستند المحرر)' }, { status: 400 });
      }
      const doc: AdProjectDoc = normalizeAdProjectDoc(body.project);
      if (!doc.scenes.length) {
        return NextResponse.json({ ok: false, error: 'المشروع بلا مشاهد — أضف مشهداً واحداً على الأقل' }, { status: 400 });
      }
      const issues = validateAdProject(doc, { requireVoiceover: !isStill && !isDraft });
      if (issues.length) {
        return NextResponse.json({
          ok: false,
          error: `التحقق من المشروع فشل — ${issues.slice(0, 6).map(i => i.message).join(' · ')}${issues.length > 6 ? ` · (+${issues.length - 6})` : ''}`,
          issues,
        }, { status: 400 });
      }
      // نسخ أصول الصور المرفوعة (public/uploads-editor) إلى studio public + إعادة كتابة المسارات.
      const assetErr = prepareGenericAssets(doc, renderId);
      if (assetErr) return NextResponse.json({ ok: false, error: assetErr }, { status: 400 });
      // الموسيقى الخلفية — نفس قواعد الأمان والنسخ المعزول لكل عملية
      const musicErr = prepareGenericMusic(doc, renderId);
      if (musicErr) return NextResponse.json({ ok: false, error: musicErr }, { status: 400 });
      campaign = { voiceoverText: doc.voiceoverText };
      genericDoc = doc;
      comp = 'GenericAdReel';
    }

    // ── Wave 4: حوار البودكاسط (GenericAdReel فقط) — مشاهد { speaker, text }
    // من مصنع اليوم؛ تُمرر إلى generate_voiceover.py عبر --dialogue-json.
    const genericDialogue: DialogueScene[] = comp === 'GenericAdReel' && Array.isArray(body.dialogueScenes)
      ? (body.dialogueScenes as unknown[]).filter(
          (d): d is DialogueScene => !!d && typeof d === 'object'
            && ((d as DialogueScene).speaker === 'host_m' || (d as DialogueScene).speaker === 'host_f')
            && typeof (d as DialogueScene).text === 'string' && !!(d as DialogueScene).text.trim(),
        ).map(d => ({ speaker: d.speaker, text: d.text.slice(0, 4000) }))
      : [];

    // ── Voiceover (skip for still + draft: المسودة الصامتة بلا صوت) ──
    let voiceover: { subtitles: any[]; duration: number; sceneTimings?: any[] } | null = null;
    if (campaign && !isStill && !isDraft) {
      if (!campaign.voiceoverText || !String(campaign.voiceoverText).trim()) {
        return NextResponse.json({ ok: false, error: 'الحملة لا تحتوي على نص تعليق صوتي — التعليق الصوتي إلزامي للفيديو' }, { status: 400 });
      }
      // فحص جاهزية محرك الصوت قبل بدء الإنتاج — يحدد الاعتماد الناقص بدقة.
      const readiness = await checkVoiceReadiness(voice);
      if (!readiness?.ready) {
        const failed = (readiness?.checks || []).filter((c: any) => !c.ok).map((c: any) => `${c.name}: ${c.detail}`).join('، ');
        return NextResponse.json({
          ok: false,
          error: `محرك الصوت (${voice}) غير جاهز — الاعتماد الناقص: ${failed || readiness?.error || 'غير معروف'}. ` +
                 `بيئة Python المستخدمة: ${readiness?.python || '؟'}. ` +
                 `${readiness?.install_hint || ''}`,
          readiness,
        }, { status: 503 });
      }
      try {
        // Wave 4: بودكاست حواري → --dialogue-json + --voice-mode؛ غير ذلك المسار الأحادي.
        voiceover = genericDialogue.length && genericDoc
          ? await generateDialogueVoiceover(campaign.voiceoverText, voice, rate, renderId, {
              voiceMode: String(body.voiceMode || genericDoc.voice_mode || 'podcast'),
              scenes: genericDialogue,
            })
          : await generateVoiceover(campaign.voiceoverText, voice, rate, renderId);
      } catch (voErr: any) {
        return NextResponse.json({ ok: false, error: voErr.message || 'فشل الصوت' }, { status: 502 });
      }
    }

    // ── Build Remotion props per template ──
    const fps = 30;
    const minimumFrames = template === 'RadarPulseReel' ? 540
      : template === 'WinningTradeReel' ? 450
      : template === 'TikTokRadarAdReel' ? 390
      : template === 'GenericAdReel' ? 90 : 150;
    const durFrames = voiceover
      ? Math.max(Math.ceil(voiceover.duration * fps) + (template === 'TikTokRadarAdReel' ? 90 : 0), minimumFrames)
      : 450;
    let props: any;

    if (comp === 'PromoAdReel') {
      let bgMusicUrl: string | undefined = campaign.bgMusicUrl;
      if (bgMusicUrl && !fs.existsSync(path.join(STUDIO_DIR, 'public', bgMusicUrl))) bgMusicUrl = undefined;
      props = {
        brandName: campaign.brandName || 'دليل الاستثمار', logoUrl: 'logo-square.png',
        headline: campaign.headline || '', subheadline: campaign.subheadline || '',
        scenes: campaign.scenes || [], ctaText: campaign.ctaText || 'جرّب مجاناً',
        ctaUrl: campaign.ctaUrl || 'invist.m2y.net', disclaimer: campaign.disclaimer || '',
        voiceoverUrl: voiceover ? voFile : undefined, voiceoverDurationSec: voiceover?.duration,
        bgMusicUrl, bgMusicVolume: typeof campaign.bgMusicVolume === 'number' ? campaign.bgMusicVolume : 0.15,
        subtitles: voiceover?.subtitles || [], durationInFrames: durFrames,
      };
    } else if (comp === 'LessonReel') {
      props = {
        brandName: campaign.brandName, logoUrl: campaign.logoUrl || 'logo-square.png',
        lessonTitle: campaign.lessonTitle, lessonSummary: campaign.lessonSummary,
        lessonIcon: campaign.lessonIcon, scenes: campaign.scenes, quiz: campaign.quiz,
        ctaText: campaign.ctaText, ctaUrl: campaign.ctaUrl, disclaimer: campaign.disclaimer,
        voiceoverUrl: voiceover ? voFile : undefined, voiceoverDurationSec: voiceover?.duration,
        subtitles: voiceover?.subtitles || [], durationInFrames: durFrames,
      };
    } else if (comp === 'TradingAnalysisReel') {
      props = {
        brandName: campaign.brandName, logoUrl: campaign.logoUrl || 'logo-square.png',
        marketCode: campaign.marketCode, marketNameAr: campaign.marketNameAr, dateStr: campaign.dateStr,
        ticker: campaign.ticker, nameAr: campaign.nameAr, currentPrice: campaign.currentPrice,
        changePct: campaign.changePct, prevClose: campaign.prevClose,
        classification: campaign.classification, classificationAr: campaign.classificationAr,
        liquidityScore: campaign.liquidityScore, volumeRatio: campaign.volumeRatio, atr20Pct: campaign.atr20Pct,
        roc10d: campaign.roc10d, roc30d: campaign.roc30d, tradeLevels: campaign.tradeLevels, whoState: campaign.whoState,
        ctaText: campaign.ctaText, ctaUrl: campaign.ctaUrl, disclaimer: campaign.disclaimer,
        voiceoverUrl: voiceover ? voFile : undefined, voiceoverDurationSec: voiceover?.duration,
        subtitles: voiceover?.subtitles || [], durationInFrames: durFrames,
      };
    } else if (comp === 'GenericAdReel') {
      // Wave 4: مدد المشاهد من scene_timings المقاسة فعلياً من محرك الصوت (Wave 3)
      // فتتزامن المشاهد مع الصوت بدقة — والكابشن المقاس يُقص على المدة الجديدة.
      const timed = voiceover?.sceneTimings?.length && genericDoc
        ? applySceneTimings(genericDoc, voiceover.sceneTimings, voiceover.subtitles)
        : { doc: genericDoc!, subtitles: voiceover?.subtitles || [] };
      props = {
        ...buildGenericAdProps(timed.doc, {
          voiceoverUrl: voiceover ? voFile : undefined,
          voiceoverDurationSec: voiceover?.duration,
          subtitles: timed.subtitles,
          // الصوت إلزامي للفيديو — آخر مشهد يُمدّد ليغطي الصوت كاملاً
          minDurationFrames: voiceover ? Math.ceil(voiceover.duration * fps) : undefined,
        }),
      };
    } else if (template === 'RadarPulseReel') {
      props = { ...prebuiltProps, audioUrl: voiceover ? voFile : undefined,
        subtitles: voiceover?.subtitles || [], durationInFrames: durFrames };
    } else if (template === 'TikTokRadarAdReel') {
      const radar = prebuiltProps || buildRadarReelPropsFromCache(market);
      if (!radar) return NextResponse.json({ ok: false, error: `لا توجد بيانات رادار لـ ${market}` }, { status: 404 });
      props = {
        marketCode: radar.marketCode, marketNameAr: radar.marketNameAr, hookTitle: 'رادار السيولة الذكية',
        dateStr: radar.dateStr, scannedCount: radar.scannedCount, activeCount: radar.activeLiquidityCount,
        trapsCount: radar.trapsCount, top3: radar.top5.slice(0, 3), durationInFrames: durFrames,
        audioUrl: voiceover ? voFile : undefined,
        subtitles: voiceover?.subtitles || [],
      };
    } else {
      props = { ...prebuiltProps, audioUrl: voiceover ? voFile : undefined,
        subtitles: voiceover?.subtitles || [], durationInFrames: durFrames };
    }

    // ── Write props + render ──
    const propsPath = path.join('/tmp', `reel_props_${renderId}.json`);
    fs.writeFileSync(propsPath, JSON.stringify(props, null, 2));
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const ext = isStill ? 'png' : 'mp4';
    const filename = `${template}-${market}-${renderId}.${ext}`;
    const outPath = path.join(OUTPUT_DIR, filename);
    const relOutPath = path.relative(STUDIO_DIR, outPath);
    // فريم الـ still يجب أن يقع داخل مدة التركيبة (خاصة GenericAdReel ذات المدة المتغيرة)
    const stillFrame = template === 'GenericAdReel'
      ? Math.max(0, Math.min(frame, Math.max(0, Number(props.durationInFrames) - 1)))
      : frame;
    const rendererArgs = isStill
      ? ['render-still.mjs', '--composition', comp, '--props', propsPath, '--frame', String(stillFrame), '--out', relOutPath]
      : ['render-reel.mjs', '--composition', comp, '--props', propsPath, '--out', relOutPath];
    try {
      const { stdout, stderr } = await execFileAsync('node', rendererArgs,
        { cwd: STUDIO_DIR, timeout: 600_000, maxBuffer: 8 * 1024 * 1024 });
      void stdout; void stderr;
    } catch (renderErr: any) {
      // التنظيف يجري في finally عند كل مسارات الخروج — لا تنظيف جزئي هنا
      return NextResponse.json({ ok: false, error: `فشل الرندر: ${renderErr.message?.slice(0, 220) || 'unknown'}` }, { status: 500 });
    }
    try { fs.unlinkSync(propsPath); } catch {}
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 5000) {
      return NextResponse.json({ ok: false, error: 'الرندر اكتمل لكن الملف الناتج غير موجود أو تالف' }, { status: 500 });
    }

    const caption = template === 'GenericAdReel'
      ? buildGenericCaption(genericDoc!)
      : buildReelSocialCaption(template as 'PromoAdReel', props);
    return NextResponse.json({
      ok: true, filename,
      downloadUrl: `/api/admin/remotion-studio/download?file=${encodeURIComponent(filename)}`,
      caption, props,
      // المسودة الصامتة: تعرّف نفسها + السكربت المستخدم (واجهة المحرر تعرض «مسودة جاهزة»)
      ...(isDraft ? { draft: true, script: template === 'GenericAdReel' ? (genericDoc?.voiceoverText || '') : String(campaign?.voiceoverText || '') } : {}),
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `internal_error: ${err.message?.slice(0, 160) || 'unknown'}` }, { status: 500 });
  } finally {
    // تنظيف مضمون عند كل مسارات الخروج (نجاح/فشل التحقق/فشل الصوت/فشل الرندر/استثناء) —
    // يزيل ملفات هذه العملية فقط، فلا يتعارض مع رندر متزامن آخر.
    cleanupRenderArtifacts(renderId);
  }
}

/** GET /api/admin/remotion-studio/render — خيارات الإنتاج (دروس + أسهم تحليل + جاهزية الصوت). */
export async function GET(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  // Production Media Guard: GET يشغّل فحص جاهزية الصوت (subprocess) — يجب حمايته أيضاً.
  const mediaBlock = guardHeavyMedia();
  if (mediaBlock) return mediaBlock;
  const { searchParams } = new URL(req.url);
  const market = String(searchParams.get('market') || 'EGX').toUpperCase();
  const voice = searchParams.get('voice') || 'habibi-eg';
  const { listLessonAdOptions, listTradingAnalysisStocks } = await import('@/lib/remotion-reel-props');
  const voiceReadiness = await checkVoiceReadiness(voice);
  return NextResponse.json({
    ok: true,
    lessons: listLessonAdOptions(),
    tradingStocks: listTradingAnalysisStocks(market),
    voiceReadiness,
  });
}
