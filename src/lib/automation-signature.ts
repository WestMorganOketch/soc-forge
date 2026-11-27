import { createHmac, timingSafeEqual } from "node:crypto";

export function signAutomationBody(timestamp: string, nonce: string, body: string, secret: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${nonce}.${body}`).digest("hex");
}

export function verifyAutomationSignature(
  timestamp: string,
  nonce: string,
  body: string,
  signature: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (!/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nonce)
    || !/^[0-9a-f]{64}$/i.test(signature) || Math.abs(nowSeconds - Number(timestamp)) > 300) {
    return false;
  }
  const expected = Buffer.from(signAutomationBody(timestamp, nonce, body, secret), "hex");
  const supplied = Buffer.from(signature, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
