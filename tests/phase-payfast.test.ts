import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

type PaymentIntentRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  provider: "PAYFAST" | "MANUAL_EFT" | "STRIPE" | "PAYPAL";
  amount_cents: number;
  credits_to_allocate: number;
  status: "PENDING_VERIFICATION" | "PAID" | "REFUNDED" | "FAILED";
  provider_reference: string | null;
};

type LedgerEntryRow = {
  tenant_id: string;
  user_id: string;
  entry_type: "ALLOCATE" | "RESERVE" | "CONSUME" | "REFUND";
  delta_credits: number;
  idempotency_key: string;
  reference_id: string;
};

type WebhookEventRow = {
  provider: "PAYFAST";
  event_hash: string;
  verified: boolean;
  payload: Record<string, string>;
};

function encodePayFastValue(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, "+");
}

function buildPayFastSignature(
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

function buildFormBody(params: Record<string, string>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, value);
  }
  return search.toString();
}

/**
 * Mirrors src/app/api/webhooks/payfast/route.ts against an in-memory store so
 * signature verification, replay deduplication, status gating, and idempotent
 * credit allocation can be asserted without a live PostgreSQL instance.
 */
async function simulatePayFastWebhook(params: {
  rawBody: string;
  passphrase?: string;
  intents: Map<string, PaymentIntentRow>;
  balances: Map<string, number>;
  ledgerByKey: Map<string, LedgerEntryRow>;
  webhookEventsByHash: Map<string, WebhookEventRow>;
}) {
  const formParams = new URLSearchParams(params.rawBody);
  const payload: Record<string, string> = {};
  for (const [k, v] of formParams.entries()) {
    payload[k] = v;
  }

  const receivedSig = (payload.signature ?? "").toLowerCase();
  const expectedSig = buildPayFastSignature(payload, params.passphrase);

  const sigValid =
    receivedSig.length > 0 &&
    receivedSig.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(receivedSig), Buffer.from(expectedSig));

  const eventHash = crypto
    .createHash("sha256")
    .update(`payfast:${params.rawBody}`)
    .digest("hex");

  if (!params.webhookEventsByHash.has(eventHash)) {
    params.webhookEventsByHash.set(eventHash, {
      provider: "PAYFAST",
      event_hash: eventHash,
      verified: sigValid,
      payload,
    });
  }

  if (!sigValid) {
    return { status: 400, body: { error: "Invalid signature" } };
  }

  const intentId = payload.m_payment_id;
  const paymentStatus = payload.payment_status;

  if (!intentId || paymentStatus !== "COMPLETE") {
    return {
      status: 200,
      body: { received: true, status: paymentStatus ?? "IGNORED" },
    };
  }

  const intent = params.intents.get(intentId);
  if (!intent || intent.provider !== "PAYFAST") {
    return { status: 404, body: { error: "Intent not found" } };
  }

  if (intent.status !== "PAID") {
    intent.status = "PAID";
    intent.provider_reference = payload.pf_payment_id ?? null;

    if (intent.credits_to_allocate > 0) {
      const idempotencyKey = `payfast:${intent.id}`;
      if (!params.ledgerByKey.has(idempotencyKey)) {
        const balanceKey = `${intent.tenant_id}:${intent.user_id}`;
        const prevBalance = params.balances.get(balanceKey) ?? 0;
        params.balances.set(balanceKey, prevBalance + intent.credits_to_allocate);

        params.ledgerByKey.set(idempotencyKey, {
          tenant_id: intent.tenant_id,
          user_id: intent.user_id,
          entry_type: "ALLOCATE",
          delta_credits: intent.credits_to_allocate,
          idempotency_key: idempotencyKey,
          reference_id: payload.pf_payment_id ?? intent.id,
        });
      }
    }
  }

  return { status: 200, body: { received: true, status: "PAID" } };
}

test("PayFast MD5 signature changes with passphrase and encodes spaces as '+'", () => {
  const fields = {
    merchant_id: "10000100",
    merchant_key: "46f0cd694581a",
    m_payment_id: "intent-1",
    amount: "49.00",
    item_name: "CostByte Starter Pack R49",
    empty_field: "",
  };

  const withoutPassphrase = buildPayFastSignature(fields);
  const withPassphrase = buildPayFastSignature(fields, "sec r3t");

  assert.notEqual(withoutPassphrase, withPassphrase);

  const manualCanonical =
    "amount=49.00&item_name=CostByte+Starter+Pack+R49&m_payment_id=intent-1&merchant_id=10000100&merchant_key=46f0cd694581a&passphrase=sec+r3t";
  const manualMd5 = crypto
    .createHash("md5")
    .update(manualCanonical)
    .digest("hex");

  assert.equal(withPassphrase, manualMd5);
});

test("ITN webhook rejects invalid and tampered signatures without allocating credits", async () => {
  const passphrase = "za-payfast-passphrase-test";
  const intentId = "11111111-1111-4111-8111-111111111111";
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  const intents = new Map<string, PaymentIntentRow>([
    [
      intentId,
      {
        id: intentId,
        tenant_id: tenantId,
        user_id: userId,
        provider: "PAYFAST",
        amount_cents: 4900,
        credits_to_allocate: 25,
        status: "PENDING_VERIFICATION",
        provider_reference: null,
      },
    ],
  ]);
  const balances = new Map<string, number>([[`${tenantId}:${userId}`, 10]]);
  const ledgerByKey = new Map<string, LedgerEntryRow>();
  const webhookEventsByHash = new Map<string, WebhookEventRow>();

  // 1. Missing / forged signature
  const forgedPayload = {
    m_payment_id: intentId,
    pf_payment_id: "pf-999001",
    payment_status: "COMPLETE",
    amount_gross: "49.00",
    signature: "00000000000000000000000000000000",
  };
  const forgedRes = await simulatePayFastWebhook({
    rawBody: buildFormBody(forgedPayload),
    passphrase,
    intents,
    balances,
    ledgerByKey,
    webhookEventsByHash,
  });
  assert.equal(forgedRes.status, 400);
  assert.equal(intents.get(intentId)?.status, "PENDING_VERIFICATION");
  assert.equal(balances.get(`${tenantId}:${userId}`), 10);

  // 2. Valid signature for fields, but amount tampered after signing
  const signedFields: Record<string, string> = {
    m_payment_id: intentId,
    pf_payment_id: "pf-999002",
    payment_status: "COMPLETE",
    amount_gross: "49.00",
  };
  signedFields.signature = buildPayFastSignature(signedFields, passphrase);
  signedFields.amount_gross = "1.00";

  const tamperedRes = await simulatePayFastWebhook({
    rawBody: buildFormBody(signedFields),
    passphrase,
    intents,
    balances,
    ledgerByKey,
    webhookEventsByHash,
  });
  assert.equal(tamperedRes.status, 400);
  assert.equal(intents.get(intentId)?.status, "PENDING_VERIFICATION");
  assert.equal(balances.get(`${tenantId}:${userId}`), 10);
  assert.equal(ledgerByKey.size, 0);
});

test("ITN webhook ignores non-COMPLETE status, then allocates credits idempotently once", async () => {
  const passphrase = "za-payfast-passphrase-test";
  const intentId = "22222222-2222-4222-8222-222222222222";
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const userId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  const intents = new Map<string, PaymentIntentRow>([
    [
      intentId,
      {
        id: intentId,
        tenant_id: tenantId,
        user_id: userId,
        provider: "PAYFAST",
        amount_cents: 4900,
        credits_to_allocate: 25,
        status: "PENDING_VERIFICATION",
        provider_reference: null,
      },
    ],
  ]);
  const balances = new Map<string, number>([[`${tenantId}:${userId}`, 5]]);
  const ledgerByKey = new Map<string, LedgerEntryRow>();
  const webhookEventsByHash = new Map<string, WebhookEventRow>();

  // Pending / non-COMPLETE ITN should not allocate credits
  const pendingFields: Record<string, string> = {
    m_payment_id: intentId,
    pf_payment_id: "pf-777000",
    payment_status: "PENDING",
    amount_gross: "49.00",
  };
  pendingFields.signature = buildPayFastSignature(pendingFields, passphrase);

  const pendingRes = await simulatePayFastWebhook({
    rawBody: buildFormBody(pendingFields),
    passphrase,
    intents,
    balances,
    ledgerByKey,
    webhookEventsByHash,
  });
  assert.equal(pendingRes.status, 200);
  assert.equal(intents.get(intentId)?.status, "PENDING_VERIFICATION");
  assert.equal(balances.get(`${tenantId}:${userId}`), 5);

  // Valid COMPLETE ITN allocates 25 credits once
  const completeFields: Record<string, string> = {
    m_payment_id: intentId,
    pf_payment_id: "pf-777001",
    payment_status: "COMPLETE",
    amount_gross: "49.00",
  };
  completeFields.signature = buildPayFastSignature(completeFields, passphrase);
  const completeBody = buildFormBody(completeFields);

  const firstComplete = await simulatePayFastWebhook({
    rawBody: completeBody,
    passphrase,
    intents,
    balances,
    ledgerByKey,
    webhookEventsByHash,
  });
  assert.equal(firstComplete.status, 200);
  assert.equal(intents.get(intentId)?.status, "PAID");
  assert.equal(intents.get(intentId)?.provider_reference, "pf-777001");
  assert.equal(balances.get(`${tenantId}:${userId}`), 30);
  assert.equal(ledgerByKey.size, 1);

  // Replay of the same COMPLETE ITN must not double-credit
  const replayComplete = await simulatePayFastWebhook({
    rawBody: completeBody,
    passphrase,
    intents,
    balances,
    ledgerByKey,
    webhookEventsByHash,
  });
  assert.equal(replayComplete.status, 200);
  assert.equal(balances.get(`${tenantId}:${userId}`), 30);
  assert.equal(ledgerByKey.size, 1);
  assert.equal(webhookEventsByHash.size, 3);
});
