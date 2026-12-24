/**
 * /api/admin/remotion-studio/projects — مشاريع الإعلانات الحُرة (Phase 1).
 * =====================================================================
 * GET  : قائمة المشاريع (ملخص لقائمة الاختيار).
 * POST : إنشاء مشروع جديد (data=AdProjectDoc) — يحفظ نسخة أولى.
 *
 * التخزين ملفي محلي (data/ad-projects/*.json) عبر ad-project-store —
 * بلا لمس أي schema قاعدة بيانات إنتاج. Admin-gated + laptop-only.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import { normalizeAdProjectDoc, validateAdProject } from '@/lib/ad-project';
import { listAdProjects, newProjectId, writeAdProject } from '@/lib/ad-project-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  try {
    const projects = listAdProjects().map(r => {
      let scenes = 0, elements = 0, frames = 0;
      try {
        const doc = r.data;
        scenes = Array.isArray(doc?.scenes) ? doc.scenes.length : 0;
        elements = (doc?.scenes || []).reduce((s: number, sc: any) => s + (sc?.elements?.length || 0), 0);
        frames = (doc?.scenes || []).reduce((s: number, sc: any) => s + (sc?.durationInFrames || 90), 0);
      } catch { /* بيانات تالفة — تعرض كصفر وتصلح عند الفتح */ }
      return {
        id: r.id, name: r.name, scenes, elements,
        durationSec: Math.round((frames / 30) * 10) / 10,
        createdAt: r.createdAt, updatedAt: r.updatedAt,
      };
    });
    return NextResponse.json({ ok: true, projects });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل قراءة المشاريع: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  try {
    const body = await req.json();
    const doc = normalizeAdProjectDoc(body?.data);
    if (!doc.scenes.length) {
      return NextResponse.json({ ok: false, error: 'لا يمكن حفظ مشروع بلا مشاهد' }, { status: 400 });
    }
    const issues = validateAdProject(doc);
    if (issues.some(i => i.sceneIndex === -1 && i.message.includes('طويلة جداً'))) {
      return NextResponse.json({ ok: false, error: issues[0].message }, { status: 400 });
    }
    const name = doc.name || 'إعلان جديد';
    const rec = writeAdProject(newProjectId(), name, doc);
    return NextResponse.json({ ok: true, project: { id: rec.id, name: rec.name, updatedAt: rec.updatedAt } });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل إنشاء المشروع: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}
