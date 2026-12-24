import crypto from "node:crypto";

export function encodePayFastValue(value: string): string {
  return encodeURIComponent(value.trim())
    .replace(/%20/g, "+")
    .replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function buildPayFastSignature(
  fields: Record<string, string>,
  passphrase?: string
): string {
  const pairs: string[] = [];

  for (const [key, rawVal] of Object.entries(fields)) {
    if (key === "signature") continue;
    if (rawVal === undefined || rawVal === null) continue;
    const val = String(rawVal).trim();
    if (val === "") continue;
    pairs.push(`${key}=${encodePayFastValue(val)}`);
  }

  let payload = pairs.join("&");
  if (passphrase && passphrase.trim().length > 0) {
    payload += `&passphrase=${encodePayFastValue(passphrase.trim())}`;
  }

  return crypto.createHash("md5").update(payload).digest("hex");
}

export function verifyPayFastSignature(
  fields: Record<string, string>,
  receivedSignature: string | undefined,
  passphrase?: string
): boolean {
  if (!receivedSignature) return false;
  const expected = buildPayFastSignature(fields, passphrase);
  const a = Buffer.from(expected.toLowerCase(), "utf8");
  const b = Buffer.from(receivedSignature.trim().toLowerCase(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
