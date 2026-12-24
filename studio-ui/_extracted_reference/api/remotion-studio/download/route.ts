/**
 * GET /api/admin/remotion-studio/download?file=<filename.mp4|png>
 * ============================================================
 * Admin-gated download for generated reels (MP4) and stills (PNG).
 * Strict filename validation (no path traversal).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAsync } from '@/lib/admin-auth-server';
import { guardHeavyMedia } from '@/lib/heavy-media-guard';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const OUTPUT_DIR = path.join(process.cwd(), 'data', 'generated-reels');
// Strict pattern: alphanumeric + . - _ followed by .mp4 or .png (no slashes, no ..).
const SAFE_FILENAME = /^[a-zA-Z0-9._-]+\.(mp4|png)$/;

export async function GET(req: NextRequest) {
  // Admin gate
  const authError = await requireAdminAsync(req);
  if (authError) return authError;
  // Production Media Guard (مرحلة الإنقاذ 1): لا ملفات رندر من السيرفر الحي
  const mediaBlock = guardHeavyMedia();
  if (mediaBlock) return mediaBlock;

  const { searchParams } = new URL(req.url);
  const file = searchParams.get('file') || '';

  // Path traversal protection
  if (!file || !SAFE_FILENAME.test(file)) {
    return NextResponse.json(
      { ok: false, error: 'invalid_filename' },
      { status: 400 },
    );
  }
  if (file.includes('..') || file.includes('/') || file.includes('\\')) {
    return NextResponse.json(
      { ok: false, error: 'path_traversal_blocked' },
      { status: 400 },
    );
  }

  const filePath = path.join(OUTPUT_DIR, file);
  // Verify the resolved path is still inside OUTPUT_DIR
  const resolved = path.resolve(filePath);
  const resolvedDir = path.resolve(OUTPUT_DIR);
  if (!resolved.startsWith(resolvedDir + path.sep)) {
    return NextResponse.json(
      { ok: false, error: 'path_traversal_blocked' },
      { status: 400 },
    );
  }

  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { ok: false, error: 'file_not_found' },
      { status: 404 },
    );
  }

  const data = fs.readFileSync(filePath);
  const contentType = file.endsWith('.png') ? 'image/png' : 'video/mp4';
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${file}"`,
      'Content-Length': String(data.length),
    },
  });
}
