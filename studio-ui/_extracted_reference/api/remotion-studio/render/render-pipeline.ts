/**
 * render-pipeline.ts — أدوات خط إنتاج الرندر (فصل التزاماً ب§4E).
 * ================================================================
 * helpers نقية تُستخدم من render/route.ts فقط: عزل العملية (renderId)،
 * توليد التعليق الصوتي والتحقق منه، تحضير أصول الصور، الكابشن، فحص الجاهزية.
 * لا مسارات Next هنا — كل شيء يُصدَّر للاستخدام الداخلي بواسطة الـ route.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AdProjectDoc } from '@/lib/ad-project';
import { AD_ASSETS_DIR, ensureAdAssetsStore, isAllowedImageName, isAllowedAudioName } from '@/lib/ad-assets';
import { runtimeProjectPath } from '@/lib/runtime-path';

const execFileAsync = promisify(execFile);
export const STUDIO_DIR = path.join(process.cwd(), 'remotion-studio');
const STUDIO_PUBLIC_DIR = path.join(STUDIO_DIR, 'public');
const STUDIO_UPLOADS_DIR = path.join(STUDIO_PUBLIC_DIR, 'uploads-editor');
export const OUTPUT_DIR = path.join(process.cwd(), 'data', 'generated-reels');

/**
 * معرّف فريد لكل عملية رندر (إصلاح مراجعة Phase 1 — تعارض الرندر المتزامن):
 * يعزل ملفات كل عملية (نسخ الصور، التعليق الصوتي، ملف props المؤقت، اسم
 * الملف الناتج) عن أي عملية متزامنة، فلا يحذف تنظيفُ عمليةٍ ملفاتَ أخرى
 * لا تزال تعمل.
 */
export function newRenderId(): string {
  return `${Date.now().toString(36)}-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** مجلد نسخ صور هذه العملية فقط داخل studio public (تحت uploads-editor/). */
function renderUploadsDirOf(renderId: string): string {
  return path.join(STUDIO_UPLOADS_DIR, renderId);
}

/** اسم ملف التعليق الصوتي الخاص بهذه العملية — لا اسم ثابت يتصادم بين الطلبات المتزامنة. */
export function voiceoverFileOf(renderId: string): string {
  return `voiceover-${renderId}.mp3`;
}

/**
 * ينظّف ملفات عملية الرندر نفسها فقط بعد انتهائها (نجاحاً كان أم فشلاً):
 * نسخ الصور المرفوعة في المجلد الفرعي الخاص بهذه العملية، ملف الصوت،
 * وملفات /tmp المؤقتة. لا يحذف مجلد uploads-editor بالكامل إطلاقاً —
 * عملية متزامنة قد تكون ملفاتها فيه؛ المجلد الأب يُزال فقط إن صار فارغاً.
 */
export function cleanupRenderArtifacts(renderId: string): void {
  try { fs.rmSync(renderUploadsDirOf(renderId), { recursive: true, force: true }); } catch {}
  try { fs.rmdirSync(STUDIO_UPLOADS_DIR); } catch {} // يفشل بصمت إن بقيت ملفات عمليات أخرى
  try { fs.unlinkSync(path.join(STUDIO_PUBLIC_DIR, voiceoverFileOf(renderId))); } catch {}
  try { fs.rmSync(path.join('/tmp', `reel_props_${renderId}.json`), { force: true }); } catch {}
  try { fs.rmSync(path.join('/tmp', `vo_props_${renderId}`), { recursive: true, force: true }); } catch {}
}
// Non-Habibi TTS engines (edge-tts, gTTS, piper) run from the shared project .venv.
const REMOTION_PYTHON = process.env.REMOTION_PYTHON?.trim() || (() => {
  const localPython = runtimeProjectPath('.venv', 'bin', 'python');
  return fs.existsSync(localPython) ? localPython : 'python3';
})();
// Habibi runs on NVIDIA CUDA via .venv-habibi-gpu ONLY. The legacy .venv-habibi
// (CPU-only stack) is intentionally NOT used by the app anymore: if the GPU
// environment is missing, the python fallback lacks the pinned deps, so
// readiness/generation fail with an explicit install hint
// (bash remotion-studio/install-habibi.sh) — never a silent CPU fallback.
const HABIBI_PYTHON = process.env.HABIBI_PYTHON?.trim() || (() => {
  const gpuPython = runtimeProjectPath('.venv-habibi-gpu', 'bin', 'python');
  if (fs.existsSync(gpuPython)) return gpuPython;
  // Wave 3/4: بيئة .venv-remotion المحدثة تدعم Habibi أيضاً — fallback صريح قبل python3
  const remotionPython = runtimeProjectPath('.venv-remotion', 'bin', 'python');
  return fs.existsSync(remotionPython) ? remotionPython : 'python3';
})();
// Wave 4: كل صيغ Habibi المصري (habibi-eg / habibi-eg-male / habibi-eg-female /
// habibi-eg-podcast) تعمل عبر بيئة Habibi نفسها.
const getVoicePython = (voice: string) => voice.startsWith('habibi-eg') ? HABIBI_PYTHON : REMOTION_PYTHON;


async function probeAudioDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 10000, maxBuffer: 1024 * 1024 },
    );
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) ? d : 0;
  } catch { return 0; }
}

async function validateVoiceover(filePath: string): Promise<{ ok: boolean; duration: number; error?: string }> {
  if (!fs.existsSync(filePath)) return { ok: false, duration: 0, error: 'ملف التعليق الصوتي غير موجود' };
  const stat = fs.statSync(filePath);
  if (stat.size < 2000) return { ok: false, duration: 0, error: `ملف صوتي تالف أو فارغ (${stat.size} bytes)` };
  const dur = await probeAudioDuration(filePath);
  if (dur < 1) return { ok: false, duration: dur, error: `مدة الصوت غير صالحة (${dur}s)` };
  return { ok: true, duration: dur };
}

/** إخفاء الأسرار (tokens/keys) من مخرجات Python قبل عرضها للمستخدم. */
function sanitizeOutput(s: unknown): string {
  return String(s || '')
    .replace(/(token|key|password|secret)[=:\s]+\S+/gi, '$1=***')
    .replace(/Bearer\s+\S+/g, 'Bearer ***')
    .trim()
    .slice(-450);
}

/** مشهد حواري للبودكاست (Wave 4) — speaker من ScriptPackage (مذيع/مذيعة). */
export interface DialogueScene { speaker: 'host_m' | 'host_f'; text: string; }

/** يولّد التعليق الصوتي + ينسخه لـ public/ + يتحقق منه. لا تحوّل تلقائي.
 * الأخطاء تعرض stderr/stdout/exit code الحقيقية من Python (مُصفّاة من الأسرار).
 * Wave 4: dialogue موجود → يُكتب ملف حوار مؤقت ويُمرر --dialogue-json +
 * --voice-mode إلى generate_voiceover.py (عقد Wave 3)، وتُقرأ scene_timings
 * المقاسة فعلياً لضبط مدد المشاهد قبل رندر Remotion. */
export async function generateVoiceover(
  text: string, voiceId: string, rateVal: string, renderId: string,
  dialogue?: { voiceMode: string; scenes: DialogueScene[] },
): Promise<{ subtitles: any[]; duration: number; sceneTimings?: any[] }> {
  const voPropsPath = path.join('/tmp', `vo_props_${renderId}`);
  fs.mkdirSync(voPropsPath, { recursive: true });
  const voMp3 = path.join(STUDIO_PUBLIC_DIR, voiceoverFileOf(renderId));
  // Habibi يعمل على GPU (أسرع بكثير من CPU) — المهلة 30 دقيقة حد أقصى آمن يبقى كما هو.
  // Edge سريع — 90 ثانية.
  const isHabibi = voiceId.startsWith('habibi-eg');
  const timeout = isHabibi ? 1_800_000 : 90_000;
  // Wave 4: ملف الحوار المؤقت داخل مجلد العملية المعزول (يُنظف في cleanupRenderArtifacts).
  // عقد Wave 3 (podcast_voice_stitcher.load_scenes_file): scenes[] كل منها
  // { id, speaker, spoken_text } — host_m|host_f، والنص في spoken_text حصراً.
  const extraArgs: string[] = [];
  if (dialogue && Array.isArray(dialogue.scenes) && dialogue.scenes.length) {
    const dialoguePath = path.join('/tmp', `vo_props_${renderId}`, `dialogue_${renderId}.json`);
    fs.mkdirSync(path.dirname(dialoguePath), { recursive: true });
    fs.writeFileSync(dialoguePath, JSON.stringify({
      voice_mode: dialogue.voiceMode,
      scenes: dialogue.scenes.map((s, i) => ({ id: String(i), speaker: s.speaker, spoken_text: s.text })),
    }, null, 2), 'utf-8');
    extraArgs.push('--dialogue-json', dialoguePath, '--voice-mode', dialogue.voiceMode);
  }
  let voiceoverResult: any;
  let rawStdout = '';
  try {
    const { stdout } = await execFileAsync(
      getVoicePython(voiceId),
      [path.join(STUDIO_DIR, 'generate_voiceover.py'),
       '--text', text, '--voice', voiceId, '--rate', rateVal,
       '--out', path.join(voPropsPath, 'voiceover.mp3'), ...extraArgs],
      { timeout, maxBuffer: 4 * 1024 * 1024 },
    );
    rawStdout = stdout || '';
  } catch (voErr: any) {
    // execFileAsync يرمي خطأ يحمل .stdout/.stderr/.code (exit code) الفعلية من
    // Python — نعرضها لتحديد السبب الجذري بدلاً من الرسالة العامة فقط.
    const exitCode = voErr?.code ?? '؟';
    const timedOut = voErr?.killed ? ' (انتهت المهلة)' : '';
    const pyStderr = sanitizeOutput(voErr?.stderr);
    const pyStdout = sanitizeOutput(voErr?.stdout);
    throw new Error(
      `فشل توليد التعليق الصوتي (${voiceId}) — exit ${exitCode}${timedOut}. ` +
      `Python stderr: ${pyStderr || '(فارغ)'}. ` +
      `stdout: ${pyStdout || '(فارغ)'} — تم إيقاف الرندر (لا تحوّل تلقائي)`,
    );
  }
  try {
    const startIdx = rawStdout.indexOf('{');
    const endIdx = rawStdout.lastIndexOf('}');
    const jsonSlice = startIdx >= 0 && endIdx > startIdx ? rawStdout.slice(startIdx, endIdx + 1) : rawStdout;
    voiceoverResult = JSON.parse(jsonSlice);
  } catch (parseErr: any) {
    throw new Error(
      `مخرجات Python ليست JSON صالحاً للمحرك ${voiceId}: ${parseErr?.message || 'parse_error'} ` +
      `(stdout: ${sanitizeOutput(rawStdout) || '(فارغ)'})`,
    );
  }
  if (!voiceoverResult?.mp3_path) {
    throw new Error(`مخرجات Python غير صالحة (لا يوجد mp3_path) للمحرك ${voiceId}`);
  }
  try { fs.copyFileSync(voiceoverResult.mp3_path, voMp3); }
  catch { throw new Error('تعذّر نسخ ملف التعليق الصوتي إلى مجلد الاستوديو'); }
  const voCheck = await validateVoiceover(voMp3);
  if (!voCheck.ok) {
    try { fs.unlinkSync(voMp3); } catch {}
    throw new Error(`التحقق من التعليق الصوتي فشل: ${voCheck.error}`);
  }
  return {
    subtitles: voiceoverResult.subtitles || [],
    duration: voCheck.duration,
    ...(Array.isArray(voiceoverResult.scene_timings) && voiceoverResult.scene_timings.length
      ? { sceneTimings: voiceoverResult.scene_timings } : {}),
  };
}

/** Wave 4 — تعليق صوتي حواري (بودكاست مذيع/مذيعة) عبر --dialogue-json + --voice-mode. */
export async function generateDialogueVoiceover(
  text: string, voiceId: string, rateVal: string, renderId: string,
  dialogue: { voiceMode: string; scenes: DialogueScene[] },
): Promise<{ subtitles: any[]; duration: number; sceneTimings?: any[] }> {
  return generateVoiceover(text, voiceId, rateVal, renderId, dialogue);
}

/**
 * يحضّر أصول صور مشروع GenericAdReel: يتحقق من وجود كل صورة ويُعيد كتابة
 * مسارها ليُحل عبر staticFile داخل الاستوديو أثناء الرندر.
 *
 * القواعد (قيد الأسماء موحّد في كل الفروع — نفس ASSET_SAFE_NAME):
 *  - '/uploads-editor/<name>' → ملف مرفوع من المحرر (المخزن الخاص data/ad-assets
 *    خارج public) — يُنسخ مؤقتاً إلى remotion-studio/public/uploads-editor/<renderId>/
 *    (مجلد معزول لهذه العملية فقط) ويُعاد كتابته كاسم نسبي، ويُنظَّف بعد الرندر.
 *  - '/studio-assets/<name>' أو اسم بسيط (مثل 'logo-square.png') → ملف موجود
 *    مسبقاً في studio public — الاسم يخضع لنفس قيد الأسماء الآمن (حروف/أرقام/
 *    ._- بلا ..) + امتداد صور مسموح، ولا يُقبل أي مسار بأدلة فرعية أو traversal.
 *  - http(s):// → URL خارجي مسموح كما هو (Remotion يجلب مباشرة).
 *  - أي مسار آخر → رفض برسالة واضحة.
 * يعيد رسالة خطأ عند أول مشكلة، أو null عند النجاح. التعديل in-place على doc.
 * كل قراءة ملف تمر بفحص resolve prefix كحماية إضافية تحت قيد الأسماء.
 */
export function prepareGenericAssets(doc: AdProjectDoc, renderId: string): string | null {
  ensureAdAssetsStore();
  for (const scene of doc.scenes) {
    for (const el of scene.elements) {
      if (el.type !== 'image') continue;
      const src = (el.src || '').trim();
      if (!src) continue; // validateAdProject يرفض الفراغ قبل الوصول هنا
      if (src.startsWith('http://') || src.startsWith('https://')) continue;
      if (src.startsWith('/uploads-editor/')) {
        const name = src.slice('/uploads-editor/'.length);
        if (!isAllowedImageName(name)) {
          return `مسار صورة غير صالح: ${src}`;
        }
        const srcPath = path.resolve(path.join(AD_ASSETS_DIR, name));
        if (!srcPath.startsWith(path.resolve(AD_ASSETS_DIR) + path.sep)) {
          return `مسار صورة غير صالح: ${src}`;
        }
        if (!fs.existsSync(srcPath)) {
          return `صورة مرفوعة مفقودة: ${name} — ارفعها من جديد أو اختر صورة أخرى من المكتبة`;
        }
        const renderUploadsDir = renderUploadsDirOf(renderId);
        fs.mkdirSync(renderUploadsDir, { recursive: true });
        fs.copyFileSync(srcPath, path.join(renderUploadsDir, name));
        el.src = `uploads-editor/${renderId}/${name}`;
      } else if (src.startsWith('/studio-assets/')) {
        // أصل استوديو جاهز (لقطات الرادار/الشعار) — يُخدم للمعاينة عبر rewrite محمي،
        // وعند الرندر يُعاد كتابته لاسم نسبي يُحل عبر staticFile داخل الاستوديو.
        const name = src.slice('/studio-assets/'.length);
        if (!isAllowedImageName(name)) {
          return `مسار صورة غير صالح: ${src}`;
        }
        if (!fs.existsSync(path.join(STUDIO_PUBLIC_DIR, name))) {
          return `ملف الصورة غير موجود في الاستوديو: ${name}`;
        }
        el.src = name;
      } else if (!src.startsWith('/')) {
        // اسم بسيط → ملف studio public (مثل لقطات الرادار أو الشعار) —
        // نفس قيد الأسماء الموحّد: بلا فواصل، بلا ..، امتداد صور مسموح فقط.
        if (!isAllowedImageName(src)) {
          return `مسار صورة غير صالح: ${src} — الاسم المسموح: حروف/أرقام/._- بامتداد صورة، بلا أدلة`;
        }
        const studioPath = path.resolve(path.join(STUDIO_PUBLIC_DIR, src));
        if (!studioPath.startsWith(path.resolve(STUDIO_PUBLIC_DIR) + path.sep)) {
          return `مسار صورة غير صالح: ${src}`;
        }
        if (!fs.existsSync(studioPath)) {
          return `ملف الصورة غير موجود في الاستوديو: ${src} — الملفات المتاحة في public/ فقط`;
        }
      } else {
        return `مسار صورة غير مدعوم: ${src} — استخدم صورة من المكتبة (/uploads-editor/…)، اسم ملف استوديو، أو رابط http(s) كامل`;
      }
    }
  }
  return null;
}

/**
 * يحضّر أصل الموسيقى الخلفية (doc.music) بنفس قواعد أمان الصور:
 * يعيد كتابة المسار ليُحل عبر staticFile داخل الاستوديو أثناء الرندر،
 * وينسخ الملفات المرفوعة للمجلد المعزول لهذه العملية. التعديل in-place.
 * يعيد رسالة خطأ عند أول مشكلة، أو null عند النجاح/عدم وجود موسيقى.
 */
export function prepareGenericMusic(doc: AdProjectDoc, renderId: string): string | null {
  const music = doc.music;
  if (!music || !music.src?.trim()) return null;
  const src = music.src.trim();
  if (src.startsWith('http://') || src.startsWith('https://')) return null;
  if (src.startsWith('/uploads-editor/')) {
    const name = src.slice('/uploads-editor/'.length);
    if (!isAllowedAudioName(name)) return `مسار موسيقى غير صالح: ${src}`;
    const srcPath = path.resolve(path.join(AD_ASSETS_DIR, name));
    if (!srcPath.startsWith(path.resolve(AD_ASSETS_DIR) + path.sep)) return `مسار موسيقى غير صالح: ${src}`;
    if (!fs.existsSync(srcPath)) return `ملف الموسيقى المرفوع مفقود: ${name}`;
    const renderUploadsDir = renderUploadsDirOf(renderId);
    fs.mkdirSync(renderUploadsDir, { recursive: true });
    fs.copyFileSync(srcPath, path.join(renderUploadsDir, name));
    music.src = `uploads-editor/${renderId}/${name}`;
    return null;
  }
  if (src.startsWith('/studio-assets/')) {
    const name = src.slice('/studio-assets/'.length);
    if (!isAllowedAudioName(name)) return `مسار موسيقى غير صالح: ${src}`;
    if (!fs.existsSync(path.join(STUDIO_PUBLIC_DIR, name))) return `ملف الموسيقى غير موجود في الاستوديو: ${name}`;
    music.src = name;
    return null;
  }
  if (!src.startsWith('/')) {
    if (!isAllowedAudioName(src)) return `مسار موسيقى غير صالح: ${src}`;
    const studioPath = path.resolve(path.join(STUDIO_PUBLIC_DIR, src));
    if (!studioPath.startsWith(path.resolve(STUDIO_PUBLIC_DIR) + path.sep)) return `مسار موسيقى غير صالح: ${src}`;
    if (!fs.existsSync(studioPath)) return `ملف الموسيقى غير موجود في الاستوديو: ${src}`;
    return null;
  }
  return `مسار موسيقى غير مدعوم: ${src} — استخدم ملفاً مرفوعاً من مكتبة الصوت أو رابط http(s)`;
}

/** كابشن اجتماعي لمشروع GenericAdReel — من نصوص المشاهد الفعلية بلا اختلاق. */
export function buildGenericCaption(doc: AdProjectDoc): string {
  const lines: string[] = [doc.name];
  const texts: string[] = [];
  for (const scene of doc.scenes) {
    for (const el of scene.elements) {
      if (el.type === 'text' && el.text.trim()) texts.push(el.text.trim());
    }
  }
  if (texts.length) {
    lines.push('');
    for (const t of texts.slice(0, 6)) lines.push(`• ${t}`);
  }
  lines.push('');
  lines.push('🌐 https://invist.m2y.net');
  lines.push('#دليل_الاستثمار #استثمار');
  return lines.join('\n');
}

/** فحص جاهزية محرك الصوت — يحدد الاعتماد الناقص قبل بدء الإنتاج. */
export async function checkVoiceReadiness(voice: string): Promise<any> {
  try {
    const { stdout } = await execFileAsync(
      getVoicePython(voice),
      [path.join(STUDIO_DIR, 'generate_voiceover.py'), '--check-voice', voice],
      { timeout: 15000, maxBuffer: 1024 * 1024 },
    );
    return JSON.parse(stdout);
  } catch (err: any) {
    return {
      engine: voice,
      ready: false,
      error: `فشل فحص الجاهزية (exit ${err?.code ?? '؟'}): ${sanitizeOutput(err?.stderr || err?.message)}`,
    };
  }
}

