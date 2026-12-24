/**
 * ad-editor-timeline.ts — جسر خط الزمن متعدد المسارات (CapCut-style).
 * ====================================================================
 * يحوّل مستند مشروع الإعلان (AdProjectDoc) إلى بيانات خط الزمن
 * (TimelineRow[] من @xzdarcy/react-timeline-editor — MIT) ويعكس تعديلات
 * خط الزمن (سحب/قص/تقسيم) إلى مستند المشروع. منطق رياضي خالص — بلا React —
 * قابل للاختبار الوحدوي (src/__tests__/ad-editor-timeline.test.ts).
 *
 * المسارات الأربعة (ترتيب ثابت):
 *   video  : مشهد لكل مقطع — متلاصق (Magnetic)؛ القص يحوّل الثواني بين المشاهد
 *   text   : مقطع لكل عنصر نص — السحب = delay، القص الأيمن = visibleFrames
 *   voice  : التعليق الصوتي — مقطع مقفول يبدأ من الصفر (الصوت آخر خطوة في خط الإنتاج)
 *   music  : الموسيقى الخلفية — مقطع مقفول بكامل المدة (fade/volume من مفتش الموسيقى)
 *
 * الوحدة الزمنية: ثوانٍ (API المكتبة) — fps ثابت من AD_CANVAS (30).
 * قاعدة لا بيانات مختلقة (Rule 27): مدة الصوت المعروضة تقدير معلَن، والرندر
 * الفعلي يقيسها من الملف الحقيقي.
 */
import type { TimelineRow, TimelineAction } from '@xzdarcy/timeline-engine';
import {
  AD_CANVAS, normalizeAdProjectDoc,
  type AdProjectDoc, type AdScene, type AdTextElement,
} from '@/lib/ad-project';
import { isDataWidgetElement, DATA_WIDGET_LABELS_AR, type AdDataWidgetElement } from '@/lib/ad-project';

export const FPS = AD_CANVAS.fps; // 30

// ── Row ids (ثابتة — عمود العناوين يعتمد عليها) ──────────────────────
export const ROW_VIDEO = 'video';
export const ROW_TEXT = 'text';
export const ROW_VOICE = 'voice';
export const ROW_MUSIC = 'music';

export type TimelineRowKind = 'video' | 'text' | 'voice' | 'music';

/** بادئة معرفات مقاطع النص: <sceneId>::<elIdx> — تفصل المشهد عن العنصر. */
export const TEXT_ACTION_SEP = '::';

// ── Conversions ──────────────────────────────────────────────────────
export const framesToSec = (frames: number): number =>
  Math.round((Math.max(0, frames) / FPS) * 1000) / 1000; // تقريب للملّي ثانية

export const secToFrames = (sec: number): number =>
  Math.round(Math.max(0, sec) * FPS);

/**
 * عناصر مسار النصوص: النصوص + عناصر البيانات الأربعة (Wave 2) —
 * الاثنان يملكان delay/visibleFrames فتسري عليهم نفس رياضيات السحب والقص.
 */
type TimelineTextLike = AdTextElement | AdDataWidgetElement;
function asTimelineTextLike(el: unknown): TimelineTextLike | null {
  if (el && typeof el === 'object' && (el as { type?: string }).type === 'text') return el as AdTextElement;
  return isDataWidgetElement(el) ? el : null;
}

/** تسمية عنصر على خط الزمن (نص مختصر أو اسم عنصر البيانات — مصدر واحد). */
export function timelineActionLabel(el: unknown): string {
  const t = asTimelineTextLike(el);
  if (!t) return '';
  if (t.type === 'text') return (t as AdTextElement).text.slice(0, 26) || '(نص فارغ)';
  return DATA_WIDGET_LABELS_AR[t.type];
}

/** إجمالي مدة المشروع بالثواني (مجمّع المشاهد). */
export function totalDurationSec(doc: AdProjectDoc): number {
  return framesToSec(doc.scenes.reduce((s, sc) => s + Math.max(1, Math.floor(sc.durationInFrames || 90)), 0));
}

/**
 * تقدير مدة التعليق الصوتي من النص (عرض فقط — الرندر يقيس الملف الحقيقي).
 * العربي المُتلوّن بمعدل ~2.3 كلمة/ث لمحركات TTS + 0.6s سكون بادئ.
 */
export function estimateVoiceSec(text: string): number {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  if (!words) return 0;
  return Math.round((words / 2.3 + 0.6) * 10) / 10;
}

// ── Timeline building ────────────────────────────────────────────────
export interface BuildTimelineOpts {
  /** مدة الصوت الفعلية إن توفرت (من رندر سابق) — وإلا تقدير من النص */
  voiceDurationSec?: number | null;
  /** فهرس المشهد المحدد — لتمييز المقاطع بصرياً */
  selectedSceneIdx?: number;
}

/** يبني صفوف خط الزمن الأربعة من مستند المشروع — دوال نقية بلا تأثير جانبي. */
export function buildTimelineData(doc: AdProjectDoc, opts?: BuildTimelineOpts): TimelineRow[] {
  const totalSec = totalDurationSec(doc);

  // ── Video row: مقاطع متلاصقة (Magnetic) — غير قابلة للسحب، القص فقط ──
  let cursorSec = 0;
  const videoActions: TimelineAction[] = doc.scenes.map((scene, i) => {
    const durSec = framesToSec(Math.max(1, Math.floor(scene.durationInFrames || 90)));
    const start = cursorSec;
    cursorSec += durSec;
    return {
      id: scene.id,
      start,
      end: cursorSec,
      effectId: 'scene',
      movable: false,           // المسار متلاصق — الترتيب من شريط المشاهد
      flexible: true,           // القص من الحافتين يبدّل الثواني بين المشاهد
      minStart: 0,
      maxEnd: totalSec,
      selected: opts?.selectedSceneIdx === i,
    };
  });

  // ── Text row: مقطع لكل عنصر نص — يتحرك داخل نافذة مشهده فقط ──
  const textActions: TimelineAction[] = [];
  let offsetFrames = 0;
  doc.scenes.forEach((scene) => {
    const sceneStartSec = framesToSec(offsetFrames);
    const sceneDurFrames = Math.max(1, Math.floor(scene.durationInFrames || 90));
    const sceneEndSec = framesToSec(offsetFrames + sceneDurFrames);
    scene.elements.forEach((el, j) => {
      const tel = asTimelineTextLike(el);
      if (!tel) return;
      const delayFrames = Math.max(0, Math.floor(tel.delay || 0));
      const visible = tel.visibleFrames != null
        ? Math.max(1, Math.floor(tel.visibleFrames))
        : Math.max(1, sceneDurFrames - delayFrames);
      const start = framesToSec(offsetFrames + delayFrames);
      const end = framesToSec(offsetFrames + delayFrames + visible);
      textActions.push({
        id: `${scene.id}${TEXT_ACTION_SEP}${j}`,
        start: Math.min(start, sceneEndSec),
        end: Math.min(Math.max(end, Math.min(start, sceneEndSec) + 1 / FPS), sceneEndSec),
        effectId: 'text',
        movable: true,
        flexible: true,
        minStart: sceneStartSec,
        maxEnd: sceneEndSec,
        selected: false,
      });
    });
    offsetFrames += sceneDurFrames;
  });

  // ── Voice row: مقفول — من الصفر حتى المدة (تقدير معلَن أو قياس فعلي) ──
  const voiceDur = opts?.voiceDurationSec != null && opts.voiceDurationSec > 0
    ? opts.voiceDurationSec
    : estimateVoiceSec(doc.voiceoverText);
  const voiceAction: TimelineAction = {
    id: 'voiceover',
    start: 0,
    end: Math.max(voiceDur, 0.1),
    effectId: 'voice',
    movable: false,
    flexible: false,
    disable: !doc.voiceoverText.trim(),
  };

  // ── Music row: مقفول — يمتد على كامل المدة (التحكم من المفتش) ──
  const musicAction: TimelineAction = {
    id: 'music',
    start: 0,
    end: Math.max(totalSec, 0.1),
    effectId: 'music',
    movable: false,
    flexible: false,
    disable: !doc.music,
  };

  return [
    { id: ROW_VIDEO, actions: videoActions, rowHeight: 44 },
    { id: ROW_TEXT, actions: textActions, rowHeight: 36 },
    { id: ROW_VOICE, actions: [voiceAction], rowHeight: 30 },
    { id: ROW_MUSIC, actions: [musicAction], rowHeight: 30 },
  ];
}

// ── Document mutations من أحداث خط الزمن ─────────────────────────────
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** فهرس المشهد من معرف مقطع (معرف المشهد نفسه). */
export function sceneIdxById(doc: AdProjectDoc, sceneId: string): number {
  return doc.scenes.findIndex(s => s.id === sceneId);
}

/**
 * قص حافة مقطع مشهد (المسار المتلاصق):
 *  - dir='left' على المشهد i: يبدّل الثواني مع المشهد i-1 (لا فجوات أبداً)
 *  - dir='right' على المشهد i: يغيّر مدته ويُزاح ما بعده تلقائياً (يعاد البناء)
 * deltaSec موجب = زيادة مدة المشهد المُقص.
 */
export function applySceneResize(
  doc: AdProjectDoc, sceneId: string, dir: 'left' | 'right', deltaSec: number,
): AdProjectDoc {
  const idx = sceneIdxById(doc, sceneId);
  if (idx < 0) return doc;
  const deltaFrames = secToFrames(deltaSec);
  const scenes = doc.scenes.map(s => ({ ...s }));

  if (dir === 'right') {
    const cur = Math.max(1, Math.floor(scenes[idx].durationInFrames || 90));
    scenes[idx].durationInFrames = clamp(cur + deltaFrames, 10, 3600);
    return { ...doc, scenes };
  }
  // left: مرآة المشهد السابق — أول مشهد لا يُقص من اليسار (لا شيء قبله)
  if (idx === 0) return doc;
  const prev = Math.max(1, Math.floor(scenes[idx - 1].durationInFrames || 90));
  const cur = Math.max(1, Math.floor(scenes[idx].durationInFrames || 90));
  const transfer = clamp(deltaFrames, -(cur - 10), prev - 10); // حد أدنى 10 فريمات لكل مشهد
  scenes[idx - 1].durationInFrames = prev - transfer;
  scenes[idx].durationInFrames = cur + transfer;
  return { ...doc, scenes };
}

/**
 * سحب مقطع نص أفقيًا → تأخير الظهور داخل مشهده (delay).
 * يسري على النصوص وعناصر البيانات (Wave 2) — كلاهما يملك delay.
 * start الجديد من المكتبة مطلق (ثواني) — نحوله لإزاحة داخل المشهد.
 */
export function applyTextMove(
  doc: AdProjectDoc, actionId: string, newStartSec: number,
): AdProjectDoc {
  const [sceneId, elIdxStr] = actionId.split(TEXT_ACTION_SEP);
  const idx = sceneIdxById(doc, sceneId);
  const elIdx = Number(elIdxStr);
  if (idx < 0 || !Number.isInteger(elIdx)) return doc;
  let offsetFrames = 0;
  for (let i = 0; i < idx; i++) offsetFrames += Math.max(1, Math.floor(doc.scenes[i].durationInFrames || 90));
  const newDelay = clamp(secToFrames(newStartSec) - offsetFrames, 0, Math.max(1, Math.floor(doc.scenes[idx].durationInFrames || 90)) - 6);
  return {
    ...doc,
    scenes: doc.scenes.map((s, i) => i !== idx ? s : {
      ...s,
      elements: s.elements.map((el, j) => {
        if (j !== elIdx) return el;
        const tel = asTimelineTextLike(el);
        return tel ? { ...tel, delay: newDelay } : el;
      }),
    }),
  };
}

/**
 * قص حافة مقطع نص/عنصر بيانات:
 *  - left → delay (تأخير الظهور)
 *  - right → visibleFrames (عدد فريمات الظهور)
 */
export function applyTextResize(
  doc: AdProjectDoc, actionId: string, dir: 'left' | 'right', deltaSec: number,
): AdProjectDoc {
  const [sceneId, elIdxStr] = actionId.split(TEXT_ACTION_SEP);
  const idx = sceneIdxById(doc, sceneId);
  const elIdx = Number(elIdxStr);
  if (idx < 0 || !Number.isInteger(elIdx)) return doc;
  const deltaFrames = secToFrames(deltaSec);
  return {
    ...doc,
    scenes: doc.scenes.map((s, i) => i !== idx ? s : {
      ...s,
      elements: s.elements.map((el, j) => {
        const tel = j === elIdx ? asTimelineTextLike(el) : null;
        if (!tel) return el;
        if (dir === 'left') {
          const delay = clamp(Math.floor(tel.delay || 0) + deltaFrames, 0, 600);
          return { ...tel, delay };
        }
        const cur = tel.visibleFrames != null
          ? Math.floor(tel.visibleFrames)
          : Math.max(1, Math.floor(doc.scenes[idx].durationInFrames || 90)) - Math.floor(tel.delay || 0);
        return { ...tel, visibleFrames: clamp(cur + deltaFrames, 6, 3600) };
      }),
    }),
  };
}

/**
 * تقسيم المشهد عند الفريم العالمي (زر S — Split at playhead).
 * العناصر النصية وعناصر البيانات التي تبدأ بعد نقطة التقسيم تنتقل للمشهد الثاني
 * مع إعادة حساب delay؛ الصور/الرسومات تبقى في الأول (خلفية المشهد الأول).
 * يعيد مستنداً جديداً — لا تعديل في المكان.
 */
export function splitSceneAt(doc: AdProjectDoc, sceneIdx: number, globalFrame: number): AdProjectDoc {
  if (sceneIdx < 0 || sceneIdx >= doc.scenes.length) return doc;
  const src = doc.scenes[sceneIdx];
  let offsetFrames = 0;
  for (let i = 0; i < sceneIdx; i++) offsetFrames += Math.max(1, Math.floor(doc.scenes[i].durationInFrames || 90));
  const localFrame = clamp(Math.floor(globalFrame - offsetFrames), 10, Math.max(1, Math.floor(src.durationInFrames || 90)) - 10);
  const dur = Math.max(1, Math.floor(src.durationInFrames || 90));
  const firstDur = clamp(localFrame, 10, dur - 10);
  const secondDur = dur - firstDur;
  if (secondDur < 10) return doc; // التقسيم غير عملي — مشهد أقل من 10 فريمات

  const cloneId = `${src.id}-b-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const movedElements = src.elements
    .filter(el => {
      const tel = asTimelineTextLike(el);
      return tel && Math.floor(tel.delay || 0) >= firstDur;
    })
    .map(el => {
      const t = asTimelineTextLike(el)!;
      return { ...t, delay: Math.max(0, Math.floor(t.delay || 0) - firstDur) };
    });
  const keptElements = src.elements
    .filter(el => {
      const tel = asTimelineTextLike(el);
      return !(tel && Math.floor(tel.delay || 0) >= firstDur);
    })
    .map(el => {
      const tel = asTimelineTextLike(el);
      if (!tel) return el;
      // نص/عنصر بيانات يتقاطع مع نقطة التقسيم — نقص ظهوره عند نهاية المشهد الأول
      if (tel.visibleFrames != null) {
        const absStart = Math.floor(tel.delay || 0);
        const absEnd = absStart + Math.max(1, Math.floor(tel.visibleFrames));
        const clampedEnd = Math.min(absEnd, firstDur);
        if (clampedEnd > absStart) return { ...tel, visibleFrames: clampedEnd - absStart };
      }
      return el;
    });

  const second: AdScene = {
    ...src,
    id: cloneId,
    durationInFrames: secondDur,
    elements: movedElements,
  };
  const first: AdScene = {
    ...src,
    durationInFrames: firstDur,
    elements: keptElements,
  };
  const scenes = [...doc.scenes.slice(0, sceneIdx), first, second, ...doc.scenes.slice(sceneIdx + 1)];
  return { ...doc, scenes };
}

// ── Drag session (Fix React #185 — 2026-12-19) ───────────────────────
/**
 * جلسة سحب/تكبير نقية: تتراكم محلياً أثناء pointermove دون لمس مستند
 * المشروع أو سجل التراجع — ثم تُكمل مرة واحدة عند pointerup.
 * سبب كراش React #185 سابقاً: onElementDrag على كل بكسل → mutate() (5
 * setState + pushHistory + إعادة بناء previewProps) لكل حركة → تجاوز حد
 * عمق التحديثات. الآن: الحركة تُعرض عبر rAF على DOM المعاينة مباشرة،
 * والالتزام يحدث مرة واحدة — خطوة Undo واحدة لكل عملية سحب.
 */
export type DragPatch = { x?: number; y?: number; width?: number; height?: number };

export interface DragSession {
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  elX: number;
  elY: number;
  elW: number;
  elH: number;
  scale: number;
  /** آخر patch محسوب — يُعرض عبر rAF فقط، ولا يُرسل للأب إلا عند الالتزام. */
  last: DragPatch | null;
}

export function beginDragSession(
  mode: 'move' | 'resize',
  el: { x: number; y: number; width?: number; height?: number },
  pointer: { x: number; y: number },
  scale: number,
): DragSession {
  return {
    mode,
    startX: pointer.x, startY: pointer.y,
    elX: el.x, elY: el.y,
    elW: el.width ?? 400, elH: el.height ?? (mode === 'resize' ? 300 : 80),
    scale: scale > 0 ? scale : 1,
    last: null,
  };
}

/** تحديث محلي (بكسلات الشاشة) — رياضيات نقية، بلا أي استدعاء للأب. */
export function trackDragMove(session: DragSession, dxPx: number, dyPx: number): DragPatch {
  const dx = dxPx / session.scale;
  const dy = dyPx / session.scale;
  if (session.mode === 'move') {
    session.last = { x: Math.round(session.elX + dx), y: Math.round(session.elY + dy) };
  } else {
    session.last = {
      width: Math.max(40, Math.round(session.elW + dx)),
      height: Math.max(40, Math.round(session.elH + dy)),
    };
  }
  return session.last;
}

/** هل تغيرت القيمة فعلاً عن الأصل؟ (يمنع خطوات Undo فارغة). */
export function dragSessionChanged(session: DragSession): boolean {
  if (!session.last) return false;
  if (session.mode === 'move') {
    return session.last.x !== session.elX || session.last.y !== session.elY;
  }
  return session.last.width !== session.elW || session.last.height !== session.elH;
}

/**
 * التزام نهائي: يعيد patch النهائي إذا تغير فعلاً — يُستدعى مرة واحدة عند
 * pointerup/pointercancel (وبعده يُسجَّل خطوة Undo واحدة في AdEditor).
 */
export function commitDragSession(session: DragSession): DragPatch | null {
  return dragSessionChanged(session) ? session.last : null;
}

// ── History (Undo/Redo) ──────────────────────────────────────────────
/** مكدس تاريخ بسيط بمستندات مكتملة — حد أقصى لمنع تضخم الذاكرة. */
export interface HistoryStack {
  past: AdProjectDoc[];
  future: AdProjectDoc[];
  limit: number;
}

export const HISTORY_LIMIT = 60;

export function createHistory(initial: AdProjectDoc, limit: number = HISTORY_LIMIT): HistoryStack {
  return { past: [], future: [], limit };
}

/** نسخة عميقة رخيصة وموثوقة لمستند JSON-nested. */
export function cloneDoc(doc: AdProjectDoc): AdProjectDoc {
  return JSON.parse(JSON.stringify(doc)) as AdProjectDoc;
}

/** استدعِ قبل كل تعديل: يدفع الحالة الحالية إلى past ويمسح redo. */
export function pushHistory(stack: HistoryStack, doc: AdProjectDoc): HistoryStack {
  const past = [...stack.past, cloneDoc(doc)];
  if (past.length > stack.limit) past.splice(0, past.length - stack.limit);
  return { ...stack, past, future: [] };
}

export function canUndo(stack: HistoryStack): boolean { return stack.past.length > 0; }
export function canRedo(stack: HistoryStack): boolean { return stack.future.length > 0; }

export function undo(stack: HistoryStack, current: AdProjectDoc): { stack: HistoryStack; doc: AdProjectDoc } | null {
  if (!stack.past.length) return null;
  const past = [...stack.past];
  const doc = past.pop()!;
  return { stack: { ...stack, past, future: [cloneDoc(current), ...stack.future].slice(0, stack.limit) }, doc };
}

export function redo(stack: HistoryStack, current: AdProjectDoc): { stack: HistoryStack; doc: AdProjectDoc } | null {
  if (!stack.future.length) return null;
  const future = [...stack.future];
  const doc = future.shift()!;
  return { stack: { ...stack, past: [...stack.past, cloneDoc(current)].slice(-stack.limit), future }, doc };
}

/** فك مستند قادم من التخزين عبر التطبيع الموحد (مصدر الحقيقة: ad-project.ts). */
export function safeDocFromUnknown(raw: unknown): AdProjectDoc {
  return normalizeAdProjectDoc(raw);
}
