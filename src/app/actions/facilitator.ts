"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { myProfileSchema } from "@/lib/schemas/profile";

async function facilitatorClient() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in to use the facilitator portal.");
  const { data, error } = await supabase.rpc("get_my_profile").single();
  if (error) throw new Error(`Could not load facilitator profile: ${error.message}`);
  const profile = myProfileSchema.parse(data);
  if (profile.role !== "facilitator" || profile.suspended_at) {
    throw new Error("An active facilitator account is required.");
  }
  return { supabase, user };
}

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);

export async function createFacilitatorCourse(formData: FormData) {
  const course = z.object({
    slug: slugSchema,
    title: z.string().min(2).max(160),
    description: z.string().min(1).max(2000),
  }).safeParse({
    slug: formText(formData, "slug"),
    title: formText(formData, "title"),
    description: formText(formData, "description"),
  });
  if (!course.success) throw new Error("Enter a valid course slug, title, and description.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("learning_paths").insert({
    ...course.data,
    published: false,
    review_status: "draft",
  });
  if (error) throw new Error(`Could not create course: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function updateFacilitatorCourse(formData: FormData) {
  const input = z.object({
    courseId: z.string().uuid(),
    title: z.string().min(2).max(160),
    description: z.string().min(1).max(2000),
  }).safeParse({
    courseId: formText(formData, "courseId"),
    title: formText(formData, "title"),
    description: formText(formData, "description"),
  });
  if (!input.success) throw new Error("Enter a valid course title and description.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("learning_paths").update({
    title: input.data.title,
    description: input.data.description,
  }).eq("id", input.data.courseId);
  if (error) throw new Error(`Could not update course: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.courseId}`);
  revalidatePath("/facilitator");
}

export async function createFacilitatorModule(formData: FormData) {
  const input = z.object({
    pathId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    summary: z.string().max(2000),
  }).safeParse({
    pathId: formText(formData, "pathId"),
    slug: formText(formData, "slug"),
    title: formText(formData, "title"),
    summary: formText(formData, "summary"),
  });
  if (!input.success) throw new Error("Enter a valid module slug, title, and summary.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("modules").insert({
    path_id: input.data.pathId,
    slug: input.data.slug,
    title: input.data.title,
    summary: input.data.summary,
    published: false,
    review_status: "draft",
  });
  if (error) throw new Error(`Could not create module: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.pathId}`);
}

export async function updateFacilitatorModule(formData: FormData) {
  const input = z.object({
    pathId: z.string().uuid(),
    moduleId: z.string().uuid(),
    title: z.string().min(2).max(160),
    summary: z.string().max(2000),
  }).safeParse({
    pathId: formText(formData, "pathId"),
    moduleId: formText(formData, "moduleId"),
    title: formText(formData, "title"),
    summary: formText(formData, "summary"),
  });
  if (!input.success) throw new Error("Enter a valid module title and summary.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("modules").update({
    title: input.data.title,
    summary: input.data.summary,
  }).eq("id", input.data.moduleId);
  if (error) throw new Error(`Could not update module: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.pathId}`);
}

export async function createFacilitatorLesson(formData: FormData) {
  const input = z.object({
    courseId: z.string().uuid(),
    moduleId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    body: z.string().min(1).max(30000),
  }).safeParse({
    courseId: formText(formData, "courseId"),
    moduleId: formText(formData, "moduleId"),
    slug: formText(formData, "slug"),
    title: formText(formData, "title"),
    body: formText(formData, "body"),
  });
  if (!input.success) throw new Error("Enter a valid lesson slug, title, and Markdown body.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("lessons").insert({
    module_id: input.data.moduleId,
    slug: input.data.slug,
    title: input.data.title,
    body_markdown: input.data.body,
    published: false,
    review_status: "draft",
  });
  if (error) throw new Error(`Could not create lesson: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.courseId}`);
}

export async function updateFacilitatorLesson(formData: FormData) {
  const input = z.object({
    courseId: z.string().uuid(),
    lessonId: z.string().uuid(),
    title: z.string().min(2).max(160),
    body: z.string().min(1).max(30000),
  }).safeParse({
    courseId: formText(formData, "courseId"),
    lessonId: formText(formData, "lessonId"),
    title: formText(formData, "title"),
    body: formText(formData, "body"),
  });
  if (!input.success) throw new Error("Enter a valid lesson title and Markdown body.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("lessons").update({
    title: input.data.title,
    body_markdown: input.data.body,
  }).eq("id", input.data.lessonId);
  if (error) throw new Error(`Could not update lesson: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.courseId}`);
}

export async function createFacilitatorLab(formData: FormData) {
  const input = z.object({
    courseId: z.string().uuid(),
    moduleId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().min(2).max(160),
    scenario: z.string().min(1).max(10000),
    submissionRequired: z.boolean(),
  }).safeParse({
    courseId: formText(formData, "courseId"),
    moduleId: formText(formData, "moduleId"),
    slug: formText(formData, "slug"),
    title: formText(formData, "title"),
    scenario: formText(formData, "scenario"),
    submissionRequired: formData.get("submissionRequired") === "on",
  });
  if (!input.success) throw new Error("Enter a valid lab slug, title, and scenario.");
  const { supabase, user } = await facilitatorClient();
  const { error } = await supabase.from("labs").insert({
    module_id: input.data.moduleId,
    slug: input.data.slug,
    title: input.data.title,
    scenario: input.data.scenario,
    dataset_path: `facilitators/${user.id}/${crypto.randomUUID()}/dataset.json`,
    submission_required: input.data.submissionRequired,
    published: false,
    review_status: "draft",
  });
  if (error) throw new Error(`Could not create lab: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.courseId}`);
}

export async function updateFacilitatorLab(formData: FormData) {
  const input = z.object({
    courseId: z.string().uuid(),
    labId: z.string().uuid(),
    title: z.string().min(2).max(160),
    scenario: z.string().min(1).max(10000),
    submissionRequired: z.boolean(),
  }).safeParse({
    courseId: formText(formData, "courseId"),
    labId: formText(formData, "labId"),
    title: formText(formData, "title"),
    scenario: formText(formData, "scenario"),
    submissionRequired: formData.get("submissionRequired") === "on",
  });
  if (!input.success) throw new Error("Enter a valid lab title and scenario.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("labs").update({
    title: input.data.title,
    scenario: input.data.scenario,
    submission_required: input.data.submissionRequired,
  }).eq("id", input.data.labId);
  if (error) throw new Error(`Could not update lab: ${error.message}`);
  revalidatePath(`/facilitator/courses/${input.data.courseId}`);
}

export async function uploadFacilitatorDataset(formData: FormData) {
  const labId = z.string().uuid().safeParse(formText(formData, "labId"));
  const dataset = formData.get("dataset");
  if (!labId.success || !(dataset instanceof File) || dataset.size < 1 || dataset.size > 50 * 1024 * 1024) {
    throw new Error("Choose a JSON or CSV dataset up to 50 MB.");
  }
  const name = dataset.name.toLowerCase();
  if (!name.endsWith(".json")) {
    throw new Error("Only JSON datasets are supported by the browser lab engine.");
  }
  const { supabase, user } = await facilitatorClient();
  const { data: lab, error: labError } = await supabase
    .from("labs").select("id").eq("id", labId.data).maybeSingle();
  if (labError) throw new Error(`Could not load your lab: ${labError.message}`);
  if (!lab) throw new Error("The lab does not exist or is not owned by this facilitator.");
  const objectPath = `facilitators/${user.id}/${lab.id}/${crypto.randomUUID()}.json`;
  const { error: pathError } = await supabase.from("labs")
    .update({ dataset_path: objectPath }).eq("id", labId.data);
  if (pathError) throw new Error(`Could not set the private dataset path: ${pathError.message}`);
  const { error } = await supabase.storage.from("datasets").upload(
    objectPath,
    await dataset.arrayBuffer(),
    { contentType: "application/json", upsert: false },
  );
  if (error) throw new Error(`Could not upload synthetic dataset: ${error.message}`);
  revalidatePath("/facilitator");
}

function answerRule(answerType: string, value: string) {
  if (answerType === "exact" || answerType === "case_insensitive") {
    return z.object({ answer: z.string().min(1).max(500) }).parse(JSON.parse(value));
  }
  if (answerType === "regex") {
    return z.object({ pattern: z.string().min(1).max(256) }).parse(JSON.parse(value));
  }
  if (answerType === "numeric_range") {
    return z.object({ min: z.number(), max: z.number() })
      .refine((range) => range.min <= range.max, "Range minimum must not exceed its maximum")
      .parse(JSON.parse(value));
  }
  throw new Error("Choose a supported answer type.");
}

export async function createFacilitatorQuestion(formData: FormData) {
  const input = z.object({
    labId: z.string().uuid(),
    prompt: z.string().min(1).max(2000),
    answerType: z.enum(["exact", "case_insensitive", "regex", "numeric_range"]),
    answerRule: z.string().min(2).max(1000),
  }).safeParse({
    labId: formText(formData, "labId"),
    prompt: formText(formData, "prompt"),
    answerType: formText(formData, "answerType"),
    answerRule: formText(formData, "answerRule"),
  });
  if (!input.success) throw new Error("Enter a valid question, answer type, and answer rule.");
  const { supabase, user } = await facilitatorClient();
  const rule = answerRule(input.data.answerType, input.data.answerRule);
  const { data: lastQuestion, error: orderError } = await supabase.from("lab_questions")
    .select("display_order").eq("lab_id", input.data.labId)
    .order("display_order", { ascending: false }).limit(1).maybeSingle();
  if (orderError) throw new Error(`Could not load question ordering: ${orderError.message}`);
  const encryptionKey = process.env.ANSWER_ENCRYPTION_KEY;
  if (!encryptionKey || encryptionKey.length < 32) {
    throw new Error("ANSWER_ENCRYPTION_KEY must be configured with at least 32 characters.");
  }
  const { error } = await createServiceClient().rpc("save_facilitator_question", {
    p_user_id: user.id,
    p_lab_id: input.data.labId,
    p_question_id: null,
    p_prompt: input.data.prompt,
    p_answer_type: input.data.answerType,
    p_display_order: (lastQuestion?.display_order ?? 0) + 1,
    p_answer_rule: rule,
    p_encryption_key: encryptionKey,
  });
  if (error) throw new Error(`Could not securely save question and answer material: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function updateFacilitatorQuestion(formData: FormData) {
  const input = z.object({
    questionId: z.string().uuid(),
    prompt: z.string().min(1).max(2000),
    answerType: z.enum(["exact", "case_insensitive", "regex", "numeric_range"]),
    answerRule: z.string().min(2).max(1000),
  }).safeParse({
    questionId: formText(formData, "questionId"),
    prompt: formText(formData, "prompt"),
    answerType: formText(formData, "answerType"),
    answerRule: formText(formData, "answerRule"),
  });
  if (!input.success) throw new Error("Enter a valid updated question and private answer rule.");
  const { supabase, user } = await facilitatorClient();
  const { data: question, error: questionError } = await supabase.from("lab_questions")
    .select("lab_id,display_order").eq("id", input.data.questionId).maybeSingle();
  if (questionError) throw new Error(`Could not load question: ${questionError.message}`);
  if (!question) throw new Error("Question not found or not owned by this facilitator.");
  const encryptionKey = process.env.ANSWER_ENCRYPTION_KEY;
  if (!encryptionKey || encryptionKey.length < 32) {
    throw new Error("ANSWER_ENCRYPTION_KEY must be configured with at least 32 characters.");
  }
  const { error } = await createServiceClient().rpc("save_facilitator_question", {
    p_user_id: user.id,
    p_lab_id: question.lab_id,
    p_question_id: input.data.questionId,
    p_prompt: input.data.prompt,
    p_answer_type: input.data.answerType,
    p_display_order: question.display_order,
    p_answer_rule: answerRule(input.data.answerType, input.data.answerRule),
    p_encryption_key: encryptionKey,
  });
  if (error) throw new Error(`Could not securely update question and answer material: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function createFacilitatorHint(formData: FormData) {
  const input = z.object({
    labId: z.string().uuid(),
    text: z.string().min(1).max(1000),
    cost: z.coerce.number().int().min(0).max(10000),
  }).safeParse({
    labId: formText(formData, "labId"),
    text: formText(formData, "text"),
    cost: formText(formData, "cost"),
  });
  if (!input.success) throw new Error("Enter valid hint text and point cost.");
  const { supabase, user } = await facilitatorClient();
  const { data: lastHint, error: orderError } = await supabase.from("lab_hints")
    .select("display_order").eq("lab_id", input.data.labId)
    .order("display_order", { ascending: false }).limit(1).maybeSingle();
  if (orderError) throw new Error(`Could not load hint ordering: ${orderError.message}`);
  const { error } = await createServiceClient().rpc("save_facilitator_hint", {
    p_user_id: user.id,
    p_lab_id: input.data.labId,
    p_hint_id: null,
    p_point_cost: input.data.cost,
    p_display_order: (lastHint?.display_order ?? 0) + 1,
    p_hint_text: input.data.text,
  });
  if (error) throw new Error(`Could not securely save hint metadata and content: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function updateFacilitatorHint(formData: FormData) {
  const input = z.object({
    hintId: z.string().uuid(),
    text: z.string().min(1).max(1000),
    cost: z.coerce.number().int().min(0).max(10000),
  }).safeParse({
    hintId: formText(formData, "hintId"),
    text: formText(formData, "text"),
    cost: formText(formData, "cost"),
  });
  if (!input.success) throw new Error("Enter valid updated hint text and point cost.");
  const { supabase, user } = await facilitatorClient();
  const { data: hint, error: hintLookupError } = await supabase.from("lab_hints")
    .select("lab_id,display_order").eq("id", input.data.hintId).maybeSingle();
  if (hintLookupError) throw new Error(`Could not load hint: ${hintLookupError.message}`);
  if (!hint) throw new Error("Hint not found or not owned by this facilitator.");
  const { error } = await createServiceClient().rpc("save_facilitator_hint", {
    p_user_id: user.id,
    p_lab_id: hint.lab_id,
    p_hint_id: input.data.hintId,
    p_point_cost: input.data.cost,
    p_display_order: hint.display_order,
    p_hint_text: input.data.text,
  });
  if (error) throw new Error(`Could not securely update hint metadata and content: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function saveFacilitatorSolution(formData: FormData) {
  const input = z.object({
    labId: z.string().uuid(),
    markdown: z.string().min(1).max(20000),
  }).safeParse({
    labId: formText(formData, "labId"),
    markdown: formText(formData, "markdown"),
  });
  if (!input.success) throw new Error("Enter a valid solution in Markdown.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.from("lab_solutions").upsert({
    lab_id: input.data.labId,
    solution_markdown: input.data.markdown,
    review_status: "draft",
  }, { onConflict: "lab_id" });
  if (error) throw new Error(`Could not save lab solution: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function requestFacilitatorContentChange(formData: FormData) {
  const input = z.object({
    labId: z.string().uuid(),
    requestType: z.enum(["hint_change", "answer_change"]),
    details: z.string().min(1).max(2000),
  }).safeParse({
    labId: formText(formData, "labId"),
    requestType: formText(formData, "requestType"),
    details: formText(formData, "details"),
  });
  if (!input.success) throw new Error("Enter a valid hint or answer change request.");
  const { supabase, user } = await facilitatorClient();
  const { error } = await supabase.from("facilitator_content_requests").insert({
    facilitator_id: user.id,
    lab_id: input.data.labId,
    request_type: input.data.requestType,
    details: input.data.details,
  });
  if (error) throw new Error(`Could not submit content request: ${error.message}`);
  revalidatePath("/facilitator");
  revalidatePath("/admin");
}

export async function submitFacilitatorContent(formData: FormData) {
  const input = z.object({
    table: z.enum(["learning_paths", "modules", "lessons", "labs", "lab_questions", "lab_hints", "lab_solutions"]),
    contentId: z.string().uuid(),
  }).safeParse({
    table: formText(formData, "table"),
    contentId: formText(formData, "contentId"),
  });
  if (!input.success) throw new Error("Invalid content submission.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.rpc("submit_facilitator_content", {
    p_table: input.data.table,
    p_content_id: input.data.contentId,
  });
  if (error) throw new Error(`Could not submit content for review: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function createFacilitatorCohort(formData: FormData) {
  const title = z.string().min(2).max(120).safeParse(formText(formData, "title"));
  if (!title.success) throw new Error("Enter a cohort name between 2 and 120 characters.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.rpc("create_facilitator_cohort", { p_title: title.data });
  if (error) throw new Error(`Could not create cohort: ${error.message}`);
  revalidatePath("/facilitator");
}

export async function postCohortAnnouncement(formData: FormData) {
  const input = z.object({
    cohortId: z.string().uuid(),
    title: z.string().min(2).max(160),
    body: z.string().min(1).max(5000),
  }).safeParse({
    cohortId: formText(formData, "cohortId"),
    title: formText(formData, "title"),
    body: formText(formData, "body"),
  });
  if (!input.success) throw new Error("Enter a valid announcement.");
  const { supabase } = await facilitatorClient();
  const { error } = await supabase.rpc("post_cohort_announcement", {
    p_cohort_id: input.data.cohortId,
    p_title: input.data.title,
    p_body: input.data.body,
  });
  if (error) throw new Error(`Could not post cohort announcement: ${error.message}`);
  revalidatePath("/facilitator");
  revalidatePath("/dashboard");
}

export async function assignCohortWork(formData: FormData) {
  const input = z.object({
    cohortId: z.string().uuid(),
    targetType: z.enum(["path", "module", "lab"]),
    targetId: z.string().uuid(),
    dueAt: z.string().optional(),
  }).safeParse({
    cohortId: formText(formData, "cohortId"),
    targetType: formText(formData, "targetType"),
    targetId: formText(formData, "targetId"),
    dueAt: formText(formData, "dueAt") || undefined,
  });
  if (!input.success) throw new Error("Choose one valid path, module, or lab assignment.");
  const { supabase } = await facilitatorClient();
  const targetColumn = `${input.data.targetType}_id`;
  const { error } = await supabase.from("cohort_assignments").insert({
    cohort_id: input.data.cohortId,
    [targetColumn]: input.data.targetId,
    due_at: input.data.dueAt ? new Date(input.data.dueAt).toISOString() : null,
  });
  if (error) throw new Error(`Could not assign work: ${error.message}`);
  revalidatePath("/facilitator");
  revalidatePath("/dashboard");
}
