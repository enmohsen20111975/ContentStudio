'use client';
/**
 * SourceMediaGallery.tsx — معرض وسائط المشروع المكتشفة (Wave 2).
 * ==============================================================
 * صور/مخططات مكتشفة فعلياً في workspace_path أثناء المسح (قراءة فقط) —
 * استيراد بضغطة واحدة إلى مكتبة الأصول (outputs/uploads → AssetRail).
 * Rule 27: المصادر الحقيقية كما أعادها المسح — لا صور نائبة.
 */
import React, { useState } from 'react';
import { Image as ImageIcon, Loader2, Upload } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { ScanImage, SourcesHub } from '@/lib/use-sources';

function ImportButton({ hub, sourceId, img }: {
  hub: SourcesHub; sourceId: string; img: ScanImage;
}) {
  const [busy, setBusy] = useState(false);
  const importIt = async () => {
    setBusy(true);
    await hub.importAsset(sourceId, img.rel_path);
    setBusy(false);
  };
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 gap-1 text-[10px] border-emerald-700/50 text-emerald-300 hover:bg-emerald-500/10"
      disabled={busy}
      onClick={importIt}
      aria-label={`استيراد ${img.name} إلى مكتبة الأصول`}
    >
      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
      إضافة لمكتبة الأصول
    </Button>
  );
}

export function SourceMediaGallery({ hub, sourceId, images }: {
  hub: SourcesHub;
  sourceId: string;
  images: ScanImage[];
}) {
  if (!images.length) {
    return (
      <Card className="border-zinc-800 ad-studio-surface-40">
        <CardContent className="pt-4 pb-4">
          <Label className="text-xs flex items-center gap-1.5 text-zinc-400">
            <ImageIcon className="w-4 h-4 text-teal-500" /> معرض وسائط المشروع
          </Label>
          <p className="text-[11px] text-zinc-500 mt-2">
            لم تُكتشف صور أو مخططات في مجلد المشروع (png/jpg/jpeg/webp).
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className="border-zinc-800 ad-studio-surface-40">
      <CardContent className="pt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Label className="text-xs flex items-center gap-1.5 text-zinc-300">
            <ImageIcon className="w-4 h-4 text-teal-500" /> معرض وسائط المشروع المكتشفة
          </Label>
          <Badge variant="outline" className="text-[10px] border-zinc-700 text-zinc-400">
            {images.length} صورة — قراءة فقط
          </Badge>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-96 overflow-y-auto p-1">
          {images.slice(0, 40).map((img) => (
            <div key={img.rel_path} className="rounded-lg border border-zinc-800 bg-black/40 overflow-hidden space-y-1.5">
              {/* لا رابط مباشر للمجلد الخارجي — الأصل يُنسخ عبر import-asset فقط */}
              <div className="h-24 flex items-center justify-center bg-zinc-900/60" dir="ltr">
                <div className="text-center text-[10px] text-zinc-500 font-mono px-1 break-all">
                  {img.width > 0 ? `${img.width}×${img.height}` : 'أبعاد مجهولة'}
                  <p className="text-zinc-600 mt-1">{(img.size / 1024).toFixed(0)}KB</p>
                </div>
              </div>
              <div className="px-2 pb-2 space-y-1.5">
                <p className="text-[10px] text-zinc-400 truncate" title={img.rel_path} dir="ltr">
                  {img.name}
                </p>
                <ImportButton hub={hub} sourceId={sourceId} img={img} />
              </div>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-zinc-600 leading-relaxed">
          الاستيراد ينسخ الملف إلى outputs/uploads داخل ContentStudio — مجلد المشروع الخارجي لم يُلمس أبداً (قراءة فقط).
        </p>
      </CardContent>
    </Card>
  );
}
