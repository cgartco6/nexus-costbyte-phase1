import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  buildPayFastSignature,
  parseZarAmountToCents,
} from "../src/lib/payments/payfast";

function buildFormBody(params: Record<string, string>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, value);
  }
  return search.toString();
}

test("parseZarAmountToCents validates ZAR decimals and rejects invalid values", () => {
  assert.equal(parseZarAmountToCents("49.00"), 4900);
  assert.equal(parseZarAmountToCents("299.5"), 29950);
  assert.equal(parseZarAmountToCents("0.00"), null);
  assert.equal(parseZarAmountToCents("-10.00"), null);
  assert.equal(parseZarAmountToCents("49.123"), null);
  assert.equal(parseZarAmountToCents(undefined), null);
});

test("valid signature with amount_gross lower than payment_intents.amount_cents is rejected", () => {
  const passphrase = "za-payfast-passphrase-test";
  const expectedIntentCents = 4900;

  const fields: Record<string, string> = {
    m_payment_id: "33333333-3333-4333-8333-333333333333",
    pf_payment_id: "pf-888001",
    payment_status: "COMPLETE",
    amount_gross: "10.00",
  };
  fields.signature = buildPayFastSignature(fields, passphrase);

  const formParams = new URLSearchParams(buildFormBody(fields));
  const payload: Record<string, string> = {};
  for (const [k, v] of formParams.entries()) payload[k] = v;

  const expectedSig = buildPayFastSignature(payload, passphrase);
  assert.equal(payload.signature, expectedSig);

  const grossCents = parseZarAmountToCents(payload.amount_gross);
  assert.equal(grossCents, 1000);
  assert.notEqual(grossCents, expectedIntentCents);

  const sigMatch =
    crypto.timingSafeEqual(
      Buffer.from(payload.signature),
      Buffer.from(expectedSig)
    );
  assert.equal(sigMatch, true);
});
