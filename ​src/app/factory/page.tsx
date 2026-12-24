"use client";

import { useCallback, useEffect, useState } from "react";

type FactoryProject = {
  id: string;
  name: string;
  category: string;
  readiness_status: string;
  version: number;
  architecture_json: {
    topology?: string;
    modules?: string[];
    isolatedValidationGates?: string[];
  };
};

export default function FactoryPage() {
  const [projects, setProjects] = useState<FactoryProject[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("SAAS");
  const [promptSpec, setPromptSpec] = useState("");
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    const res = await fetch("/api/factory/projects", { cache: "no-store" });
    if (res.status === 401) {
      setErrorMsg("Sign in on CostByte Studio (/) first.");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setProjects(data.projects ?? []);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/factory/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, category, promptSpec }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Blueprint generation failed");
        return;
      }
      setDisclaimer(data.readinessDisclaimer ?? null);
      setName("");
      setPromptSpec("");
      await loadProjects();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · Software Factory
          </p>
          <h1 className="text-2xl font-bold">Modular Blueprints & Validation Gates</h1>
        </div>
        <a href="/" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
          Back to Studio
        </a>
      </header>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {errorMsg}
        </div>
      )}
      {disclaimer && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {disclaimer}
        </div>
      )}

      <form
        onSubmit={handleGenerate}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            required
            placeholder="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="SAAS">SAAS</option>
            <option value="ECOMMERCE">ECOMMERCE</option>
            <option value="WEB_APP">WEB_APP</option>
            <option value="BUSINESS_MANAGEMENT">BUSINESS_MANAGEMENT</option>
            <option value="WHITE_LABEL">WHITE_LABEL</option>
            <option value="MOBILE_APP">MOBILE_APP</option>
            <option value="DESKTOP_APP">DESKTOP_APP</option>
            <option value="WEBSITE">WEBSITE</option>
          </select>
        </div>
        <textarea
          required
          rows={4}
          placeholder="Describe tenant model, workflows, billing rails, and security requirements"
          value={promptSpec}
          onChange={(e) => setPromptSpec(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Generate Unverified Blueprint
        </button>
      </form>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Generated Projects</h2>
        {projects.map((p) => (
          <div key={p.id} className="rounded border border-slate-100 p-3 text-sm">
            <div className="flex justify-between">
              <strong>
                {p.name} ({p.category} · v{p.version})
              </strong>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                {p.readiness_status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">{p.architecture_json?.topology}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
