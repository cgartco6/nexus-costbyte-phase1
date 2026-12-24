"use client";

import { useCallback, useEffect, useState } from "react";

type AssessmentRecord = {
  id: string;
  language: "en-ZA" | "af-ZA";
  target_role: string;
  score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  created_at: string;
};

export default function ElevateCvPage() {
  const [language, setLanguage] = useState<"en-ZA" | "af-ZA">("en-ZA");
  const [targetRole, setTargetRole] = useState("");
  const [cvText, setCvText] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [disclaimer, setDisclaimer] = useState<string | null>(null);
  const [history, setHistory] = useState<AssessmentRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadHistory = useCallback(async () => {
    const res = await fetch("/api/elevate/assess", { cache: "no-store" });
    if (res.status === 401) {
      setErrorMsg("Sign in on CostByte Studio (/) first.");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setHistory(data.assessments ?? []);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleAssess(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/elevate/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          targetRole,
          cvText,
          jobDescription: jobDescription.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Assessment failed");
        return;
      }
      setDisclaimer(data.disclaimer ?? null);
      await loadHistory();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · ElevateCV
          </p>
          <h1 className="text-2xl font-bold">CV ATS Checklist & Keyword Audit</h1>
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
        onSubmit={handleAssess}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            required
            placeholder="Target role"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "en-ZA" | "af-ZA")}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="en-ZA">English (en-ZA)</option>
            <option value="af-ZA">Afrikaans (af-ZA)</option>
          </select>
        </div>
        <textarea
          required
          rows={7}
          placeholder="Paste CV text (contact details, Experience/Werkervaring, Education/Kwalifikasies, Skills/Vaardighede)"
          value={cvText}
          onChange={(e) => setCvText(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <textarea
          rows={3}
          placeholder="Optional target job description for keyword matching"
          value={jobDescription}
          onChange={(e) => setJobDescription(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Run Checklist Audit
        </button>
      </form>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Recent Assessments</h2>
        {history.map((item) => (
          <div key={item.id} className="rounded border border-slate-100 p-3 text-sm">
            <div className="flex justify-between">
              <strong>
                {item.target_role} ({item.language})
              </strong>
              <span className="font-mono font-bold">{item.score}/100</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Matched: {item.matched_keywords.join(", ") || "none"} · Missing:{" "}
              {item.missing_keywords.join(", ") || "none"}
            </p>
          </div>
        ))}
      </section>
    </main>
  );
}
