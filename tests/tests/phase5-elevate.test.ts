import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCvAts } from "../src/lib/elevate/ats";

test("evaluateCvAts scores a complete English CV highly and includes disclaimer", () => {
  const cv = [
    "Jane Doe jane@example.co.za +27 82 555 0101",
    "Experience",
    "Operations Lead managing logistics, reconciliation, compliance, reporting, and scheduling for 120 daily deliveries with 18% cost savings.",
    "Education",
    "BCom Management, University of Cape Town.",
    "Skills",
    "PostgreSQL TypeScript Reporting Budgeting Reconciliation Compliance Logistics Scheduling.",
    "Additional summary ".repeat(45),
  ].join("\n");

  const res = evaluateCvAts({
    cvText: cv,
    jobDescription: "Seeking an Operations Lead with PostgreSQL, TypeScript, reconciliation, and logistics experience.",
    language: "en-ZA",
  });

  assert.ok(res.score >= 90, `Expected score >= 90, got ${res.score}`);
  assert.ok(res.matchedKeywords.includes("postgresql"));
  assert.match(res.disclaimer, /does not represent/i);
});

test("evaluateCvAts supports Afrikaans section headings", () => {
  const afCv = [
    "Jan van der Merwe jan@voorbeeld.co.za +27 83 555 0202",
    "Werkervaring",
    "Verkoopbestuurder met 15% groei in jaarlikse verkope.",
    "Kwalifikasies",
    "Nasionale Diploma in Bemarking.",
    "Vaardighede",
    "Kliëntediens, begroting, beplanning.",
    "Besonderhede ".repeat(50),
  ].join("\n");

  const res = evaluateCvAts({
    cvText: afCv,
    language: "af-ZA",
  });

  assert.equal(res.score, 100);
});
