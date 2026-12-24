"use client";

import { useCallback, useEffect, useState } from "react";

type ProviderInfo = {
  id: string;
  label: string;
  configured: boolean;
  text: boolean;
  image: boolean;
  video: boolean;
};

type OverviewResponse = {
  usersCount: number;
  jobsByStatus: Array<{ status: string; count: number }>;
  ledgerSummary: Array<{ entry_type: string; total_delta: number }>;
  providers: ProviderInfo[];
  auditLogs: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string | null;
    created_at: string;
  }>;
};

type OwnerIntent = {
  id: string;
  user_id: string;
  email: string;
  provider: string;
  kind: string;
  amount_cents: number;
  currency: string;
  credits_to_allocate: number;
  status: "PENDING_VERIFICATION" | "PAID" | "REFUNDED" | "FAILED";
  provider_reference: string | null;
  created_at: string;
  updated_at: string;
};

type PaymentSummaryRow = {
  status: string;
  currency: string;
  count: number;
  total_cents: string | number;
};

export default function OwnerDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [payments, setPayments] = useState<OwnerIntent[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummaryRow[]>([]);
  const [filter, setFilter] = useState<string>("PENDING_VERIFICATION");
  const [bankRefs, setBankRefs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (selectedFilter: string) => {
    try {
      const [overviewRes, paymentsRes] = await Promise.all([
        fetch("/api/owner/overview", { cache: "no-store" }),
        fetch(`/api/owner/payments?status=${encodeURIComponent(selectedFilter)}`, {
          cache: "no-store",
        }),
      ]);

      setStatusCode(overviewRes.status);
      const overviewBody = await overviewRes.json();
      if (!overviewRes.ok) {
        setError(overviewBody.error || "Access denied");
        return;
      }
      setData(overviewBody);

      if (paymentsRes.ok) {
        const payBody = await paymentsRes.json();
        setPayments(payBody.intents ?? []);
        setPaymentSummary(payBody.summary ?? []);
      }
    } catch {
      setError("Failed to load owner overview");
    }
  }, []);

  useEffect(() => {
    loadData(filter);
  }, [filter, loadData]);

  async function handleVerifyEft(id: string, action: "APPROVE" | "REJECT") {
    setNotice(null);
    setActionError(null);
    setBusyId(id);
    try {
      const bankReference = bankRefs[id]?.trim();
      const body =
        action === "APPROVE"
          ? { action: "APPROVE", ...(bankReference ? { bankReference } : {}) }
          : { action: "REJECT", reason: bankReference || "Rejected by owner review" };

      const res = await fetch(`/api/owner/payments/${id}/verify-eft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (!res.ok) {
        setActionError(result.error || "EFT reconciliation failed");
        return;
      }
      setNotice(
        `Intent ${id.slice(0, 8)} marked ${result.status}` +
          (result.creditsAllocated ? ` (${result.creditsAllocated} credits allocated).` : ".")
      );
      await loadData(filter);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRefund(id: string) {
    setNotice(null);
    setActionError(null);
    setBusyId(id);
    try {
      const reason = bankRefs[id]?.trim() || "Owner-approved refund";
      const res = await fetch(`/api/owner/payments/${id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const result = await res.json();
      if (!res.ok) {
        setActionError(result.error || "Refund failed");
        return;
      }
      setNotice(
        `Intent ${id.slice(0, 8)} refunded. Clawed back ${result.actualClawback ?? 0} credits.`
      );
      await loadData(filter);
    } finally {
      setBusyId(null);
    }
  }

  if (error) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 font-sans">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
          <h1 className="text-lg font-bold">Owner Control Centre Restricted</h1>
          <p className="mt-1 text-sm">
            {error} {statusCode ? `(HTTP ${statusCode})` : ""}
          </p>
          <a href="/" className="mt-4 inline-block text-sm font-semibold underline">
            Return to CostByte Studio
          </a>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 font-sans text-sm text-slate-600">
        Loading owner telemetry...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 font-sans text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · Private Owner Control Centre
          </p>
          <h1 className="text-2xl font-bold">Operations & EFT Reconciliation</h1>
        </div>
        <a
          href="/"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
        >
          Customer Studio
        </a>
      </header>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {actionError}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase text-slate-500">Tenant Users</p>
          <p className="mt-1 text-2xl font-bold">{data.usersCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase text-slate-500">Jobs by Status</p>
          <ul className="mt-2 space-y-1 text-sm">
            {data.jobsByStatus.length === 0 && <li className="text-slate-500">None</li>}
            {data.jobsByStatus.map((row) => (
              <li key={row.status} className="flex justify-between">
                <span>{row.status}</span>
                <strong>{row.count}</strong>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase text-slate-500">
            Payments by Status (Separated)
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {paymentSummary.length === 0 && (
              <li className="text-slate-500">No payments yet</li>
            )}
            {paymentSummary.map((row) => (
              <li
                key={`${row.status}-${row.currency}`}
                className="flex justify-between gap-2"
              >
                <span>
                  {row.status} ({row.count})
                </span>
                <strong className="font-mono">
                  {row.currency} {(Number(row.total_cents) / 100).toFixed(2)}
                </strong>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">EFT Approval & Payment Queue</h2>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
            <option value="PAID">PAID</option>
            <option value="REFUNDED">REFUNDED</option>
            <option value="FAILED">FAILED</option>
            <option value="ALL">ALL</option>
          </select>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">Credits</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Bank Ref / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-slate-500">
                    No payment intents in status {filter}.
                  </td>
                </tr>
              )}
              {payments.map((pi) => (
                <tr key={pi.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium">{pi.email}</div>
                    <div className="text-xs text-slate-500">{pi.provider}</div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {pi.currency} {(pi.amount_cents / 100).toFixed(2)}
                  </td>
                  <td className="py-2.5 pr-3">{pi.credits_to_allocate}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs">
                    {pi.provider_reference ?? "—"}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                      {pi.status}
                    </span>
                  </td>
                  <td className="py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {(pi.status === "PENDING_VERIFICATION" &&
                        pi.provider === "MANUAL_EFT") ||
                      pi.status === "PAID" ? (
                        <input
                          type="text"
                          placeholder={
                            pi.status === "PAID"
                              ? "Refund reason"
                              : "Bank ref / note"
                          }
                          value={bankRefs[pi.id] ?? ""}
                          onChange={(e) =>
                            setBankRefs((prev) => ({
                              ...prev,
                              [pi.id]: e.target.value,
                            }))
                          }
                          className="w-40 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      ) : null}

                      {pi.status === "PENDING_VERIFICATION" &&
                        pi.provider === "MANUAL_EFT" && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === pi.id}
                              onClick={() => handleVerifyEft(pi.id, "APPROVE")}
                              className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === pi.id}
                              onClick={() => handleVerifyEft(pi.id, "REJECT")}
                              className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}

                      {pi.status === "PAID" && (
                        <button
                          type="button"
                          disabled={busyId === pi.id}
                          onClick={() => handleRefund(pi.id)}
                          className="rounded border border-red-300 px-2.5 py-1 text-xs font-semibold text-red-700 disabled:opacity-50"
                        >
                          Refund
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">AI Provider Capability Registry</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">Configured</th>
                <th className="py-2 pr-4">Text</th>
                <th className="py-2 pr-4">Image</th>
                <th className="py-2">Video</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.providers.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-4 font-medium">{p.label}</td>
                  <td className="py-2 pr-4">{p.configured ? "Yes" : "No"}</td>
                  <td className="py-2 pr-4">{p.text ? "Yes" : "No"}</td>
                  <td className="py-2 pr-4">{p.image ? "Yes" : "No"}</td>
                  <td className="py-2">{p.video ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Recent Audit Logs</h2>
        <div className="mt-3 divide-y divide-slate-100 text-sm">
          {data.auditLogs.length === 0 && (
            <p className="py-2 text-slate-500">No audit events recorded yet.</p>
          )}
          {data.auditLogs.map((log) => (
            <div key={log.id} className="flex items-center justify-between py-2">
              <span>
                <strong>{log.action}</strong> · {log.target_type}
                {log.target_id ? ` (${log.target_id})` : ""}
              </span>
              <span className="text-xs text-slate-500">
                {new Date(log.created_at).toLocaleString("en-ZA", {
                  timeZone: "Africa/Johannesburg",
                })}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
