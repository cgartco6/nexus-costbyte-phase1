import test from "node:test";
import assert from "node:assert/strict";
import { evaluateEnquiryPolicy } from "../src/app/api/automation/chat/route";

test("evaluateEnquiryPolicy flags refunds/payments for approval and escalation", () => {
  const res = evaluateEnquiryPolicy(
    "Please process an EFT refund and confirm my booking payment."
  );
  assert.equal(res.requiresApproval, true);
  assert.equal(res.escalatedToHuman, true);
  assert.ok(res.approvalReason);
  assert.match(res.verificationNotice, /never confirmed automatically/i);
});

test("evaluateEnquiryPolicy leaves standard FAQ enquiries unflagged", () => {
  const res = evaluateEnquiryPolicy("What are your trading hours in Cape Town?");
  assert.equal(res.requiresApproval, false);
  assert.equal(res.escalatedToHuman, false);
  assert.equal(res.approvalReason, null);
});
