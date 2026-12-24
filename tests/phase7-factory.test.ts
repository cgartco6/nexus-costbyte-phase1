import test from "node:test";
import assert from "node:assert/strict";
import { buildFactoryBlueprint } from "../src/lib/factory/blueprint";

test("buildFactoryBlueprint defaults to unverified readiness and includes validation gates", () => {
  const bp = buildFactoryBlueprint({
    name: "Cape Seafood POS",
    category: "SAAS",
    promptSpec: "Multi-tenant order and inventory tracker for Cape Town coastal sellers.",
  });

  assert.equal(bp.category, "SAAS");
  assert.ok(bp.modules.length >= 3);
  assert.ok(bp.isolatedValidationGates.length >= 3);
  assert.match(bp.readinessDisclaimer, /GENERATED_UNVERIFIED/i);
  assert.match(bp.readinessDisclaimer, /not production-ready/i);
});
