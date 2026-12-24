/**
 * POST/GET /api/admin/content-factory — بروكسي الأدمن لمصنع المحتوى (Wave 4).
 * ========================================================================
 * شاشة «مصنع اليوم (10 دقائق)» في الأدمن تتواصل عبر هذا البروكسي مع عقل
 * Python (FastAPI :8010 → /api/content-factory/*) — Rule 20: العقل بايثون
 * والعرض هنا فقط.
 *
 * الحماية (Fail-Closed):
 *  - requireAdminAsync أولاً (جلسة أدمن أو X-Admin-Token) — غير ذلك 403.
 *  - التفويض الداخلي إلى Python عبر X-Internal-Service-Key
 *    (PORTFOLIO_INTERNAL_SERVICE_KEY) — المفتاح غير مضبوط ← 503 صريح.
 *
 * المسارات المدعومة (عقد content_factory_routes.py — قراءة فقط):
 *  GET  → /health           (DAL + تدفقات + LMStudio + formats)
 *  POST { action: 'generate'   , format, market, voice_mode, use_llm, lesson_slug?, limit? }
 *  POST { action: 'daily-pack' , market, voice_mode, use_llm, limit? }
 *  POST { action: 'fact-pack'  , format, market, limit?, lesson_slug? }
 * Rule 27: باقة غير متاحة ← 422 من Python مع available=false وسبب صريح —
 * يُمرر كما هو بلا تمويه أو إخفاء.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PYTHON_URL = process.env.PYTHON_BACKEND_URL || 'http://127.0.0.1:8010';
const BASE = `${PYTHON_URL}/api/content-factory`;

/** مفتاح الخدمة الداخلية — مطلوب لعقل Python؛ غيابه فشل صريح (لا تجربة عمياء). */
function internalKey(): string | null {
  const key = process.env.PORTFOLIO_INTERNAL_SERVICE_KEY?.trim() || '';
  return key ? key : null;
}

/** استدعاء موحّد لعقل Python: يمرر المفتاح الداخلي ويعيد JSON الحقيقي كما هو. */
async function proxy(
  path: string,
  init?: { method?: string; body?: unknown; timeoutMs?: number },
): Promise<NextResponse> {
  const key = internalKey();
  if (!key) {
    return NextResponse.json({
      ok: false, error: 'PORTFOLIO_INTERNAL_SERVICE_KEY غير مضبوط — لا يمكن التفويض إلى عقل Python (Fail-Closed)',
    }, { status: 503 });
  }
  const method = init?.method || 'GET';
  try {
    const resp = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        'X-Internal-Service-Key': key,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(init?.timeoutMs ?? 15_000),
      cache: 'no-store',
    });
    const text = await resp.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { data = { ok: false, error: text.slice(0, 300) }; }
    // تمرير الحالة الحقيقية (200/400/422/503...) — لا إخفاء لأي فشل (Rule 27)
    return NextResponse.json(data, { status: resp.status });
  } catch (err: any) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return NextResponse.json({
      ok: false,
      error: timedOut
        ? `عقل Python (${PYTHON_URL}) لم يستجب خلال المهلة المحددة — تأكد من تشغيل خدمة FastAPI`
        : `عقل Python (${PYTHON_URL}) غير متاح: ${String(err?.message || err).slice(0, 200)}`,
    }, { status: 502 });
  }
}

const strOr = (v: unknown, fallback: string, max = 60): string =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;

const intOr = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

/** POST — generate | daily-pack | fact-pack (الأنشطة الثلاثة لمصنع اليوم). */
export async function POST(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'JSON غير صالح' }, { status: 400 }); }
  const action = strOr(body.action, '', 20);
  const market = strOr(body.market, 'EGX', 20).toUpperCase();
  const voiceMode = strOr(body.voice_mode, 'solo_male', 20);
  const useLlm = body.use_llm !== false;
  const limit = intOr(body.limit, 3, 1, 10);
  const lessonSlug = typeof body.lesson_slug === 'string' && body.lesson_slug.trim() ? body.lesson_slug.trim().slice(0, 120) : null;

  if (action === 'generate') {
    const format = strOr(body.format, '', 40);
    if (!format) return NextResponse.json({ ok: false, error: 'format مطلوب (daily_recap | radar_charts | winning_proof | academy_capsule)' }, { status: 400 });
    return proxy('/generate', {
      method: 'POST', timeoutMs: 180_000, // LLM محلي — قد يستغرق وقتاً
      body: { format, market, voice_mode: voiceMode, use_llm: useLlm, limit, ...(lessonSlug ? { lesson_slug: lessonSlug } : {}) },
    });
  }
  if (action === 'daily-pack') {
    return proxy('/daily-pack', {
      method: 'POST', timeoutMs: 300_000, // 4 برامج متتالية — أطول مهلة مقبولة
      body: { market, voice_mode: voiceMode, use_llm: useLlm, limit },
    });
  }
  if (action === 'fact-pack') {
    const format = strOr(body.format, '', 40);
    if (!format) return NextResponse.json({ ok: false, error: 'format مطلوب' }, { status: 400 });
    return proxy('/fact-pack', {
      method: 'POST', timeoutMs: 60_000,
      body: { format, market, limit, ...(lessonSlug ? { lesson_slug: lessonSlug } : {}) },
    });
  }
  return NextResponse.json({
    ok: false,
    error: "action مطلوب: 'generate' | 'daily-pack' | 'fact-pack'",
  }, { status: 400 });
}

/** GET — جاهزية المصنع الصادقة: DAL + تدفقات المستثمرين + LMStudio + formats. */
export async function GET(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  return proxy('/health', { method: 'GET', timeoutMs: 20_000 });
}
