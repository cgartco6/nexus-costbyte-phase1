import test from "node:test";
import assert from "node:assert/strict";
import { buildPayFastSignature } from "../src/lib/payments/payfast";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const INTENT_ID =
  process.env.E2E_PAYFAST_INTENT_ID || "00000000-0000-4000-8000-000000000010";
const PASSPHRASE = process.env.PAYFAST_PASSPHRASE || "";

function toFormUrlEncoded(fields: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    params.set(k, v);
  }
  return params.toString();
}

test("e2e payfast webhook: mismatched amount is 400; valid COMPLETE is 200 and replay is idempotent", async () => {
  const mismatchFields: Record<string, string> = {
    m_payment_id: INTENT_ID,
    pf_payment_id: `pf-mismatch-${Date.now()}`,
    payment_status: "COMPLETE",
    amount_gross: "1.00",
  };
  mismatchFields.signature = buildPayFastSignature(mismatchFields, PASSPHRASE);

  const mismatchRes = await fetch(`${BASE_URL}/api/webhooks/payfast`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: toFormUrlEncoded(mismatchFields),
  });
  assert.equal(mismatchRes.status, 400);

  const validFields: Record<string, string> = {
    m_payment_id: INTENT_ID,
    pf_payment_id: "pf-live-1001",
    payment_status: "COMPLETE",
    amount_gross: "49.00",
  };
  validFields.signature = buildPayFastSignature(validFields, PASSPHRASE);
  const validBody = toFormUrlEncoded(validFields);

  const firstRes = await fetch(`${BASE_URL}/api/webhooks/payfast`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: validBody,
  });
  assert.equal(firstRes.status, 200);

  const replayRes = await fetch(`${BASE_URL}/api/webhooks/payfast`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: validBody,
  });
  assert.equal(replayRes.status, 200);
});
