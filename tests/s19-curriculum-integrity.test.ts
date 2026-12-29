/**
 * s19-curriculum-integrity.test.ts — سلامة المنهج على مستوى كل content/school/**:
 *  1) كل ملف JSON يُقرأ ويحمل status معتمد ومسمى الصف.
 *  2) لا تكرار في question.id أو promptAr عبر كل ملفات المحتوى.
 *  3) كل سؤال له 4 اختيارات و correctIndex داخل النطاق وشرح.
 *  4) ممنوع نص "98%" أو العناصر النائبة في أي ملف محتوى.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHOOL = join(HERE, "..", "content", "school");

function listJsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...listJsonFiles(full));
    } else if (name.endsWith(".json")) {
      out.push(full);
    }
  }
  return out;
}

type AnyQuestion = {
  id?: string;
  promptAr?: string;
  options?: string[];
  correctIndex?: number;
  explanationAr?: string;
  deepBreakdown?: unknown;
};

type LoadedFile = {
  rel: string;
  raw: string;
  data: Record<string, unknown>;
  questions: AnyQuestion[];
};

const files: LoadedFile[] = listJsonFiles(SCHOOL).map((full) => {
  const raw = readFileSync(full, "utf-8");
  const data = JSON.parse(raw) as Record<string, unknown>;
  const questions: AnyQuestion[] = [];
  const units = data.units;
  if (Array.isArray(units)) {
    for (const unit of units as Array<{ lessons?: Array<{ questions?: AnyQuestion[] }> }>) {
      for (const lesson of unit.lessons ?? []) {
        for (const q of lesson.questions ?? []) questions.push(q);
      }
    }
  }
  if (Array.isArray(data.archetypes)) {
    questions.push(...(data.archetypes as AnyQuestion[]));
  }
  return {
    rel: full.replace(SCHOOL + "/", ""),
    raw,
    data,
    questions,
  };
});

describe("curriculum integrity across content/school", () => {
  it("there are content files to validate", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("every file carries status draft-needs-teacher-review and grade label", () => {
    for (const { rel, data } of files) {
      expect(data.status, `${rel}: status`).toBe("draft-needs-teacher-review");
      expect(data.gradeLabelAr, `${rel}: gradeLabelAr`).toBe("الصف الثالث الثانوي");
    }
  });

  it("every question has 4 options and valid correctIndex and an explanation", () => {
    for (const { rel, questions } of files) {
      for (const q of questions) {
        expect(Array.isArray(q.options), `${rel}: options array`).toBe(true);
        expect(q.options?.length, `${rel}:${q.id} options length`).toBe(4);
        expect(q.correctIndex, `${rel}:${q.id} correctIndex lower`).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex, `${rel}:${q.id} correctIndex upper`).toBeLessThan(4);
        const hasExplanation =
          String(q.explanationAr ?? "").trim() !== "" || q.deepBreakdown !== undefined;
        expect(hasExplanation, `${rel}:${q.id} explanation`).toBe(true);
      }
    }
  });

  it("no duplicate question id or promptAr across the whole curriculum", () => {
    const ids: string[] = [];
    const prompts: string[] = [];
    for (const { rel, questions } of files) {
      for (const q of questions) {
        expect(typeof q.id, `${rel}: id type`).toBe("string");
        expect(typeof q.promptAr, `${rel}: promptAr type`).toBe("string");
        ids.push(String(q.id));
        prompts.push(String(q.promptAr));
      }
    }
    expect(new Set(ids).size, "unique ids").toBe(ids.length);
    expect(new Set(prompts).size, "unique promptAr").toBe(prompts.length);
  });

  it("no forbidden 98% text or placeholders anywhere in content files", () => {
    for (const { rel, raw } of files) {
      expect(raw.includes("98%"), `${rel}: 98%`).toBe(false);
      expect(raw.includes("TODO"), `${rel}: TODO`).toBe(false);
      expect(raw.includes("XXX"), `${rel}: XXX`).toBe(false);
      expect(raw.includes("【"), `${rel}: placeholder`).toBe(false);
    }
  });
});
