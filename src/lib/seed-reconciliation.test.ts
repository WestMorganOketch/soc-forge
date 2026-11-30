import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { prepareIntermediateReseed, type StaleModuleStore } from "../../scripts/seed-reconciliation";

const pathId = "00000000-0000-4000-8000-000000000001";

async function createStore(db: PGlite): Promise<StaleModuleStore> {
  return {
    async listModules(id) {
      const { rows } = await db.query<{ id: string; slug: string }>(
        "select id, slug from modules where path_id = $1",
        [id],
      );
      return rows;
    },
    async retireLessons(moduleId) {
      await db.query("update lessons set published = false where module_id = $1", [moduleId]);
    },
    async retireLabs(moduleId) {
      await db.query("update labs set published = false where module_id = $1", [moduleId]);
    },
    async retireModule(moduleId) {
      await db.query("update modules set published = false, week_number = null where id = $1", [moduleId]);
    },
  };
}

describe("Intermediate seed reconciliation", () => {
  it("can seed twice over the legacy eight-week catalog without changing retained progress or artifacts", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create table modules (
          id uuid primary key,
          path_id uuid not null,
          slug text not null,
          published boolean not null default true,
          week_number integer
        );
        create unique index modules_path_week_unique
          on modules(path_id, week_number) where week_number is not null;
        create table lessons (
          id uuid primary key,
          module_id uuid not null references modules(id),
          published boolean not null default true
        );
        create table labs (
          id uuid primary key,
          module_id uuid not null references modules(id),
          published boolean not null default true
        );
        create table lesson_progress (
          lesson_id uuid not null references lessons(id),
          learner_id uuid not null,
          primary key (lesson_id, learner_id)
        );
        create table artifact_submissions (
          lab_id uuid not null references labs(id),
          submission_id uuid primary key
        );
      `);

      for (let week = 1; week <= 8; week += 1) {
        const rootId = `00000000-0000-4000-8000-${String(week).padStart(12, "0")}`;
        const childId = `00000000-0000-4000-8000-${String(week + 10).padStart(12, "0")}`;
        const lessonId = `00000000-0000-4000-8000-${String(week + 20).padStart(12, "0")}`;
        const labId = `00000000-0000-4000-8000-${String(week + 30).padStart(12, "0")}`;
        await db.query(
          "insert into modules (id, path_id, slug, week_number) values ($1, $2, $3, $4), ($5, $2, $6, null)",
          [
          rootId,
          pathId,
          `legacy-week-${week}`,
          week,
          childId,
          `legacy-week-${week}-core`,
          ],
        );
        await db.query("insert into lessons (id, module_id) values ($1, $2)", [lessonId, childId]);
        await db.query("insert into labs (id, module_id) values ($1, $2)", [labId, childId]);
        await db.query("insert into lesson_progress (lesson_id, learner_id) values ($1, $2)", [
          lessonId,
          pathId,
        ]);
        await db.query("insert into artifact_submissions (lab_id, submission_id) values ($1, $2)", [
          labId,
          `00000000-0000-4000-8000-${String(week + 40).padStart(12, "0")}`,
        ]);
      }

      const store = await createStore(db);
      const runSeed = async () => {
        await prepareIntermediateReseed(pathId, store);
        for (let week = 1; week <= 12; week += 1) {
          const suffix = String(week).padStart(12, "0");
          const rootId = `10000000-0000-4000-8000-${suffix}`;
          const coreId = `20000000-0000-4000-8000-${suffix}`;
          const lessonId = `30000000-0000-4000-8000-${suffix}`;
          const labId = `40000000-0000-4000-8000-${suffix}`;
          await db.query(
            `insert into modules (id, path_id, slug, published, week_number)
             values ($1, $2, $3, true, $4), ($5, $2, $6, true, null)
             on conflict (id) do update set slug = excluded.slug, published = true, week_number = excluded.week_number`,
            [rootId, pathId, `intermediate-week-${week}`, week, coreId, `intermediate-week-${week}-core`],
          );
          await db.query(
            `insert into lessons (id, module_id, published) values ($1, $2, true)
             on conflict (id) do update set module_id = excluded.module_id, published = true`,
            [lessonId, coreId],
          );
          await db.query(
            `insert into labs (id, module_id, published) values ($1, $2, true)
             on conflict (id) do update set module_id = excluded.module_id, published = true`,
            [labId, coreId],
          );
        }
      };

      await runSeed();
      const firstSnapshot = await db.query(
        `select 'module' as kind, id::text, slug as label, published from modules
         union all
         select 'lesson', id::text, module_id::text, published from lessons
         union all
         select 'lab', id::text, module_id::text, published from labs
         order by kind, id`,
      );
      await runSeed();
      const secondSnapshot = await db.query(
        `select 'module' as kind, id::text, slug as label, published from modules
         union all
         select 'lesson', id::text, module_id::text, published from lessons
         union all
         select 'lab', id::text, module_id::text, published from labs
         order by kind, id`,
      );

      expect(secondSnapshot.rows).toEqual(firstSnapshot.rows);
      const { rows: retainedReferences } = await db.query(
        `select
          (select count(*)::int from lesson_progress) as progress_count,
          (select count(*)::int from artifact_submissions) as artifact_count`,
      );
      expect(retainedReferences).toEqual([{ progress_count: 8, artifact_count: 8 }]);
      const { rows: publishedLegacy } = await db.query(
        `select count(*)::int as count
         from modules where slug like 'legacy-%' and published`,
      );
      expect(publishedLegacy).toEqual([{ count: 0 }]);
      const { rows: activeWeekCount } = await db.query(
        `select count(*)::int as count
         from modules where path_id = $1 and slug like 'intermediate-week-%'
           and published and week_number is not null`,
        [pathId],
      );
      expect(activeWeekCount).toEqual([{ count: 12 }]);
    } finally {
      await db.close();
    }
  });

  it("does nothing when a fresh path has no modules to retire", async () => {
    const db = new PGlite();
    try {
      await db.exec("create table modules (id uuid primary key, path_id uuid, slug text, published boolean, week_number integer)");
      await expect(prepareIntermediateReseed(pathId, await createStore(db))).resolves.toBeUndefined();
    } finally {
      await db.close();
    }
  });
});
