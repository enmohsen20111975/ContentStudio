/**
 * types.ts — أنواع مشتركة لمكوّنات محرر الإعلان (استوديو CapCut-ستايل).
 * ================================================================
 * مصدر واحد لأنواع الواجهة (Rule 28) — تُستخدم من AdEditor والمكوّنات الفرعية.
 * أنواع البيانات (AdProjectDoc وغيرها) تأتي من src/lib/ad-project.ts حصراً.
 */
import type { AdProjectDoc, AdScene, AdElement } from '@/lib/ad-project';

export type { AdProjectDoc, AdScene, AdElement };

/** ملف في مكتبة الوسائط (صورة أو صوت مرفوع / أصل استوديو جاهز). */
export interface AssetItem {
  name: string;
  src: string;
  size: number;
  mtime?: string;
  kind: 'upload' | 'studio';
  /** نوع الوسيط — يحدد سلوك النقر في المكتبة */
  media: 'image' | 'audio';
}

export interface ProjectSummary {
  id: string; name: string; scenes: number; elements: number; durationSec: number; updatedAt: string;
}

export interface RenderResult {
  ok: boolean; filename?: string; downloadUrl?: string; caption?: string; error?: string;
  draft?: boolean; script?: string;
  /** Wave 8 — نسخة media/export/<timestamp>_editor.mp4 المحفوظة تلقائياً */
  export_filename?: string;
  export_path?: string;
  /** رابط الخلفية الخام (/api/editor-exports/...) كما يعيده الرندر */
  export_url?: string;
  /** رابط تحميل النسخة عبر بروكسي الواجهة (يُبنى من export_url في المحرر) */
  export_download_url?: string;
}

/** تبويبات السكة اليسرى (Assets Rail). */
export type RailTab = 'assets' | 'text' | 'voice' | 'music' | 'templates';

/** تبويبات المفتش الأيمن. */
export type InspectorTab = 'element' | 'scene' | 'music';

/** اختيار حالي في الاستوديو: مشهد + عنصر اختياري. */
export interface StudioSelection {
  sceneIdx: number;
  elIdx: number | null;
}
