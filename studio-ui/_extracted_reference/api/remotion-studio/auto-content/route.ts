/**
 * POST /api/admin/remotion-studio/auto-content
 * =============================================================================
 * Auto-Content Pipeline — بناء مشروع إعلان جاهز بنقرة واحدة من محتوى المنصة
 * الحقيقي (لا بيانات وهمية — Rule 27):
 *   - 'radar' → أبرز فرص رادار السيولة من /api/maker-radar (canon Python)
 *   - 'pick'  → التوصيات اليومية الفعالة من /api/predictions/daily-picks
 *   - 'news'  → أهم الأخبار المحللة من /api/public/market-news (news.db)
 *   - 'edu'   → محتوى تعليمي مؤلف ثابت (ليس بيانات سوق)
 *
 * المصادر تُجلب عبر نفس نقاط النهاية الرسمية للمنصة (SSOT — Rule 73: مصدر
 * عرض واحد لكل نوع بيانات) مع تمرير كوكيز الجلسة (نقاط النهاية محمية).
 * فشل المصدر أو فراغه → خطأ صريح 503 — لا يُبنى فيديو من لا شيء.
 *
 * الحماية: requireAdminAsync (نفس حارس باقي مسارات الاستوديو) + guardHeavyMedia
 * غير مطلوب هنا (لا رندر — بناء مستند فقط).
 * =============================================================================
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import {
  buildAutoStoryboard, AutoContentError,
  AUTO_MARKET_NAMES,
  type AutoTemplateId,
} from '@/lib/ad-autostoryboard';
import type { AutoRadarRow, AutoPickRow, AutoNewsRow, AutoAspect } from '@/lib/ad-autostoryboard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_TEMPLATES: AutoTemplateId[] = ['radar', 'news', 'pick', 'edu'];
const VALID_MARKETS = Object.keys(AUTO_MARKET_NAMES);
const VALID_ASPECTS: AutoAspect[] = ['9:16', '1:1', '16:9'];

/** جلب داخلي لنقطة نهاية رسمية للمنصة مع تمرير كوكيز الجلسة ومهلة صارمة. */
async function fetchPlatformSource<T = unknown>(
  req: NextRequest,
  pathWithQuery: string,
): Promise<T | null> {
  try {
    // P1 FIX (2026-12-20): base the internal URL on INTERNAL_NEXT_API_URL (or
    // loopback) instead of req.url — on the VPS, req.url carries the public
    // origin behind the reverse proxy, and fetching it from inside Node can
    // route back through Caddy/nginx instead of hitting this process directly.
    const internalBase = process.env.INTERNAL_NEXT_API_URL || 'http://127.0.0.1:3000';
    const url = new URL(pathWithQuery, internalBase); // مسار نسبي فقط ضد الأصل الداخلي
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        cookie: req.headers.get('cookie') || '', // جلسة الأدمن تتقدم مع الطلب
      },
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null; // المصدر غير متاح — قرار لاحق (فراغ ≠ اختلاق)
  }
}

function pickRadarRows(data: unknown): AutoRadarRow[] {
  const d = data as { stocks?: unknown[]; results?: unknown[] } | null;
  const raw = d?.stocks || d?.results || [];
  return (Array.isArray(raw) ? raw : []).map((r): AutoRadarRow => {
    const row = r as Record<string, unknown>;
    return {
      ticker: String(row.ticker || '').toUpperCase(),
      name_ar: typeof row.name_ar === 'string' ? row.name_ar : null,
      tag_ar: typeof row.tag_ar === 'string' ? row.tag_ar : null,
      score: Number.isFinite(Number(row.score)) ? Number(row.score) : null,
      current_price: Number.isFinite(Number(row.current_price)) ? Number(row.current_price) : null,
      change_percent: Number.isFinite(Number(row.change_percent)) ? Number(row.change_percent) : null,
    };
  }).filter(r => r.ticker);
}

function pickPickRows(data: unknown): AutoPickRow[] {
  const d = data as { picks?: unknown[] } | null;
  const raw = d?.picks || [];
  return (Array.isArray(raw) ? raw : []).map((r): AutoPickRow => {
    const row = r as Record<string, unknown>;
    return {
      ticker: String(row.ticker || '').toUpperCase(),
      name_ar: typeof row.name_ar === 'string' ? row.name_ar : null,
      entry_price: Number.isFinite(Number(row.entry_price)) ? Number(row.entry_price) : null,
      target_price: Number.isFinite(Number(row.target_price)) ? Number(row.target_price) : null,
      stop_loss: Number.isFinite(Number(row.stop_loss)) ? Number(row.stop_loss) : null,
      risk_reward: Number.isFinite(Number(row.risk_reward)) ? Number(row.risk_reward) : null,
      master_score: Number.isFinite(Number(row.master_score)) ? Number(row.master_score) : null,
    };
  }).filter(r => r.ticker);
}

function pickNewsRows(data: unknown): AutoNewsRow[] {
  const d = data as { news?: unknown[] } | null;
  const raw = d?.news || [];
  return (Array.isArray(raw) ? raw : []).map((r): AutoNewsRow => {
    const row = r as Record<string, unknown>;
    return {
      title: typeof row.title === 'string' ? row.title : null,
      title_ar: typeof row.title_ar === 'string' ? row.title_ar : null,
      ticker: typeof row.ticker === 'string' && row.ticker ? String(row.ticker).toUpperCase() : null,
      source_name: typeof row.source_name === 'string' ? row.source_name : null,
    };
  });
}

/** تاريخ البيانات كما ورد من المصدر (عرض فقط — لا توليد تواريخ). */
function sourceAsOf(sources: unknown[]): string | null {
  for (const s of sources) {
    const d = s as { date?: unknown; decision_date?: unknown; news?: Array<{ data_as_of?: unknown }> } | null;
    if (typeof d?.date === 'string' && d.date) return d.date.slice(0, 10);
    if (typeof d?.decision_date === 'string' && d.decision_date) return d.decision_date.slice(0, 10);
    const first = Array.isArray(d?.news) ? d.news[0] : undefined;
    const asOf = (first as { data_as_of?: unknown } | undefined)?.data_as_of;
    if (typeof asOf === 'string' && asOf) return asOf.slice(0, 10);
  }
  return null;
}

export async function POST(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => null);
    const template = String(body?.template || '') as AutoTemplateId;
    const market = String(body?.market || 'EGX').toUpperCase();
    const aspect = String(body?.aspect || '9:16') as AutoAspect;

    if (!VALID_TEMPLATES.includes(template)) {
      return NextResponse.json(
        { ok: false, error: `قالب غير مدعوم (${template}) — المتاح: ${VALID_TEMPLATES.join(', ')}` },
        { status: 400 },
      );
    }
    if (!VALID_MARKETS.includes(market)) {
      return NextResponse.json(
        { ok: false, error: `سوق غير مدعوم (${market}) — المتاح: ${VALID_MARKETS.join(', ')}` },
        { status: 400 },
      );
    }
    if (!VALID_ASPECTS.includes(aspect)) {
      return NextResponse.json(
        { ok: false, error: `إطار غير مدعوم (${aspect}) — المتاح: ${VALID_ASPECTS.join(', ')}` },
        { status: 400 },
      );
    }

    const warnings: string[] = [];
    let radar: AutoRadarRow[] | null = null;
    let picks: AutoPickRow[] | null = null;
    let news: AutoNewsRow[] | null = null;
    const asOfSources: unknown[] = [];

    // جلب المصادر المطلوبة فقط للقالب (edu بلا مصادر — محتوى مؤلف ثابت)
    if (template === 'radar') {
      const data = await fetchPlatformSource(req, `/api/maker-radar?market=${market}&limit=12`);
      if (data) {
        asOfSources.push(data);
        radar = pickRadarRows(data);
        if (!radar.length) warnings.push('رادار السيولة لم يعد فرصاً حية الآن');
      } else {
        warnings.push('خدمة رادار السيولة غير متاحة');
      }
    }
    if (template === 'pick') {
      const data = await fetchPlatformSource(req, `/api/predictions/daily-picks?market=${market}`);
      if (data) {
        asOfSources.push(data);
        picks = pickPickRows(data);
        if (!picks.length) warnings.push('لا توجد توصيات يومية فعالة الآن');
      } else {
        warnings.push('خدمة التوصيات اليومية غير متاحة');
      }
    }
    if (template === 'news') {
      const data = await fetchPlatformSource(req, `/api/public/market-news?market=${market}&limit=8`);
      if (data) {
        asOfSources.push(data);
        news = pickNewsRows(data);
        if (!news.length) warnings.push('لا توجد أخبار محللة حية الآن');
      } else {
        warnings.push('خدمة الأخبار غير متاحة');
      }
    }

    const doc = buildAutoStoryboard({
      template, market, aspect, asOf: sourceAsOf(asOfSources),
      radar, picks, news,
    });

    return NextResponse.json({ ok: true, doc, warnings });
  } catch (e: unknown) {
    if (e instanceof AutoContentError) {
      // بيانات المصدر فارغة/مفقودة — رسالة صريحة، لا محتوى مختلق (Rule 27)
      return NextResponse.json({ ok: false, error: e.message, rule: 'zero_fake_data' }, { status: 503 });
    }
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'خطأ غير متوقع في بناء المشروع' },
      { status: 500 },
    );
  }
}
