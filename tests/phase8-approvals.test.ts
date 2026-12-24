import test from "node:test";
import assert from "node:assert/strict";

type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

function applyOwnerDecision(
  current: ApprovalStatus,
  decision: "APPROVE" | "REJECT"
): { status: ApprovalStatus; idempotent: boolean } {
  if (current !== "PENDING") {
    return { status: current, idempotent: true };
  }
  return {
    status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
    idempotent: false,
  };
}

test("owner approvals transition once from PENDING and ignore repeat decisions", () => {
  const first = applyOwnerDecision("PENDING", "APPROVE");
  assert.deepEqual(first, { status: "APPROVED", idempotent: false });

  const replay = applyOwnerDecision(first.status, "REJECT");
  assert.deepEqual(replay, { status: "APPROVED", idempotent: true });
});

test("rejected approval remains REJECTED on replay", () => {
  const first = applyOwnerDecision("PENDING", "REJECT");
  assert.deepEqual(first, { status: "REJECTED", idempotent: false });

  const replay = applyOwnerDecision(first.status, "APPROVE");
  assert.deepEqual(replay, { status: "REJECTED", idempotent: true });
});
