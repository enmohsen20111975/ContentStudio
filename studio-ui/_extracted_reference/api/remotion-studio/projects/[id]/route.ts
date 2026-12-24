/**
 * /api/admin/remotion-studio/projects/[id] — مشروع إعلان واحد.
 * ==========================================================
 * GET    : فتح المشروع (المستند الكامل).
 * PUT    : حفظ التعديلات (نسخة فوق نفس المشروع — الحفظ التراكمي عبر "حفظ كنسخة" في المحرر يستخدم POST).
 * DELETE : حذف المشروع.
 *
 * التخزين ملفي محلي (data/ad-projects/<id>.json) — Admin-gated + laptop-only.
 * كل بيانات الدخول تُطبّع عبر normalizeAdProjectDoc.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import { normalizeAdProjectDoc, validateAdProject } from '@/lib/ad-project';
import { deleteAdProject, readAdProject, writeAdProject } from '@/lib/ad-project-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function studioDisabled() {
  return process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true';
}

/** Production Media Guard (مرحلة الإنقاذ 1) — يُفحص بعد الأدمن وقبل أي لمس ملفات. */
function mediaGuard(): NextResponse | null {
  return guardHeavyMedia();
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = mediaGuard(); if (mb) return mb;
  if (studioDisabled()) {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { id } = await ctx.params;
  try {
    const rec = readAdProject(id);
    if (!rec) return NextResponse.json({ ok: false, error: 'المشروع غير موجود' }, { status: 404 });
    // نطبّع المستند عند الفتح — الملفات القديمة/الناقصة تُصلح تلقائياً
    const data = normalizeAdProjectDoc(rec.data);
    return NextResponse.json({ ok: true, project: { id: rec.id, name: rec.name, data, createdAt: rec.createdAt, updatedAt: rec.updatedAt } });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل قراءة المشروع: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = mediaGuard(); if (mb) return mb;
  if (studioDisabled()) {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { id } = await ctx.params;
  try {
    const existing = readAdProject(id);
    if (!existing) return NextResponse.json({ ok: false, error: 'المشروع غير موجود' }, { status: 404 });
    const body = await req.json();
    const doc = normalizeAdProjectDoc(body?.data);
    if (!doc.scenes.length) {
      return NextResponse.json({ ok: false, error: 'لا يمكن حفظ مشروع بلا مشاهد' }, { status: 400 });
    }
    const issues = validateAdProject(doc);
    if (issues.some(i => i.sceneIndex === -1 && i.message.includes('طويلة جداً'))) {
      return NextResponse.json({ ok: false, error: issues[0].message }, { status: 400 });
    }
    const rec = writeAdProject(id, doc.name || 'إعلان جديد', doc);
    return NextResponse.json({ ok: true, project: { id: rec.id, name: rec.name, updatedAt: rec.updatedAt } });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل حفظ المشروع: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = mediaGuard(); if (mb) return mb;
  if (studioDisabled()) {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { id } = await ctx.params;
  try {
    const removed = deleteAdProject(id);
    if (!removed) return NextResponse.json({ ok: false, error: 'المشروع غير موجود' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل حذف المشروع: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}
