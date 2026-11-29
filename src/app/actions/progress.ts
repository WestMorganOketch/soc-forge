"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const lessonRequestSchema = z.object({
  lessonId: z.string().uuid(),
  pathSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
});

async function getActiveLearner() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in before updating lesson progress.");
  return { supabase, user };
}

export async function recordLessonTime(lessonId: string, seconds: number) {
  const parsed = z.object({
    lessonId: z.string().uuid(),
    seconds: z.number().int().min(1).max(60),
  }).safeParse({ lessonId, seconds });
  if (!parsed.success) throw new Error("Invalid lesson time update.");

  const { supabase } = await getActiveLearner();
  const { data, error } = await supabase.rpc("record_lesson_time", {
    p_lesson_id: parsed.data.lessonId,
    p_seconds: parsed.data.seconds,
  });
  if (error) throw new Error(`Could not record lesson time: ${error.message}`);
  if (typeof data !== "number") throw new Error("Lesson time service returned an invalid total.");
  return data;
}

export async function recordLessonSection(lessonId: string, sectionIndex: number) {
  const parsed = z.object({
    lessonId: z.string().uuid(),
    sectionIndex: z.number().int().min(1).max(100),
  }).safeParse({ lessonId, sectionIndex });
  if (!parsed.success) throw new Error("Invalid lesson section.");

  const { supabase } = await getActiveLearner();
  const { error } = await supabase.rpc("record_lesson_section", {
    p_lesson_id: parsed.data.lessonId,
    p_section_index: parsed.data.sectionIndex,
  });
  if (error) throw new Error(`Could not record lesson section: ${error.message}`);
}

export async function submitLessonCheckpoint(
  lessonId: string,
  pathSlug: string,
  answers: Record<string, string>,
) {
  const parsed = z.object({
    lessonId: z.string().uuid(),
    pathSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
    answers: z.record(z.string().uuid(), z.string().min(1).max(100))
      .refine((value) => Object.keys(value).length >= 1 && Object.keys(value).length <= 30),
  }).safeParse({ lessonId, pathSlug, answers });
  if (!parsed.success) throw new Error("Invalid checkpoint submission.");

  const { supabase } = await getActiveLearner();
  const { data, error } = await supabase.rpc("submit_lesson_checkpoint", {
    p_lesson_id: parsed.data.lessonId,
    p_answers: parsed.data.answers,
  });
  if (error) throw new Error(`Could not grade lesson checkpoint: ${error.message}`);
  const result = z.array(z.object({
    score_percent: z.number().int().min(0).max(100),
    passed: z.boolean(),
  })).parse(data)[0];
  if (!result) throw new Error("Checkpoint service returned no score.");

  revalidatePath(`/paths/${parsed.data.pathSlug}`);
  return result;
}

export async function completeLesson(lessonId: string, pathSlug: string) {
  const parsed = lessonRequestSchema.safeParse({ lessonId, pathSlug });
  if (!parsed.success) throw new Error("Invalid lesson completion request.");

  const { supabase } = await getActiveLearner();
  const { data, error } = await supabase.rpc("complete_lesson", {
    p_lesson_id: parsed.data.lessonId,
  });
  if (error) throw new Error(`Could not complete lesson: ${error.message}`);
  if (typeof data !== "string") throw new Error("Lesson completion service returned an invalid timestamp.");

  revalidatePath(`/paths/${parsed.data.pathSlug}`);
  revalidatePath("/dashboard");
  return data;
}
