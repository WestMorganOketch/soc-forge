type AutomationBodyResult =
  | { ok: true; body: string }
  | { ok: false; response: Response };

export async function readAutomationBody(request: Request): Promise<AutomationBodyResult> {
  const maxBytes = 16_384;
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxBytes)) {
    return { ok: false, response: Response.json({ error: "Request body is too large." }, { status: 413 }) };
  }

  const reader = request.body?.getReader();
  if (!reader) return { ok: true, body: "" };
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return { ok: false, response: Response.json({ error: "Request body is too large." }, { status: 413 }) };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, body: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, response: Response.json({ error: "Request body must be valid UTF-8." }, { status: 400 }) };
  }
}
