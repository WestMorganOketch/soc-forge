"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function joinCohortWithInvite(formData: FormData) {
  const inviteCode = z.string().trim().min(8).max(64)
    .safeParse(formData.get("inviteCode"));
  if (!inviteCode.success) throw new Error("Enter a valid cohort invite code.");
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in before joining a cohort.");
  const { error } = await supabase.rpc("enroll_with_invite", {
    p_invite_code: inviteCode.data,
  });
  if (error) throw new Error(`Could not join cohort: ${error.message}`);
  revalidatePath("/dashboard");
}
