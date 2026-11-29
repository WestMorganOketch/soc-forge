"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { myProfileSchema } from "@/lib/schemas/profile";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

async function adminClient() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in to manage course content.");
  const { data, error } = await supabase.rpc("get_my_profile").single();
  if (error) throw new Error(`Could not load administrator profile: ${error.message}`);
  const profile = myProfileSchema.parse(data);
  if (profile.role !== "admin" || profile.suspended_at) throw new Error("Administrator access is required.");
  return { supabase, user };
}

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
const publishedSchema = z.enum(["true", "false"]).transform((value) => value === "true");

export async function saveAdminPath(formData: FormData) {
  const parsed = z.object({
    id: z.string().uuid().optional(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    description: z.string().min(1).max(2000),
    published: publishedSchema,
  }).safeParse({
    id: text(formData, "id") || undefined,
    slug: text(formData, "slug"),
    title: text(formData, "title"),
    description: text(formData, "description"),
    published: text(formData, "published"),
  });
  if (!parsed.success) throw new Error("Enter a valid path slug, title, description, and publication state.");
  const { supabase, user } = await adminClient();
  const status = parsed.data.published ? "published" : "draft";
  const { error } = parsed.data.id
    ? await supabase.from("learning_paths").update({
        slug: parsed.data.slug,
        title: parsed.data.title,
        description: parsed.data.description,
        published: parsed.data.published,
        review_status: status,
      }).eq("id", parsed.data.id)
    : await supabase.from("learning_paths").insert({
        slug: parsed.data.slug,
        title: parsed.data.title,
        description: parsed.data.description,
        published: parsed.data.published,
        review_status: status,
        author_id: user.id,
      });
  if (error) throw new Error(`Could not save learning path: ${error.message}`);
  revalidatePath("/admin/content");
  revalidatePath("/dashboard");
}

export async function saveAdminModule(formData: FormData) {
  const parsed = z.object({
    id: z.string().uuid().optional(),
    pathId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    summary: z.string().max(2000),
    published: publishedSchema,
  }).safeParse({
    id: text(formData, "id") || undefined,
    pathId: text(formData, "pathId"),
    slug: text(formData, "slug"),
    title: text(formData, "title"),
    summary: text(formData, "summary"),
    published: text(formData, "published"),
  });
  if (!parsed.success) throw new Error("Enter a valid module and parent path.");
  const { supabase, user } = await adminClient();
  const content = { path_id: parsed.data.pathId, slug: parsed.data.slug, title: parsed.data.title,
    summary: parsed.data.summary, published: parsed.data.published,
    review_status: parsed.data.published ? "published" as const : "draft" as const };
  const { error } = parsed.data.id
    ? await supabase.from("modules").update(content).eq("id", parsed.data.id)
    : await supabase.from("modules").insert({ ...content, author_id: user.id });
  if (error) throw new Error(`Could not save module: ${error.message}`);
  revalidatePath("/admin/content");
}

export async function saveAdminLesson(formData: FormData) {
  const parsed = z.object({
    id: z.string().uuid().optional(),
    moduleId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    body: z.string().min(1).max(30000),
    published: publishedSchema,
  }).safeParse({
    id: text(formData, "id") || undefined,
    moduleId: text(formData, "moduleId"),
    slug: text(formData, "slug"),
    title: text(formData, "title"),
    body: text(formData, "body"),
    published: text(formData, "published"),
  });
  if (!parsed.success) throw new Error("Enter a valid lesson title, slug, Markdown and module.");
  const { supabase, user } = await adminClient();
  const content = { module_id: parsed.data.moduleId, slug: parsed.data.slug, title: parsed.data.title,
    body_markdown: parsed.data.body, published: parsed.data.published,
    review_status: parsed.data.published ? "published" as const : "draft" as const };
  const { error } = parsed.data.id
    ? await supabase.from("lessons").update(content).eq("id", parsed.data.id)
    : await supabase.from("lessons").insert({ ...content, author_id: user.id });
  if (error) throw new Error(`Could not save lesson: ${error.message}`);
  revalidatePath("/admin/content");
}

export async function saveAdminLab(formData: FormData) {
  const parsed = z.object({
    id: z.string().uuid().optional(),
    moduleId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    scenario: z.string().min(1).max(10000),
    datasetPath: z.string().min(1).max(500),
    points: z.coerce.number().int().min(0).max(10000),
    published: publishedSchema,
    submissionRequired: z.boolean(),
  }).safeParse({
    id: text(formData, "id") || undefined,
    moduleId: text(formData, "moduleId"),
    slug: text(formData, "slug"),
    title: text(formData, "title"),
    scenario: text(formData, "scenario"),
    datasetPath: text(formData, "datasetPath"),
    points: text(formData, "points"),
    published: text(formData, "published"),
    submissionRequired: formData.get("submissionRequired") === "on",
  });
  if (!parsed.success) throw new Error("Enter valid lab content and a dataset storage path.");
  const { supabase, user } = await adminClient();
  const content = { module_id: parsed.data.moduleId, slug: parsed.data.slug, title: parsed.data.title,
    scenario: parsed.data.scenario, dataset_path: parsed.data.datasetPath, points: parsed.data.points,
    submission_required: parsed.data.submissionRequired,
    published: parsed.data.published,
    review_status: parsed.data.published ? "published" as const : "draft" as const };
  const { error } = parsed.data.id
    ? await supabase.from("labs").update(content).eq("id", parsed.data.id)
    : await supabase.from("labs").insert({ ...content, author_id: user.id });
  if (error) throw new Error(`Could not save lab: ${error.message}`);
  revalidatePath("/admin/content");
}

function privateAnswer(answerType: string, value: string) {
  const rule = JSON.parse(value) as unknown;
  if (answerType === "exact" || answerType === "case_insensitive") {
    return z.object({ answer: z.string().min(1).max(500) }).parse(rule);
  }
  if (answerType === "regex") return z.object({ pattern: z.string().min(1).max(256) }).parse(rule);
  return z.object({ min: z.number(), max: z.number() })
    .refine((range) => range.min <= range.max, "Range minimum must not exceed its maximum")
    .parse(rule);
}

export async function saveAdminQuestion(formData: FormData) {
  const parsed = z.object({
    labId: z.string().uuid(),
    questionId: z.string().uuid().optional(),
    prompt: z.string().min(1).max(2000),
    answerType: z.enum(["exact", "case_insensitive", "regex", "numeric_range"]),
    answerRule: z.string().min(2).max(1000),
  }).safeParse({
    labId: text(formData, "labId"),
    questionId: text(formData, "questionId") || undefined,
    prompt: text(formData, "prompt"),
    answerType: text(formData, "answerType"),
    answerRule: text(formData, "answerRule"),
  });
  if (!parsed.success) throw new Error("Enter a valid question and private answer rule.");
  const { supabase, user } = await adminClient();
  const { data: lab, error: labError } = await supabase.from("labs").select("id")
    .eq("id", parsed.data.labId).single();
  if (labError) throw new Error(`Could not load lab author: ${labError.message}`);
  if (!lab) throw new Error("The lab does not exist.");
  const { data: current, error: currentError } = parsed.data.questionId
    ? await supabase.from("lab_questions").select("display_order").eq("id", parsed.data.questionId).single()
    : { data: null, error: null };
  if (currentError) throw new Error(`Could not load question ordering: ${currentError.message}`);
  const { data: last, error: lastError } = parsed.data.questionId
    ? { data: null, error: null }
    : await supabase.from("lab_questions").select("display_order").eq("lab_id", parsed.data.labId)
      .order("display_order", { ascending: false }).limit(1).maybeSingle();
  if (lastError) throw new Error(`Could not load question ordering: ${lastError.message}`);
  const key = process.env.ANSWER_ENCRYPTION_KEY;
  if (!key || key.length < 32) throw new Error("ANSWER_ENCRYPTION_KEY must be configured with at least 32 characters.");
  const { error } = await createServiceClient().rpc("save_facilitator_question", {
    p_user_id: user.id,
    p_lab_id: parsed.data.labId,
    p_question_id: parsed.data.questionId ?? null,
    p_prompt: parsed.data.prompt,
    p_answer_type: parsed.data.answerType,
    p_display_order: current?.display_order ?? (last?.display_order ?? 0) + 1,
    p_answer_rule: privateAnswer(parsed.data.answerType, parsed.data.answerRule),
    p_encryption_key: key,
  });
  if (error) throw new Error(`Could not securely save question and answer material: ${error.message}`);
  revalidatePath("/admin/content");
}

export async function saveAdminHint(formData: FormData) {
  const parsed = z.object({
    labId: z.string().uuid(),
    hintId: z.string().uuid().optional(),
    text: z.string().min(1).max(1000),
    pointCost: z.coerce.number().int().min(0).max(10000),
  }).safeParse({
    labId: text(formData, "labId"),
    hintId: text(formData, "hintId") || undefined,
    text: text(formData, "text"),
    pointCost: text(formData, "pointCost"),
  });
  if (!parsed.success) throw new Error("Enter valid private hint text and point cost.");
  const { supabase, user } = await adminClient();
  const { data: lab, error: labError } = await supabase.from("labs").select("id")
    .eq("id", parsed.data.labId).single();
  if (labError) throw new Error(`Could not load lab author: ${labError.message}`);
  if (!lab) throw new Error("The lab does not exist.");
  const { data: current, error: currentError } = parsed.data.hintId
    ? await supabase.from("lab_hints").select("display_order").eq("id", parsed.data.hintId).single()
    : { data: null, error: null };
  if (currentError) throw new Error(`Could not load hint ordering: ${currentError.message}`);
  const { data: last, error: lastError } = parsed.data.hintId
    ? { data: null, error: null }
    : await supabase.from("lab_hints").select("display_order").eq("lab_id", parsed.data.labId)
      .order("display_order", { ascending: false }).limit(1).maybeSingle();
  if (lastError) throw new Error(`Could not load hint ordering: ${lastError.message}`);
  const { error } = await createServiceClient().rpc("save_facilitator_hint", {
    p_user_id: user.id,
    p_lab_id: parsed.data.labId,
    p_hint_id: parsed.data.hintId ?? null,
    p_point_cost: parsed.data.pointCost,
    p_display_order: current?.display_order ?? (last?.display_order ?? 0) + 1,
    p_hint_text: parsed.data.text,
  });
  if (error) throw new Error(`Could not securely save hint metadata and content: ${error.message}`);
  revalidatePath("/admin/content");
}

export async function saveAdminSolution(formData: FormData) {
  const parsed = z.object({
    labId: z.string().uuid(),
    markdown: z.string().min(1).max(20000),
  }).safeParse({ labId: text(formData, "labId"), markdown: text(formData, "markdown") });
  if (!parsed.success) throw new Error("Enter valid solution Markdown.");
  const { supabase, user } = await adminClient();
  const { data: lab, error: labError } = await supabase.from("labs").select("author_id")
    .eq("id", parsed.data.labId).single();
  if (labError) throw new Error(`Could not load lab author: ${labError.message}`);
  const { error } = await supabase.from("lab_solutions").upsert({
    lab_id: parsed.data.labId,
    solution_markdown: parsed.data.markdown,
    author_id: lab.author_id ?? user.id,
    review_status: "draft",
  }, { onConflict: "lab_id" });
  if (error) throw new Error(`Could not save lab solution: ${error.message}`);
  revalidatePath("/admin/content");
}

export async function uploadAdminDataset(formData: FormData) {
  const labId = z.string().uuid().safeParse(text(formData, "labId"));
  const file = formData.get("dataset");
  if (!labId.success || !(file instanceof File) || file.size < 1 || file.size > 50 * 1024 * 1024) {
    throw new Error("Choose a JSON dataset up to 50 MB.");
  }
  if (!file.name.toLowerCase().endsWith(".json")) throw new Error("Only JSON datasets are supported.");
  const { supabase } = await adminClient();
  const { data: lab, error: labError } = await supabase.from("labs").select("id")
    .eq("id", labId.data).single();
  if (labError) throw new Error(`Could not load lab: ${labError.message}`);
  const objectPath = `admin/${lab.id}/${crypto.randomUUID()}.json`;
  const { error: uploadError } = await supabase.storage.from("datasets").upload(
    objectPath,
    await file.arrayBuffer(),
    { contentType: "application/json", upsert: false },
  );
  if (uploadError) throw new Error(`Could not upload dataset: ${uploadError.message}`);
  const { error: updateError } = await supabase.from("labs").update({ dataset_path: objectPath })
    .eq("id", lab.id);
  if (updateError) {
    const { error: cleanupError } = await supabase.storage.from("datasets").remove([objectPath]);
    if (cleanupError) {
      throw new Error(`Could not update lab dataset path (${updateError.message}) or remove the uploaded dataset (${cleanupError.message}).`);
    }
    throw new Error(`Could not update lab dataset path: ${updateError.message}`);
  }
  revalidatePath("/admin/content");
}

const answerTypeSchema = z.enum(["exact", "case_insensitive", "regex", "numeric_range"]);
const portableBundleSchema = z.object({
  schemaVersion: z.literal(1),
  paths: z.array(z.object({
    id: z.string().uuid(), slug: slugSchema, title: z.string().min(2).max(160),
    description: z.string().min(1).max(2000), display_order: z.number().int(),
  })).min(1).max(100),
  modules: z.array(z.object({
    id: z.string().uuid(), path_id: z.string().uuid(), slug: slugSchema,
    title: z.string().min(2).max(160), summary: z.string().max(2000), display_order: z.number().int(),
  })).max(500),
  lessons: z.array(z.object({
    id: z.string().uuid(), module_id: z.string().uuid(), slug: slugSchema,
    title: z.string().min(2).max(160), body_markdown: z.string().max(30000),
    estimated_minutes: z.number().int().positive(), display_order: z.number().int(),
  })).max(2000),
  labs: z.array(z.object({
    id: z.string().uuid(), module_id: z.string().uuid(), slug: slugSchema,
    title: z.string().min(2).max(160), scenario: z.string().max(10000),
    objectives: z.array(z.string()), dataset_path: z.string().min(1).max(500),
    difficulty: z.enum(["beginner", "intermediate", "advanced"]),
    estimated_minutes: z.number().int().positive(), points: z.number().int().nonnegative(),
    tags: z.array(z.string()), attack_ids: z.array(z.string()), display_order: z.number().int(),
  })).max(1000),
  questions: z.array(z.object({
    id: z.string().uuid(), lab_id: z.string().uuid(), prompt: z.string().min(1).max(2000),
    answer_type: answerTypeSchema, points: z.number().int().nonnegative(),
    display_order: z.number().int().positive(), answerRule: z.unknown(),
  })).max(5000),
  hints: z.array(z.object({
    id: z.string().uuid(), lab_id: z.string().uuid(), point_cost: z.number().int().nonnegative(),
    display_order: z.number().int().positive(), privateText: z.string().min(1).max(1000),
  })).max(5000),
  solutions: z.array(z.object({
    lab_id: z.string().uuid(), solution_markdown: z.string().min(1).max(20000),
  })).max(1000),
});

function assertUniqueIds<T extends { id: string }>(rows: T[], label: string) {
  if (new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new Error(`The import contains duplicate ${label} IDs.`);
  }
}

function validatePortableAnswer(answerType: z.infer<typeof answerTypeSchema>, rule: unknown) {
  if (answerType === "exact" || answerType === "case_insensitive") {
    return z.object({ answer: z.string().min(1).max(500) }).parse(rule);
  }
  if (answerType === "regex") return z.object({ pattern: z.string().min(1).max(256) }).parse(rule);
  return z.object({ min: z.number(), max: z.number() })
    .refine((value) => value.min <= value.max, "Range minimum must not exceed its maximum")
    .parse(rule);
}

export async function importAdminContent(formData: FormData) {
  const file = formData.get("bundle");
  if (!(file instanceof File) || file.size < 1 || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose a JSON content bundle up to 10 MB.");
  }
  const raw: unknown = JSON.parse(await file.text());
  const parsed = portableBundleSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("Invalid content bundle. Include private answerRule and privateText values for every question and hint.");
  }
  const bundle = parsed.data;
  assertUniqueIds(bundle.paths, "path");
  assertUniqueIds(bundle.modules, "module");
  assertUniqueIds(bundle.lessons, "lesson");
  assertUniqueIds(bundle.labs, "lab");
  assertUniqueIds(bundle.questions, "question");
  assertUniqueIds(bundle.hints, "hint");
  const pathIds = new Set(bundle.paths.map((row) => row.id));
  const moduleIds = new Set(bundle.modules.map((row) => row.id));
  const labIds = new Set(bundle.labs.map((row) => row.id));
  if (bundle.modules.some((row) => !pathIds.has(row.path_id))
    || bundle.lessons.some((row) => !moduleIds.has(row.module_id))
    || bundle.labs.some((row) => !moduleIds.has(row.module_id))
    || bundle.questions.some((row) => !labIds.has(row.lab_id))
    || bundle.hints.some((row) => !labIds.has(row.lab_id))
    || bundle.solutions.some((row) => !labIds.has(row.lab_id))) {
    throw new Error("The import contains a reference to a missing parent item.");
  }
  for (const question of bundle.questions) validatePortableAnswer(question.answer_type, question.answerRule);
  const encryptionKey = process.env.ANSWER_ENCRYPTION_KEY;
  if (bundle.questions.length && (!encryptionKey || encryptionKey.length < 32)) {
    throw new Error("ANSWER_ENCRYPTION_KEY must be configured with at least 32 characters.");
  }

  const { supabase, user } = await adminClient();
  const [{ data: existingIds, error: existingIdError }, { data: existingSlugs, error: existingSlugError }] = await Promise.all([
    supabase.from("learning_paths").select("id").in("id", bundle.paths.map((row) => row.id)),
    supabase.from("learning_paths").select("slug").in("slug", bundle.paths.map((row) => row.slug)),
  ]);
  if (existingIdError) throw new Error(`Could not check import IDs: ${existingIdError.message}`);
  if (existingSlugError) throw new Error(`Could not check import slugs: ${existingSlugError.message}`);
  if ((existingIds?.length ?? 0) || (existingSlugs?.length ?? 0)) {
    throw new Error("A path ID or slug already exists. Export or remove the conflicting path before importing.");
  }

  const rootIds = bundle.paths.map((row) => row.id);
  let rootsInserted = false;
  try {
    const { error: pathsError } = await supabase.from("learning_paths").insert(bundle.paths.map((row) => ({
      ...row, published: false, review_status: "draft" as const, author_id: user.id,
    })));
    if (pathsError) throw new Error(`Could not import paths: ${pathsError.message}`);
    rootsInserted = true;
    const { error: modulesError } = await supabase.from("modules").insert(bundle.modules.map((row) => ({
      ...row, published: false, review_status: "draft" as const, author_id: user.id,
    })));
    if (modulesError) throw new Error(`Could not import modules: ${modulesError.message}`);
    const { error: lessonsError } = await supabase.from("lessons").insert(bundle.lessons.map((row) => ({
      ...row, published: false, review_status: "draft" as const, author_id: user.id,
    })));
    if (lessonsError) throw new Error(`Could not import lessons: ${lessonsError.message}`);
    const { error: labsError } = await supabase.from("labs").insert(bundle.labs.map((row) => ({
      ...row, published: false, review_status: "draft" as const, author_id: user.id,
    })));
    if (labsError) throw new Error(`Could not import labs: ${labsError.message}`);
    const { error: questionsError } = await supabase.from("lab_questions").insert(bundle.questions.map((row) => ({
      id: row.id, lab_id: row.lab_id, prompt: row.prompt, answer_type: row.answer_type,
      points: row.points, display_order: row.display_order, author_id: user.id, review_status: "draft" as const,
    })));
    if (questionsError) throw new Error(`Could not import questions: ${questionsError.message}`);
    const { error: hintsError } = await supabase.from("lab_hints").insert(bundle.hints.map((row) => ({
      id: row.id, lab_id: row.lab_id, point_cost: row.point_cost, display_order: row.display_order,
      author_id: user.id, review_status: "draft" as const,
    })));
    if (hintsError) throw new Error(`Could not import hints: ${hintsError.message}`);
    const { error: solutionsError } = await supabase.from("lab_solutions").insert(bundle.solutions.map((row) => ({
      ...row, author_id: user.id, review_status: "draft" as const,
    })));
    if (solutionsError) throw new Error(`Could not import solutions: ${solutionsError.message}`);

    const service = createServiceClient();
    for (const question of bundle.questions) {
      const { error } = await service.rpc("store_lab_answer", {
        p_question_id: question.id,
        p_answer_rule: validatePortableAnswer(question.answer_type, question.answerRule),
        p_encryption_key: encryptionKey!,
      });
      if (error) throw new Error(`Could not securely import question answer: ${error.message}`);
    }
    for (const hint of bundle.hints) {
      const { error } = await service.rpc("store_lab_hint", {
        p_hint_id: hint.id,
        p_hint_text: hint.privateText,
      });
      if (error) throw new Error(`Could not securely import private hint: ${error.message}`);
    }
  } catch (error) {
    if (!rootsInserted) throw error;
    const { error: rollbackError } = await supabase.from("learning_paths").delete().in("id", rootIds);
    if (rollbackError) {
      throw new Error(`Import failed (${error instanceof Error ? error.message : String(error)}) and rollback failed (${rollbackError.message}). Remove imported path IDs: ${rootIds.join(", ")}`);
    }
    throw error;
  }
  revalidatePath("/admin/content");
  revalidatePath("/admin");
}

export async function deleteAdminContent(formData: FormData) {
  const parsed = z.object({
    table: z.enum(["learning_paths", "modules", "lessons", "labs", "lab_questions", "lab_hints", "lab_solutions"]),
    id: z.string().uuid(),
  }).safeParse({ table: text(formData, "table"), id: text(formData, "id") });
  if (!parsed.success) throw new Error("Select valid content to delete.");
  const { supabase } = await adminClient();
  if (parsed.data.table === "lab_solutions") {
    const { error } = await supabase.from("lab_solutions").delete().eq("lab_id", parsed.data.id);
    if (error) throw new Error(`Could not delete content: ${error.message}`);
    revalidatePath("/admin/content");
    return;
  }
  const { error } = await supabase.from(parsed.data.table).delete().eq("id", parsed.data.id);
  if (error) throw new Error(`Could not delete content: ${error.message}`);
  revalidatePath("/admin/content");
}
