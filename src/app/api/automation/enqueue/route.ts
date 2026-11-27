import { z } from "zod";
import { authenticateAutomationRequest } from "@/lib/automation-webhook";
import { readAutomationBody } from "@/lib/automation-body";
import { createServiceClient } from "@/lib/supabase/service";

const enqueueSchema = z.object({
  job: z.enum(["assignment_deadlines", "weekly_cohort_digest"]),
  horizonHours: z.number().int().min(1).max(168).optional(),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict().superRefine((value, context) => {
  if (value.job === "assignment_deadlines" && value.weekStart) {
    context.addIssue({ code: "custom", message: "weekStart only applies to weekly digest jobs." });
  }
  if (value.job === "weekly_cohort_digest" && value.horizonHours !== undefined) {
    context.addIssue({ code: "custom", message: "horizonHours only applies to assignment reminders." });
  }
});

export async function POST(request: Request) {
  const requestBody = await readAutomationBody(request);
  if (!requestBody.ok) return requestBody.response;
  const { body } = requestBody;
  const unauthorized = await authenticateAutomationRequest(request, body);
  if (unauthorized) return unauthorized;

  let raw: unknown;
  try {
    raw = JSON.parse(body!);
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = enqueueSchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid automation job request." }, { status: 400 });

  const supabase = createServiceClient();
  const result = parsed.data.job === "assignment_deadlines"
    ? await supabase.rpc("enqueue_assignment_deadline_reminders", {
        p_horizon: `${parsed.data.horizonHours ?? 24} hours`,
      })
    : await supabase.rpc("enqueue_weekly_cohort_digests",
        parsed.data.weekStart ? { p_week_start: parsed.data.weekStart } : {});
  if (result.error) throw new Error(`Could not enqueue automation job: ${result.error.message}`);
  return Response.json({ enqueued: result.data ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
