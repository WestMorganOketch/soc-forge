import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { coursePaths, hintsForLab, questionsForLab, recordsForLab, solutionForLab } from "./course-content";
import { prepareIntermediateReseed } from "./seed-reconciliation";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
config({ path: join(root, ".env") });
config({ path: join(root, ".env.local"), override: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const encryptionKey = process.env.ANSWER_ENCRYPTION_KEY;
const demoFacilitatorEmail = process.env.DEMO_FACILITATOR_EMAIL;
const demoFacilitatorPassword = process.env.DEMO_FACILITATOR_PASSWORD;

if (!url || !serviceRoleKey || !encryptionKey || encryptionKey.length < 32) {
  throw new Error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and a 32+ character ANSWER_ENCRYPTION_KEY before running npm run seed.",
  );
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function assertPresent<T>(value: T, label: string): asserts value is NonNullable<T> {
  if (value === null || value === undefined) {
    throw new Error(`${label}: no data returned.`);
  }
}

async function ensure<T>(
  result: PromiseLike<{ data: T; error: { message: string } | null }>,
  label: string,
): Promise<NonNullable<T>> {
  const resolved = await result;
  if (resolved.error) throw new Error(`${label}: ${resolved.error.message}`);
  assertPresent(resolved.data, label);
  return resolved.data;
}

async function ensureOk(
  result: PromiseLike<{ error: { message: string } | null }>,
  label: string,
) {
  const resolved = await result;
  if (resolved.error) throw new Error(`${label}: ${resolved.error.message}`);
}

async function seedLessonCheckpoint(
  lessonId: string,
  checkpoint: {
    prompt: string;
    options: { id: string; text: string }[];
    correctOptionId: string;
  },
  displayOrder = 1,
) {
  const question = await ensure(
    supabase.from("lesson_checkpoint_questions").upsert({
      lesson_id: lessonId,
      prompt: checkpoint.prompt,
      options: checkpoint.options,
      display_order: displayOrder,
    }, { onConflict: "lesson_id,display_order" }).select("id").single(),
    "Could not seed a lesson checkpoint",
  );
  await ensureOk(
    supabase.rpc("store_lesson_checkpoint_answer", {
      p_question_id: question.id,
      p_correct_option_id: checkpoint.correctOptionId,
    }),
    "Could not store a private lesson checkpoint answer",
  );
}

const paths = await ensure(
  supabase.from("learning_paths").upsert([
    {
      slug: "soc-foundations",
      title: "SOC Foundations",
      description: "Core SOC workflows, networking, operating systems, log analysis, phishing, SIEM, and incident tickets.",
      display_order: 1,
      published: true,
    },
    {
      slug: "soc-analyst-intermediate",
      title: "SOC Analyst Intermediate",
      description: "Detection engineering, endpoint and network investigations, alert triage, and incident response.",
      display_order: 2,
      published: true,
    },
  ], { onConflict: "slug" }).select("id, slug"),
  "Could not seed learning paths",
);
const foundations = paths.find((path) => path.slug === "soc-foundations");
if (!foundations) throw new Error("SOC Foundations path was not returned after seeding.");

const modules = await ensure(
  supabase.from("modules").upsert({
    path_id: foundations.id,
    slug: "soc-operations",
    title: "How a SOC works",
    summary: "Learn the analyst role, alert workflow, and incident lifecycle before opening an investigation.",
    display_order: 1,
    week_number: 1,
    published: true,
  }, { onConflict: "path_id,slug" }).select("id").single(),
  "Could not seed the starter module",
);

const starterLesson = await ensure(
  supabase.from("lessons").upsert({
    module_id: modules.id,
    slug: "first-day-in-the-soc",
    title: "Your first day in the SOC",
    body_markdown: `## What a security operations center does

A security operations center (SOC) watches for signs that an organization’s systems or information may be at risk. Analysts do not treat every alert as an incident: they check evidence, add context, and decide what action is justified.

### A simple alert workflow

1. **Validate** the alert: confirm its time range, affected account or device, and detection logic.
2. **Enrich** it with nearby authentication, endpoint, DNS, and network events.
3. **Assess** impact and confidence. Separate what the logs show from what you suspect.
4. **Escalate or close** with a concise rationale and supporting evidence.
5. **Record** the investigation so the next analyst can reproduce your reasoning.

> **Analyst habit:** Write “The log records four failed sign-ins” as an observation. Write “This may indicate password guessing” as a hypothesis until corroborating evidence is found.

### Keep the timeline

Normalize timestamps to UTC before comparing systems. Preserve the original timestamp and timezone in your notes; clock drift and different log sources can otherwise make unrelated events look connected.

\`\`\`text
08:12:04Z  failed sign-in  account=analyst01  source=203.0.113.77
08:13:02Z  successful sign-in account=analyst01 source=203.0.113.77
\`\`\`

The addresses in this exercise use the documentation-only range \`203.0.113.0/24\`. They do not identify a real host.

### Check your understanding

- What evidence would you collect before calling repeated failures a brute-force incident?
- Why is a successful sign-in after failures important context, but not proof of compromise?
- Which facts belong in an incident ticket even if the alert turns out to be benign?`,
    estimated_minutes: 12,
    display_order: 1,
    published: true,
  }, { onConflict: "module_id,slug" }).select("id").single(),
  "Could not seed the introductory lesson",
);
await seedLessonCheckpoint(starterLesson.id, {
  prompt: "Which action makes an alert investigation more defensible?",
  options: [
    { id: "corroborate", text: "Corroborate the signal, preserve relevant context, and document uncertainty." },
    { id: "assume", text: "Treat one alert as proof and skip checks for benign explanations." },
    { id: "discard", text: "Close the alert without retaining evidence or recording a rationale." },
  ],
  correctOptionId: "corroborate",
});

const datasetPath = "foundations/auth-triage.json";
const dataset = await readFile(join(root, "supabase", "seed-data", "auth-triage.json"));
await ensureOk(
  supabase.storage.from("datasets").upload(datasetPath, dataset, {
    contentType: "application/json",
    upsert: true,
  }),
  "Could not upload the synthetic authentication dataset",
);

const lab = await ensure(
  supabase.from("labs").upsert({
    module_id: modules.id,
    slug: "after-hours-auth-review",
    title: "After-hours authentication review",
    scenario: `The evening analyst receives an alert for repeated network logon failures on workstation **WS-014**. The next event is a successful logon. Review the synthetic events before deciding whether to escalate.

The dataset includes unrelated service-account maintenance and an ordinary mistyped-password event. Use timestamps and host/account context; a single suspicious-looking event is not enough to establish impact.`,
    objectives: [
      "Filter authentication events by status and account.",
      "Summarize the observed source, target, and timeline.",
      "Distinguish suspicious evidence from benign context.",
    ],
    dataset_path: datasetPath,
    difficulty: "beginner",
    estimated_minutes: 20,
    points: 100,
    tags: ["authentication", "windows", "log-analysis"],
    attack_ids: ["T1110"],
    display_order: 1,
    published: true,
  }, { onConflict: "module_id,slug" }).select("id").single(),
  "Could not seed the starter lab",
);

const questionSeeds = [
  {
    prompt: "Which source IP generated the repeated failed network logons on WS-014?",
    answer_type: "exact",
    points: 10,
    display_order: 1,
    answer: { answer: "203.0.113.77" },
  },
  {
    prompt: "Which account was targeted by those repeated failures? (case-insensitive)",
    answer_type: "case_insensitive",
    points: 10,
    display_order: 2,
    answer: { answer: "analyst01" },
  },
  {
    prompt: "How many failed authentication events are recorded for that source and account on WS-014?",
    answer_type: "numeric_range",
    points: 15,
    display_order: 3,
    answer: { min: 4, max: 4 },
  },
  {
    prompt: "At what UTC time did the successful network logon for analyst01 occur? Use HH:MM:SS.",
    answer_type: "exact",
    points: 15,
    display_order: 4,
    answer: { answer: "08:13:02" },
  },
  {
    prompt: "Which Event ID represents the successful Windows logon in this dataset?",
    answer_type: "exact",
    points: 15,
    display_order: 5,
    answer: { answer: "4624" },
  },
];

for (const questionSeed of questionSeeds) {
  const { answer, ...question } = questionSeed;
  const savedQuestion = await ensure(
    supabase.from("lab_questions").upsert({
      lab_id: lab.id,
      ...question,
    }, { onConflict: "lab_id,display_order" }).select("id").single(),
    "Could not seed a lab question",
  );
  await ensureOk(
    supabase.rpc("store_lab_answer", {
      p_question_id: savedQuestion.id,
      p_answer_rule: answer,
      p_encryption_key: encryptionKey,
    }),
    "Could not store a salted/encrypted answer key",
  );
}

const hintSeeds = [
  {
    display_order: 1,
    point_cost: 0,
    text: "Start with event IDs 4625 and 4624. Filter to WS-014 and compare the account and source_ip fields.",
  },
  {
    display_order: 2,
    point_cost: 5,
    text: "There are four adjacent failure records for the same account and source on WS-014. The success follows at 08:13:02Z.",
  },
];

for (const hintSeed of hintSeeds) {
  const { text, ...hint } = hintSeed;
  const savedHint = await ensure(
    supabase.from("lab_hints").upsert({
      lab_id: lab.id,
      ...hint,
    }, { onConflict: "lab_id,display_order" }).select("id").single(),
    "Could not seed a lab hint",
  );
  await ensureOk(
    supabase.rpc("store_lab_hint", {
      p_hint_id: savedHint.id,
      p_hint_text: text,
    }),
    "Could not store private hint text",
  );
}

const seededPaths = await ensure(
  supabase.from("learning_paths").upsert(coursePaths.map((path, index) => ({
    slug: path.slug,
    title: path.title,
    description: path.description,
    display_order: index + 1,
    published: true,
  })), { onConflict: "slug" }).select("id, slug"),
  "Could not seed course paths",
);

for (const pathSeed of coursePaths) {
  const pathRow = seededPaths.find((candidate) => candidate.slug === pathSeed.slug);
  assertPresent(pathRow, `Could not find seeded path ${pathSeed.slug}`);

  if (pathSeed.slug === "soc-analyst-intermediate") {
    await prepareIntermediateReseed(pathRow.id, {
      listModules: async (pathId) => ensure(
        supabase.from("modules").select("id, slug").eq("path_id", pathId),
        "Could not inspect existing Intermediate modules",
      ),
      retireLessons: async (moduleId) => ensureOk(
        supabase.from("lessons").update({ published: false }).eq("module_id", moduleId),
        `Could not retire lessons for stale Intermediate module ${moduleId}`,
      ),
      retireLabs: async (moduleId) => ensureOk(
        supabase.from("labs").update({ published: false }).eq("module_id", moduleId),
        `Could not retire labs for stale Intermediate module ${moduleId}`,
      ),
      retireModule: async (moduleId) => ensureOk(
        supabase.from("modules").update({ published: false, week_number: null }).eq("id", moduleId),
        `Could not retire stale Intermediate module ${moduleId}`,
      ),
    });
  }

  for (const [moduleIndex, moduleSeed] of pathSeed.modules.entries()) {
    const moduleRow = await ensure(
      supabase.from("modules").upsert({
        path_id: pathRow.id,
        slug: moduleSeed.slug,
        title: moduleSeed.title,
        summary: moduleSeed.summary,
        display_order: moduleIndex + 1,
        week_number: moduleSeed.weekNumber ?? moduleIndex + 1,
        published: true,
      }, { onConflict: "path_id,slug" }).select("id").single(),
      `Could not seed module ${moduleSeed.title}`,
    );
    const submoduleRow = await ensure(
      supabase.from("modules").upsert({
        path_id: pathRow.id,
        parent_module_id: moduleRow.id,
        slug: `${moduleSeed.slug}-core`,
        title: `${moduleSeed.title} - Core`,
        summary: "Lessons and practical investigations for this week.",
        display_order: 1,
        published: true,
      }, { onConflict: "path_id,slug" }).select("id").single(),
      `Could not seed sub-module for ${moduleSeed.title}`,
    );

    for (const [lessonIndex, lessonSeed] of moduleSeed.lessons.entries()) {
      const lessonRow = await ensure(
        supabase.from("lessons").upsert({
          module_id: submoduleRow.id,
          slug: lessonSeed.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
          title: lessonSeed.title,
          body_markdown: lessonSeed.body,
          estimated_minutes: lessonSeed.minutes,
          display_order: lessonIndex + 1,
          published: true,
        }, { onConflict: "module_id,slug" }).select("id").single(),
        `Could not seed lesson ${lessonSeed.title}`,
      );
      await seedLessonCheckpoint(lessonRow.id, lessonSeed.checkpoint);
    }

    for (const [labIndex, labSeed] of moduleSeed.labs.entries()) {
      const datasetPath = `${pathSeed.slug}/${moduleSeed.slug}/${labSeed.slug}.json`;
      await ensureOk(
        supabase.storage.from("datasets").upload(
          datasetPath,
          Buffer.from(JSON.stringify(recordsForLab(labSeed), null, 2)),
          { contentType: "application/json", upsert: true },
        ),
        `Could not upload dataset for ${labSeed.title}`,
      );
      const labRow = await ensure(
        supabase.from("labs").upsert({
          module_id: submoduleRow.id,
          slug: labSeed.slug,
          title: labSeed.title,
          scenario: labSeed.scenario,
          objectives: labSeed.objectives,
          dataset_path: datasetPath,
          difficulty: labSeed.difficulty,
          estimated_minutes: labSeed.difficulty === "advanced" ? 45 : labSeed.difficulty === "intermediate" ? 35 : 25,
          points: 100,
          tags: labSeed.tags,
          attack_ids: labSeed.attackIds,
          submission_required: labSeed.submissionRequired,
          display_order: labIndex + 1,
          published: true,
        }, { onConflict: "module_id,slug" }).select("id").single(),
        `Could not seed lab ${labSeed.title}`,
      );

      for (const [questionIndex, questionSeed] of questionsForLab(labSeed).entries()) {
        const questionRow = await ensure(
          supabase.from("lab_questions").upsert({
            lab_id: labRow.id,
            prompt: questionSeed.prompt,
            answer_type: questionSeed.answerType,
            points: questionSeed.points,
            display_order: questionIndex + 1,
          }, { onConflict: "lab_id,display_order" }).select("id").single(),
          `Could not seed a question for ${labSeed.title}`,
        );
        await ensureOk(
          supabase.rpc("store_lab_answer", {
            p_question_id: questionRow.id,
            p_answer_rule: questionSeed.rule,
            p_encryption_key: encryptionKey,
          }),
          `Could not store a private answer for ${labSeed.title}`,
        );
      }

      for (const [hintIndex, hintSeed] of hintsForLab(labSeed).entries()) {
        const hintRow = await ensure(
          supabase.from("lab_hints").upsert({
            lab_id: labRow.id,
            point_cost: hintSeed.pointCost,
            display_order: hintIndex + 1,
          }, { onConflict: "lab_id,display_order" }).select("id").single(),
          `Could not seed a hint for ${labSeed.title}`,
        );
        await ensureOk(
          supabase.rpc("store_lab_hint", {
            p_hint_id: hintRow.id,
            p_hint_text: hintSeed.text,
          }),
          `Could not store a private hint for ${labSeed.title}`,
        );
      }

      await ensureOk(
        supabase.from("lab_solutions").upsert({
          lab_id: labRow.id,
          solution_markdown: solutionForLab(labSeed),
        }, { onConflict: "lab_id" }),
        `Could not seed the solution for ${labSeed.title}`,
      );
    }
  }
}

if (Boolean(demoFacilitatorEmail) !== Boolean(demoFacilitatorPassword)) {
  throw new Error("Set both DEMO_FACILITATOR_EMAIL and DEMO_FACILITATOR_PASSWORD to seed the demo facilitator.");
}
if (demoFacilitatorEmail && demoFacilitatorPassword) {
  if (demoFacilitatorPassword.length < 12) {
    throw new Error("DEMO_FACILITATOR_PASSWORD must be at least 12 characters.");
  }
  const { data: usersData, error: usersError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersError) throw new Error(`Could not check demo facilitator account: ${usersError.message}`);
  const existingUser = usersData.users.find((candidate) =>
    candidate.email?.toLowerCase() === demoFacilitatorEmail.toLowerCase(),
  );
  const facilitatorResult = existingUser
    ? await supabase.auth.admin.updateUserById(existingUser.id, {
        password: demoFacilitatorPassword,
        user_metadata: { username: "demo_facilitator", display_name: "Demo Facilitator" },
      })
    : await supabase.auth.admin.createUser({
        email: demoFacilitatorEmail,
        password: demoFacilitatorPassword,
        email_confirm: true,
        user_metadata: { username: "demo_facilitator", display_name: "Demo Facilitator" },
      });
  if (facilitatorResult.error) {
    throw new Error(`Could not ${existingUser ? "update" : "create"} demo facilitator: ${facilitatorResult.error.message}`);
  }
  const facilitatorUser = facilitatorResult.data.user;
  assertPresent(facilitatorUser, "Could not provision demo facilitator");
  await ensureOk(
    supabase.from("profiles").update({
      username: "demo_facilitator",
      display_name: "Demo Facilitator",
      role: "facilitator",
      suspended_at: null,
    }).eq("id", facilitatorUser.id),
    "Could not assign facilitator role",
  );
}

await ensureOk(
  supabase.from("lab_solutions").upsert({
    lab_id: lab.id,
    solution_markdown: `## Findings

Four Event ID 4625 records for \`analyst01\` on \`WS-014\` came from \`203.0.113.77\` between 08:12:04Z and 08:12:41Z. A network logon (type 3) succeeded for the same account and source at 08:13:02Z (Event ID 4624).

This sequence is suspicious and warrants escalation under a typical SOC playbook. The events alone do **not** prove that an unauthorized person gained access: confirm the account owner, check endpoint and VPN context, and look for subsequent activity before stating impact.

The service-account success from \`10.10.4.12\` is a separate maintenance event. The failure on \`WS-021\` belongs to another user and has a different explanation in the record.`,
  }, { onConflict: "lab_id" }),
  "Could not seed the lab solution",
);

await ensureOk(
  supabase.from("badges").upsert([
    {
      slug: "first-solve",
      title: "First Case Closed",
      description: "Solve your first practical lab.",
      icon: "badge-check",
      published: true,
    },
    {
      slug: "five-solves",
      title: "Investigator",
      description: "Solve five practical labs.",
      icon: "search-check",
      published: true,
    },
    {
      slug: "ten-lessons",
      title: "Dedicated Learner",
      description: "Complete ten lessons.",
      icon: "book-open-check",
      published: true,
    },
  ], { onConflict: "slug" }),
  "Could not seed gamification badges",
);

console.info("Seeded the starter content and gamification badges.");
