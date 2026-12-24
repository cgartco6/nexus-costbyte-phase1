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

type TenantItem = {
  id: string;
  slug: string;
  name: string;
  productKey: string;
  brandName: string;
  countryCode: string;
  currency: string;
  timezone: string;
  locale: string;
  supportedLocales: string[];
  vatRateBps: number;
  whiteLabelEnabled: boolean;
  settings: {
    logoUrl: string | null;
    primaryHex: string;
    accentHex: string;
    supportEmail: string | null;
    customDomain: string | null;
    eftBankName: string | null;
    eftAccountHolder: string | null;
    eftAccountLast4: string | null;
    freeDailyCredits: number;
    freeMonthlyCredits: number;
  };
};

export default function OwnerDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [payments, setPayments] = useState<OwnerIntent[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummaryRow[]>([]);
  const [filter, setFilter] = useState<string>("PENDING_VERIFICATION");
  const [bankRefs, setBankRefs] = useState<Record<string, string>>({});

  // Multi-tenant branding & regional editor state
  const [tenants, setTenants] = useState<TenantItem[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [brandName, setBrandName] = useState("");
  const [productKey, setProductKey] = useState("costbyte");
  const [countryCode, setCountryCode] = useState("ZA");
  const [currency, setCurrency] = useState("ZAR");
  const [timezone, setTimezone] = useState("Africa/Johannesburg");
  const [locale, setLocale] = useState("en-ZA");
  const [supportedLocalesText, setSupportedLocalesText] = useState("en-ZA, af-ZA");
  const [vatRateBps, setVatRateBps] = useState("1500");
  const [primaryHex, setPrimaryHex] = useState("#0f172a");
  const [accentHex, setAccentHex] = useState("#047857");
  const [supportEmail, setSupportEmail] = useState("");
  const [eftBankName, setEftBankName] = useState("");
  const [eftAccountLast4, setEftAccountLast4] = useState("");
  const [freeDailyCredits, setFreeDailyCredits] = useState("5");
  const [freeMonthlyCredits, setFreeMonthlyCredits] = useState("30");
  const [whiteLabelEnabled, setWhiteLabelEnabled] = useState(false);
  const [savingTenant, setSavingTenant] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hydrateTenantForm = useCallback((tenant: TenantItem) => {
    setSelectedTenantId(tenant.id);
    setBrandName(tenant.brandName);
    setProductKey(tenant.productKey);
    setCountryCode(tenant.countryCode);
    setCurrency(tenant.currency);
    setTimezone(tenant.timezone);
    setLocale(tenant.locale);
    setSupportedLocalesText((tenant.supportedLocales ?? ["en-ZA", "af-ZA"]).join(", "));
    setVatRateBps(String(tenant.vatRateBps));
    setPrimaryHex(tenant.settings.primaryHex);
    setAccentHex(tenant.settings.accentHex);
    setSupportEmail(tenant.settings.supportEmail ?? "");
    setEftBankName(tenant.settings.eftBankName ?? "");
    setEftAccountLast4(tenant.settings.eftAccountLast4 ?? "");
    setFreeDailyCredits(String(tenant.settings.freeDailyCredits));
    setFreeMonthlyCredits(String(tenant.settings.freeMonthlyCredits));
    setWhiteLabelEnabled(tenant.whiteLabelEnabled);
  }, []);

  const loadData = useCallback(
    async (selectedFilter: string) => {
      try {
        const [overviewRes, paymentsRes, tenantsRes] = await Promise.all([
          fetch("/api/owner/overview", { cache: "no-store" }),
          fetch(`/api/owner/payments?status=${encodeURIComponent(selectedFilter)}`, {
            cache: "no-store",
          }),
          fetch("/api/owner/tenants", { cache: "no-store" }),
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

        if (tenantsRes.ok) {
          const tBody = await tenantsRes.json();
          const list: TenantItem[] = tBody.tenants ?? [];
          setTenants(list);
          if (list.length > 0) {
            const target =
              list.find((t) => t.id === selectedTenantId) ?? list[0];
            hydrateTenantForm(target);
          }
        }
      } catch {
        setError("Failed to load owner overview");
      }
    },
    [hydrateTenantForm, selectedTenantId]
  );

  useEffect(() => {
    loadData(filter);
  }, [filter, loadData]);

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setActionError(null);
    setSavingTenant(true);
    try {
      const locales = supportedLocalesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/owner/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: selectedTenantId || undefined,
          brandName,
          productKey,
          countryCode: countryCode.toUpperCase(),
          currency: currency.toUpperCase(),
          timezone,
          locale,
          supportedLocales: locales.length > 0 ? locales : ["en-ZA", "af-ZA"],
          vatRateBps: Number(vatRateBps),
          whiteLabelEnabled,
          settings: {
            primaryHex,
            accentHex,
            supportEmail: supportEmail.trim() || null,
            eftBankName: eftBankName.trim() || null,
            eftAccountLast4: eftAccountLast4.trim() || null,
            freeDailyCredits: Number(freeDailyCredits),
            freeMonthlyCredits: Number(freeMonthlyCredits),
          },
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setActionError(result.error || "Failed to save tenant configuration");
        return;
      }
      const updatedList: TenantItem[] = result.tenants ?? [];
      setTenants(updatedList);
      const current = updatedList.find((t) => t.id === result.updatedTenantId);
      if (current) hydrateTenantForm(current);
      setNotice(`Saved branding & regional settings for ${brandName}.`);
    } finally {
      setSavingTenant(false);
    }
  }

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
          <h1 className="text-2xl font-bold">Operations, EFT & Tenant Control</h1>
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

      {/* Multi-Tenant Branding & Regional VAT/Locale Editor */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              Multi-Tenant Branding & Regional VAT / Locale Editor
            </h2>
            <p className="text-xs text-slate-500">
              Defaults to South Africa (ZAR · SAST · en-ZA/af-ZA · 15.00% VAT / 1500 bps)
              without hardcoding regional assumptions.
            </p>
          </div>
          {tenants.length > 0 && (
            <select
              value={selectedTenantId}
              onChange={(e) => {
                const chosen = tenants.find((t) => t.id === e.target.value);
                if (chosen) hydrateTenantForm(chosen);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.brandName} ({t.slug})
                </option>
              ))}
            </select>
          )}
        </div>

        <form onSubmit={handleSaveTenant} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Brand Name
              </label>
              <input
                type="text"
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Portfolio Product Key
              </label>
              <select
                value={productKey}
                onChange={(e) => setProductKey(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="costbyte">costbyte</option>
                <option value="apex-digital">apex-digital</option>
                <option value="elevate-cv">elevate-cv</option>
                <option value="ai-automation">ai-automation</option>
                <option value="software-factory">software-factory</option>
                <option value="nexus">nexus</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Support Email
              </label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="support@costbyte.example.za"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Country (ISO-2)
              </label>
              <input
                type="text"
                maxLength={2}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Currency (ISO-3)
              </label>
              <input
                type="text"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                VAT Rate (bps, 1500 = 15%)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={vatRateBps}
                onChange={(e) => setVatRateBps(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Primary Locale
              </label>
              <input
                type="text"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Supported Locales
              </label>
              <input
                type="text"
                value={supportedLocalesText}
                onChange={(e) => setSupportedLocalesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Primary Hex
              </label>
              <input
                type="text"
                value={primaryHex}
                onChange={(e) => setPrimaryHex(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Accent Hex
              </label>
              <input
                type="text"
                value={accentHex}
                onChange={(e) => setAccentHex(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                EFT Bank Name
              </label>
              <input
                type="text"
                value={eftBankName}
                onChange={(e) => setEftBankName(e.target.value)}
                placeholder="FNB / Capitec"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                EFT Account Last 4
              </label>
              <input
                type="text"
                maxLength={4}
                value={eftAccountLast4}
                onChange={(e) => setEftAccountLast4(e.target.value)}
                placeholder="1234"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Free Daily Credit Cap
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={freeDailyCredits}
                onChange={(e) => setFreeDailyCredits(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Free Monthly Credit Cap
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={freeMonthlyCredits}
                onChange={(e) => setFreeMonthlyCredits(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={whiteLabelEnabled}
                onChange={(e) => setWhiteLabelEnabled(e.target.checked)}
              />
              Enable white-label tenant visibility
            </label>
            <button
              type="submit"
              disabled={savingTenant}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {savingTenant ? "Saving..." : "Save Tenant Config"}
            </button>
          </div>
        </form>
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
