import { createServiceClient } from "./supabase/service";
import { verifyAutomationSignature } from "./automation-signature";

export async function authenticateAutomationRequest(request: Request, body: string) {
  const secret = process.env.AUTOMATION_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTOMATION_WEBHOOK_SECRET must be configured with at least 32 characters.");
  }
  const timestamp = request.headers.get("x-socforge-timestamp") ?? "";
  const nonce = request.headers.get("x-socforge-nonce") ?? "";
  const signature = request.headers.get("x-socforge-signature") ?? "";
  if (!verifyAutomationSignature(timestamp, nonce, body, signature, secret)) {
    return Response.json({ error: "Invalid or expired automation signature." }, { status: 401 });
  }

  const { error } = await createServiceClient().rpc("register_automation_webhook_request", {
    p_nonce: nonce,
  });
  if (error?.code === "23505" || error?.message.includes("AUTOMATION_REQUEST_REPLAYED")) {
    return Response.json({ error: "Automation request has already been used." }, { status: 409 });
  }
  if (error?.message.includes("AUTOMATION_RATE_LIMITED")) {
    return Response.json({ error: "Automation request rate limit exceeded." }, { status: 429 });
  }
  if (error) throw new Error(`Could not register automation request: ${error.message}`);
  return null;
}
