"use client";

import { useEffect, useState } from "react";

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

export default function OwnerDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/owner/overview", { cache: "no-store" });
        setStatusCode(res.status);
        const body = await res.json();
        if (!res.ok) {
          setError(body.error || "Access denied");
          return;
        }
        setData(body);
      } catch {
        setError("Failed to load owner overview");
      }
    })();
  }, []);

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
          <h1 className="text-2xl font-bold">Phase 1 Operations Foundation</h1>
        </div>
        <a
          href="/"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
        >
          Customer Studio
        </a>
      </header>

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
          <p className="text-xs uppercase text-slate-500">Ledger Net Deltas</p>
          <ul className="mt-2 space-y-1 text-sm">
            {data.ledgerSummary.length === 0 && <li className="text-slate-500">None</li>}
            {data.ledgerSummary.map((row) => (
              <li key={row.entry_type} className="flex justify-between">
                <span>{row.entry_type}</span>
                <strong className="font-mono">{row.total_delta}</strong>
              </li>
            ))}
          </ul>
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
