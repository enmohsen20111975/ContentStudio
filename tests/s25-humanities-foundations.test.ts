/**
 * s25-humanities-foundations.test.ts — فحوصات دفعة المحتوى الإنساني للصف الثالث الثانوي.
 *
 * يفحص ملفات content/school/humanities/ بالقواعد الست الملزمة للمهمة:
 *  1) الملفات الأربعة تُقرأ وتحمل الشكل العام (subject / gradeLabelAr / units).
 *  2) لا تكرار في unit.slug أو lesson.slug أو question.id داخل الملف الواحد.
 *  3) كل سؤال له 4 خيارات و correctIndex بين 0 و 3.
 *  4) كل درس يحمل quickSummaryAr و examLinkAr و teacherTrickAr غير فارغة.
 *  5) كل درس فيه سؤال challenge-98 واحد على الأقل.
 *  6) كل ملف يحمل status: "draft-needs-teacher-review".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const HUMANITIES_DIR = join(HERE, "..", "content", "school", "humanities");

const FILES = [
  { file: "arabic-g12.json", subject: "arabic" },
  { file: "english-g12.json", subject: "english" },
  { file: "french-g12.json", subject: "french" },
  { file: "history-g12.json", subject: "history" },
] as const;

type Lesson = {
  slug: string;
  titleAr: string;
  quickSummaryAr?: string;
  examLinkAr?: string;
  teacherTrickAr?: string;
  questions?: Question[];
};
type Question = {
  id: string;
  difficulty: string;
  promptAr: string;
  options: string[];
  correctIndex: number;
  explanationAr: string;
};
type Unit = { slug: string; titleAr: string; lessons: Lesson[] };
type ContentDoc = {
  subject: string;
  gradeLabelAr: string;
  status: string;
  units: Unit[];
};

function loadDoc(file: string): ContentDoc {
  return JSON.parse(
    readFileSync(join(HUMANITIES_DIR, file), "utf-8"),
  ) as ContentDoc;
}

const docs = FILES.map(({ file, subject }) => ({
  file,
  subject,
  data: loadDoc(file),
}));

describe("S25 humanities foundations", () => {
  it("the four JSON files parse with the required top-level shape", () => {
    for (const { file, subject, data } of docs) {
      expect(data.subject, `${file}: subject`).toBe(subject);
      expect(data.gradeLabelAr, `${file}: gradeLabelAr`).toBe(
        "الصف الثالث الثانوي",
      );
      expect(Array.isArray(data.units), `${file}: units array`).toBe(true);
      expect(data.units.length, `${file}: 4-6 units`).toBeGreaterThanOrEqual(4);
      expect(data.units.length, `${file}: max 6 units`).toBeLessThanOrEqual(6);
      for (const unit of data.units) {
        expect(
          unit.lessons.length,
          `${file}/${unit.slug}: 2-3 lessons per unit`,
        ).toBeGreaterThanOrEqual(2);
        expect(
          unit.lessons.length,
          `${file}/${unit.slug}: max 3 lessons per unit`,
        ).toBeLessThanOrEqual(3);
        for (const lesson of unit.lessons) {
          const count = lesson.questions?.length ?? 0;
          expect(
            count,
            `${file}/${unit.slug}/${lesson.slug}: 3-5 questions per lesson`,
          ).toBeGreaterThanOrEqual(3);
          expect(count).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it("has no duplicate unit slugs, lesson slugs, or question ids", () => {
    for (const { file, data } of docs) {
      const unitSlugs = data.units.map((u) => u.slug);
      expect(
        new Set(unitSlugs).size,
        `${file}: unique unit slugs`,
      ).toBe(unitSlugs.length);

      const lessonSlugs = data.units.flatMap((u) => u.lessons.map((l) => l.slug));
      expect(
        new Set(lessonSlugs).size,
        `${file}: unique lesson slugs`,
      ).toBe(lessonSlugs.length);

      const questionIds = data.units
        .flatMap((u) => u.lessons)
        .flatMap((l) => (l.questions ?? []).map((q) => q.id));
      expect(
        new Set(questionIds).size,
        `${file}: unique question ids`,
      ).toBe(questionIds.length);
    }
  });

  it("gives every question exactly 4 options and a valid correctIndex", () => {
    for (const { file, data } of docs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          for (const q of lesson.questions ?? []) {
            expect(
              q.options?.length,
              `${file}:${q.id} options count`,
            ).toBe(4);
            expect(
              q.correctIndex,
              `${file}:${q.id} correctIndex range`,
            ).toBeGreaterThanOrEqual(0);
            expect(q.correctIndex).toBeLessThan(4);
          }
        }
      }
    }
  });

  it("gives every lesson quickSummaryAr, examLinkAr and teacherTrickAr", () => {
    for (const { file, data } of docs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          expect(
            (lesson.quickSummaryAr ?? "").trim().length,
            `${file}:${lesson.slug} quickSummaryAr`,
          ).toBeGreaterThan(0);
          expect(
            (lesson.examLinkAr ?? "").trim().length,
            `${file}:${lesson.slug} examLinkAr`,
          ).toBeGreaterThan(0);
          expect(
            (lesson.teacherTrickAr ?? "").trim().length,
            `${file}:${lesson.slug} teacherTrickAr`,
          ).toBeGreaterThan(0);
        }
      }
    }
  });

  it("gives every lesson at least one challenge-98 question", () => {
    for (const { file, data } of docs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          const challenges = (lesson.questions ?? []).filter(
            (q) => q.difficulty === "challenge-98",
          );
          expect(
            challenges.length,
            `${file}:${lesson.slug} challenge-98 present`,
          ).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("labels every file draft-needs-teacher-review", () => {
    for (const { file, data } of docs) {
      expect(data.status, `${file}: status`).toBe(
        "draft-needs-teacher-review",
      );
    }
  });
});
