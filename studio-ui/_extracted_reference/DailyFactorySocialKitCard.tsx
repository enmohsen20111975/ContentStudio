'use client';
/**
 * DailyFactorySocialKitCard — الخطوة 3 في «مصنع اليوم»: تحميل MP4 + نسخ حزمة النشر.
 * ==================================================================================
 * أزرار نسخ منفصلة لكل حقل (العنوان/الكابشن/الهاشتاجات/أول تعليق مثبت بالروابط
 * الرسمية) + زر تحميل الـ MP4 النهائي. Rule 27: الحقل الفارغ لا يُعرض إطلاقاً —
 * لا بديل نصي مختلق. النسخ قرار المستخدم — لا نشر تلقائي.
 */
import React, { useState } from 'react';
import { Check, Copy, Download, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export interface SocialKitView {
  title: string;
  caption: string;
  hashtags: string;
  pinned_comment: string;
  format?: string;
  market?: string;
}

interface Props {
  kit: SocialKitView | null | undefined;
  /** نتيجة رندر الفيديو النهائي (الخطوة 2) — إن وُجد يظهر زر تحميل MP4 */
  mp4?: { downloadUrl: string; filename: string } | null;
  className?: string;
}

/** حقل واحد قابل للنسخ — يُخفى كلياً إن كان نصه فارغاً (Rule 27). */
function KitField({ label, value, rows, copied, onCopy }: {
  label: string; value: string; rows?: number; copied: boolean; onCopy: () => void;
}) {
  if (!value?.trim()) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        <Button variant="outline" size="sm" className={cn('h-7 gap-1 text-xs')} onClick={onCopy}>
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />} نسخ
        </Button>
      </div>
      <textarea readOnly rows={rows ?? 3} dir="rtl" value={value}
        className="w-full text-xs bg-muted/30 rounded-lg p-2 resize-none border border-border leading-relaxed" />
    </div>
  );
}

export function DailyFactorySocialKitCard({ kit, mp4, className }: Props) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  if (!kit) return null;

  const copy = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text)
      .then(() => { toast.success(`تم نسخ ${label} — الصقه في منصة النشر`); setCopiedKey(key); setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 2000); })
      .catch(() => toast.error('فشل النسخ — انسخه يدوياً'));
  };

  return (
    <Card className={cn('border-teal-500/30 bg-teal-500/[0.04]', className)} dir="rtl">
      <CardContent className="space-y-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">الخطوة 3 — حزمة النشر الجاهزة</p>
          {mp4?.downloadUrl && (
            <a href={mp4.downloadUrl} download={mp4.filename}>
              <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                <Download className="w-3.5 h-3.5" /> تحميل MP4 النهائي
              </Button>
            </a>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          انسخ كل حقل على حدة وانشره مع الفيديو — التعليق المثبت يحمل الروابط الرسمية
          (invist.m2y.net + بوت التحليل). لا نشر تلقائي — النشر قرارك.
        </p>
        <KitField label="العنوان" value={kit.title || ''} rows={1}
          copied={copiedKey === 'title'} onCopy={() => copy('title', kit.title, 'العنوان')} />
        <KitField label="الكابشن" value={kit.caption || ''} rows={4}
          copied={copiedKey === 'caption'} onCopy={() => copy('caption', kit.caption, 'الكابشن')} />
        <KitField label="الهاشتاجات" value={kit.hashtags || ''} rows={1}
          copied={copiedKey === 'hashtags'} onCopy={() => copy('hashtags', kit.hashtags, 'الهاشتاجات')} />
        <KitField label="أول تعليق مثبت (الروابط الرسمية)" value={kit.pinned_comment || ''} rows={3}
          copied={copiedKey === 'pinned'} onCopy={() => copy('pinned', kit.pinned_comment, 'التعليق المثبت')} />
      </CardContent>
    </Card>
  );
}

/** شارة تحميل صغيرة تُستخدم داخل بطاقة النتيجة عند انتظار الرندر. */
export function DownloadingHint({ children }: { children?: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <Loader2 className="w-3 h-3 animate-spin" /> {children}
    </p>
  );
}

export default DailyFactorySocialKitCard;
