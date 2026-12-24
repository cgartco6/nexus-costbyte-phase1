"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type UserSession = {
  id: string;
  tenant_id: string;
  email: string;
  role: "CUSTOMER" | "OWNER";
};

type Product = {
  id: string;
  name: string;
  business_type: string;
  description: string;
  price_cents: number;
  currency: string;
  has_image: boolean;
  created_at: string;
};

type LedgerEntry = {
  id: string;
  entry_type: "ALLOCATE" | "RESERVE" | "CONSUME" | "REFUND";
  delta_credits: number;
  idempotency_key: string;
  reference_id: string | null;
  created_at: string;
};

type AdJob = {
  id: string;
  product_name: string;
  platform: string;
  style: string;
  language: "en-ZA" | "af-ZA";
  provider: string;
  requested_artwork: boolean;
  artwork_status: string;
  status: "QUEUED" | "COMPLETED" | "FAILED";
  reserved_credits: number;
  ad_copy: string | null;
  error_message: string | null;
  asset_id: string | null;
  created_at: string;
};

type PaymentIntent = {
  id: string;
  provider: "PAYFAST" | "MANUAL_EFT" | "STRIPE" | "PAYPAL";
  kind: "SUBSCRIPTION" | "CREDIT_PACK";
  amount_cents: number;
  currency: string;
  credits_to_allocate: number;
  status: "PENDING_VERIFICATION" | "PAID" | "REFUNDED" | "FAILED";
  provider_reference: string | null;
  created_at: string;
  updated_at: string;
};

type PayFastCheckoutResponse = {
  checkout?: {
    provider: "PAYFAST";
    sandbox: boolean;
    processUrl: string;
    method: "POST";
    fields: Record<string, string>;
  };
};

const PROVIDERS = [
  { id: "openai", label: "OpenAI" },
  { id: "ollama", label: "Ollama (Local)" },
  { id: "gemini", label: "Google Gemini" },
  { id: "anthropic", label: "Anthropic Claude" },
  { id: "deepseek", label: "DeepSeek" },
  { id: "xai", label: "xAI Grok" },
] as const;

const EFT_PACKAGES = [
  { kind: "CREDIT_PACK", code: "pack-49", label: "Starter Credit Pack — R49 (25 credits)" },
  { kind: "CREDIT_PACK", code: "pack-149", label: "Growth Credit Pack — R149 (85 credits)" },
  { kind: "CREDIT_PACK", code: "pack-299", label: "Scale Credit Pack — R299 (190 credits)" },
  { kind: "SUBSCRIPTION", code: "starter-299", label: "Starter Plan — R299/mo (150 credits)" },
  { kind: "SUBSCRIPTION", code: "business-599", label: "Business Plan — R599/mo (350 credits)" },
  { kind: "SUBSCRIPTION", code: "pro-999", label: "Professional Plan — R999/mo (700 credits)" },
] as const;

function makeIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function submitSignedPayFastForm(
  processUrl: string,
  fields: Record<string, string>
) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = processUrl;
  form.style.display = "none";

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}

export default function CostByteStudioPage() {
  const [user, setUser] = useState<UserSession | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [balance, setBalance] = useState(0);
  const [reserved, setReserved] = useState(0);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [jobs, setJobs] = useState<AdJob[]>([]);
  const [intents, setIntents] = useState<PaymentIntent[]>([]);

  // Product form
  const [prodName, setProdName] = useState("");
  const [businessType, setBusinessType] = useState("Retail / SME");
  const [description, setDescription] = useState("");
  const [priceZar, setPriceZar] = useState("199");
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Ad generation form
  const [selectedProductId, setSelectedProductId] = useState("");
  const [platform, setPlatform] = useState("Instagram");
  const [style, setStyle] = useState("Bold local promo");
  const [language, setLanguage] = useState<"en-ZA" | "af-ZA">("en-ZA");
  const [provider, setProvider] = useState<string>("openai");
  const [requestArtwork, setRequestArtwork] = useState(false);

  // Manual EFT & PayFast checkout state
  const [selectedPackageCode, setSelectedPackageCode] = useState<string>("pack-49");
  const [eftRefInput, setEftRefInput] = useState("");
  const [latestEftRef, setLatestEftRef] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [payfastBusy, setPayfastBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshWorkspace = useCallback(async () => {
    const [prodRes, ledgerRes, intentsRes] = await Promise.all([
      fetch("/api/products", { cache: "no-store" }),
      fetch("/api/credits/ledger", { cache: "no-store" }),
      fetch("/api/payments/intents", { cache: "no-store" }),
    ]);

    if (
      prodRes.status === 401 ||
      ledgerRes.status === 401 ||
      intentsRes.status === 401
    ) {
      setUser(null);
      return;
    }

    if (prodRes.ok) {
      const pData = await prodRes.json();
      const list: Product[] = pData.products ?? [];
      setProducts(list);
      setSelectedProductId((prev) => prev || list[0]?.id || "");
    }

    if (ledgerRes.ok) {
      const lData = await ledgerRes.json();
      setBalance(lData.account?.balance_credits ?? 0);
      setReserved(lData.account?.reserved_credits ?? 0);
      setLedger(lData.ledger ?? []);
      setJobs(lData.jobs ?? []);
    }

    if (intentsRes.ok) {
      const iData = await intentsRes.json();
      setIntents(iData.intents ?? []);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" }).catch(() => null);
      if (meRes?.ok) {
        const meData = await meRes.json();
        if (meData.user) {
          setUser(meData.user);
          await refreshWorkspace();
        }
      }
    })();
  }, [refreshWorkspace]);

  const latestCompletedJob = useMemo(
    () => jobs.find((j) => j.status === "COMPLETED" && j.ad_copy) ?? null,
    [jobs]
  );

  const pendingEftCount = useMemo(
    () => intents.filter((i) => i.status === "PENDING_VERIFICATION").length,
    [intents]
  );

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const endpoint =
        authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, tenantSlug: "costbyte-za" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Authentication failed");
        return;
      }
      setUser(data.user);
      setPassword("");
      await refreshWorkspace();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setProducts([]);
    setLedger([]);
    setJobs([]);
    setIntents([]);
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.set("name", prodName);
      form.set("businessType", businessType);
      form.set("description", description);
      form.set("priceZar", priceZar);
      form.set("currency", "ZAR");
      if (imageFile) form.set("image", imageFile);

      const res = await fetch("/api/products", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not create product");
        return;
      }
      setProdName("");
      setDescription("");
      setImageFile(null);
      setNotice(`Saved product "${data.product.name}".`);
      await refreshWorkspace();
      setSelectedProductId(data.product.id);
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAd(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!selectedProductId) {
      setErrorMsg("Create or select a product first.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/ads/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId,
          platform,
          style,
          language,
          provider,
          requestArtwork,
          idempotencyKey: makeIdempotencyKey(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          data.error || "Generation failed; reserved credits were refunded."
        );
      } else {
        setNotice(
          `Ad generated (${data.artworkStatus}). Credits are enforced server-side.`
        );
      }
      await refreshWorkspace();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateEftIntent(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    setLatestEftRef(null);

    const pkg = EFT_PACKAGES.find((p) => p.code === selectedPackageCode);
    if (!pkg) {
      setErrorMsg("Select a valid ZAR package.");
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, string> = {
        kind: pkg.kind,
        packageCode: pkg.code,
        idempotencyKey: makeIdempotencyKey(),
      };
      if (eftRefInput.trim().length >= 3) {
        payload.bankReference = eftRefInput.trim();
      }

      const res = await fetch("/api/payments/eft/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not create EFT payment intent.");
        return;
      }
      const ref =
        data.settlement?.paymentReference ?? data.intent?.provider_reference ?? null;
      setLatestEftRef(ref);
      setEftRefInput("");
      setNotice(
        `EFT intent created (PENDING_VERIFICATION). Use reference "${ref ?? "N/A"}". Credits will be allocated only after owner verification.`
      );
      await refreshWorkspace();
    } finally {
      setBusy(false);
    }
  }

  async function handlePayFastCheckout() {
    setErrorMsg(null);
    setNotice(null);

    const pkg = EFT_PACKAGES.find((p) => p.code === selectedPackageCode);
    if (!pkg) {
      setErrorMsg("Select a valid ZAR package.");
      return;
    }

    setPayfastBusy(true);
    try {
      const res = await fetch("/api/payments/payfast/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: pkg.kind,
          packageCode: pkg.code,
          idempotencyKey: makeIdempotencyKey(),
        }),
      });
      const data = (await res.json()) as PayFastCheckoutResponse & { error?: string };
      if (!res.ok || !data.checkout?.processUrl || !data.checkout?.fields) {
        setErrorMsg(data.error || "Could not initialize PayFast checkout.");
        return;
      }

      await refreshWorkspace();
      submitSignedPayFastForm(data.checkout.processUrl, data.checkout.fields);
    } finally {
      setPayfastBusy(false);
    }
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-12 font-sans text-slate-900">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · CostByte
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            {authMode === "login" ? "Sign in to Studio" : "Create CostByte Account"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            South Africa first (ZAR · SAST). Free accounts receive an initial
            server-tracked credit allocation.
          </p>

          <form onSubmit={handleAuth} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium">
                Password {authMode === "register" ? "(min 10 chars)" : ""}
              </label>
              <input
                type="password"
                required
                minLength={authMode === "register" ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {authError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy
                ? "Working..."
                : authMode === "login"
                  ? "Sign In"
                  : "Register Account"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setAuthMode(authMode === "login" ? "register" : "login");
              setAuthError(null);
            }}
            className="mt-4 text-sm font-medium text-slate-700 underline"
          >
            {authMode === "login"
              ? "Need an account? Register"
              : "Already have an account? Sign in"}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 font-sans text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · CostByte Studio
          </p>
          <h1 className="text-2xl font-bold">Advertisement Workspace</h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            Available: <strong>{balance}</strong> · Reserved:{" "}
            <strong>{reserved}</strong>
            {pendingEftCount > 0 ? ` · Pending EFT: ${pendingEftCount}` : ""}
          </div>
          {user.role === "OWNER" && (
            <a
              href="/owner"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Owner Dashboard
            </a>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
          >
            Sign Out
          </button>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">1. Product & Upload</h2>
          <form onSubmit={handleCreateProduct} className="mt-4 space-y-3">
            <input
              type="text"
              required
              placeholder="Product name (e.g., Rooibos Cold Brew)"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Business type"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                required
                min="0"
                step="0.01"
                placeholder="Price (ZAR)"
                value={priceZar}
                onChange={(e) => setPriceZar(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <textarea
              required
              rows={3}
              placeholder="Key benefits, ingredients, stock location, or offer details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-600"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Save Product
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">2. Generate Advertisement</h2>
          <form onSubmit={handleGenerateAd} className="mt-4 space-y-3">
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select a product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.currency} {(p.price_cents / 100).toFixed(2)}
                </option>
              ))}
            </select>

            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Facebook">Facebook</option>
                <option value="Instagram">Instagram</option>
                <option value="Instagram Story">Instagram Story</option>
                <option value="TikTok">TikTok</option>
                <option value="Flyer">Flyer</option>
              </select>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as "en-ZA" | "af-ZA")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="en-ZA">English (en-ZA)</option>
                <option value="af-ZA">Afrikaans (af-ZA)</option>
              </select>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {PROVIDERS.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.label}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              required
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              placeholder="Design / copy style"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={requestArtwork}
                onChange={(e) => setRequestArtwork(e.target.checked)}
              />
              Request artwork (Phase 1 reports capability status truthfully; no silent text swap)
            </label>

            <button
              type="submit"
              disabled={busy || products.length === 0}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Generate Ad (2 credits reserved)
            </button>
          </form>
        </section>
      </div>

      {/* Manual EFT & PayFast Checkout + Pending Payments */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">3. Buy Credits · PayFast & Manual EFT</h2>
          <p className="mt-1 text-xs text-slate-600">
            Both methods create a server-tracked <strong>PENDING_VERIFICATION</strong>{" "}
            intent. Credits are allocated only after verified webhook or owner
            reconciliation.
          </p>
          <form onSubmit={handleCreateEftIntent} className="mt-4 space-y-3">
            <select
              value={selectedPackageCode}
              onChange={(e) => setSelectedPackageCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {EFT_PACKAGES.map((pkg) => (
                <option key={pkg.code} value={pkg.code}>
                  {pkg.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Optional custom EFT bank reference (auto-generated if blank)"
              value={eftRefInput}
              onChange={(e) => setEftRefInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || payfastBusy}
                onClick={handlePayFastCheckout}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {payfastBusy ? "Redirecting to PayFast..." : "Pay with PayFast"}
              </button>
              <button
                type="submit"
                disabled={busy || payfastBusy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Create Manual EFT Intent
              </button>
            </div>
          </form>
          {latestEftRef && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Pending payment reference:{" "}
              <strong className="font-mono">{latestEftRef}</strong>. Quote this
              reference on your EFT transfer.
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Pending & Past Payments</h2>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {intents.length === 0 && (
              <p className="py-3 text-slate-500">No payment intents recorded yet.</p>
            )}
            {intents.map((intent) => (
              <div
                key={intent.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div>
                  <p className="font-medium">
                    {intent.currency} {(intent.amount_cents / 100).toFixed(2)} ·{" "}
                    {intent.credits_to_allocate} credits ({intent.provider})
                  </p>
                  <p className="text-xs text-slate-500">
                    Ref:{" "}
                    <span className="font-mono">
                      {intent.provider_reference ?? "—"}
                    </span>{" "}
                    ·{" "}
                    {new Date(intent.created_at).toLocaleString("en-ZA", {
                      timeZone: "Africa/Johannesburg",
                    })}
                  </p>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    intent.status === "PAID"
                      ? "bg-emerald-100 text-emerald-800"
                      : intent.status === "PENDING_VERIFICATION"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {intent.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Latest Preview & Download</h2>
          {latestCompletedJob?.asset_id && (
            <a
              href={`/api/assets/${latestCompletedJob.asset_id}/download`}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
            >
              Download Asset
            </a>
          )}
        </div>
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm text-slate-800">
          {latestCompletedJob?.ad_copy ??
            "No completed advertisement yet. Generate an ad above to preview and download."}
        </pre>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Job History</h2>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {jobs.length === 0 && (
              <p className="py-3 text-slate-500">No generation jobs recorded.</p>
            )}
            {jobs.map((job) => (
              <div key={job.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">
                    {job.product_name} · {job.platform} ({job.language})
                  </p>
                  <p className="text-xs text-slate-500">
                    {job.provider} · Artwork: {job.artwork_status}
                    {job.error_message ? ` · ${job.error_message}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                    {job.status}
                  </span>
                  {job.asset_id && (
                    <a
                      href={`/api/assets/${job.asset_id}/download`}
                      className="text-xs font-semibold text-emerald-700 underline"
                    >
                      Download
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Credit Ledger</h2>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {ledger.length === 0 && (
              <p className="py-3 text-slate-500">No ledger entries yet.</p>
            )}
            {ledger.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium">{entry.entry_type}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(entry.created_at).toLocaleString("en-ZA", {
                      timeZone: "Africa/Johannesburg",
                    })}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold">
                  {entry.delta_credits > 0 ? `+${entry.delta_credits}` : entry.delta_credits}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
