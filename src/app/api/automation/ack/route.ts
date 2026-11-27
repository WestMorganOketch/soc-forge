import { z } from "zod";
import { authenticateAutomationRequest } from "@/lib/automation-webhook";
import { readAutomationBody } from "@/lib/automation-body";
import { createServiceClient } from "@/lib/supabase/service";

const acknowledgementSchema = z.object({
  eventId: z.string().uuid(),
  success: z.boolean(),
  error: z.string().max(1000).optional(),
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
  const parsed = acknowledgementSchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid event acknowledgement." }, { status: 400 });

  const { error } = await createServiceClient().rpc("complete_automation_event", {
    p_event_id: parsed.data.eventId,
    p_success: parsed.data.success,
    p_error: parsed.data.error ?? null,
  });
  if (error) throw new Error(`Could not acknowledge automation event: ${error.message}`);
  return Response.json({ accepted: true }, { headers: { "Cache-Control": "no-store" } });
}
