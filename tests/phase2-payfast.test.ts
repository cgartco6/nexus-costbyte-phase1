import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPayFastSignature,
  verifyPayFastSignature,
} from "../src/lib/payments/payfast";

test("buildPayFastSignature and verifyPayFastSignature validate passphrase-signed payloads", () => {
  const fields: Record<string, string> = {
    merchant_id: "10000100",
    merchant_key: "46f0cd694581a",
    amount: "299.00",
    item_name: "CostByte Starter Plan",
  };
  const passphrase = "sandbox-passphrase-value";
  const sig = buildPayFastSignature(fields, passphrase);

  assert.equal(verifyPayFastSignature(fields, sig, passphrase), true);
  assert.equal(verifyPayFastSignature(fields, sig, "wrong-passphrase"), false);
  assert.equal(verifyPayFastSignature(fields, undefined, passphrase), false);
});

test("buildPayFastSignature ignores existing signature field and trims values", () => {
  const base = {
    merchant_id: "10000100",
    amount: "49.00",
  };
  const withSig = {
    ...base,
    signature: "stale-signature",
  };

  assert.equal(
    buildPayFastSignature(base, undefined),
    buildPayFastSignature(withSig, undefined)
  );
});
