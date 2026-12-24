/**
 * /api/admin/remotion-studio/asset-file/[...path] — يخدم صور المحرر الخاصة (المرفوعة).
 * =====================================================================
 * يُخدم عبر rewrite: /uploads-editor/:path* → هذا المسار (next.config.mjs,
 * beforeFiles — يسمن حتى لو بقيت بقايا ملفات في public/uploads-editor).
 *
 * بنية الـ Route (إصلاح مراجعة Phase 1): مجلد catch-all [...path] إلزامي —
 * الـ rewrite يُلحق اسم الملف بعد المسار الأساسي، و route.ts داخل مجلد
 * ثابت لا يستقبل ذلك فكان الطلب يفشل 404. params.path يصل هنا كمصفوفة
 * مقاطع الاسم بعد المسار الأساسي (مقطع واحد متوقع).
 *
 * سبب الوجود (Phase 1 fix): الصور المرفوعة كانت في public/ فتُخدم كرابط
 * عام بلا تسجيل دخول. الآن في data/ad-assets/ خارج public ولا تُخدم إلا
 * لمسؤول مسجّل — كوكي الجلسة يُرسل تلقائياً مع <img> بنفس الأصل.
 *
 * الحماية: Admin-gated + laptop-only + مقطع واحد فقط + أسماء موحّدة
 * (حروف/أرقام/._- بلا ..) بامتداد صور مسموح + resolve prefix — لا traversal.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import { AD_ASSETS_DIR, ensureAdAssetsStore, isAllowedAssetName } from '@/lib/ad-assets';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  // موسيقى خلفية/SFX — تُخدم من نفس المخزن المحمي (نفس قواعد الصور)
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { path: segments } = await ctx.params;
  // مقطع واحد فقط (اسم ملف في المخزن الخاص) — لا مجلدات فرعية في هذه المرحلة.
  if (!segments?.length || segments.length !== 1) {
    return NextResponse.json({ ok: false, error: 'مسار غير مدعوم' }, { status: 400 });
  }
  const name = segments[0];
  if (!isAllowedAssetName(name)) { // صورة أو صوت — نفس قائمة الرفع بالضبط
    return NextResponse.json({ ok: false, error: 'اسم ملف غير صالح' }, { status: 400 });
  }
  ensureAdAssetsStore();
  const resolved = path.resolve(path.join(AD_ASSETS_DIR, name));
  if (!resolved.startsWith(path.resolve(AD_ASSETS_DIR) + path.sep)) {
    return NextResponse.json({ ok: false, error: 'path_traversal_blocked' }, { status: 400 });
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return NextResponse.json({ ok: false, error: 'الملف غير موجود' }, { status: 404 });
  }
  const buf = fs.readFileSync(resolved);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': CONTENT_TYPES[path.extname(name).toLowerCase()],
      'Content-Length': String(buf.length),
      'Cache-Control': 'private, max-age=60',
    },
  });
}
