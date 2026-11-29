import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const migrationDir = join(process.cwd(), "supabase", "migrations");
const ids = {
  learner: "00000000-0000-4000-8000-000000000301",
  otherLearner: "00000000-0000-4000-8000-000000000302",
  facilitator: "00000000-0000-4000-8000-000000000303",
  otherFacilitator: "00000000-0000-4000-8000-000000000304",
  admin: "00000000-0000-4000-8000-000000000305",
  path: "00000000-0000-4000-8000-000000000311",
  otherPath: "00000000-0000-4000-8000-000000000312",
  ownDraftPath: "00000000-0000-4000-8000-000000000313",
  module: "00000000-0000-4000-8000-000000000321",
  submodule: "00000000-0000-4000-8000-000000000322",
  lesson: "00000000-0000-4000-8000-000000000331",
  checkpointOne: "00000000-0000-4000-8000-000000000332",
  checkpointTwo: "00000000-0000-4000-8000-000000000333",
  checkpointThree: "00000000-0000-4000-8000-000000000334",
  lab: "00000000-0000-4000-8000-000000000341",
  question: "00000000-0000-4000-8000-000000000351",
  solution: "00000000-0000-4000-8000-000000000352",
  cohort: "00000000-0000-4000-8000-000000000361",
  overrideCohort: "00000000-0000-4000-8000-000000000362",
  artifactSubmission: "00000000-0000-4000-8000-000000000364",
  weekTwoModule: "00000000-0000-4000-8000-000000000371",
  weekTwoLesson: "00000000-0000-4000-8000-000000000372",
};

const db = new PGlite({ extensions: { pgcrypto } });

async function applyPendingMigrations() {
  await db.exec(`create table if not exists public.pglite_migration_ledger (
    filename text primary key,
    applied_at timestamptz not null default now()
  )`);
  const files = (await readdir(migrationDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const filename of files) {
    const alreadyApplied = await db.query(
      "select 1 from public.pglite_migration_ledger where filename = $1",
      [filename],
    );
    if (alreadyApplied.rows.length) continue;
    await db.exec("begin");
    try {
      await db.exec(await readFile(join(migrationDir, filename), "utf8"));
      await db.query("insert into public.pglite_migration_ledger(filename) values ($1)", [filename]);
      await db.exec("commit");
    } catch (error) {
      await db.exec("rollback");
      throw new Error(`Migration ${filename} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

async function asRole<T extends Record<string, unknown> = Record<string, unknown>>(
  role: "authenticated" | "service_role",
  userId: string,
  query: string,
) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query(
      "select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [role, userId],
    );
    return await db.query<T>(query);
  } finally {
    await db.exec("rollback");
  }
}

async function asRoleAndCommit<T extends Record<string, unknown> = Record<string, unknown>>(
  role: "authenticated" | "service_role",
  userId: string,
  query: string,
) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query(
      "select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [role, userId],
    );
    const result = await db.query<T>(query);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

async function asRoleExec(role: "authenticated" | "service_role", userId: string, sql: string) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query(
      "select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [role, userId],
    );
    await db.exec(sql);
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

async function asPrivilegedClaimExec(userId: string, sql: string) {
  await db.exec("begin");
  try {
    await db.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', $1, true)",
      [userId],
    );
    await db.exec(sql);
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

async function seedFixtures() {
  await db.exec(`
    insert into auth.users (id, aud, role, email, raw_user_meta_data)
    values
      ('${ids.learner}', 'authenticated', 'authenticated', 'learner@local.test', '{"username":"pglite_learner"}'),
      ('${ids.otherLearner}', 'authenticated', 'authenticated', 'learner2@local.test', '{"username":"pglite_learner2"}'),
      ('${ids.facilitator}', 'authenticated', 'authenticated', 'facilitator@local.test', '{"username":"pglite_fac"}'),
      ('${ids.otherFacilitator}', 'authenticated', 'authenticated', 'facilitator2@local.test', '{"username":"pglite_fac2"}'),
      ('${ids.admin}', 'authenticated', 'authenticated', 'admin@local.test', '{"username":"pglite_admin"}');

    select set_config('request.jwt.claim.role', 'service_role', true);
    update public.profiles set role = 'facilitator'
    where id in ('${ids.facilitator}', '${ids.otherFacilitator}');
    update public.profiles set role = 'admin' where id = '${ids.admin}';

    insert into public.learning_paths
      (id, slug, title, description, published, author_id, review_status)
    values
      ('${ids.path}', 'pglite-path', 'PGlite Test Path', 'Synthetic local fixture.', true, '${ids.facilitator}', 'published'),
      ('${ids.otherPath}', 'pglite-private', 'Other facilitator draft', 'Private fixture.', false, '${ids.otherFacilitator}', 'draft'),
      ('${ids.ownDraftPath}', 'pglite-own-draft', 'Own facilitator draft', 'Private fixture.', false, '${ids.facilitator}', 'draft');
    insert into public.modules (id, path_id, slug, title, published, author_id, review_status, week_number)
    values ('${ids.module}', '${ids.path}', 'pglite-module', 'PGlite Module', true, '${ids.facilitator}', 'published', 1);
    insert into public.modules (id, path_id, slug, title, published, author_id, review_status, parent_module_id)
    values ('${ids.submodule}', '${ids.path}', 'pglite-submodule', 'PGlite Submodule', true, '${ids.facilitator}', 'published', '${ids.module}');
    insert into public.modules (id, path_id, slug, title, published, author_id, review_status, week_number)
    values ('${ids.weekTwoModule}', '${ids.path}', 'pglite-week-two', 'PGlite Week Two', true, '${ids.facilitator}', 'published', 2);
    insert into public.lessons (id, module_id, slug, title, body_markdown, published, author_id, review_status)
    values ('${ids.lesson}', '${ids.submodule}', 'pglite-lesson', 'PGlite Lesson', '## First section

Synthetic lesson content with enough detail for a local gate test.

## Second section

The second section explains the same safe, defensive workflow.', true, '${ids.facilitator}', 'published');
    delete from public.lesson_checkpoint_questions where lesson_id = '${ids.lesson}';
    insert into public.lesson_checkpoint_questions (id, lesson_id, prompt, options, display_order)
    values
      ('${ids.checkpointOne}', '${ids.lesson}', 'Which option is correct?', '[{"id":"yes","text":"Correct"},{"id":"no","text":"Incorrect"}]', 1),
      ('${ids.checkpointTwo}', '${ids.lesson}', 'Which option is correct?', '[{"id":"yes","text":"Correct"},{"id":"no","text":"Incorrect"}]', 2),
      ('${ids.checkpointThree}', '${ids.lesson}', 'Which option is correct?', '[{"id":"yes","text":"Correct"},{"id":"no","text":"Incorrect"}]', 3);
    insert into public.labs (id, module_id, slug, title, scenario, dataset_path, published, points, author_id, review_status, submission_required)
    values ('${ids.lab}', '${ids.module}', 'pglite-lab', 'PGlite Lab', 'Fixture scenario.', 'facilitators/${ids.facilitator}/${ids.lab}/dataset.json', true, 100, '${ids.facilitator}', 'published', true);
    insert into public.lab_questions (id, lab_id, prompt, answer_type, author_id, review_status)
    values ('${ids.question}', '${ids.lab}', 'Which synthetic indicator is present?', 'exact', '${ids.facilitator}', 'published');
    insert into public.lab_solutions (id, lab_id, solution_markdown, author_id, review_status)
    values ('${ids.solution}', '${ids.lab}', 'Private draft solution.', '${ids.facilitator}', 'draft');
    insert into public.cohorts (id, owner_id, title, invite_code)
    values ('${ids.cohort}', '${ids.facilitator}', 'PGlite Cohort', 'PGLITECOHORT');
    insert into public.cohort_members (cohort_id, user_id)
    values ('${ids.cohort}', '${ids.learner}');
    insert into public.cohort_assignments (cohort_id, lab_id)
    values ('${ids.cohort}', '${ids.lab}');

    insert into public.lesson_progress (user_id, lesson_id, completed_at)
    values ('${ids.learner}', '${ids.lesson}', now()), ('${ids.otherLearner}', '${ids.lesson}', now());
    insert into public.lab_attempts (user_id, lab_id, question_id, answer_digest, correct)
    values ('${ids.learner}', '${ids.lab}', '${ids.question}', decode(repeat('00', 32), 'hex'), false);
    insert into public.lab_solves (user_id, lab_id, points_awarded)
    values ('${ids.learner}', '${ids.lab}', 100);
  `);
  for (const questionId of [ids.checkpointOne, ids.checkpointTwo, ids.checkpointThree]) {
    await asRoleAndCommit(
      "service_role",
      ids.facilitator,
      `select public.store_lesson_checkpoint_answer('${questionId}', 'yes')`,
    );
  }
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create schema extensions;
    create table auth.users (
      id uuid primary key,
      aud text,
      role text,
      email text,
      raw_app_meta_data jsonb not null default '{}',
      raw_user_meta_data jsonb not null default '{}',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null,
      name text not null
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
  `);
  await applyPendingMigrations();
  await db.exec(await readFile(
    join(migrationDir, "202612030001_lesson_completion_gates.sql"),
    "utf8",
  ));
  await seedFixtures();
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe("PGlite Supabase migration verification", () => {
  it("applies every migration once and skips applied files on repeat runs", async () => {
    const files = (await readdir(migrationDir)).filter((file) => file.endsWith(".sql"));
    await applyPendingMigrations();
    const result = await db.query<{ count: number }>("select count(*)::int as count from public.pglite_migration_ledger");
    expect(result.rows[0]?.count).toBe(files.length);
    const badges = await db.query<{ count: number }>("select count(*)::int as count from public.badges where slug = 'first-solve'");
    const badgeCount = await db.query<{ count: number }>("select count(*)::int as count from public.badges");
    const ranks = await db.query<{ count: number }>("select count(*)::int as count from public.ranks");
    expect(badges.rows[0]?.count).toBe(1);
    expect(badgeCount.rows[0]?.count).toBe(3);
    expect(ranks.rows[0]?.count).toBe(6);
  });

  it("ensures every authored lesson has a checkpoint without exposing its answer", async () => {
    const checkpoints = await db.query<{ lesson_count: number; checkpoint_count: number; missing_keys: number }>(`
      select
        (select count(*)::int from public.lessons where id = '${ids.lesson}') as lesson_count,
        (select count(distinct lesson_id)::int from public.lesson_checkpoint_questions
          where lesson_id = '${ids.lesson}') as checkpoint_count,
        (select count(*)::int from public.lesson_checkpoint_questions q
          left join private.lesson_checkpoint_keys k on k.question_id = q.id
          where q.lesson_id = '${ids.lesson}' and k.question_id is null) as missing_keys
    `);
    expect(checkpoints.rows[0]).toEqual({ lesson_count: 1, checkpoint_count: 1, missing_keys: 0 });
  });

  it("grants server-role table access without disabling RLS", async () => {
    const result = await db.query<{
      public_select: boolean;
      private_select: boolean;
      public_rls: boolean;
      private_rls: boolean;
    }>(`
      select
        has_table_privilege('service_role', 'public.learning_paths', 'select') as public_select,
        has_table_privilege('service_role', 'private.answer_keys', 'select') as private_select,
        (select relrowsecurity from pg_class where oid = 'public.learning_paths'::regclass) as public_rls,
        (select relrowsecurity from pg_class where oid = 'private.answer_keys'::regclass) as private_rls
    `);
    expect(result.rows[0]).toEqual({
      public_select: true,
      private_select: true,
      public_rls: true,
      private_rls: true,
    });
  });

  it("enables row-level security on every application table", async () => {
    const result = await db.query<{ schema_name: string; table_name: string }>(`
      select n.nspname as schema_name, c.relname as table_name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private')
        and c.relkind = 'r'
        and c.relname <> 'pglite_migration_ledger'
        and not c.relrowsecurity
      order by n.nspname, c.relname
    `);
    expect(result.rows).toEqual([]);
  });

  it("enforces learner, facilitator, and admin content and cohort RLS", async () => {
    const learnerPaths = await asRole("authenticated", ids.learner, "select id from public.learning_paths");
    expect(learnerPaths.rows.map((row) => row.id)).toContain(ids.path);
    expect(learnerPaths.rows.map((row) => row.id)).not.toContain(ids.otherPath);

    const facilitatorPaths = await asRole("authenticated", ids.facilitator, "select id from public.learning_paths");
    expect(facilitatorPaths.rows.map((row) => row.id)).toContain(ids.path);
    expect(facilitatorPaths.rows.map((row) => row.id)).not.toContain(ids.otherPath);

    const deniedEdit = await asRole("authenticated", ids.facilitator, `
      update public.learning_paths set title = 'Unauthorized'
      where id = '${ids.otherPath}' returning id
    `);
    expect(deniedEdit.rows).toHaveLength(0);
    await expect(asRoleExec("authenticated", ids.facilitator, `
      select set_config('app.content_workflow', 'approved', true);
      update public.learning_paths
      set published = true, review_status = 'published'
      where id = '${ids.ownDraftPath}';
    `)).rejects.toThrow("Only administrators can publish content");

    const adminPaths = await asRole("authenticated", ids.admin, "select id from public.learning_paths");
    expect(adminPaths.rows.map((row) => row.id)).toContain(ids.otherPath);

    const cohortProgress = await asRole("authenticated", ids.facilitator, `
      select user_id from public.lesson_progress where user_id = '${ids.learner}'
    `);
    const unrelatedProgress = await asRole("authenticated", ids.facilitator, `
      select user_id from public.lesson_progress where user_id = '${ids.otherLearner}'
    `);
    expect(cohortProgress.rows).toHaveLength(1);
    expect(unrelatedProgress.rows).toHaveLength(0);
  });

  it("isolates artifact submissions to the learner and cohort facilitator and audits grading", async () => {
    const artifactPath = `${ids.learner}/${ids.cohort}/${ids.lab}/sample.pdf`;
    await asRoleAndCommit("authenticated", ids.learner,
      `insert into storage.objects(bucket_id, name) values ('artifacts', '${artifactPath}')`,
    );
    await asRoleAndCommit("authenticated", ids.learner, `
      insert into public.artifact_submissions
        (id, learner_id, cohort_id, lab_id, file_path, file_name, media_type)
      values
        ('${ids.artifactSubmission}', '${ids.learner}', '${ids.cohort}', '${ids.lab}',
         '${artifactPath}', 'sample.pdf', 'application/pdf');
    `);

    const learnerRows = await asRole("authenticated", ids.learner, `
      select id from public.artifact_submissions
    `);
    const facilitatorRows = await asRole("authenticated", ids.facilitator, `
      select id from public.artifact_submissions
    `);
    const otherFacilitatorRows = await asRole("authenticated", ids.otherFacilitator, `
      select id from public.artifact_submissions
    `);
    const adminRows = await asRole("authenticated", ids.admin, `
      select id from public.artifact_submissions
    `);
    expect(learnerRows.rows.map((row) => row.id)).toEqual([ids.artifactSubmission]);
    expect(facilitatorRows.rows.map((row) => row.id)).toEqual([ids.artifactSubmission]);
    expect(otherFacilitatorRows.rows).toHaveLength(0);
    expect(adminRows.rows).toHaveLength(1);

    const facilitatorFile = await asRole("authenticated", ids.facilitator, `
      select name from storage.objects where bucket_id = 'artifacts'
    `);
    const unrelatedFile = await asRole("authenticated", ids.otherFacilitator, `
      select name from storage.objects where bucket_id = 'artifacts'
    `);
    expect(facilitatorFile.rows.map((row) => row.name)).toEqual([artifactPath]);
    expect(unrelatedFile.rows).toHaveLength(0);
    await expect(asRoleAndCommit("authenticated", ids.facilitator, `
      insert into public.artifact_submissions
        (learner_id, cohort_id, lab_id, content_text)
      values ('${ids.otherLearner}', '${ids.cohort}', '${ids.lab}', 'forged');
    `)).rejects.toThrow();

    await expect(asRoleAndCommit("authenticated", ids.facilitator, `
      update public.artifact_submissions
      set content_text = 'Changed after submission', status = 'reviewed', score = 100,
          feedback = 'Altered', reviewed_by = '${ids.facilitator}'
      where id = '${ids.artifactSubmission}';
    `)).rejects.toThrow("immutable artifact submissions");
    await asRoleAndCommit("authenticated", ids.facilitator, `
      update public.artifact_submissions
      set status = 'reviewed', score = 88, feedback = 'Clear evidence and sound reasoning.',
          reviewed_by = '${ids.facilitator}'
      where id = '${ids.artifactSubmission}';
    `);
    const audit = await db.query<{ action: string; score: number }>(`
      select action, (metadata ->> 'score')::int as score
      from public.admin_audit_log
      where entity_type = 'artifact_submission' and entity_id = '${ids.artifactSubmission}'
    `);
    expect(audit.rows).toEqual([{ action: "artifact_submission_reviewed", score: 88 }]);
  });

  it("keeps week and sub-module hierarchy within the same learning path", async () => {
    const hierarchy = await db.query<{ parent_module_id: string | null; week_number: number | null }>(`
      select parent_module_id, week_number
      from public.modules
      where id in ('${ids.module}', '${ids.submodule}')
      order by slug
    `);
    expect(hierarchy.rows).toContainEqual({ parent_module_id: null, week_number: 1 });
    expect(hierarchy.rows).toContainEqual({ parent_module_id: ids.module, week_number: null });

    await expect(asRoleAndCommit("service_role", ids.facilitator, `
      insert into public.modules
        (id, path_id, slug, title, parent_module_id, published, author_id, review_status)
      values
        ('00000000-0000-4000-8000-000000000323', '${ids.otherPath}', 'cross-path-child',
         'Invalid child', '${ids.module}', false, '${ids.otherFacilitator}', 'draft')
    `)).rejects.toThrow("A sub-module must belong to a root module in the same path");
  });

  it("locks future weeks until prior graded work is complete, with cohort-scoped facilitator overrides", async () => {
    await asPrivilegedClaimExec(ids.facilitator, `
      insert into public.cohorts (id, owner_id, title, invite_code)
      values ('${ids.overrideCohort}', '${ids.facilitator}', 'PGlite Override Cohort', 'PGLITEOVERRIDE');
      insert into public.cohort_members (cohort_id, user_id)
      values ('${ids.overrideCohort}', '${ids.otherLearner}');
      insert into public.lessons (id, module_id, slug, title, body_markdown, published, author_id, review_status)
      values ('${ids.weekTwoLesson}', '${ids.weekTwoModule}', 'pglite-week-two-lesson', 'Week Two Lesson',
        '## Week two

Synthetic second-week lesson for verifying progression and cohort overrides.', true, '${ids.facilitator}', 'published');
    `);
    await expect(asRoleAndCommit("authenticated", ids.otherLearner, `
      select * from public.start_lesson('${ids.weekTwoLesson}')
    `)).rejects.toThrow("Complete the previous week");

    await expect(asRoleAndCommit("authenticated", ids.otherFacilitator, `
      insert into public.cohort_module_unlock_overrides(cohort_id, module_id, created_by, reason)
      values ('${ids.overrideCohort}', '${ids.weekTwoModule}', '${ids.otherFacilitator}', 'Not my cohort')
    `)).rejects.toThrow();

    await asRoleAndCommit("authenticated", ids.facilitator, `
      insert into public.cohort_module_unlock_overrides(cohort_id, module_id, created_by, reason)
      values ('${ids.overrideCohort}', '${ids.weekTwoModule}', '${ids.facilitator}', 'Facilitator-approved schedule change')
    `);
    const unlocked = await asRoleAndCommit(
      "authenticated",
      ids.otherLearner,
      `select * from public.start_lesson('${ids.weekTwoLesson}')`,
    );
    expect(unlocked.rows).toHaveLength(1);
    await asPrivilegedClaimExec(ids.facilitator, `
      delete from public.cohorts where id = '${ids.overrideCohort}';
      delete from public.lessons where id = '${ids.weekTwoLesson}';
    `);
  });

  it("requires lesson time, every section, and a passing hashed checkpoint before completion", async () => {
    await asRoleAndCommit("authenticated", ids.learner, `select * from public.start_lesson('${ids.lesson}')`);
    const tooEarly = await asRoleAndCommit<{ record_lesson_time: number }>(
      "authenticated",
      ids.learner,
      `select public.record_lesson_time('${ids.lesson}', 60)`,
    );
    expect(tooEarly.rows[0]?.record_lesson_time).toBeLessThan(30);
    await expect(asRoleAndCommit("authenticated", ids.learner, `
      update public.lesson_progress set completed_at = now()
      where user_id = '${ids.learner}' and lesson_id = '${ids.lesson}'
    `)).rejects.toThrow("permission denied");
    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select public.complete_lesson('${ids.lesson}')
    `)).rejects.toThrow("minimum reading time has not elapsed");

    await db.query("select set_config('app.lesson_time_update', 'recorded', false)");
    await db.query(`
      update public.lesson_progress set time_spent_seconds = 30
      where user_id = '${ids.learner}' and lesson_id = '${ids.lesson}'
    `);
    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select public.complete_lesson('${ids.lesson}')
    `)).rejects.toThrow("View every lesson section before completing it");

    await asRoleAndCommit(
      "authenticated",
      ids.learner,
      `select public.record_lesson_section('${ids.lesson}', 1)`,
    );
    await asRoleAndCommit(
      "authenticated",
      ids.learner,
      `select public.record_lesson_section('${ids.lesson}', 2)`,
    );
    const partialScore = await asRoleAndCommit<{ score_percent: number; passed: boolean }>(
      "authenticated",
      ids.learner,
      `select * from public.submit_lesson_checkpoint('${ids.lesson}', jsonb_build_object(
        '${ids.checkpointOne}', 'yes',
        '${ids.checkpointTwo}', 'yes',
        '${ids.checkpointThree}', 'no'
      ))`,
    );
    expect(partialScore.rows[0]).toEqual({ score_percent: 66, passed: false });

    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select public.complete_lesson('${ids.lesson}')
    `)).rejects.toThrow("Pass the lesson checkpoint");

    const passingScore = await asRoleAndCommit<{ score_percent: number; passed: boolean }>(
      "authenticated",
      ids.learner,
      `select * from public.submit_lesson_checkpoint('${ids.lesson}', jsonb_build_object(
        '${ids.checkpointOne}', 'yes',
        '${ids.checkpointTwo}', 'yes',
        '${ids.checkpointThree}', 'yes'
      ))`,
    );
    expect(passingScore.rows[0]).toEqual({ score_percent: 100, passed: true });
    const completion = await asRoleAndCommit<{ complete_lesson: string }>(
      "authenticated",
      ids.learner,
      `select public.complete_lesson('${ids.lesson}')`,
    );
    expect(completion.rows[0]?.complete_lesson).toBeTruthy();

    const responseDigests = await db.query<{ answer_digest: string }>(`
      select encode(answer_digest, 'hex') as answer_digest
      from public.lesson_checkpoint_responses r
      join public.lesson_checkpoint_submissions s on s.id = r.submission_id
      where s.user_id = '${ids.learner}' and s.lesson_id = '${ids.lesson}'
    `);
    expect(responseDigests.rows).toHaveLength(6);
    expect(responseDigests.rows.every((row) => /^[0-9a-f]{64}$/.test(row.answer_digest))).toBe(true);
    await expect(asRole("authenticated", ids.learner, "select * from private.lesson_checkpoint_keys"))
      .rejects.toThrow();
  });

  it("hashes exact answers and keeps answer keys inaccessible to learners", async () => {
    await asRoleAndCommit("service_role", ids.facilitator, `
      select public.save_facilitator_question(
        '${ids.facilitator}',
        '${ids.lab}',
        null,
        'Synthetic test answer?',
        'exact',
        2,
        '{"answer":"CANARY_PRIVATE_ANSWER"}'::jsonb,
        'pglite-test-encryption-key-at-least-32-chars'
      )
    `);
    const stored = await db.query<{ answer_hash: string; encrypted_rule: string | null }>(`
      select encode(answer_hash, 'hex') as answer_hash,
        encode(encrypted_rule, 'hex') as encrypted_rule
      from private.answer_keys
      where question_id = (select id from public.lab_questions where prompt = 'Synthetic test answer?')
    `);
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.answer_hash).not.toContain("CANARY_PRIVATE_ANSWER");
    expect(stored.rows[0]?.encrypted_rule).toBeNull();
    const adminQuestion = await asRoleAndCommit<{ question_id: string }>("service_role", ids.admin, `
      select public.save_facilitator_question(
        '${ids.admin}', '${ids.lab}', null, 'Admin-authored private question?',
        'exact', 3, '{"answer":"ADMIN_PRIVATE_CANARY"}'::jsonb,
        'pglite-test-encryption-key-at-least-32-chars'
      ) as question_id
    `);
    const adminQuestionId = adminQuestion.rows[0]?.question_id;
    expect(adminQuestionId).toBeTruthy();
    const authorCheck = await db.query<{ author_id: string }>(
      "select author_id from public.lab_questions where id = $1",
      [adminQuestionId],
    );
    expect(authorCheck.rows[0]?.author_id).toBe(ids.facilitator);
    await expect(asRole("authenticated", ids.learner, "select * from private.answer_keys"))
      .rejects.toThrow();
  });

  it("awards the first-solve badge, derives rank and streak, and issues a certificate once", async () => {
    const summary = await asRole("authenticated", ids.learner, "select * from public.get_my_gamification()");
    expect(summary.rows[0]).toMatchObject({
      points: 100,
      rank_slug: "analyst-trainee",
      rank_title: "Analyst Trainee",
      current_streak: 1,
    });

    const badge = await db.query<{ count: number }>(`
      select count(*)::int as count
      from public.user_badges ub join public.badges b on b.id = ub.badge_id
      where ub.user_id = '${ids.learner}' and b.slug = 'first-solve'
    `);
    expect(badge.rows[0]?.count).toBe(1);

    const certs = await asRole("authenticated", ids.learner, `
      select verification_token from public.issue_my_certificate('${ids.path}')
      union all
      select verification_token from public.issue_my_certificate('${ids.path}')
    `);
    expect(certs.rows).toHaveLength(2);
    expect(certs.rows[0]?.verification_token).toBe(certs.rows[1]?.verification_token);
  });

  it("allows administrators, but not learners, to read aggregate analytics", async () => {
    const adminMetrics = await asRole("authenticated", ids.admin, "select * from public.admin_dashboard_metrics()");
    expect(adminMetrics.rows[0]).toMatchObject({
      total_users: 5,
      active_facilitators: 2,
      published_paths: 1,
      published_lessons: 1,
      published_labs: 1,
      completed_lessons: 2,
      lab_attempts: 1,
      lab_solves: 1,
    });
    await expect(asRole("authenticated", ids.learner, "select * from public.admin_dashboard_metrics()"))
      .rejects.toThrow("Administrator access required");
    await asRoleAndCommit("authenticated", ids.admin, `
      update public.learning_paths set title = title || ' reviewed'
      where id = '${ids.path}'
    `);
    const auditEvent = await asRole("authenticated", ids.admin, `
      select count(*)::int as count from public.admin_audit_log
      where actor_id = '${ids.admin}' and action = 'content_update'
        and entity_id = '${ids.path}'
    `);
    expect(auditEvent.rows[0]?.count).toBe(1);
  });

  it("allows admins to deactivate and reactivate learner accounts only", async () => {
    await asRoleAndCommit("authenticated", ids.admin, `
      select public.admin_set_account_active('${ids.learner}', false)
    `);
    const suspended = await db.query<{ suspended_at: string | null }>(
      "select suspended_at from public.profiles where id = $1",
      [ids.learner],
    );
    expect(suspended.rows[0]?.suspended_at).toBeTruthy();

    await asRoleAndCommit("authenticated", ids.admin, `
      select public.admin_set_account_active('${ids.learner}', true)
    `);
    const active = await db.query<{ suspended_at: string | null }>(
      "select suspended_at from public.profiles where id = $1",
      [ids.learner],
    );
    expect(active.rows[0]?.suspended_at).toBeNull();

    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select public.admin_set_account_active('${ids.otherLearner}', false)
    `)).rejects.toThrow("Administrator access required");
    await expect(asRoleAndCommit("authenticated", ids.admin, `
      select public.admin_set_account_active('${ids.admin}', false)
    `)).rejects.toThrow("Administrator accounts cannot be deactivated here");
  });

  it("supports solution draft submission and administrator review by stable content ID", async () => {
    const submitted = await asRoleAndCommit<{ submit_facilitator_content: string }>(
      "authenticated",
      ids.facilitator,
      `select public.submit_facilitator_content('lab_solutions', '${ids.solution}')`,
    );
    expect(submitted.rows[0]?.submit_facilitator_content).toBe("submitted");

    const pending = await asRole("authenticated", ids.admin, "select * from public.admin_pending_content()");
    expect(pending.rows).toContainEqual(expect.objectContaining({
      content_id: ids.solution,
      table_name: "lab_solutions",
      title: "Solution",
    }));

    const reviewed = await asRoleAndCommit<{ review_facilitator_content: string }>(
      "authenticated",
      ids.admin,
      `select public.review_facilitator_content('lab_solutions', '${ids.solution}', true, null)`,
    );
    expect(reviewed.rows[0]?.review_facilitator_content).toBe("published");
  });

  it("supports auto-publishing a solution without a published column", async () => {
    await asPrivilegedClaimExec(ids.facilitator, `
      update public.lab_solutions set review_status = 'draft' where id = '${ids.solution}';
      update public.content_review_settings set review_required = false where singleton;
    `);
    const roleCheck = await asRole<{ has_role: boolean }>(
      "authenticated",
      ids.facilitator,
      "select public.has_role('facilitator'::public.member_role) as has_role",
    );
    expect(roleCheck.rows[0]?.has_role).toBe(true);
    const submitted = await asRoleAndCommit<{ submit_facilitator_content: string }>(
      "authenticated",
      ids.facilitator,
      `select public.submit_facilitator_content('lab_solutions', '${ids.solution}')`,
    );
    expect(submitted.rows[0]?.submit_facilitator_content).toBe("published");
  });

  it("queues welcome and moderation notifications for the service dispatcher", async () => {
    const welcomeEvents = await db.query<{ count: number }>(`
      select count(*)::int as count from public.automation_outbox where event_type = 'welcome'
    `);
    expect(welcomeEvents.rows[0]?.count).toBe(5);

    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select * from public.claim_automation_events(10)
    `)).rejects.toThrow("permission denied for function claim_automation_events");
    const claimed = await asRoleAndCommit<{
      event_id: string;
      event_type: string;
      recipient_email: string;
      attempts: number;
    }>("service_role", ids.admin, "select * from public.claim_automation_events(100)");
    expect(claimed.rows.map((row) => row.event_type)).toContain("facilitator_content_submitted");
    expect(claimed.rows.map((row) => row.event_type)).toContain("facilitator_content_approved");
    expect(claimed.rows.some((row) =>
      row.event_type === "welcome" && row.recipient_email === "learner@local.test",
    )).toBe(true);

    const first = claimed.rows[0];
    if (!first) throw new Error("Automation claim returned no event to acknowledge.");
    const stale = claimed.rows.find((row) => row.event_id !== first.event_id);
    if (!stale) throw new Error("Automation claim returned no event to expire.");
    await asPrivilegedClaimExec(ids.admin, `
      update public.automation_outbox
      set attempts = 5, locked_at = now() - interval '16 minutes'
      where id = '${stale.event_id}';
    `);
    await asRoleAndCommit("service_role", ids.admin, `
      select public.complete_automation_event('${first.event_id}', false, 'SMTP unavailable')
    `);
    const retry = await asRoleAndCommit<{ event_id: string; attempts: number }>(
      "service_role",
      ids.admin,
      "select * from public.claim_automation_events(100)",
    );
    expect(retry.rows).toContainEqual(expect.objectContaining({
      event_id: first.event_id,
      attempts: first.attempts + 1,
    }));
    await asRoleAndCommit("service_role", ids.admin, `
      select public.complete_automation_event('${first.event_id}', true, null)
    `);
    const delivered = await db.query<{ status: string }>(
      "select status from public.automation_outbox where id = $1",
      [first.event_id],
    );
    expect(delivered.rows[0]?.status).toBe("delivered");

    const failed = await db.query<{ status: string }>(
      "select status from public.automation_outbox where id = $1",
      [stale.event_id],
    );
    expect(failed.rows[0]?.status).toBe("failed");
  });

  it("queues idempotent deadline reminders and weekly cohort digests", async () => {
    await asPrivilegedClaimExec(ids.admin, `
      update public.cohort_assignments
      set due_at = now() + interval '12 hours'
      where cohort_id = '${ids.cohort}' and lab_id = '${ids.lab}';
    `);
    const reminders = await asRoleAndCommit<{ enqueue_assignment_deadline_reminders: number }>(
      "service_role",
      ids.admin,
      "select public.enqueue_assignment_deadline_reminders(interval '24 hours')",
    );
    expect(reminders.rows[0]?.enqueue_assignment_deadline_reminders).toBe(1);
    const remindersAgain = await asRoleAndCommit<{ enqueue_assignment_deadline_reminders: number }>(
      "service_role",
      ids.admin,
      "select public.enqueue_assignment_deadline_reminders(interval '24 hours')",
    );
    expect(remindersAgain.rows[0]?.enqueue_assignment_deadline_reminders).toBe(0);

    const weekStart = await db.query<{ date: string }>(
      "select date_trunc('week', now() at time zone 'UTC')::date::text as date",
    );
    const week = weekStart.rows[0]?.date;
    const digests = await asRoleAndCommit<{ enqueue_weekly_cohort_digests: number }>(
      "service_role",
      ids.admin,
      `select public.enqueue_weekly_cohort_digests('${week}')`,
    );
    expect(digests.rows[0]?.enqueue_weekly_cohort_digests).toBe(1);
    const digest = await db.query<{ payload: { member_count: number; completed_lessons: number; lab_attempts: number; lab_solves: number } }>(`
      select payload from public.automation_outbox
      where event_type = 'weekly_cohort_digest' and payload ->> 'cohort_id' = '${ids.cohort}'
    `);
    expect(digest.rows[0]?.payload).toMatchObject({
      member_count: 1,
      completed_lessons: 1,
      lab_attempts: 1,
      lab_solves: 1,
    });
    const digestsAgain = await asRoleAndCommit<{ enqueue_weekly_cohort_digests: number }>(
      "service_role",
      ids.admin,
      `select public.enqueue_weekly_cohort_digests('${week}')`,
    );
    expect(digestsAgain.rows[0]?.enqueue_weekly_cohort_digests).toBe(0);

    await asRoleAndCommit("service_role", ids.admin, "select public.enqueue_weekly_cohort_digests()");
    const defaultWeek = await db.query<{ week_start: string }>(`
      select payload ->> 'week_start' as week_start from public.automation_outbox
      where dedupe_key = 'cohort:${ids.cohort}:week:' ||
        date_trunc('week', (now() at time zone 'UTC') - interval '7 days')::date::text
    `);
    expect(defaultWeek.rows[0]?.week_start).toBeTruthy();
  });

  it("limits automation signature nonces to one use and service-role access", async () => {
    const nonce = "00000000-0000-4000-8000-000000000381";
    await expect(asRoleAndCommit("authenticated", ids.learner, `
      select public.register_automation_webhook_request('${nonce}')
    `)).rejects.toThrow("permission denied for function register_automation_webhook_request");
    await asRoleAndCommit("service_role", ids.admin, `
      select public.register_automation_webhook_request('${nonce}')
    `);
    await expect(asRoleAndCommit("service_role", ids.admin, `
      select public.register_automation_webhook_request('${nonce}')
    `)).rejects.toThrow("AUTOMATION_REQUEST_REPLAYED");
    await asRoleExec("service_role", ids.admin, `
      do $$
      declare
        request_number integer;
      begin
        for request_number in 1..59 loop
          perform public.register_automation_webhook_request(gen_random_uuid());
        end loop;
        begin
          perform public.register_automation_webhook_request(gen_random_uuid());
          raise exception 'rate limiter did not reject request 61';
        exception when others then
          if sqlerrm <> 'AUTOMATION_RATE_LIMITED' then
            raise;
          end if;
        end;
      end;
      $$;
    `);
  });
});
