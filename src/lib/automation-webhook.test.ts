import { describe, expect, it } from "vitest";
import { signAutomationBody, verifyAutomationSignature } from "./automation-signature";
import { readAutomationBody } from "./automation-body";

const secret = "local-automation-secret-with-at-least-32-characters";
const timestamp = "1770000000";
const nonce = "1b671a64-40d5-491e-99b0-da01ff1f3341";
const body = JSON.stringify({ limit: 25 });

describe("signed automation requests", () => {
  it("accepts a valid signature and rejects changed payloads", () => {
    const signature = signAutomationBody(timestamp, nonce, body, secret);
    expect(verifyAutomationSignature(timestamp, nonce, body, signature, secret, 1770000000)).toBe(true);
    expect(verifyAutomationSignature(timestamp, nonce, `${body} `, signature, secret, 1770000000)).toBe(false);
  });

  it("rejects stale timestamps, malformed nonces, and malformed signatures", () => {
    const signature = signAutomationBody(timestamp, nonce, body, secret);
    expect(verifyAutomationSignature(timestamp, nonce, body, signature, secret, 1770000301)).toBe(false);
    expect(verifyAutomationSignature(timestamp, "not-a-uuid", body, signature, secret, 1770000000)).toBe(false);
    expect(verifyAutomationSignature(timestamp, nonce, body, "00", secret, 1770000000)).toBe(false);
  });

  it("bounds request bodies before buffering and rejects invalid UTF-8", async () => {
    const oversized = await readAutomationBody(new Request("http://localhost", {
      method: "POST",
      body: "x".repeat(16_385),
    }));
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.response.status).toBe(413);

    const invalidUtf8 = await readAutomationBody(new Request("http://localhost", {
      method: "POST",
      body: new Uint8Array([0xff]),
    }));
    expect(invalidUtf8.ok).toBe(false);
    if (!invalidUtf8.ok) expect(invalidUtf8.response.status).toBe(400);
  });
});
