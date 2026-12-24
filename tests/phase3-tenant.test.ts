import test from "node:test";
import assert from "node:assert/strict";
import {
  formatMoneyFromCents,
  isValidHexColor,
  normalizeLocaleList,
} from "../src/lib/tenants";

test("isValidHexColor validates strict #RRGGBB values", () => {
  assert.equal(isValidHexColor("#0f172a"), true);
  assert.equal(isValidHexColor("#047857"), true);
  assert.equal(isValidHexColor("0f172a"), false);
  assert.equal(isValidHexColor("#fff"), false);
  assert.equal(isValidHexColor("#gggggg"), false);
});

test("normalizeLocaleList deduplicates and falls back to en-ZA / af-ZA", () => {
  assert.deepEqual(normalizeLocaleList(["en-ZA", " en-ZA ", "af-ZA"]), [
    "en-ZA",
    "af-ZA",
  ]);
  assert.deepEqual(normalizeLocaleList([]), ["en-ZA", "af-ZA"]);
});

test("formatMoneyFromCents formats ZAR cleanly with fallback safety", () => {
  const formatted = formatMoneyFromCents(29900, "ZAR", "en-ZA");
  assert.match(formatted, /299[.,]00/);

  const fallback = formatMoneyFromCents(4900, "ZAR", "invalid-locale-tag");
  assert.equal(fallback, "ZAR 49.00");
});
