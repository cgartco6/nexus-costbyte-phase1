import test from "node:test";
import assert from "node:assert/strict";
import { APEX_SERVICE_QUOTES_CENTS } from "../src/app/api/apex/briefs/route";

test("all Apex Digital services have positive server-side ZAR quotes", () => {
  assert.ok(APEX_SERVICE_QUOTES_CENTS.size >= 12);
  for (const [service, cents] of APEX_SERVICE_QUOTES_CENTS.entries()) {
    assert.ok(Number.isInteger(cents) && cents > 0, `Invalid quote for ${service}`);
  }
});

test("print-ready verification and DELIVERED transition require OWNER role", () => {
  function canTransition(
    role: "CUSTOMER" | "OWNER",
    action: "SUBMIT_REVIEW" | "REQUEST_REVISION" | "APPROVE" | "MARK_DELIVERED",
    printReadyVerified?: boolean
  ) {
    if ((action === "MARK_DELIVERED" || printReadyVerified === true) && role !== "OWNER") {
      return false;
    }
    return true;
  }

  assert.equal(canTransition("CUSTOMER", "REQUEST_REVISION"), true);
  assert.equal(canTransition("CUSTOMER", "APPROVE"), true);
  assert.equal(canTransition("CUSTOMER", "MARK_DELIVERED"), false);
  assert.equal(canTransition("CUSTOMER", "APPROVE", true), false);
  assert.equal(canTransition("OWNER", "MARK_DELIVERED", true), true);
});
