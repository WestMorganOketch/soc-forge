"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validateArtifactFile } from "@/lib/artifact-file";
import { myProfileSchema } from "@/lib/schemas/profile";
import { createClient } from "@/lib/supabase/server";

export type ArtifactSubmissionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const initialArtifactSubmissionState: ArtifactSubmissionState = {
  status: "idle",
  message: "",
};

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function submitLabArtifact(
  _previousState: ArtifactSubmissionState,
  formData: FormData,
): Promise<ArtifactSubmissionState> {
  const input = z.object({
    labId: z.string().uuid(),
    cohortId: z.string().uuid(),
    contentText: z.string().max(20000),
  }).safeParse({
    labId: formText(formData, "labId"),
    cohortId: formText(formData, "cohortId"),
    contentText: typeof formData.get("contentText") === "string" ? formData.get("contentText") : "",
  });
  if (!input.success) return { status: "error", message: "Enter a valid report or choose an assigned lab." };

  const rawFile = formData.get("artifact");
  const file = rawFile instanceof File && rawFile.size > 0 ? rawFile : null;
  const hasText = input.data.contentText.trim().length > 0;
  if (Number(hasText) + Number(Boolean(file)) !== 1) {
    return { status: "error", message: "Provide report text or attach one supported artifact file, not both." };
  }

  let validatedFile: Awaited<ReturnType<typeof validateArtifactFile>> | null = null;
  let safeFileName = "";
  if (file) {
    try {
      validatedFile = await validateArtifactFile(file);
    } catch (error) {
      return {
        status: "error",
        message: error instanceof Error ? error.message : "The artifact file is invalid.",
      };
    }
    safeFileName = file.name.replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(0, 120);
    if (!safeFileName) return { status: "error", message: "The artifact filename is invalid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return { status: "error", message: "Sign in before submitting an artifact." };
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not verify learner role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "learner" || profile.suspended_at) {
    return { status: "error", message: "An active learner account is required to submit an artifact." };
  }

  const { data: availableCohorts, error: cohortError } = await supabase.rpc("get_my_lab_submission_cohorts", {
    p_lab_id: input.data.labId,
  });
  if (cohortError) throw new Error(`Could not verify the lab assignment: ${cohortError.message}`);
  const cohortOptions = z.array(z.object({
    cohort_id: z.string().uuid(),
    cohort_title: z.string(),
  })).parse(availableCohorts ?? []);
  if (!cohortOptions.some((cohort) => cohort.cohort_id === input.data.cohortId)) {
    return { status: "error", message: "This lab is not assigned to one of your active cohorts." };
  }

  let objectPath: string | null = null;
  if (validatedFile && file) {
    objectPath = `${user.id}/${input.data.cohortId}/${input.data.labId}/${crypto.randomUUID()}${validatedFile.extension}`;
    const { error: uploadError } = await supabase.storage.from("artifacts").upload(
      objectPath,
      validatedFile.bytes,
      { contentType: validatedFile.mediaType, upsert: false },
    );
    if (uploadError) throw new Error(`Could not upload artifact: ${uploadError.message}`);
  }

  const { error: insertError } = await supabase.from("artifact_submissions").insert({
    learner_id: user.id,
    cohort_id: input.data.cohortId,
    lab_id: input.data.labId,
    file_path: objectPath,
    file_name: objectPath ? safeFileName : null,
    media_type: objectPath ? validatedFile?.mediaType : null,
    content_text: hasText ? input.data.contentText : null,
  });
  if (insertError) {
    if (objectPath) {
      const { error: cleanupError } = await supabase.storage.from("artifacts").remove([objectPath]);
      if (cleanupError) {
        throw new Error(`Could not save submission (${insertError.message}) or remove its uploaded file (${cleanupError.message}).`);
      }
    }
    if (insertError.code === "23505") {
      return { status: "error", message: "A submission is already waiting for review for this lab and cohort." };
    }
    throw new Error(`Could not save artifact submission: ${insertError.message}`);
  }

  revalidatePath("/facilitator");
  return { status: "success", message: "Artifact submitted to your facilitator for review." };
}

export async function reviewLabArtifact(
  _previousState: ArtifactSubmissionState,
  formData: FormData,
): Promise<ArtifactSubmissionState> {
  const input = z.object({
    submissionId: z.string().uuid(),
    status: z.enum(["reviewed", "revision_requested"]),
    score: z.coerce.number().int().min(0).max(100),
    feedback: z.string().trim().min(1).max(2000),
  }).safeParse({
    submissionId: formText(formData, "submissionId"),
    status: formText(formData, "status"),
    score: formText(formData, "score"),
    feedback: formText(formData, "feedback"),
  });
  if (!input.success) return { status: "error", message: "Enter a score from 0 to 100 and review feedback." };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return { status: "error", message: "Sign in before reviewing submissions." };
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not verify reviewer role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (!["facilitator", "admin"].includes(profile.role) || profile.suspended_at) {
    return { status: "error", message: "An active facilitator or admin account is required." };
  }

  const { data, error } = await supabase.from("artifact_submissions").update({
    status: input.data.status,
    score: input.data.score,
    feedback: input.data.feedback,
    reviewed_by: user.id,
  }).eq("id", input.data.submissionId).eq("status", "submitted").select("id").maybeSingle();
  if (error) throw new Error(`Could not review artifact submission: ${error.message}`);
  if (!data) return { status: "error", message: "Submission is no longer waiting for review or is outside your cohort." };

  revalidatePath("/facilitator");
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  return { status: "success", message: "Review saved and returned to the learner." };
}
