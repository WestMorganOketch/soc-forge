"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";

async function adminClient() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) throw new Error("Sign in to use the administration portal.");
  const { data, error } = await supabase.rpc("get_my_profile").single();
  if (error) throw new Error(`Could not load administrator profile: ${error.message}`);
  const profile = myProfileSchema.parse(data);
  if (profile.role !== "admin" || profile.suspended_at) throw new Error("Administrator access is required.");
  return supabase;
}

function value(formData: FormData, key: string) {
  const result = formData.get(key);
  return typeof result === "string" ? result : "";
}

export async function reviewFacilitatorContent(formData: FormData) {
  const input = z.object({
    table: z.enum(["learning_paths", "modules", "lessons", "labs", "lab_questions", "lab_hints", "lab_solutions"]),
    contentId: z.string().uuid(),
    approve: z.enum(["true", "false"]),
    feedback: z.string().max(2000),
  }).safeParse({
    table: value(formData, "table"),
    contentId: value(formData, "contentId"),
    approve: value(formData, "approve"),
    feedback: value(formData, "feedback"),
  });
  if (!input.success) throw new Error("Invalid content review request.");
  const supabase = await adminClient();
  const { error } = await supabase.rpc("review_facilitator_content", {
    p_table: input.data.table,
    p_content_id: input.data.contentId,
    p_approve: input.data.approve === "true",
    p_feedback: input.data.feedback || null,
  });
  if (error) throw new Error(`Could not review content: ${error.message}`);
  revalidatePath("/admin");
  revalidatePath("/facilitator");
}

export async function setFacilitatorAccount(formData: FormData) {
  const input = z.object({
    userId: z.string().uuid(),
    active: z.enum(["true", "false"]),
  }).safeParse({
    userId: value(formData, "userId"),
    active: value(formData, "active"),
  });
  if (!input.success) throw new Error("Invalid facilitator account request.");
  const supabase = await adminClient();
  const { error } = await supabase.rpc("admin_set_facilitator", {
    p_user_id: input.data.userId,
    p_active: input.data.active === "true",
  });
  if (error) throw new Error(`Could not update facilitator account: ${error.message}`);
  revalidatePath("/admin");
}

export async function setAccountActive(formData: FormData) {
  const input = z.object({
    userId: z.string().uuid(),
    active: z.enum(["true", "false"]),
  }).safeParse({
    userId: value(formData, "userId"),
    active: value(formData, "active"),
  });
  if (!input.success) throw new Error("Invalid account status request.");
  const supabase = await adminClient();
  const { error } = await supabase.rpc("admin_set_account_active", {
    p_user_id: input.data.userId,
    p_active: input.data.active === "true",
  });
  if (error) throw new Error(`Could not update account status: ${error.message}`);
  revalidatePath("/admin");
}

export async function setContentReviewRequired(formData: FormData) {
  const required = z.enum(["true", "false"]).safeParse(value(formData, "reviewRequired"));
  if (!required.success) throw new Error("Invalid review workflow setting.");
  const supabase = await adminClient();
  const { error } = await supabase.from("content_review_settings")
    .update({ review_required: required.data === "true", updated_at: new Date().toISOString() })
    .eq("singleton", true);
  if (error) throw new Error(`Could not update review workflow: ${error.message}`);
  revalidatePath("/admin");
}

export async function resolveFacilitatorRequest(formData: FormData) {
  const input = z.object({
    requestId: z.string().uuid(),
    status: z.enum(["resolved", "rejected"]),
  }).safeParse({
    requestId: value(formData, "requestId"),
    status: value(formData, "status"),
  });
  if (!input.success) throw new Error("Invalid facilitator request update.");
  const supabase = await adminClient();
  const { error } = await supabase.from("facilitator_content_requests")
    .update({ status: input.data.status })
    .eq("id", input.data.requestId)
    .eq("status", "open");
  if (error) throw new Error(`Could not update facilitator request: ${error.message}`);
  revalidatePath("/admin");
}
