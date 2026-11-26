"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

const answerInputSchema = z.object({
  labId: z.string().uuid(),
  questionId: z.string().uuid(),
  answer: z.string().trim().min(1).max(500),
});

const answerResultSchema = z.array(z.object({
  answer_correct: z.boolean(),
  lab_solved: z.boolean(),
  points_awarded: z.number().int().nonnegative(),
  first_blood: z.boolean(),
  attempts_remaining: z.number().int().nonnegative(),
}));

export type AnswerState =
  | { status: "idle" }
  | { status: "correct"; solved: boolean; pointsAwarded: number; firstBlood: boolean; attemptsRemaining: number }
  | { status: "incorrect"; attemptsRemaining: number }
  | { status: "error"; message: string };

export const initialAnswerState: AnswerState = { status: "idle" };

export async function submitLabAnswer(
  _previousState: AnswerState,
  formData: FormData,
): Promise<AnswerState> {
  const input = answerInputSchema.safeParse({
    labId: formData.get("labId"),
    questionId: formData.get("questionId"),
    answer: formData.get("answer"),
  });
  if (!input.success) {
    return { status: "error", message: "Enter an answer of 1–500 characters." };
  }

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return { status: "error", message: "Sign in before submitting an answer." };

  const encryptionKey = process.env.ANSWER_ENCRYPTION_KEY;
  const digestKey = process.env.ANSWER_DIGEST_KEY;
  if (!encryptionKey || encryptionKey.length < 32 || !digestKey || digestKey.length < 32) {
    throw new Error("Answer encryption and attempt digest keys must each be at least 32 characters.");
  }

  const serviceClient = createServiceClient();
  const { data, error } = await serviceClient.rpc("submit_lab_answer", {
    p_user_id: user.id,
    p_lab_id: input.data.labId,
    p_question_id: input.data.questionId,
    p_submitted_answer: input.data.answer,
    p_encryption_key: encryptionKey,
    p_digest_key: digestKey,
  });
  if (error) {
    if (error.message.includes("RATE_LIMITED")) {
      return { status: "error", message: "Attempt limit reached. Wait a minute before trying again." };
    }
    if (error.message.includes("Not authorized") || error.message.includes("Account unavailable")) {
      return { status: "error", message: "This account cannot submit lab answers." };
    }
    throw new Error(`Could not verify lab answer: ${error.message}`);
  }

  const parsedResult = answerResultSchema.safeParse(data);
  if (!parsedResult.success || parsedResult.data.length !== 1) {
    throw new Error("The lab answer service returned an invalid response.");
  }
  const [result] = parsedResult.data;
  if (!result.answer_correct) {
    return { status: "incorrect", attemptsRemaining: result.attempts_remaining };
  }
  return {
    status: "correct",
    solved: result.lab_solved,
    pointsAwarded: result.points_awarded,
    firstBlood: result.first_blood,
    attemptsRemaining: result.attempts_remaining,
  };
}

const hintInputSchema = z.object({
  hintId: z.string().uuid(),
});

const hintResultSchema = z.array(z.object({
  hint_text: z.string(),
  points_remaining: z.number().int().nonnegative(),
}));

export type HintState =
  | { status: "idle" }
  | { status: "unlocked"; text: string; pointsRemaining: number }
  | { status: "error"; message: string };

export const initialHintState: HintState = { status: "idle" };

export async function unlockLabHint(
  _previousState: HintState,
  formData: FormData,
): Promise<HintState> {
  const input = hintInputSchema.safeParse({ hintId: formData.get("hintId") });
  if (!input.success) return { status: "error", message: "Invalid hint request." };

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return { status: "error", message: "Sign in before unlocking hints." };

  const serviceClient = createServiceClient();
  const { data, error } = await serviceClient.rpc("unlock_lab_hint", {
    p_user_id: user.id,
    p_hint_id: input.data.hintId,
  });
  if (error) {
    if (error.message.includes("INSUFFICIENT_POINTS")) {
      return { status: "error", message: "Earn more points before unlocking this hint." };
    }
    if (error.message.includes("Not authorized")) {
      return { status: "error", message: "This account cannot unlock hints." };
    }
    throw new Error(`Could not unlock lab hint: ${error.message}`);
  }

  const parsedResult = hintResultSchema.safeParse(data);
  if (!parsedResult.success || parsedResult.data.length !== 1) {
    throw new Error("The hint service returned an invalid response.");
  }
  return {
    status: "unlocked",
    text: parsedResult.data[0].hint_text,
    pointsRemaining: parsedResult.data[0].points_remaining,
  };
}
