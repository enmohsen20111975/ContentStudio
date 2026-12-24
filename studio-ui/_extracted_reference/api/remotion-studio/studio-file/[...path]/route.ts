/**
 * /api/admin/remotion-studio/studio-file/[...path] — يخدم أصول الاستوديو للمعاينة الحية.
 * =======================================================================
 * يُخدم عبر rewrite: /studio-assets/:path* → هذا المسار (next.config.mjs).
 * بنية الـ Route (إصلاح مراجعة Phase 1): مجلد catch-all [...path] إلزامي —
 * الـ rewrite يُلحق اسم الملف بعد المسار الأساسي، و route.ts داخل مجلد
 * ثابت لا يستقبل ذلك فكان الطلب يفشل 404.
 * الهدف: محرر الإعلان الحر يعرض أصول remotion-studio/public (لقطات الرادار،
 * الشعار، الصور المرفوعة بعد الرندر) في <img> داخل الواجهة دون نسخ يدوي.
 *
 * الحماية: Admin-gated + laptop-only (ENABLE_LOCAL_VIDEO_STUDIO=true).
 * أسماء ملفات آمنة فقط (حروف/أرقام/._-) بامتداد صور مسموح — لا traversal.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STUDIO_PUBLIC_DIR = path.join(process.cwd(), 'remotion-studio', 'public');
const SAFE_NAME = /^[a-zA-Z0-9._-]+$/;
const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { path: segments } = await ctx.params;
  // مقطع واحد فقط (اسم ملف في public/) — لا مجلدات فرعية في هذه المرحلة.
  if (!segments?.length || segments.length !== 1) {
    return NextResponse.json({ ok: false, error: 'مسار غير مدعوم' }, { status: 400 });
  }
  const name = segments[0];
  if (!SAFE_NAME.test(name) || name.includes('..')) {
    return NextResponse.json({ ok: false, error: 'اسم ملف غير صالح' }, { status: 400 });
  }
  const ext = path.extname(name).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) {
    return NextResponse.json({ ok: false, error: 'نوع ملف غير مدعوم (صور فقط)' }, { status: 400 });
  }
  const resolved = path.resolve(path.join(STUDIO_PUBLIC_DIR, name));
  if (!resolved.startsWith(path.resolve(STUDIO_PUBLIC_DIR) + path.sep)) {
    return NextResponse.json({ ok: false, error: 'path_traversal_blocked' }, { status: 400 });
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return NextResponse.json({ ok: false, error: 'الملف غير موجود' }, { status: 404 });
  }
  const buf = fs.readFileSync(resolved);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buf.length),
      'Cache-Control': 'private, max-age=60',
    },
  });
}
