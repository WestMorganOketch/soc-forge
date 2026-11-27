"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const completionSchema = z.object({
  lessonId: z.string().uuid(),
  pathSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
});

export async function markLessonComplete(formData: FormData) {
  const parsed = completionSchema.safeParse({
    lessonId: formData.get("lessonId"),
    pathSlug: formData.get("pathSlug"),
  });
  if (!parsed.success) throw new Error("Invalid lesson completion request.");

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in before updating lesson progress.");

  const { error } = await supabase.from("lesson_progress").upsert(
    {
      user_id: user.id,
      lesson_id: parsed.data.lessonId,
      completed_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "user_id,lesson_id" },
  );
  if (error) throw new Error(`Could not save lesson progress: ${error.message}`);

  revalidatePath(`/paths/${parsed.data.pathSlug}`);
  revalidatePath("/dashboard");
}

export async function recordLessonTime(lessonId: string, seconds: number) {
  const parsed = z.object({
    lessonId: z.string().uuid(),
    seconds: z.number().int().min(1).max(60),
  }).safeParse({ lessonId, seconds });
  if (!parsed.success) throw new Error("Invalid lesson time update.");
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in before tracking lesson time.");
  const { error } = await supabase.rpc("record_lesson_time", {
    p_lesson_id: parsed.data.lessonId,
    p_seconds: parsed.data.seconds,
  });
  if (error) throw new Error(`Could not record lesson time: ${error.message}`);
}
