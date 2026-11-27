import { z } from "zod";
import { authenticateAutomationRequest } from "@/lib/automation-webhook";
import { readAutomationBody } from "@/lib/automation-body";
import { createServiceClient } from "@/lib/supabase/service";

const claimSchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
}).strict();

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
  const parsed = claimSchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid event claim request." }, { status: 400 });

  const { data, error } = await createServiceClient().rpc("claim_automation_events", {
    p_limit: parsed.data.limit,
  });
  if (error) throw new Error(`Could not claim automation events: ${error.message}`);
  return Response.json({ events: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
