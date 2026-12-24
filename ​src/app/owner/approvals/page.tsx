"use client";

import { useCallback, useEffect, useState } from "react";

type ApprovalRow = {
  id: string;
  action_type: string;
  target_type: string;
  target_id: string;
  summary: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  decision_note: string | null;
  requested_by_email: string | null;
  created_at: string;
};

export default function OwnerApprovalsPage() {
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadApprovals = useCallback(async (filter: string) => {
    const res = await fetch(
      `/api/owner/approvals?status=${encodeURIComponent(filter)}`,
      { cache: "no-store" }
    );
    if (res.status === 401 || res.status === 403) {
      setErrorMsg("Owner session required to view governance approvals.");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setApprovals(data.approvals ?? []);
    }
  }, []);

  useEffect(() => {
    loadApprovals(statusFilter);
  }, [loadApprovals, statusFilter]);

  async function handleDecision(id: string, decision: "APPROVE" | "REJECT") {
    setNotice(null);
    setErrorMsg(null);
    setBusyId(id);
    try {
      const res = await fetch(`/api/owner/approvals/${id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          note: notes[id]?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Decision failed");
        return;
      }
      setNotice(
        `Approval ${id.slice(0, 8)} is now ${data.approval?.status ?? data.status}${
          data.idempotent ? " (idempotent replay)" : ""
        }.`
      );
      await loadApprovals(statusFilter);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · Phase 8 Governance
          </p>
          <h1 className="text-2xl font-bold">Owner Approval Queue</h1>
        </div>
        <div className="flex gap-2 text-sm">
          <a href="/owner" className="rounded-lg border border-slate-300 px-3 py-1.5">
            Owner Console
          </a>
          <a href="/" className="rounded-lg border border-slate-300 px-3 py-1.5">
            Studio
          </a>
        </div>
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
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Pending & Historical Decisions</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="ALL">ALL</option>
          </select>
        </div>

        <div className="mt-4 divide-y divide-slate-100 text-sm">
          {approvals.length === 0 && (
            <p className="py-4 text-slate-500">No approvals in {statusFilter}.</p>
          )}
          {approvals.map((row) => (
            <div key={row.id} className="space-y-2 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>{row.action_type}</strong> · {row.target_type} ({row.target_id})
                  <div className="text-xs text-slate-500">
                    Requested by: {row.requested_by_email ?? "system"}
                  </div>
                </div>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                  {row.status}
                </span>
              </div>
              <p className="text-slate-700">{row.summary}</p>
              {row.decision_note && (
                <p className="text-xs text-slate-500">Note: {row.decision_note}</p>
              )}
              {row.status === "PENDING" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Decision note (optional)"
                    value={notes[row.id] ?? ""}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [row.id]: e.target.value }))
                    }
                    className="w-64 rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => handleDecision(row.id, "APPROVE")}
                    className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => handleDecision(row.id, "REJECT")}
                    className="rounded bg-red-700 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
