import test from "node:test";
import assert from "node:assert/strict";
import { getProviderRegistry } from "../src/lib/ai/registry";
import { CreditError } from "../src/lib/credits";

test("provider registry never claims video support in Phase 1", () => {
  const reg = getProviderRegistry();
  for (const p of Object.values(reg)) {
    assert.equal(p.video, false);
  }
});

test("CreditError exposes typed codes", () => {
  const err = new CreditError("INSUFFICIENT_CREDITS", "No credits");
  assert.equal(err.code, "INSUFFICIENT_CREDITS");
});
