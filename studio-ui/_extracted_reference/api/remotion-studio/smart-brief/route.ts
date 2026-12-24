/**
 * GET /api/admin/remotion-studio/smart-brief?market=EGX
 * ====================================================
 * التقارير الذكية → محتوى (Phase 3 — 2026-12-18).
 * يجمع نتائج المنصة الحقيقية (رادار السيولة + صفقات موثقة) ويبني منها
 * سكربتات تعليق صوتي + كابشنات جاهزة للنسخ إلى محرر الإعلان (الخطوة 1).
 * Admin-gated. القاعدة 27: بلا بيانات → سبب مفقود صريح، لا اختراع أرقام.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { buildSmartReportBrief } from '@/lib/remotion-reel-props';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_MARKETS = ['EGX', 'TADAWUL', 'KSE', 'QSE', 'US', 'CRYPTO'];

export async function GET(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const { searchParams } = new URL(req.url);
  const market = String(searchParams.get('market') || 'EGX').toUpperCase();
  if (!VALID_MARKETS.includes(market)) {
    return NextResponse.json({ ok: false, error: `market must be one of: ${VALID_MARKETS.join(', ')}` }, { status: 400 });
  }
  try {
    const brief = buildSmartReportBrief(market);
    return NextResponse.json({ ok: true, brief });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `internal_error: ${err?.message?.slice(0, 160) || 'unknown'}` }, { status: 500 });
  }
}
