/**
 * s27-chem-math-voice-and-archetypes.test.ts — فحوصات دفعة S27:
 *  1) صحة JSON للملفات التسعة (كيمياء + رياضيات) والملفين الجديدين (بنك الأفكار).
 *  2) عدم تكرار id أو promptAr داخل كل ملف وعبر الملفات.
 *  3) عدم وجود النص "98%" في أي ملف من دفعة S27.
 *  4) options.length === 4 و 0 <= correctIndex < 4 في كل سؤال.
 *  5) وجود simpleSolutionAr و deepBreakdown.stepByStepAr و deepBreakdown.examTrapAr في كل فكرة مسألة.
 *  6) صوت المدرس المصري في الملفات التسعة: أول سطر deepExplanationAr «الخلاصة في سطرين» + سطرا الامتحان والتريكة في النهاية.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHOOL = join(HERE, "..", "content", "school");
const CHEM = join(SCHOOL, "chemistry");
const MATH = join(SCHOOL, "math");
const ARCH = join(SCHOOL, "question-archetypes");

const VOICE_FIRST = "الخلاصة في سطرين:";
const VOICE_EXAM = "ده بيجي في الامتحان إزاي؟";
const VOICE_TRICK = "تريكة المدرس (الفخ اللي بيسقّط):";
const CT_PREFIX = "تحدي المتفوقين:";
const DIFFS = new Set(["foundation", "exam", "challenge-top"]);
const ARCHETYPES = new Set([
  "direct", "inverse", "ratio", "graph", "condition-change",
  "cross-concept", "unit-trap", "spot-the-error", "challenge-top",
]);

type Question = {
  id: string;
  difficulty: string;
  promptAr: string;
  options: string[];
  correctIndex: number;
  explanationAr?: string;
};
type Lesson = {
  slug: string;
  titleAr?: string;
  quickSummaryAr?: string;
  deepExplanationAr?: string[];
  examLinkAr?: string;
  teacherTrickAr?: string;
  questions?: Question[];
};
type Unit = { slug: string; titleAr?: string; lessons: Lesson[] };
type ContentDoc = {
  subject: string;
  gradeLabelAr: string;
  status: string;
  units: Unit[];
};
type Breakdown = {
  stepByStepAr?: string[];
  shortcutAr?: string;
  examTrapAr?: string;
};
type Archetype = {
  id: string;
  groupSlug: string;
  archetype: string;
  difficulty: string;
  promptAr: string;
  options: string[];
  correctIndex: number;
  simpleSolutionAr?: string;
  deepBreakdown?: Breakdown;
};
type ArchetypeDoc = {
  gradeLabelAr: string;
  status: string;
  archetypes: Archetype[];
};

const CONTENT_FILES = [
  { file: "chemical-analysis.json", subject: "chemistry", dir: CHEM },
  { file: "chemical-equilibrium.json", subject: "chemistry", dir: CHEM },
  { file: "electrochemistry.json", subject: "chemistry", dir: CHEM },
  { file: "organic-chemistry.json", subject: "chemistry", dir: CHEM },
  { file: "transition-elements.json", subject: "chemistry", dir: CHEM },
  { file: "algebra.json", subject: "math", dir: MATH },
  { file: "calculus.json", subject: "math", dir: MATH },
  { file: "geometry.json", subject: "math", dir: MATH },
  { file: "mechanics-math.json", subject: "math", dir: MATH },
] as const;

const ARCHETYPE_FILES = [
  { file: "chemistry-archetypes.json", dir: ARCH, expected: 25, groups: 5 },
  { file: "math-archetypes.json", dir: ARCH, expected: 24, groups: 4 },
] as const;

function loadRaw(dir: string, file: string): string {
  return readFileSync(join(dir, file), "utf-8");
}

const contentDocs = CONTENT_FILES.map((entry) => ({
  ...entry,
  raw: loadRaw(entry.dir, entry.file),
  data: JSON.parse(loadRaw(entry.dir, entry.file)) as ContentDoc,
}));

const archetypeDocs = ARCHETYPE_FILES.map((entry) => ({
  ...entry,
  raw: loadRaw(entry.dir, entry.file),
  data: JSON.parse(loadRaw(entry.dir, entry.file)) as ArchetypeDoc,
}));

describe("S27 content files (9 files) — structure & voice", () => {
  it("all nine files parse with subject / gradeLabelAr / status / units", () => {
    for (const { file, subject, data } of contentDocs) {
      expect(data.subject, `${file}: subject`).toBe(subject);
      expect(data.gradeLabelAr, `${file}: gradeLabelAr`).toBe("الصف الثالث الثانوي");
      expect(data.status, `${file}: status`).toBe("draft-needs-teacher-review");
      expect(Array.isArray(data.units), `${file}: units array`).toBe(true);
      expect(data.units.length, `${file}: units count`).toBeGreaterThanOrEqual(4);
    }
  });

  it("no duplicate slug or question id or promptAr inside each file", () => {
    for (const { file, data } of contentDocs) {
      const unitSlugs: string[] = [];
      const lessonSlugs: string[] = [];
      const ids: string[] = [];
      const prompts: string[] = [];
      for (const unit of data.units) {
        unitSlugs.push(unit.slug);
        for (const lesson of unit.lessons) {
          lessonSlugs.push(lesson.slug);
          for (const q of lesson.questions ?? []) {
            ids.push(q.id);
            prompts.push(q.promptAr);
          }
        }
      }
      expect(new Set(unitSlugs).size, `${file}: unique unit slugs`).toBe(unitSlugs.length);
      expect(new Set(lessonSlugs).size, `${file}: unique lesson slugs`).toBe(lessonSlugs.length);
      expect(new Set(ids).size, `${file}: unique question ids`).toBe(ids.length);
      expect(new Set(prompts).size, `${file}: unique promptAr`).toBe(prompts.length);
    }
  });

  it("every question has 4 options and a valid correctIndex", () => {
    for (const { file, data } of contentDocs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          for (const q of lesson.questions ?? []) {
            expect(q.options.length, `${file}:${q.id} options`).toBe(4);
            expect(q.correctIndex, `${file}:${q.id} correctIndex`).toBeGreaterThanOrEqual(0);
            expect(q.correctIndex, `${file}:${q.id} correctIndex`).toBeLessThan(4);
            expect(String(q.explanationAr ?? "").trim(), `${file}:${q.id} explanationAr`).not.toBe("");
            expect(DIFFS.has(q.difficulty), `${file}:${q.id} difficulty`).toBe(true);
          }
        }
      }
    }
  });

  it("every lesson carries the Egyptian teacher voice markers", () => {
    for (const { file, data } of contentDocs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          const dep = lesson.deepExplanationAr ?? [];
          expect(dep.length, `${file}:${lesson.slug} deepExplanationAr`).toBeGreaterThan(2);
          expect(dep[0].startsWith(VOICE_FIRST), `${file}:${lesson.slug} first line`).toBe(true);
          const joined = dep.join(" ||| ");
          expect(joined.includes(VOICE_EXAM), `${file}:${lesson.slug} exam line`).toBe(true);
          expect(joined.includes(VOICE_TRICK), `${file}:${lesson.slug} trick line`).toBe(true);
          expect(dep[dep.length - 1].startsWith(VOICE_TRICK), `${file}:${lesson.slug} trick last`).toBe(true);
          for (const key of ["quickSummaryAr", "examLinkAr", "teacherTrickAr"] as const) {
            expect(String(lesson[key] ?? "").trim(), `${file}:${lesson.slug} ${key}`).not.toBe("");
          }
        }
      }
    }
  });

  it("every lesson includes at least one challenge-top question with the proper prefix", () => {
    for (const { file, data } of contentDocs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          const top = (lesson.questions ?? []).filter((q) => q.difficulty === "challenge-top");
          expect(top.length, `${file}:${lesson.slug} challenge-top count`).toBeGreaterThanOrEqual(1);
          for (const q of top) {
            expect(q.promptAr.startsWith(CT_PREFIX), `${file}:${q.id} challenge-top prefix`).toBe(true);
          }
        }
      }
    }
  });

  it("no forbidden 98% ratio text in any S27 content file", () => {
    for (const { file, raw } of contentDocs) {
      expect(raw.includes("98%"), `${file}: 98% must not appear`).toBe(false);
    }
  });
});

describe("S27 question-archetype banks (2 new files)", () => {
  it("banks parse with status and expected counts per group", () => {
    for (const { file, data, expected, groups } of archetypeDocs) {
      expect(data.status, `${file}: status`).toBe("draft-needs-teacher-review");
      expect(data.gradeLabelAr, `${file}: gradeLabelAr`).toBe("الصف الثالث الثانوي");
      expect(data.archetypes.length, `${file}: archetype count`).toBe(expected);
      const byGroup = new Map<string, number>();
      for (const a of data.archetypes) {
        byGroup.set(a.groupSlug, (byGroup.get(a.groupSlug) ?? 0) + 1);
      }
      expect(byGroup.size, `${file}: number of groups`).toBe(groups);
      for (const [group, count] of byGroup) {
        expect(count, `${file}:${group} count`).toBe(expected / groups);
      }
    }
  });

  it("every archetype has 4 options, valid correctIndex, and the two-layer solution", () => {
    for (const { file, data } of archetypeDocs) {
      for (const a of data.archetypes) {
        expect(a.options.length, `${file}:${a.id} options`).toBe(4);
        expect(a.correctIndex, `${file}:${a.id} correctIndex`).toBeGreaterThanOrEqual(0);
        expect(a.correctIndex, `${file}:${a.id} correctIndex`).toBeLessThan(4);
        expect(ARCHETYPES.has(a.archetype), `${file}:${a.id} archetype enum`).toBe(true);
        expect(DIFFS.has(a.difficulty), `${file}:${a.id} difficulty enum`).toBe(true);
        expect(String(a.simpleSolutionAr ?? "").trim(), `${file}:${a.id} simpleSolutionAr`).not.toBe("");
        const steps = a.deepBreakdown?.stepByStepAr ?? [];
        expect(Array.isArray(steps), `${file}:${a.id} stepByStepAr array`).toBe(true);
        expect(steps.length, `${file}:${a.id} stepByStepAr count`).toBeGreaterThanOrEqual(2);
        expect(String(a.deepBreakdown?.shortcutAr ?? "").trim(), `${file}:${a.id} shortcutAr`).not.toBe("");
        expect(String(a.deepBreakdown?.examTrapAr ?? "").trim(), `${file}:${a.id} examTrapAr`).not.toBe("");
      }
    }
  });

  it("every group has at least two challenge-top archetypes with the proper form", () => {
    for (const { file, data } of archetypeDocs) {
      const byGroup = new Map<string, number>();
      for (const a of data.archetypes) {
        if (a.difficulty === "challenge-top") {
          byGroup.set(a.groupSlug, (byGroup.get(a.groupSlug) ?? 0) + 1);
          expect(a.archetype, `${file}:${a.id} challenge-top archetype`).toBe("challenge-top");
          expect(a.promptAr.startsWith(CT_PREFIX), `${file}:${a.id} challenge-top prefix`).toBe(true);
        }
      }
      for (const [group, count] of byGroup) {
        expect(count, `${file}:${group} challenge-top count`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("no duplicate id or promptAr inside the archetype banks", () => {
    for (const { file, data } of archetypeDocs) {
      const ids = data.archetypes.map((a) => a.id);
      const prompts = data.archetypes.map((a) => a.promptAr);
      expect(new Set(ids).size, `${file}: unique ids`).toBe(ids.length);
      expect(new Set(prompts).size, `${file}: unique promptAr`).toBe(prompts.length);
    }
  });

  it("no forbidden 98% ratio text in any archetype bank", () => {
    for (const { file, raw } of archetypeDocs) {
      expect(raw.includes("98%"), `${file}: 98% must not appear`).toBe(false);
    }
  });
});

describe("S27 global integrity across the eleven files", () => {
  it("no duplicate promptAr across all questions and archetypes", () => {
    const prompts: string[] = [];
    for (const { data } of contentDocs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          for (const q of lesson.questions ?? []) prompts.push(q.promptAr);
        }
      }
    }
    for (const { data } of archetypeDocs) {
      for (const a of data.archetypes) prompts.push(a.promptAr);
    }
    expect(new Set(prompts).size, "global unique promptAr").toBe(prompts.length);
  });

  it("no duplicate question id across all files", () => {
    const ids: string[] = [];
    for (const { data } of contentDocs) {
      for (const unit of data.units) {
        for (const lesson of unit.lessons) {
          for (const q of lesson.questions ?? []) ids.push(q.id);
        }
      }
    }
    for (const { data } of archetypeDocs) {
      for (const a of data.archetypes) ids.push(a.id);
    }
    expect(new Set(ids).size, "global unique ids").toBe(ids.length);
  });
});
