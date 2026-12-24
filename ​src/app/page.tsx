"use client";

import { useCallback, useEffect, useState } from "react";

type SessionUser = {
  id: string;
  tenant_id: string;
  email: string;
  role: "CUSTOMER" | "OWNER";
};

type CreditAccount = {
  balanceCredits: number;
  reservedCredits: number;
};

type ProductItem = {
  id: string;
  name: string;
  business_type: string;
  price_cents: number;
  currency: string;
};

type PaymentIntentItem = {
  id: string;
  provider: string;
  package_code: string;
  amount_cents: number;
  currency: string;
  credits_to_allocate: number;
  status: string;
  provider_reference: string | null;
};

type AdJobItem = {
  id: string;
  product_name: string;
  platform: string;
  provider: string;
  status: string;
  artwork_status: string;
  ad_copy: string | null;
};

export default function CostByteStudioPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");

  const [account, setAccount] = useState<CreditAccount>({
    balanceCredits: 0,
    reservedCredits: 0,
  });
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [intents, setIntents] = useState<PaymentIntentItem[]>([]);
  const [jobs, setJobs] = useState<AdJobItem[]>([]);

  const [productName, setProductName] = useState("");
  const [businessType, setBusinessType] = useState("Retail / SME");
  const [priceZar, setPriceZar] = useState("199");
  const [description, setDescription] = useState("");

  const [packageCode, setPackageCode] = useState("pack-49");
  const [payProvider, setPayProvider] = useState<"MANUAL_EFT" | "PAYFAST">("MANUAL_EFT");
  const [payfastForm, setPayfastForm] = useState<{
    processUrl: string;
    fields: Record<string, string>;
  } | null>(null);

  const [adProductName, setAdProductName] = useState("");
  const [adPlatform, setAdPlatform] = useState<
    "INSTAGRAM" | "FACEBOOK" | "TIKTOK" | "LINKEDIN" | "GOOGLE_SEARCH"
  >("INSTAGRAM");
  const [adProvider, setAdProvider] = useState<
    "openai" | "ollama" | "gemini" | "anthropic" | "deepseek" | "xai"
  >("openai");
  const [adLanguage, setAdLanguage] = useState<"en-ZA" | "af-ZA">("en-ZA");
  const [requestArtwork, setRequestArtwork] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hydrateWorkspace = useCallback(async () => {
    const meRes = await fetch("/api/auth/me", { cache: "no-store" });
    const meData = await meRes.json();
    const currentUser: SessionUser | null = meData.user ?? null;
    setUser(currentUser);
    if (!currentUser) return;

    const [ledgerRes, prodRes, payRes, adsRes] = await Promise.all([
      fetch("/api/credits/ledger", { cache: "no-store" }),
      fetch("/api/products", { cache: "no-store" }),
      fetch("/api/payments/intents", { cache: "no-store" }),
      fetch("/api/ads/generate", { cache: "no-store" }),
    ]);

    if (ledgerRes.ok) {
      const d = await ledgerRes.json();
      setAccount(d.account ?? { balanceCredits: 0, reservedCredits: 0 });
    }
    if (prodRes.ok) {
      const d = await prodRes.json();
      setProducts(d.products ?? []);
    }
    if (payRes.ok) {
      const d = await payRes.json();
      setIntents(d.intents ?? []);
    }
    if (adsRes.ok) {
      const d = await adsRes.json();
      setJobs(d.jobs ?? []);
    }
  }, []);

  useEffect(() => {
    hydrateWorkspace();
  }, [hydrateWorkspace]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const endpoint =
        authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, tenantSlug: "costbyte-za" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Authentication failed");
        return;
      }
      setPassword("");
      setNotice(`Signed in as ${data.user.email} (${data.user.role}).`);
      await hydrateWorkspace();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setPayfastForm(null);
    setNotice("Signed out.");
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const priceCents = Math.max(0, Math.round(Number(priceZar || "0") * 100));
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: productName,
          businessType,
          priceCents,
          currency: "ZAR",
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save product");
        return;
      }
      setProductName("");
      setDescription("");
      setNotice(`Saved product ${data.product.name}.`);
      await hydrateWorkspace();
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setPayfastForm(null);
    setBusy(true);
    try {
      const isSub =
        packageCode === "starter-299" ||
        packageCode === "business-599" ||
        packageCode === "pro-999";
      const kind = isSub ? "SUBSCRIPTION" : "CREDIT_PACK";
      const idemKey = `ui:${Date.now()}:${packageCode}`;

      if (payProvider === "MANUAL_EFT") {
        const res = await fetch("/api/payments/eft/intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, packageCode, idempotencyKey: idemKey }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "EFT intent failed");
          return;
        }
        setNotice(
          `Manual EFT intent created. Reference: ${data.settlement.paymentReference} (pending owner verification).`
        );
        await hydrateWorkspace();
      } else {
        const res = await fetch("/api/payments/payfast/intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, packageCode, idempotencyKey: idemKey }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "PayFast checkout failed");
          return;
        }
        setPayfastForm({
          processUrl: data.checkout.processUrl,
          fields: data.checkout.fields,
        });
        setNotice("PayFast checkout payload ready. Submit below to continue.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAd(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/ads/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: adProductName,
          platform: adPlatform,
          provider: adProvider,
          language: adLanguage,
          requestArtwork,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Ad generation failed");
        return;
      }
      setAdProductName("");
      setNotice(`Generated ad draft (${data.creditsCharged} credits charged).`);
      await hydrateWorkspace();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · South Africa (ZAR · SAST)
          </p>
          <h1 className="text-2xl font-bold">CostByte Studio & Portfolio Hub</h1>
        </div>
        <nav className="flex flex-wrap gap-2 text-sm">
          <a href="/apex" className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
            Apex Digital
          </a>
          <a href="/elevate" className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
            ElevateCV
          </a>
          <a href="/automation" className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
            Automation
          </a>
          <a href="/factory" className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
            Factory
          </a>
          {user?.role === "OWNER" && (
            <a
              href="/owner"
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
            >
              Owner Console
            </a>
          )}
        </nav>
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

      {!user ? (
        <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex gap-2 border-b border-slate-100 pb-3">
            <button
              type="button"
              onClick={() => setAuthMode("login")}
              className={`rounded px-3 py-1 text-sm font-semibold ${
                authMode === "login" ? "bg-slate-900 text-white" : "bg-slate-100"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode("register")}
              className={`rounded px-3 py-1 text-sm font-semibold ${
                authMode === "register" ? "bg-slate-900 text-white" : "bg-slate-100"
              }`}
            >
              Register
            </button>
          </div>
          <form onSubmit={handleAuth} className="mt-4 space-y-3">
            <input
              type="email"
              required
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={authMode === "register" ? 10 : 1}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {authMode === "login" ? "Sign In" : "Create Account (10 free credits)"}
            </button>
          </form>
        </section>
      ) : (
        <>
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm">
              <span className="font-semibold">{user.email}</span> · Role:{" "}
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                {user.role}
              </span>{" "}
              · Available credits:{" "}
              <strong className="font-mono">{account.balanceCredits}
