/**
 * /api/admin/remotion-studio/assets — مكتبة صور المحرر (Phase 1 fix).
 * ==============================================================
 * GET    : قائمة الصور المرفوعة (المخزن الخاص data/ad-assets) + أصول الاستوديو الجاهزة.
 * POST   : رفع صورة (multipart/form-data, field "file") — png/jpeg/webp فقط، ≤ 8MB.
 * DELETE : حذف صورة بالاسم (?name=...).
 *
 * أمني (Phase 1 fix): الصور لم تعد تُحفظ في public/ — تُحفظ في
 * data/ad-assets (خارج public) وتُخدم للمعاينة الحية عبر المسار الظاهري
 * نفسه /uploads-editor/:path* الذي يُحوَّل إلى API محمي بالتسجيل
 * (asset-file). عند الرندر ينسخها مسار الرندر إلى studio public مؤقتاً
 * ثم ينظّفها بعد اكتمال الرندر.
 * Admin-gated + laptop-only.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import {
  AD_ASSETS_DIR, ensureAdAssetsStore, isAllowedImageName, isAllowedAudioName,
  isAllowedAssetName, isAudioBuffer, MAX_AUDIO_BYTES,
} from '@/lib/ad-assets';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STUDIO_PUBLIC_DIR = path.join(process.cwd(), 'remotion-studio', 'public');
const MAX_BYTES = 8 * 1024 * 1024;

function ensureDir() {
  ensureAdAssetsStore();
}

function listAssets(): { name: string; src: string; size: number; mtime: string; media: 'image' | 'audio' }[] {
  ensureDir();
  return fs.readdirSync(AD_ASSETS_DIR)
    .filter(f => isAllowedImageName(f) || isAllowedAudioName(f))
    .map(f => {
      const st = fs.statSync(path.join(AD_ASSETS_DIR, f));
      const media = isAllowedAudioName(f) ? 'audio' as const : 'image' as const;
      return {
        name: f,
        src: `/uploads-editor/${f}`,
        size: st.size,
        mtime: st.mtime.toISOString(),
        media,
      };
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime));
}

/** أصول الاستوديو الجاهزة (remotion-studio/public): لقطات رادار حقيقية + الشعار. */
function listStudioAssets(): { name: string; src: string; size: number }[] {
  return fs.readdirSync(STUDIO_PUBLIC_DIR)
    .filter(f => isAllowedImageName(f))
    .filter(f => !f.startsWith('voiceover')) // ملفات صوت مؤقتة من خط الإنتاج
    .map(f => {
      const st = fs.statSync(path.join(STUDIO_PUBLIC_DIR, f));
      return { name: f, src: `/studio-assets/${f}`, size: st.size };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function GET(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  ensureDir();
  const all = listAssets();
  let studio: { name: string; src: string; size: number }[] = [];
  try { studio = listStudioAssets(); } catch { /* studio public غير موجود بعد — قائمة فارغة */ }
  return NextResponse.json({
    ok: true,
    assets: all.filter(a => a.media === 'image'),
    audioAssets: all.filter(a => a.media === 'audio'),
    studioAssets: studio,
  });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: 'لا يوجد ملف في الطلب (field: file)' }, { status: 400 });
    }
    if (file.size <= 0) return NextResponse.json({ ok: false, error: 'الملف فارغ' }, { status: 400 });
    const ext = path.extname(file.name || '').toLowerCase();
    const isAudioExt = isAllowedAudioName(`a${ext}`);
    const maxBytes = isAudioExt ? MAX_AUDIO_BYTES : 8 * 1024 * 1024;
    if (file.size > maxBytes) {
      return NextResponse.json({ ok: false, error: `حجم الملف كبير جداً (${Math.round(file.size / 1024)}KB — الحد ${Math.round(maxBytes / 1024 / 1024)}MB)` }, { status: 400 });
    }
    if (!isAllowedImageName(`a${ext}`) && !isAudioExt) {
      return NextResponse.json({ ok: false, error: `نوع الملف غير مدعوم (${ext || 'بلا امتداد'}) — المسموح: PNG/JPG/WEBP أو MP3/WAV/M4A/OGG` }, { status: 400 });
    }
    // تحقق حقيقي من بصمة الملف (ليس امتدادًا مزيفاً)
    const buf = Buffer.from(await file.arrayBuffer());
    if (isAudioExt) {
      if (!isAudioBuffer(buf)) {
        return NextResponse.json({ ok: false, error: 'محتوى الملف ليس صوتاً صالحاً (MP3/WAV/M4A/OGG)' }, { status: 400 });
      }
    } else {
      const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isWebp = buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
      if (!isPng && !isJpeg && !isWebp) {
        return NextResponse.json({ ok: false, error: 'محتوى الملف ليس صورة صالحة (PNG/JPEG/WEBP)' }, { status: 400 });
      }
    }
    // اسم آمن: timestamp + اسم مُنظف
    const base = (file.name || 'image').slice(0, 60)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '') || 'image';
    const finalName = `${Date.now()}-${base}${ext}`;
    ensureDir();
    // يُكتب في المخزن الخاص (خارج public) — لا رابط عام إطلاقاً
    fs.writeFileSync(path.join(AD_ASSETS_DIR, finalName), buf);
    const media = isAllowedAudioName(finalName) ? 'audio' : 'image';
    return NextResponse.json({ ok: true, asset: { name: finalName, src: `/uploads-editor/${finalName}`, size: buf.length, media } });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `فشل رفع الصورة: ${err.message?.slice(0, 140)}` }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  const mb = guardHeavyMedia(); if (mb) return mb;
  if (process.env.ENABLE_LOCAL_VIDEO_STUDIO !== 'true') {
    return NextResponse.json({ ok: false, error: 'استوديو المحتوى يعمل على اللابتوب المحلي فقط' }, { status: 503 });
  }
  const { searchParams } = new URL(req.url);
  const name = searchParams.get('name') || '';
  if (!isAllowedAssetName(name)) {
    return NextResponse.json({ ok: false, error: 'اسم ملف غير صالح' }, { status: 400 });
  }
  const filePath = path.join(AD_ASSETS_DIR, name);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(AD_ASSETS_DIR) + path.sep)) {
    return NextResponse.json({ ok: false, error: 'path_traversal_blocked' }, { status: 400 });
  }
  if (!fs.existsSync(resolved)) {
    return NextResponse.json({ ok: false, error: 'الملف غير موجود' }, { status: 404 });
  }
  fs.unlinkSync(resolved);
  return NextResponse.json({ ok: true, assets: listAssets() });
}
