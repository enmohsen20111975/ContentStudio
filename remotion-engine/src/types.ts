/**
 * types.ts — Shared prop types for Remotion compositions.
 * Mirrors the prop shapes built by src/lib/remotion-reel-props.ts.
 */

export interface RadarStockReel {
  ticker: string;
  nameAr: string;
  price: number | null;
  changePct: number | null;
  score: number;
  tagAr: string;
}

// type alias (ليس interface) — قيد Record<string, unknown> في <Composition> بـ Remotion 4.0.550
export type RadarPulseReelProps = {
  marketCode: string;
  marketNameAr: string;
  filterTitle: string;
  dateStr: string;
  scannedCount: number;
  activeLiquidityCount: number;
  trapsCount: number;
  nearCorrectionEndCount: number;
  top5: RadarStockReel[];
  logoUrl?: string;
  audioUrl?: string;
  subtitles?: SubtitleCue[];
  durationInFrames?: number;
}

export type WinningTradeReelProps = {
  marketCode: string;
  marketNameAr: string;
  ticker: string;
  nameAr: string;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  holdingDays: number;
  statusLabelAr: string;
  logoUrl?: string;
  audioUrl?: string;
  subtitles?: SubtitleCue[];
  durationInFrames?: number;
}

// ── LessonReel (whiteboard educational, full lesson content) ──────────
export interface SubtitleCue { start: number; end: number; text: string; }
export interface LessonDiagram { type: 'candle' | 'line' | 'bar' | 'pie'; data: unknown }
export interface LessonScene {
  heading: string;
  body: string;            // FULL body — no truncation
  keyPoints?: string[];    // all key points
  diagram?: LessonDiagram;
}
export interface LessonQuizQ {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
export type LessonReelProps = {
  brandName: string;
  logoUrl: string;
  lessonTitle: string;
  lessonSummary: string;
  lessonIcon: string;
  scenes: LessonScene[];     // ALL sections (full content)
  quiz?: LessonQuizQ[];      // quiz questions (if present)
  ctaText: string;
  ctaUrl: string;
  disclaimer: string;
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  subtitles: SubtitleCue[];
  durationInFrames: number;
}

// ── TradingAnalysisReel (real radar session data) ─────────────────────
export interface TradeLevels {
  entry: number;
  tp1: number;
  tp1_pct: number;
  tp2: number;
  tp2_pct: number;
  stop_loss: number;
  stop_pct: number;
  rr: number;
  source: string;
}
export type TradingAnalysisReelProps = {
  brandName: string;
  logoUrl: string;
  marketCode: string;
  marketNameAr: string;
  dateStr: string;
  ticker: string;
  nameAr: string;
  currentPrice: number;
  changePct: number;
  prevClose: number;
  classification: string;
  classificationAr: string;
  liquidityScore: number;
  volumeRatio: number;
  atr20Pct: number;
  roc10d: number | null;
  roc30d: number | null;
  tradeLevels: TradeLevels | null;
  whoState: string;
  ctaText: string;
  ctaUrl: string;
  disclaimer: string;
  voiceoverUrl?: string;
  voiceoverDurationSec?: number;
  subtitles: SubtitleCue[];
  durationInFrames: number;
}
