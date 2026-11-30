import { describe, expect, it } from "vitest";
import { coursePaths, hintsForLab, questionsForLab, recordsForLab } from "../../scripts/course-content";

describe("published course catalog", () => {
  it("contains both complete catalog paths with the required week, lesson, and lab counts", () => {
    expect(coursePaths.map((path) => path.slug)).toEqual([
      "soc-foundations",
      "soc-analyst-intermediate",
    ]);

    const [foundations, intermediate] = coursePaths;
    expect(foundations?.modules).toHaveLength(8);
    expect(intermediate?.modules).toHaveLength(12);
    expect(foundations?.modules.reduce((count, module) => count + module.lessons.length, 0)).toBeGreaterThanOrEqual(24);
    expect(intermediate?.modules.reduce((count, module) => count + module.lessons.length, 0)).toBeGreaterThanOrEqual(24);
    expect(foundations?.modules.reduce((count, module) => count + module.labs.length, 0)).toBe(12);
    expect(intermediate?.modules.reduce((count, module) => count + module.labs.length, 0)).toBe(14);
    expect(intermediate?.modules.map((module) => module.weekNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const capstoneSubmissionLab = intermediate?.modules.flatMap((module) => module.labs)
      .find((lab) => lab.slug === "capstone-scope-and-response");
    expect(capstoneSubmissionLab?.submissionRequired).toBe(true);

    for (const path of coursePaths) {
      for (const moduleSeed of path.modules) {
        expect(moduleSeed.lessons.length, `${path.slug}/${moduleSeed.slug} lessons`).toBeGreaterThanOrEqual(path.slug === "soc-analyst-intermediate" ? 1 : 3);
        expect(moduleSeed.title.length).toBeGreaterThan(5);
        expect(moduleSeed.summary.length).toBeGreaterThan(30);
        for (const lesson of moduleSeed.lessons) {
          expect(lesson.body.length, lesson.title).toBeGreaterThan(400);
          expect(lesson.checkpoint.prompt.length, lesson.title).toBeGreaterThan(20);
          expect(lesson.checkpoint.options).toHaveLength(3);
          expect(lesson.checkpoint.options.some((option) => option.id === lesson.checkpoint.correctOptionId)).toBe(true);
        }
      }
    }
  });

  it("provides unique, safe synthetic datasets and graded questions for every lab", () => {
    for (const path of coursePaths) {
      const labSlugs = new Set<string>();
      for (const moduleSeed of path.modules) {
        for (const lab of moduleSeed.labs) {
          expect(labSlugs.has(lab.slug), `${path.slug}/${lab.slug}`).toBe(false);
          labSlugs.add(lab.slug);
          expect(lab.attackIds.every((id) => /^T\d{4}(?:\.\d{3})?$/.test(id))).toBe(true);
          expect(["192.0.2.", "198.51.100.", "203.0.113."].some((prefix) => lab.sourceIp.startsWith(prefix))).toBe(true);

          const records = recordsForLab(lab);
          const questions = questionsForLab(lab);
          const hints = hintsForLab(lab);
          expect(records).toHaveLength(5);
          expect(new Set(records.map((record) => record.record_id)).size).toBe(5);
          expect(records.filter((record) => record.classification === "indicator")).toHaveLength(2);
          expect(questions).toHaveLength(6);
          expect(hints).toHaveLength(2);
          expect(records.some((record) =>
            Object.keys(record).some((field) => /answer|salt|hash/i.test(field)),
          )).toBe(false);
        }
      }
    }
  });
});
