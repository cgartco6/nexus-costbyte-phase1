"use client";

import { useCallback, useEffect, useState } from "react";

type ApexBrief = {
  id: string;
  email?: string;
  service_type: string;
  title: string;
  brief_text: string;
  quoted_amount_cents: number;
  currency: string;
  print_ready_required: boolean;
  print_ready_verified: boolean;
  status: "DRAFT" | "IN_REVIEW" | "REVISION_REQUESTED" | "APPROVED" | "DELIVERED";
  revision_count: number;
  qa_notes: string | null;
  created_at: string;
};

const SERVICE_OPTIONS = [
  { code: "LOGO", label: "Logo Creation — R499.00" },
  { code: "BRAND_KIT", label: "Branding Package — R1 499.00" },
  { code: "BUSINESS_CARD", label: "Business Cards — R299.00" },
  { code: "FLYER", label: "Flyer Design — R349.00" },
  { code: "POSTER", label: "Poster Design — R399.00" },
  { code: "BANNER", label: "Banner Design — R499.00" },
  { code: "VEHICLE_WRAP", label: "Vehicle Wrap Concept — R1 999.00" },
  { code: "LANDING_PAGE", label: "Landing Page — R1 499.00" },
  { code: "WEBSITE", label: "Business Website — R2 999.00" },
  { code: "ECOMMERCE", label: "E-Commerce Website — R4 999.00" },
  { code: "SOCIAL_CAMPAIGN", label: "Social Media Campaign — R999.00" },
  { code: "PROMO_VIDEO", label: "Promotional Video — R1 999.00" },
] as const;

export default function ApexDigitalPage() {
  const [briefs, setBriefs] = useState<ApexBrief[]>([]);
  const [serviceType, setServiceType] = useState("LOGO");
  const [title, setTitle] = useState("");
  const [briefText, setBriefText] = useState("");
  const [printReadyRequired, setPrintReadyRequired] = useState(false);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBriefs = useCallback(async () => {
    const res = await fetch("/api/apex/briefs", { cache: "no-store" });
    if (res.status === 401) {
      setErrorMsg("Please sign in on CostByte Studio (/) first.");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setBriefs(data.briefs ?? []);
    }
  }, []);

  useEffect(() => {
    loadBriefs();
  }, [loadBriefs]);

  async function handleCreateBrief(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/apex/briefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceType,
          title,
          briefText,
          printReadyRequired,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to submit brief");
        return;
      }
      setTitle("");
      setBriefText("");
      setPrintReadyRequired(false);
      setNotice(
        `Brief created with quote ${data.brief.currency} ${(data.brief.quoted_amount_cents / 100).toFixed(2)}.`
      );
      await loadBriefs();
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(
    id: string,
    action: "SUBMIT_REVIEW" | "REQUEST_REVISION" | "APPROVE"
  ) {
    setNotice(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const qaNotes = notesById[id]?.trim();
      const res = await fetch(`/api/apex/briefs/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(qaNotes ? { qaNotes } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not update brief");
        return;
      }
      setNotice(`Brief updated to ${data.brief.status}.`);
      await loadBriefs();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 font-sans text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · Apex Digital
          </p>
          <h1 className="text-2xl font-bold">Creative Briefs & Quotations</h1>
        </div>
        <a
          href="/"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
        >
          Back to CostByte Studio
        </a>
      </header>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Request a Creative Service</h2>
        <form onSubmit={handleCreateBrief} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {SERVICE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Project title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            required
            rows={4}
            placeholder="Describe your target audience, colors, references, and deliverables"
            value={briefText}
            onChange={(e) => setBriefText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={printReadyRequired}
              onChange={(e) => setPrintReadyRequired(e.target.checked)}
            />
            Require print-ready production verification (remains unverified until owner QA)
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Submit Brief & Get ZAR Quote
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Brief History & Review Controls</h2>
        <div className="mt-3 divide-y divide-slate-100 text-sm">
          {briefs.length === 0 && (
            <p className="py-3 text-slate-500">No Apex Digital briefs yet.</p>
          )}
          {briefs.map((brief) => (
            <div key={brief.id} className="space-y-2 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {brief.title} ({brief.service_type})
                  </p>
                  <p className="text-xs text-slate-500">
                    Quote: {brief.currency} {(brief.quoted_amount_cents / 100).toFixed(2)} ·
                    Revisions: {brief.revision_count} · Print-ready:{" "}
                    {brief.print_ready_verified
                      ? "Verified"
                      : brief.print_ready_required
                        ? "Required (Pending QA)"
                        : "Not required"}
                  </p>
                </div>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                  {brief.status}
                </span>
              </div>
              <p className="text-xs text-slate-700">{brief.brief_text}</p>
              {brief.qa_notes && (
                <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>QA / Review Notes:</strong> {brief.qa_notes}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Optional review / revision notes"
                  value={notesById[brief.id] ?? ""}
                  onChange={(e) =>
                    setNotesById((prev) => ({ ...prev, [brief.id]: e.target.value }))
                  }
                  className="w-64 rounded border border-slate-300 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReview(brief.id, "SUBMIT_REVIEW")}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                >
                  Submit Review
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReview(brief.id, "REQUEST_REVISION")}
                  className="rounded border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800"
                >
                  Request Revision
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReview(brief.id, "APPROVE")}
                  className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  Approve Draft
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
