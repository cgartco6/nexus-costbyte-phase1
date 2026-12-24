import crypto from "node:crypto";

export function encodePayFastValue(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, "+");
}

export function buildPayFastSignature(
  params: Record<string, string>,
  passphrase?: string
): string {
  const keys = Object.keys(params)
    .filter((k) => k !== "signature" && params[k].trim() !== "")
    .sort();

  const query = keys
    .map((k) => `${k}=${encodePayFastValue(params[k])}`)
    .join("&");

  const withPassphrase = passphrase?.trim()
    ? `${query}&passphrase=${encodePayFastValue(passphrase)}`
    : query;

  return crypto.createHash("md5").update(withPassphrase).digest("hex");
}

export function parseZarAmountToCents(rawAmount: string | undefined): number | null {
  if (!rawAmount) return null;
  const normalized = rawAmount.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}
