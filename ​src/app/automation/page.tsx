"use client";

import { useCallback, useEffect, useState } from "react";

type KbEntry = {
  id: string;
  title: string;
  category: string;
  content: string;
};

type ConversationItem = {
  id: string;
  channel: string;
  customer_message: string;
  assistant_reply: string;
  requires_approval: boolean;
  escalated_to_human: boolean;
};

export default function AutomationPage() {
  const [entries, setEntries] = useState<KbEntry[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("FAQ");
  const [content, setContent] = useState("");
  const [channel, setChannel] = useState<"WEB_CHAT" | "WHATSAPP" | "EMAIL" | "LEAD_FORM">("WEB_CHAT");
  const [message, setMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    const [kbRes, chatRes] = await Promise.all([
      fetch("/api/automation/knowledge", { cache: "no-store" }),
      fetch("/api/automation/chat", { cache: "no-store" }),
    ]);
    if (kbRes.status === 401 || chatRes.status === 401) {
      setErrorMsg("Sign in on CostByte Studio (/) first.");
      return;
    }
    if (kbRes.ok) {
      const d = await kbRes.json();
      setEntries(d.entries ?? []);
    }
    if (chatRes.ok) {
      const d = await chatRes.json();
      setConversations(d.conversations ?? []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAddKb(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/automation/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, category, content }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Could not add KB entry");
        return;
      }
      setTitle("");
      setContent("");
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleSendEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/automation/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Enquiry failed");
        return;
      }
      setMessage("");
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Nexus Platform AI · Business Automation
          </p>
          <h1 className="text-2xl font-bold">Grounded Knowledge Base & Triage</h1>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleAddKb}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="text-lg font-semibold">Add Knowledge Entry (Owner)</h2>
          <input
            type="text"
            required
            placeholder="Entry title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Category (e.g. FAQ, EFT, Hours)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Approved business facts"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Save KB Entry
          </button>
          <div className="space-y-1.5 pt-2 text-xs">
            {entries.map((entry) => (
              <div key={entry.id} className="rounded border border-slate-100 p-2">
                <strong>{entry.title}</strong> ({entry.category}) — {entry.content}
              </div>
            ))}
          </div>
        </form>

        <form
          onSubmit={handleSendEnquiry}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="text-lg font-semibold">Test Grounded Enquiry</h2>
          <select
            value={channel}
            onChange={(e) =>
              setChannel(
                e.target.value as "WEB_CHAT" | "WHATSAPP" | "EMAIL" | "LEAD_FORM"
              )
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="WEB_CHAT">Web Chat</option>
            <option value="WHATSAPP">WhatsApp</option>
            <option value="EMAIL">Email</option>
            <option value="LEAD_FORM">Lead Form</option>
          </select>
          <textarea
            required
            rows={4}
            placeholder="Ask a KB question or test a refund/escalation prompt"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Evaluate Enquiry
          </button>
          <div className="space-y-2 pt-2 text-xs">
            {conversations.map((conv) => (
              <div key={conv.id} className="rounded border border-slate-100 bg-slate-50 p-2.5">
                <div className="font-semibold">
                  {conv.channel} · Approval: {conv.requires_approval ? "YES" : "NO"} · Escalated:{" "}
                  {conv.escalated_to_human ? "YES" : "NO"}
                </div>
                <p className="mt-1 text-slate-600">Q: {conv.customer_message}</p>
                <p className="mt-1 whitespace-pre-line text-slate-800">{conv.assistant_reply}</p>
              </div>
            ))}
          </div>
        </form>
      </div>
    </main>
  );
}
