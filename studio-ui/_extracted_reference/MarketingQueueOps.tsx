'use client';

/**
 * MarketingQueueOps — واجهة طابور النشر الدائم (استكمال عمل مروة)
 * ====================================================================
 * البند المعلّق من GLM_MARKETING_FINAL_EXECUTION.md:
 *   "Marketing Hub UI — Proxy routes only / Frontend components not updated"
 *
 * تربط الواجهة بالـ Python backend عبر proxy routes داخلية (نمط المشروع):
 *   GET  /api/marketing/queue            — الطابور الدائم (مع فلاتر)
 *   POST /api/marketing/posts            — إنشاء منشور (draft)
 *   PATCH /api/marketing/posts/[id]      — تحرير / تغيير حالة
 *   POST /api/marketing/posts/[id]/approve — اعتماد
 *   POST /api/marketing/posts/[id]/publish — نشر فعلي (Telegram)
 *   GET  /api/marketing/scheduler/due    — المستحق الآن (قراءة فقط)
 *   POST /api/marketing/scheduler/run    — تشغيل المجدول (one-shot)
 *   GET  /api/marketing/groups           — دليل مجموعات فيسبوك
 *   POST /api/marketing/groups           — إضافة مجموعة
 *   POST /api/marketing/groups/[id]/mark-published — تم النشر يدوياً
 *   GET  /api/marketing/campaigns        — الحملات
 *   POST /api/marketing/campaigns        — إنشاء حملة
 *   GET  /api/marketing/analytics        — إحصائيات حقيقية فقط (Rule 27)
 *
 * آلة الحالات (من الخادم — تُحترم حرفياً):
 *   draft → pending_approval → approved → scheduled → publishing → published
 *   (publishing → failed → approved) — cancelled من معظم الحالات
 *
 * ملاحظات صارمة:
 * - لا نشر آلي لمجموعات فيسبوك — "تم النشر" إجراء بشري معتمد فقط.
 * - لا بيانات مُفبركة — الفراغ يظهر كفراغ مع سبب.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ListOrdered, Clock, Users2, Target, RefreshCw, Plus, Send, CheckCheck,
  Pencil, CalendarClock, Eye, ExternalLink, Ban, Undo2, Inbox, AlertTriangle,
  Copy, Loader2, MousePointerClick, UserPlus, Wallet, MonitorPlay,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { adminFetch } from '@/lib/admin-auth';
import { WidgetCard } from '@/components/shared/WidgetCard';

// ════════════════════════════════════════════════════════════════════════════
// الثوابت — مطابقة للخادم حرفياً
// ════════════════════════════════════════════════════════════════════════════

const MARKETS = ['EGX', 'TADAWUL', 'KSE', 'QSE', 'US', 'CRYPTO'] as const;
type Market = (typeof MARKETS)[number];

const PLATFORMS = ['telegram', 'facebook_group', 'facebook_page'] as const;
type Platform = (typeof PLATFORMS)[number];

const CONTENT_TYPES = ['text', 'image', 'video'] as const;
type ContentType = (typeof CONTENT_TYPES)[number];

type PostStatus =
  | 'draft' | 'pending_approval' | 'approved' | 'scheduled'
  | 'publishing' | 'published' | 'failed' | 'cancelled';

const STATUS_LABELS: Record<PostStatus, string> = {
  draft: 'مسودة',
  pending_approval: 'بانتظار الاعتماد',
  approved: 'معتمد',
  scheduled: 'مجدول',
  publishing: 'جارٍ النشر',
  published: 'منشور',
  failed: 'فشل',
  cancelled: 'ملغي',
};

const STATUS_STYLES: Record<PostStatus, string> = {
  draft: 'bg-muted text-muted-foreground border-border',
  pending_approval: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
  approved: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30',
  scheduled: 'bg-teal-500/10 text-teal-600 border-teal-500/30',
  publishing: 'bg-amber-500/10 text-amber-600 border-amber-500/40 animate-pulse',
  published: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/40',
  failed: 'bg-red-500/10 text-red-600 border-red-500/30',
  cancelled: 'bg-muted text-muted-foreground/70 border-border',
};

const PLATFORM_LABELS: Record<Platform, string> = {
  telegram: 'تيليجرام',
  facebook_group: 'مجموعة فيسبوك',
  facebook_page: 'صفحة فيسبوك',
};

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  text: 'نص',
  image: 'صورة',
  video: 'فيديو',
};

const MARKET_FLAGS: Record<Market, string> = {
  EGX: '🇪🇬', TADAWUL: '🇸🇦', KSE: '🇰🇼', QSE: '🇶🇦', US: '🇺🇸', CRYPTO: '🪙',
};

interface MarketingPost {
  id: string;
  campaign_id?: string | null;
  market: string;
  content_type: string;
  title?: string | null;
  body: string;
  media_url?: string | null;
  status: PostStatus;
  platform: string;
  scheduled_at?: string | null;
  utm_source?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  published_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface MarketingGroup {
  id: string;
  name: string;
  url: string;
  market: string;
  topic_tags?: string | null;
  rules?: string | null;
  cadence_hours: number;
  last_post_at?: string | null;
}

interface MarketingCampaign {
  id: string;
  name: string;
  market: string;
  status?: string;
  utm_campaign?: string | null;
  created_at?: string;
}

interface Analytics {
  posts_by_status?: Record<string, number>;
  events_by_type?: Record<string, number>;
  active_groups?: number;
  attribution?: {
    clicks?: number;
    registrations?: number;
    trial_starts?: number;
    paid_conversions?: number;
  };
}

// ════════════════════════════════════════════════════════════════════════════
// Helpers
// ════════════════════════════════════════════════════════════════════════════

// ملاحظة أمنية (P0): الـ legacy getAdminToken()/X-Admin-Token header اتشالوا
// بالكامل — المصادقة الآن حصرياً عبر الـ httpOnly admin_session cookie
// (adminFetch من @/lib/admin-auth — cookie-only؛ عند 401/403 تظهر شاشة دخول الأدمن).

function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

async function callApi<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    // Content-Type افتراضي للطلبات اللي فيها body (كان شغل authHeaders القديم)
    const headers = new Headers(init?.headers);
    if (!headers.has('Content-Type') && init?.method && init.method !== 'GET' && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    // adminFetch: cookie-only flow — لو 401/403 بيجرب auto-cookie ويعيد الطلب مرة واحدة
    const res = await adminFetch(path, { credentials: 'same-origin', cache: 'no-store', ...init, headers });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const errMsg =
        (data as any)?.message || (data as any)?.error || `HTTP ${res.status}`;
      return { ok: false, status: res.status, data, error: errMsg };
    }
    return { ok: true, status: res.status, data };
  } catch (e: any) {
    return { ok: false, status: 0, data: null, error: e?.message || 'فشل الاتصال' };
  }
}

// ════════════════════════════════════════════════════════════════════════════
// Badges
// ════════════════════════════════════════════════════════════════════════════

function StatusBadge({ status }: { status: PostStatus }) {
  return (
    <Badge variant="outline" className={cn('text-[11px] gap-1', STATUS_STYLES[status])}>
      {status === 'publishing' && <Loader2 className="w-3 h-3 animate-spin" />}
      {STATUS_LABELS[status]}
    </Badge>
  );
}

function MarketChip({ market }: { market: string }) {
  const flag = MARKET_FLAGS[market as Market] || '🌐';
  return (
    <Badge variant="secondary" className="text-[11px] gap-1">
      <span>{flag}</span> {market}
    </Badge>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Analytics strip — أرقام حقيقية من الخادم فقط
// ════════════════════════════════════════════════════════════════════════════

function AnalyticsStrip({ analytics, loading }: { analytics: Analytics | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
      </div>
    );
  }
  if (!analytics) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-4 text-center text-sm text-muted-foreground">
          لا توجد إحصائيات — الخادم الخلفي غير متاح
        </CardContent>
      </Card>
    );
  }
  const attr = analytics.attribution || {};
  const byStatus = analytics.posts_by_status || {};
  const published = byStatus.published || 0;
  const scheduled = byStatus.scheduled || 0;
  const pending = (byStatus.pending_approval || 0) + (byStatus.draft || 0);
  const failed = byStatus.failed || 0;

  const items = [
    { icon: MonitorPlay, label: 'منشورات', value: published, tone: 'text-emerald-600' },
    { icon: CalendarClock, label: 'مجدولة', value: scheduled, tone: 'text-teal-600' },
    { icon: Inbox, label: 'مسودات/معتمدات', value: pending, tone: 'text-amber-600' },
    { icon: AlertTriangle, label: 'فاشلة', value: failed, tone: 'text-red-600' },
    { icon: MousePointerClick, label: 'نقرات', value: attr.clicks || 0, tone: 'text-primary' },
    { icon: UserPlus, label: 'تسجيلات', value: attr.registrations || 0, tone: 'text-primary' },
    { icon: Clock, label: 'بدايات تجربة', value: attr.trial_starts || 0, tone: 'text-primary' },
    { icon: Wallet, label: 'تحويلات مدفوعة', value: attr.paid_conversions || 0, tone: 'text-emerald-600' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
      {items.map((it) => (
        <Card key={it.label}>
          <CardContent className="p-3 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
              <it.icon className={cn('w-4 h-4', it.tone)} />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold leading-none">{it.value}</p>
              <p className="text-[11px] text-muted-foreground mt-1 truncate">{it.label}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Post card + actions (preview / edit / approve / publish / cancel)
// ════════════════════════════════════════════════════════════════════════════

interface PostActions {
  sendForApproval: (p: MarketingPost) => Promise<void>;
  approve: (p: MarketingPost) => Promise<void>;
  publish: (p: MarketingPost) => Promise<void>;
  schedule: (p: MarketingPost, iso: string) => Promise<void>;
  unschedule: (p: MarketingPost) => Promise<void>;
  backToDraft: (p: MarketingPost) => Promise<void>;
  edit: (p: MarketingPost) => void;
  cancel: (p: MarketingPost) => Promise<void>;
}

function PostCard({
  post, actions, busyId,
}: { post: MarketingPost; actions: PostActions; busyId: string | null }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedAt, setSchedAt] = useState('');
  const busy = busyId === post.id;

  const btn = 'h-8 text-xs gap-1';

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4 space-y-3">
        {/* Header row */}
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={post.status} />
          <MarketChip market={post.market} />
          <Badge variant="outline" className="text-[11px]">
            {PLATFORM_LABELS[post.platform as Platform] || post.platform}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            {CONTENT_TYPE_LABELS[post.content_type as ContentType] || post.content_type}
          </Badge>
          <span className="text-[11px] text-muted-foreground ms-auto">
            {fmtDate(post.created_at)}
          </span>
        </div>

        {/* Title + body preview */}
        <div>
          {post.title && <p className="text-sm font-semibold mb-1">{post.title}</p>}
          <p className="text-sm text-muted-foreground line-clamp-2 whitespace-pre-wrap" dir="auto">
            {post.body}
          </p>
        </div>

        {/* Schedule info */}
        {post.scheduled_at && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <CalendarClock className="w-3 h-3" />
            مجدول لـ: {fmtDate(post.scheduled_at)}
          </p>
        )}
        {post.status === 'published' && (
          <p className="text-xs text-emerald-600 flex items-center gap-1">
            <CheckCheck className="w-3 h-3" />
            نُشر فعلياً في: {fmtDate(post.published_at)}
          </p>
        )}
        {post.status === 'failed' && (
          <p className="text-xs text-red-600 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            فشل النشر — يمكن إعادة الاعتماد ثم إعادة المحاولة
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
          <Button variant="ghost" size="sm" className={btn} onClick={() => setPreviewOpen(true)}>
            <Eye className="w-3 h-3" /> معاينة
          </Button>

          {post.status === 'draft' && (
            <>
              <Button variant="outline" size="sm" className={btn} disabled={busy}
                onClick={() => actions.sendForApproval(post)}>
                <Send className="w-3 h-3" /> إرسال للاعتماد
              </Button>
              <Button variant="ghost" size="sm" className={btn} disabled={busy}
                onClick={() => actions.edit(post)}>
                <Pencil className="w-3 h-3" /> تحرير
              </Button>
            </>
          )}

          {post.status === 'pending_approval' && (
            <>
              <Button variant="outline" size="sm" className={cn(btn, 'border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10')}
                disabled={busy} onClick={() => actions.approve(post)}>
                <CheckCheck className="w-3 h-3" /> اعتماد
              </Button>
              <Button variant="ghost" size="sm" className={btn} disabled={busy}
                onClick={() => actions.backToDraft(post)}>
                <Undo2 className="w-3 h-3" /> إرجاع لمسودة
              </Button>
            </>
          )}

          {post.status === 'approved' && (
            <>
              <Button variant="outline" size="sm" className={btn} disabled={busy}
                onClick={() => { setSchedAt(''); setSchedOpen(true); }}>
                <CalendarClock className="w-3 h-3" /> جدولة
              </Button>
              <Button variant="outline" size="sm" className={cn(btn, 'border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10')}
                disabled={busy} onClick={() => actions.publish(post)}>
                <Send className="w-3 h-3" /> نشر الآن
              </Button>
            </>
          )}

          {post.status === 'scheduled' && (
            <>
              <Button variant="outline" size="sm" className={cn(btn, 'border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10')}
                disabled={busy} onClick={() => actions.publish(post)}>
                <Send className="w-3 h-3" /> نشر الآن
              </Button>
              <Button variant="ghost" size="sm" className={btn} disabled={busy}
                onClick={() => actions.unschedule(post)}>
                <Undo2 className="w-3 h-3" /> إلغاء الجدولة
              </Button>
            </>
          )}

          {post.status === 'failed' && (
            <Button variant="outline" size="sm" className={btn} disabled={busy}
              onClick={() => actions.approve(post)}>
              <Undo2 className="w-3 h-3" /> إعادة اعتماد
            </Button>
          )}

          {['draft', 'pending_approval', 'approved', 'scheduled', 'failed'].includes(post.status) && (
            <Button variant="ghost" size="sm" className={cn(btn, 'text-red-600 hover:text-red-700 hover:bg-red-500/10')}
              disabled={busy} onClick={() => actions.cancel(post)}>
              <Ban className="w-3 h-3" /> إلغاء
            </Button>
          )}
        </div>
      </CardContent>

      {/* Preview dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-right">{post.title || 'معاينة المنشور'}</DialogTitle>
            <DialogDescription className="text-right">
              {MARKET_FLAGS[post.market as Market] || '🌐'} {post.market} ·{' '}
              {PLATFORM_LABELS[post.platform as Platform] || post.platform}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={post.body}
            readOnly
            rows={10}
            dir="auto"
            className="resize-none text-sm leading-relaxed bg-muted/30"
          />
          {post.media_url && (
            <a href={post.media_url} target="_blank" rel="noopener noreferrer"
              className="text-xs text-primary flex items-center gap-1 hover:underline">
              <ExternalLink className="w-3 h-3" /> {post.media_url}
            </a>
          )}
          <div className="flex items-center justify-between gap-2">
            <Button size="sm" variant="outline" className="gap-1"
              onClick={() => { navigator.clipboard.writeText(post.body); toast.success('اتنسخ ✅'); }}>
              <Copy className="w-3 h-3" /> نسخ النص
            </Button>
            <StatusBadge status={post.status} />
          </div>
        </DialogContent>
      </Dialog>

      {/* Schedule dialog */}
      <Dialog open={schedOpen} onOpenChange={setSchedOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-right">جدولة النشر</DialogTitle>
            <DialogDescription className="text-right">
              سيُنشر تلقائياً في الوقت المحدد عند تشغيل المجدول
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`sched-${post.id}`} className="text-sm">التاريخ والوقت</Label>
            <Input id={`sched-${post.id}`} type="datetime-local" value={schedAt}
              onChange={(e) => setSchedAt(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSchedOpen(false)}>إلغاء</Button>
            <Button size="sm" disabled={!schedAt || busy}
              onClick={async () => {
                const iso = new Date(schedAt).toISOString();
                await actions.schedule(post, iso);
                setSchedOpen(false);
              }}>
              <CalendarClock className="w-3 h-3" /> جدولة
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Queue tab — الطابور الدائم + الفلاتر + إنشاء منشور
// ════════════════════════════════════════════════════════════════════════════

function QueueTab({
  posts, loading, actions, busyId, reload, campaigns,
}: {
  posts: MarketingPost[];
  loading: boolean;
  actions: PostActions;
  busyId: string | null;
  reload: () => void;
  campaigns: MarketingCampaign[];
}) {
  const [fMarket, setFMarket] = useState<string>('all');
  const [fStatus, setFStatus] = useState<string>('all');
  const [fPlatform, setFPlatform] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = useMemo(
    () => posts.filter((p) =>
      (fMarket === 'all' || p.market === fMarket) &&
      (fStatus === 'all' || p.status === fStatus) &&
      (fPlatform === 'all' || p.platform === fPlatform),
    ),
    [posts, fMarket, fStatus, fPlatform],
  );

  return (
    <div className="space-y-4">
      {/* Filters + create */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-[130px] space-y-1">
          <Label className="text-xs text-muted-foreground">السوق</Label>
          <Select value={fMarket} onValueChange={setFMarket}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الأسواق</SelectItem>
              {MARKETS.map((m) => (
                <SelectItem key={m} value={m}>{MARKET_FLAGS[m]} {m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-[150px] space-y-1">
          <Label className="text-xs text-muted-foreground">الحالة</Label>
          <Select value={fStatus} onValueChange={setFStatus}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الحالات</SelectItem>
              {(Object.keys(STATUS_LABELS) as PostStatus[]).map((s) => (
                <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-[150px] space-y-1">
          <Label className="text-xs text-muted-foreground">المنصة</Label>
          <Select value={fPlatform} onValueChange={setFPlatform}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المنصات</SelectItem>
              {PLATFORMS.map((p) => (
                <SelectItem key={p} value={p}>{PLATFORM_LABELS[p]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button size="sm" className="gap-1.5 h-9" onClick={() => setCreateOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> منشور جديد
        </Button>
        <span className="text-xs text-muted-foreground ms-auto pb-2">
          {filtered.length} من {posts.length}
        </span>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <Inbox className="w-10 h-10 text-muted-foreground" />
            <div>
              <p className="font-semibold">الطابور فارغ</p>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                لا توجد منشورات مطابقة للفلاتر. ابدأ بإنشاء منشور جديد ثم أرسله للاعتماد.
              </p>
            </div>
            <Button onClick={() => setCreateOpen(true)} variant="outline" size="sm" className="gap-1.5">
              <Plus className="w-3.5 h-3.5" /> منشور جديد
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3 max-h-[65vh] overflow-y-auto pe-1 queue-ops-scroll">
          {filtered.map((p) => (
            <PostCard key={p.id} post={p} actions={actions} busyId={busyId} />
          ))}
        </div>
      )}

      <CreatePostDialog open={createOpen} onOpenChange={setCreateOpen} campaigns={campaigns} onCreated={reload} />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Create post dialog
// ════════════════════════════════════════════════════════════════════════════

function CreatePostDialog({
  open, onOpenChange, campaigns, onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  campaigns: MarketingCampaign[];
  onCreated: () => void;
}) {
  const [market, setMarket] = useState<Market>('EGX');
  const [platform, setPlatform] = useState<Platform>('telegram');
  const [contentType, setContentType] = useState<ContentType>('text');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [campaignId, setCampaignId] = useState<string>('none');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setTitle(''); setBody(''); setMediaUrl(''); setCampaignId('none');
    setMarket('EGX'); setPlatform('telegram'); setContentType('text');
  };

  const submit = async () => {
    if (!body.trim()) { toast.error('النص مطلوب'); return; }
    if (mediaUrl && !/^https?:\/\/\S+$/.test(mediaUrl)) {
      toast.error('رابط الوسائط يجب أن يكون http(s) صالحاً');
      return;
    }
    setSaving(true);
    const { ok, error } = await callApi('/api/marketing/posts', {
      method: 'POST',
      body: JSON.stringify({
        market,
        platform,
        content_type: contentType,
        title: title.trim() || null,
        body: body.trim(),
        media_url: mediaUrl.trim() || null,
        campaign_id: campaignId === 'none' ? null : campaignId,
      }),
    });
    setSaving(false);
    if (ok) {
      toast.success('اتعمل المسودة ✅ — أرسلها للاعتماد من الطابور');
      reset();
      onOpenChange(false);
      onCreated();
    } else {
      toast.error(`فشل الإنشاء: ${error}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-right">منشور تسويقي جديد</DialogTitle>
          <DialogDescription className="text-right">
            يبدأ كمسودة — مسار الاعتماد: مسودة ← بانتظار الاعتماد ← معتمد ← مجدول/منشور
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">السوق</Label>
              <Select value={market} onValueChange={(v) => setMarket(v as Market)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MARKETS.map((m) => (
                    <SelectItem key={m} value={m}>{MARKET_FLAGS[m]} {m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">المنصة</Label>
              <Select value={platform} onValueChange={(v) => setPlatform(v as Platform)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PLATFORMS.map((p) => (
                    <SelectItem key={p} value={p}>{PLATFORM_LABELS[p]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">نوع المحتوى</Label>
              <Select value={contentType} onValueChange={(v) => setContentType(v as ContentType)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CONTENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{CONTENT_TYPE_LABELS[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">العنوان (اختياري)</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} dir="auto"
              placeholder="مثال: رادار السيولة — فرص اليوم" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">النص *</Label>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} dir="auto" rows={6}
              className="resize-none" placeholder="اكتب نص المنشور هنا..." />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">رابط الوسائط (اختياري)</Label>
            <Input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} dir="ltr"
              placeholder="https://..." />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">الحملة (اختياري)</Label>
            <Select value={campaignId} onValueChange={setCampaignId}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون حملة</SelectItem>
                {campaigns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>إلغاء</Button>
            <Button size="sm" onClick={submit} disabled={saving || !body.trim()}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              حفظ كمسودة
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Due tab — المستحق الآن + تشغيل المجدول
// ════════════════════════════════════════════════════════════════════════════

function DueTab({
  duePosts, dueLoading, onRunScheduler, running, onRecoverStuck, recovering, reload,
}: {
  duePosts: MarketingPost[];
  dueLoading: boolean;
  onRunScheduler: () => void;
  running: boolean;
  onRecoverStuck: () => void;
  recovering: boolean;
  reload: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="gap-1.5" onClick={onRunScheduler} disabled={running}>
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          {running ? 'بيشتغل...' : 'شغّل المجدول الآن'}
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={onRecoverStuck} disabled={recovering}>
          {recovering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />}
          استعادة المنشورات العالقة
        </Button>
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={reload}>
          <RefreshCw className={cn('w-3.5 h-3.5', dueLoading && 'animate-spin')} /> تحديث
        </Button>
      </div>

      {dueLoading ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : duePosts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <Clock className="w-10 h-10 text-muted-foreground" />
            <div>
              <p className="font-semibold">لا يوجد مستحق الآن</p>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                لا توجد منشورات مجدولة وصل وقتها. المجدول here يعمل مرة واحدة لكل تشغيل (one-shot) — بدون حلقة polling.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {duePosts.length} منشور مجدول وصل وقته (مطالبة ذرية تمنع النشر المزدوج):
          </p>
          {duePosts.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={p.status} />
                  <MarketChip market={p.market} />
                  <span className="text-xs text-muted-foreground ms-auto">
                    كان مجدول لـ: {fmtDate(p.scheduled_at)}
                  </span>
                </div>
                {p.title && <p className="text-sm font-semibold">{p.title}</p>}
                <p className="text-sm text-muted-foreground line-clamp-2 whitespace-pre-wrap" dir="auto">{p.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Groups tab — دليل مجموعات فيسبوك (بشري بالكامل)
// ════════════════════════════════════════════════════════════════════════════

function GroupsTab({
  groups, groupsLoading, onMarkPublished, reload, busyId,
}: {
  groups: MarketingGroup[];
  groupsLoading: boolean;
  onMarkPublished: (g: MarketingGroup) => void;
  reload: () => void;
  busyId: string | null;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [market, setMarket] = useState<Market>('EGX');
  const [rules, setRules] = useState('');
  const [cadence, setCadence] = useState('24');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) { toast.error('اسم المجموعة مطلوب'); return; }
    if (!/^https?:\/\/\S+$/.test(url.trim())) { toast.error('رابط المجموعة يجب أن يكون http(s) صالحاً'); return; }
    setSaving(true);
    const { ok, error } = await callApi('/api/marketing/groups', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        url: url.trim(),
        market,
        rules: rules.trim() || null,
        cadence_hours: parseInt(cadence, 10) || 24,
      }),
    });
    setSaving(false);
    if (ok) {
      toast.success('اتضافت المجموعة ✅');
      setName(''); setUrl(''); setRules(''); setCadence('24');
      setAddOpen(false);
      reload();
    } else {
      toast.error(`فشل الإضافة: ${error}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground max-w-md">
          لا نشر آلي لمجموعات فيسبوك — النشر يدوي، وسجل "تم النشر" إجراء بشري معتمد فقط.
        </p>
        <Button size="sm" className="gap-1.5" onClick={() => setAddOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> إضافة مجموعة
        </Button>
      </div>

      {groupsLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : groups.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <Users2 className="w-10 h-10 text-muted-foreground" />
            <div>
              <p className="font-semibold">لا توجد مجموعات مسجلة</p>
              <p className="text-sm text-muted-foreground mt-1">
                أضف مجموعات فيسبوك المستهدفة مع قواعد النشر ومعدل التكرار المسموح.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pe-1 queue-ops-scroll">
          {groups.map((g) => (
            <Card key={g.id}>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold truncate flex-1">{g.name}</p>
                  <MarketChip market={g.market} />
                </div>
                <a href={g.url} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-primary flex items-center gap-1 hover:underline truncate" dir="ltr">
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate">{g.url}</span>
                </a>
                {g.rules && <p className="text-xs text-muted-foreground line-clamp-2">القواعد: {g.rules}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>كل {g.cadence_hours} ساعة</span>
                  <span>آخر نشر: {fmtDate(g.last_post_at)}</span>
                </div>
                <div className="flex gap-1.5 pt-1 border-t border-border/60">
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                    disabled={busyId === g.id}
                    onClick={() => onMarkPublished(g)}>
                    <CheckCheck className="w-3 h-3" /> تم النشر يدوياً
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-right">إضافة مجموعة فيسبوك</DialogTitle>
            <DialogDescription className="text-right">
              دليل المجموعات + قواعدها — بدون أي أتمتة نشر
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">الاسم *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">الرابط *</Label>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://facebook.com/groups/..." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">السوق</Label>
                <Select value={market} onValueChange={(v) => setMarket(v as Market)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MARKETS.map((m) => (
                      <SelectItem key={m} value={m}>{MARKET_FLAGS[m]} {m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">أدنى فاصل (ساعات)</Label>
                <Input type="number" min={1} value={cadence} onChange={(e) => setCadence(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">قواعد المجموعة (اختياري)</Label>
              <Textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={3} className="resize-none" dir="auto" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setAddOpen(false)}>إلغاء</Button>
              <Button size="sm" onClick={submit} disabled={saving}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                إضافة
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Campaigns tab
// ════════════════════════════════════════════════════════════════════════════

function CampaignsTab({
  campaigns, campaignsLoading, reload,
}: {
  campaigns: MarketingCampaign[];
  campaignsLoading: boolean;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [market, setMarket] = useState<string>('ALL');
  const [utm, setUtm] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) { toast.error('اسم الحملة مطلوب'); return; }
    setSaving(true);
    const { ok, error } = await callApi('/api/marketing/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        market,
        utm_campaign: utm.trim() || null,
      }),
    });
    setSaving(false);
    if (ok) {
      toast.success('اتعملت الحملة ✅');
      setName(''); setUtm('');
      setOpen(false);
      reload();
    } else {
      toast.error(`فشل الإنشاء: ${error}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          الحملات تُستخدم لربط المنشورات بتتبع التحويلات (UTM).
        </p>
        <Button size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> حملة جديدة
        </Button>
      </div>

      {campaignsLoading ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : campaigns.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <Target className="w-10 h-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">لا توجد حملات بعد</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[55vh] overflow-y-auto pe-1 queue-ops-scroll">
          {campaigns.map((c) => (
            <Card key={c.id}>
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold truncate flex-1">{c.name}</p>
                  <Badge variant="secondary" className="text-[11px]">
                    {MARKET_FLAGS[c.market as Market] || '🌐'} {c.market}
                  </Badge>
                </div>
                {c.utm_campaign && (
                  <p className="text-xs text-muted-foreground truncate" dir="ltr">
                    UTM: {c.utm_campaign}
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">أُنشئت: {fmtDate(c.created_at)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-right">حملة جديدة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">الاسم *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">السوق</Label>
              <Select value={market} onValueChange={setMarket}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">🌐 ALL</SelectItem>
                  {MARKETS.map((m) => (
                    <SelectItem key={m} value={m}>{MARKET_FLAGS[m]} {m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">UTM campaign (اختياري)</Label>
              <Input value={utm} onChange={(e) => setUtm(e.target.value)} dir="ltr" placeholder="weekly_digest_egx" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>إلغاء</Button>
              <Button size="sm" onClick={submit} disabled={saving}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                إنشاء
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Main component
// ════════════════════════════════════════════════════════════════════════════

export function MarketingQueueOps() {
  const [posts, setPosts] = useState<MarketingPost[]>([]);
  const [groups, setGroups] = useState<MarketingGroup[]>([]);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [duePosts, setDuePosts] = useState<MarketingPost[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);

  const [loading, setLoading] = useState(true);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  const [dueLoading, setDueLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [backendUp, setBackendUp] = useState(true);

  // ── Loaders ──
  const loadQueue = useCallback(async () => {
    const { ok, data } = await callApi<{ posts: MarketingPost[] }>('/api/marketing/queue?limit=100');
    setBackendUp(ok);
    setPosts(data?.posts || []);
    setLoading(false);
  }, []);

  const loadGroups = useCallback(async () => {
    const { ok, data } = await callApi<{ groups: MarketingGroup[] }>('/api/marketing/groups');
    setGroups(data?.groups || []);
    setGroupsLoading(false);
    void ok;
  }, []);

  const loadCampaigns = useCallback(async () => {
    const { ok, data } = await callApi<{ campaigns?: MarketingCampaign[]; posts?: MarketingCampaign[] }>(
      '/api/marketing/campaigns',
    );
    // توافق مع شكلي الاستجابة (campaigns أو posts)
    const list = data?.campaigns || (data as any)?.posts || [];
    setCampaigns(list);
    setCampaignsLoading(false);
    void ok;
  }, []);

  const loadDue = useCallback(async () => {
    const { data } = await callApi<{ due_posts: MarketingPost[] }>('/api/marketing/scheduler/due');
    setDuePosts(data?.due_posts || []);
    setDueLoading(false);
  }, []);

  const loadAnalytics = useCallback(async () => {
    const { ok, data } = await callApi<Analytics>('/api/marketing/analytics');
    setAnalytics(ok ? data : null);
    setAnalyticsLoading(false);
  }, []);

  const reloadAll = useCallback(() => {
    loadQueue(); loadGroups(); loadCampaigns(); loadDue(); loadAnalytics();
  }, [loadQueue, loadGroups, loadCampaigns, loadDue, loadAnalytics]);

  useEffect(() => { reloadAll(); }, [reloadAll]);

  // ── Post actions (state machine respected — server validates too) ──
  const withBusy = useCallback(async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try { await fn(); } finally { setBusyId(null); }
  }, []);

  const sendForApproval = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'pending_approval' }),
      });
      if (ok) { toast.success('اتبعت للاعتماد ✅'); reloadAll(); }
      else toast.error(`فشل: ${error}`);
    }), [withBusy, reloadAll]);

  const approve = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}/approve`, {
        method: 'POST',
      });
      if (ok) { toast.success('اتعتمد ✅ — جاهز للجدولة أو النشر'); reloadAll(); }
      else toast.error(`فشل الاعتماد: ${error}`);
    }), [withBusy, reloadAll]);

  const publish = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, data, error } = await callApi<{ status?: string; message?: string }>(
        `/api/marketing/posts/${p.id}/publish`,
        { method: 'POST' },
      );
      if (ok) {
        toast.success('نُشر فعلياً ✅ (تأكيد من تيليجرام)');
        reloadAll();
      } else {
        toast.error(`فشل النشر: ${error || data?.message || ''}`);
        reloadAll();
      }
    }), [withBusy, reloadAll]);

  const schedule = useCallback((p: MarketingPost, iso: string) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'scheduled', scheduled_at: iso }),
      });
      if (ok) { toast.success('اتجدولت ✅ — ستُنشر في وقتها عند تشغيل المجدول'); reloadAll(); }
      else toast.error(`فشل الجدولة: ${error}`);
    }), [withBusy, reloadAll]);

  const unschedule = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved' }),
      });
      if (ok) { toast.success('اتلغت الجدولة — رجع معتمد'); reloadAll(); }
      else toast.error(`فشل: ${error}`);
    }), [withBusy, reloadAll]);

  const backToDraft = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'draft' }),
      });
      if (ok) { toast.success('رجع لمسودة'); reloadAll(); }
      else toast.error(`فشل: ${error}`);
    }), [withBusy, reloadAll]);

  const edit = useCallback((p: MarketingPost) => {
    // تحرير سريع: نسخ النص لصق الجديد عبر prompt بسيط — يبقي التدفق خفيفاً
    const newBody = window.prompt('تحرير نص المنشور:', p.body);
    if (newBody === null || newBody.trim() === p.body) return;
    if (!newBody.trim()) { toast.error('النص لا يمكن أن يكون فارغاً'); return; }
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: newBody.trim() }),
      });
      if (ok) { toast.success('اتحفظ التعديل ✅'); reloadAll(); }
      else toast.error(`فشل الحفظ: ${error}`);
    });
  }, [withBusy, reloadAll]);

  const cancelPost = useCallback((p: MarketingPost) =>
    withBusy(p.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (ok) { toast.success('اتلغى المنشور'); reloadAll(); }
      else toast.error(`فشل الإلغاء: ${error}`);
    }), [withBusy, reloadAll]);

  // ── Scheduler actions ──
  const runScheduler = useCallback(async () => {
    setRunning(true);
    const { ok, data, error } = await callApi<{ published?: number; results?: unknown[] }>(
      '/api/marketing/scheduler/run',
      { method: 'POST' },
    );
    setRunning(false);
    if (ok) {
      const n = (data as any)?.published ?? (data as any)?.published_count ?? 0;
      toast.success(`المجدول خلّص — ${n} منشور نُشر`);
    } else {
      toast.error(`فشل تشغيل المجدول: ${error}`);
    }
    reloadAll();
  }, [reloadAll]);

  const recoverStuck = useCallback(async () => {
    setRecovering(true);
    const { ok, error } = await callApi('/api/marketing/scheduler/recover-stuck', {
      method: 'POST',
    });
    setRecovering(false);
    if (ok) toast.success('اتستعدت المنشورات العالقة (publishing → failed)');
    else toast.error(`فشل: ${error}`);
    reloadAll();
  }, [reloadAll]);

  // ── Group action ──
  const markGroupPublished = useCallback((g: MarketingGroup) =>
    withBusy(g.id, async () => {
      const { ok, error } = await callApi(`/api/marketing/groups/${g.id}/mark-published`, {
        method: 'POST',
      });
      if (ok) { toast.success('اتسجل "تم النشر" ✅'); loadGroups(); }
      else toast.error(`فشل: ${error}`);
    }), [withBusy, loadGroups]);

  const actions: PostActions = useMemo(() => ({
    sendForApproval, approve, publish, schedule, unschedule,
    backToDraft, edit, cancel: cancelPost,
  }), [sendForApproval, approve, publish, schedule, unschedule, backToDraft, edit, cancelPost]);

  // ── Render ──
  if (!backendUp && !loading) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-12 flex flex-col items-center text-center gap-3">
          <AlertTriangle className="w-10 h-10 text-amber-500" />
          <div>
            <p className="font-semibold">الخادم الخلفي (VPS Python) غير متاح</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              طابور النشر يعتمد على قاعدة البيانات الكانونيكالية عبر خدمة Python على المنفذ 8010.
              شغّل الخدمة ثم اضغط تحديث.
            </p>
          </div>
          <Button onClick={reloadAll} variant="outline" size="sm" className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> تحديث
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <WidgetCard
        title="طابور النشر الدائم — استكمال عمل مروة"
        icon={ListOrdered}
        className="border-whale/20 via-teal-500/5 to-emerald-500/5"
        headerClassName="pb-0"
        contentClassName="hidden"
        badge={
          <Badge variant="outline" className="text-[11px] gap-1">
            <ListOrdered className="w-3 h-3" /> Queue Ops
          </Badge>
        }
        hideRefresh
      />

      <AnalyticsStrip analytics={analytics} loading={analyticsLoading} />

      <Tabs defaultValue="queue" dir="rtl">
        <TabsList className="grid grid-cols-4 w-full max-w-xl">
          <TabsTrigger value="queue" className="gap-1 text-xs">
            <ListOrdered className="w-3.5 h-3.5" /> الطابور
          </TabsTrigger>
          <TabsTrigger value="due" className="gap-1 text-xs">
            <Clock className="w-3.5 h-3.5" /> المستحق
            {duePosts.length > 0 && (
              <Badge className="h-4 px-1 text-[10px] bg-primary text-primary-foreground">
                {duePosts.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="groups" className="gap-1 text-xs">
            <Users2 className="w-3.5 h-3.5" /> المجموعات
          </TabsTrigger>
          <TabsTrigger value="campaigns" className="gap-1 text-xs">
            <Target className="w-3.5 h-3.5" /> الحملات
          </TabsTrigger>
        </TabsList>

        <TabsContent value="queue" className="mt-4">
          <QueueTab
            posts={posts} loading={loading} actions={actions} busyId={busyId}
            reload={reloadAll} campaigns={campaigns}
          />
        </TabsContent>

        <TabsContent value="due" className="mt-4">
          <DueTab
            duePosts={duePosts} dueLoading={dueLoading}
            onRunScheduler={runScheduler} running={running}
            onRecoverStuck={recoverStuck} recovering={recovering}
            reload={loadDue}
          />
        </TabsContent>

        <TabsContent value="groups" className="mt-4">
          <GroupsTab
            groups={groups} groupsLoading={groupsLoading}
            onMarkPublished={markGroupPublished} reload={loadGroups} busyId={busyId}
          />
        </TabsContent>

        <TabsContent value="campaigns" className="mt-4">
          <CampaignsTab campaigns={campaigns} campaignsLoading={campaignsLoading} reload={loadCampaigns} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
