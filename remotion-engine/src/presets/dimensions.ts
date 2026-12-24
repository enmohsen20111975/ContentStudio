/**
 * dimensions.ts — أبعاد المنصات الجاهزة (9 أبعاد).
 * ============================================================
 * مُقتبس البنية من editor-pro-max (MIT).
 * fps=30 ثابت في خط الإنتاج (produce_ad.py) — الأبعاد تتطابق مع FORMATS.
 */

export interface PlatformDimension {
  id: string;
  labelAr: string;
  width: number;
  height: number;
  /** نسبة العرض إلى الارتفاع للعرض في الواجهة. */
  ratio: string;
}

export const DIMENSIONS: Record<string, PlatformDimension> = {
  tiktok:           { id: 'tiktok',           labelAr: 'تيك توك',           width: 1080, height: 1920, ratio: '9:16' },
  instagram_reel:   { id: 'instagram_reel',   labelAr: 'ريلز إنستغرام',     width: 1080, height: 1920, ratio: '9:16' },
  instagram_story:  { id: 'instagram_story',  labelAr: 'ستوري إنستغرام',    width: 1080, height: 1920, ratio: '9:16' },
  instagram_post:   { id: 'instagram_post',   labelAr: 'منشور إنستغرام',    width: 1080, height: 1080, ratio: '1:1' },
  youtube_short:    { id: 'youtube_short',    labelAr: 'شورتس يوتيوب',      width: 1080, height: 1920, ratio: '9:16' },
  youtube:          { id: 'youtube',          labelAr: 'يوتيوب أفقي',       width: 1920, height: 1080, ratio: '16:9' },
  twitter:          { id: 'twitter',          labelAr: 'منشور إكس',         width: 1280, height: 720,  ratio: '16:9' },
  linkedin:         { id: 'linkedin',         labelAr: 'لينكدإن',           width: 1200, height: 627,  ratio: '1.91:1' },
  facebook:         { id: 'facebook',         labelAr: 'فيسبوك أفقي',       width: 1280, height: 720,  ratio: '16:9' },
};

export const DEFAULT_DIMENSION: PlatformDimension = DIMENSIONS.tiktok;

/** يربط معرّف صيغة produce_ad.py (9:16/1:1/16:9) ببُعد منصة. */
export const FORMAT_TO_DIMENSION: Record<string, string> = {
  '9:16': 'tiktok',
  '1:1': 'instagram_post',
  '16:9': 'youtube',
};
