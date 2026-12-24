/**
 * sketchShapes.ts — Whiteboard hand-drawn SVG path generator.
 * ===========================================================
 * الفكرة مستعارة من rough.js (MIT, https://github.com/rough-stuff/rough):
 * أشكال "مرسومة باليد" من مسارات SVG متعددة الخطوط باهتزاز عشوائي ثابت (seeded)
 * حتى يكون الرندر حتمياً (نفس المفتاح → نفس الشكل في كل فريم).
 *
 * كل شكل يعيد قائمة مسارات (path strings) — تُرسم تتابعياً بتأثير
 * stroke-dashoffset (draw-on) داخل GenericAdReel.
 *
 * الوحدة نقاط على كانفس 1080×1920. w/h مقياس الشكل المطلوب.
 */

export type SketchShape =
  | 'arrow'
  | 'circle'
  | 'underline'
  | 'check'
  | 'star'
  | 'box'
  | 'chart-up'
  | 'chart-down'
  | 'x-mark'
  | 'spark'
  | 'bracket';

export const SKETCH_SHAPES: { value: SketchShape; label: string }[] = [
  { value: 'arrow', label: 'سهم' },
  { value: 'circle', label: 'دائرة (تحديد)' },
  { value: 'underline', label: 'خط تحت النص' },
  { value: 'check', label: 'صح' },
  { value: 'star', label: 'نجمة' },
  { value: 'box', label: 'صندوق' },
  { value: 'chart-up', label: 'رسم صاعد' },
  { value: 'chart-down', label: 'رسم هابط' },
  { value: 'x-mark', label: 'علامة X' },
  { value: 'spark', label: 'بريق' },
  { value: 'bracket', label: 'قوس' },
];

// ── Seeded jitter (لا Math.random — الرندر يجب أن يكون حتمياً) ─────────
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** اهتزاز يدوي بسيط حول نقطة. */
function jitter(rnd: () => number, x: number, y: number, amp: number): [number, number] {
  return [
    x + (rnd() - 0.5) * 2 * amp,
    y + (rnd() - 0.5) * 2 * amp,
  ];
}

/** يبني مساراً ناعماً عبر نقاط (Catmull-Rom مبسط كـ cubic Bezier). */
function smoothPath(points: [number, number][], closed = false): string {
  if (points.length < 2) return '';
  const p = closed ? [...points, points[0]] : points;
  let d = `M ${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[Math.min(p.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  if (closed) d += ' Z';
  return d;
}

/** خط "رسمة" من نقطة إلى أخرى بتمريرتين (كما ترسم اليد). */
function sketchLine(
  rnd: () => number, x1: number, y1: number, x2: number, y2: number, amp: number,
): string[] {
  const paths: string[] = [];
  const n = Math.max(3, Math.round(Math.hypot(x2 - x1, y2 - y1) / 90));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(jitter(rnd, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, amp));
  }
  paths.push(smoothPath(pts));
  // تمريرة ثانية أقصر بجهد خفيف (طابع يدوي)
  const pts2: [number, number][] = [];
  for (let i = 0; i <= Math.max(2, Math.floor(n * 0.7)); i++) {
    const t = i / Math.max(2, Math.floor(n * 0.7));
    pts2.push(jitter(rnd, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, amp * 1.4));
  }
  paths.push(smoothPath(pts2));
  return paths;
}

/**
 * يبني مسارات شكل يدوي داخل مستطيل (x, y, w, h).
 * كل مسار يُرسم كوحدة واحدة — التتابع في الرسم يتحكم به Remotion عبر drawDelay.
 */
export function buildSketchPaths(
  shape: SketchShape, x: number, y: number, w: number, h: number, seed = 7,
): string[] {
  const rnd = mulberry32(seed * 977 + shape.length * 131);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const amp = Math.max(1.2, Math.min(w, h) * 0.012);
  const paths: string[] = [];

  switch (shape) {
    case 'arrow': {
      // جسم السهم
      paths.push(...sketchLine(rnd, x, y + h * 0.75, x + w * 0.82, y + h * 0.25, amp));
      // رأسا السهم
      paths.push(...sketchLine(rnd, x + w * 0.82, y + h * 0.25, x + w * 0.55, y + h * 0.22, amp));
      paths.push(...sketchLine(rnd, x + w * 0.82, y + h * 0.25, x + w * 0.7, y + h * 0.52, amp));
      break;
    }
    case 'circle': {
      const pts: [number, number][] = [];
      const rx = w / 2, ry = h / 2;
      const start = rnd() * Math.PI * 2;
      const steps = 22;
      for (let i = 0; i <= steps; i++) {
        const t = start + (i / steps) * Math.PI * 2 * 1.06; // إغلاق زائد بسيط كاليد
        pts.push(jitter(rnd, cx + rx * Math.cos(t), cy + ry * Math.sin(t), amp * 1.6));
      }
      paths.push(smoothPath(pts));
      break;
    }
    case 'underline': {
      paths.push(...sketchLine(rnd, x, y + h * 0.5, x + w, y + h * 0.42, amp));
      paths.push(...sketchLine(rnd, x + w * 0.06, y + h * 0.72, x + w * 0.94, y + h * 0.66, amp * 0.8));
      break;
    }
    case 'check': {
      paths.push(...sketchLine(rnd, x + w * 0.08, y + h * 0.55, x + w * 0.38, y + h * 0.85, amp));
      paths.push(...sketchLine(rnd, x + w * 0.38, y + h * 0.85, x + w * 0.92, y + h * 0.1, amp));
      break;
    }
    case 'star': {
      const outer = Math.min(w, h) / 2;
      const inner = outer * 0.42;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outer : inner;
        pts.push(jitter(rnd, cx + r * Math.cos(ang), cy + r * Math.sin(ang), amp * 1.2));
      }
      paths.push(smoothPath(pts, true));
      break;
    }
    case 'box': {
      // 4 أضلاع مع تجاوز بسيط في الزوايا (طابع يدوي)
      paths.push(...sketchLine(rnd, x, y, x + w, y, amp));
      paths.push(...sketchLine(rnd, x + w, y, x + w, y + h, amp));
      paths.push(...sketchLine(rnd, x + w, y + h, x, y + h, amp));
      paths.push(...sketchLine(rnd, x, y + h, x, y, amp));
      break;
    }
    case 'chart-up': {
      // إطار صغير + خط صاعد + سهم
      paths.push(...sketchLine(rnd, x, y, x, y + h, amp * 0.8));
      paths.push(...sketchLine(rnd, x, y + h, x + w, y + h, amp * 0.8));
      paths.push(...sketchLine(rnd, x + w * 0.06, y + h * 0.82, x + w * 0.4, y + h * 0.6, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.4, y + h * 0.6, x + w * 0.62, y + h * 0.72, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.62, y + h * 0.72, x + w * 0.94, y + h * 0.12, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.94, y + h * 0.12, x + w * 0.78, y + h * 0.16, amp * 0.5));
      paths.push(...sketchLine(rnd, x + w * 0.94, y + h * 0.12, x + w * 0.9, y + h * 0.3, amp * 0.5));
      break;
    }
    case 'chart-down': {
      paths.push(...sketchLine(rnd, x, y, x, y + h, amp * 0.8));
      paths.push(...sketchLine(rnd, x, y, x + w, y, amp * 0.8));
      paths.push(...sketchLine(rnd, x + w * 0.06, y + h * 0.14, x + w * 0.38, y + h * 0.4, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.38, y + h * 0.4, x + w * 0.62, y + h * 0.26, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.62, y + h * 0.26, x + w * 0.94, y + h * 0.88, amp * 0.7));
      paths.push(...sketchLine(rnd, x + w * 0.94, y + h * 0.88, x + w * 0.76, y + h * 0.84, amp * 0.5));
      paths.push(...sketchLine(rnd, x + w * 0.94, y + h * 0.88, x + w * 0.9, y + h * 0.68, amp * 0.5));
      break;
    }
    case 'x-mark': {
      paths.push(...sketchLine(rnd, x, y, x + w, y + h, amp));
      paths.push(...sketchLine(rnd, x + w, y, x, y + h, amp));
      break;
    }
    case 'spark': {
      // شرارات صغيرة متفرقة حول المركز
      paths.push(...sketchLine(rnd, cx - w * 0.5, cy, cx - w * 0.18, cy, amp * 0.5));
      paths.push(...sketchLine(rnd, cx + w * 0.18, cy, cx + w * 0.5, cy, amp * 0.5));
      paths.push(...sketchLine(rnd, cx, cy - h * 0.5, cx, cy - h * 0.16, amp * 0.5));
      paths.push(...sketchLine(rnd, cx, cy + h * 0.16, cx, cy + h * 0.5, amp * 0.5));
      break;
    }
    case 'bracket': {
      // قوس لتجميع عنصرين
      paths.push(...sketchLine(rnd, x, y, x + w * 0.12, y, amp * 0.6));
      paths.push(...sketchLine(rnd, x + w * 0.12, y, x + w * 0.12, y + h, amp * 0.6));
      paths.push(...sketchLine(rnd, x + w * 0.12, y + h, x, y + h, amp * 0.6));
      break;
    }
    default:
      paths.push(...sketchLine(rnd, x, y, x + w, y + h, amp));
  }

  return paths.filter(p => p.length > 0);
}
