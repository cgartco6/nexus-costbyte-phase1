import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export type EnquiryPolicyEvaluation = {
  requiresApproval: boolean;
  approvalReason: string | null;
  escalatedToHuman: boolean;
  verificationNotice: string;
};

const SENSITIVE_ACTION_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "Financial transaction or refund request", pattern: /\b(refund|chargeback|payout|withdraw|invoice|eft|payment)\b/i },
  { reason: "Pricing or discount override request", pattern: /\b(price|discount|quote override|lower the rate)\b/i },
  { reason: "Bulk or external publishing request", pattern: /\b(bulk email|broadcast|publish externally|send to all)\b/i },
  { reason: "Account security or data deletion request", pattern: /\b(reset password|delete account|erase data|api key)\b/i },
];

const ESCALATION_PATTERNS = /\b(human|manager|complaint|lawyer|popia|escalate|agent)\b/i;

export function evaluateEnquiryPolicy(message: string): EnquiryPolicyEvaluation {
  const matchedSensitive = SENSITIVE_ACTION_PATTERNS.find((item) =>
    item.pattern.test(message)
  );
  const escalatedToHuman = ESCALATION_PATTERNS.test(message) || Boolean(matchedSensitive);

  return {
    requiresApproval: Boolean(matchedSensitive),
    approvalReason: matchedSensitive?.reason ?? null,
    escalatedToHuman,
    verificationNotice:
      "Unverified request: appointments, payments, and orders are never confirmed automatically without system verification.",
  };
}

const chatSchema = z.object({
  channel: z
    .enum(["WEB_CHAT", "WHATSAPP", "EMAIL", "LEAD_FORM"])
    .default("WEB_CHAT"),
  message: z.string().trim().min(2).max(4000),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res =
    user.role === "OWNER"
      ? await pool.query(
          `SELECT id, user_id, channel, customer_message, assistant_reply,
                  requires_approval, approval_reason, escalated_to_human,
                  matched_entry_ids, created_at
           FROM automation_conversations
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT 100`,
          [user.tenant_id]
        )
      : await pool.query(
          `SELECT id, user_id, channel, customer_message, assistant_reply,
                  requires_approval, approval_reason, escalated_to_human,
                  matched_entry_ids, created_at
           FROM automation_conversations
           WHERE tenant_id = $1 AND user_id = $2
           ORDER BY created_at DESC
           LIMIT 100`,
          [user.tenant_id, user.id]
        );

  return NextResponse.json({ conversations: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid enquiry payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const policy = evaluateEnquiryPolicy(parsed.data.message);
  const terms = parsed.data.message
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4)
    .slice(0, 6);

  const kbRes = await pool.query(
    `SELECT id, title, content
     FROM business_knowledge_entries
     WHERE tenant_id = $1
     ORDER BY updated_at DESC
     LIMIT 50`,
    [user.tenant_id]
  );

  const matched = kbRes.rows.filter((row: { title: string; content: string }) => {
    const hay = `${row.title} ${row.content}`.toLowerCase();
    return terms.some((term) => hay.includes(term));
  });

  const matchedIds = matched.slice(0, 3).map((m: { id: string }) => m.id);
  const groundedSummary =
    matched.length > 0
      ? matched
          .slice(0, 3)
          .map((m: { title: string; content: string }) => `- ${m.title}: ${m.content}`)
          .join("\n")
      : "No matching tenant knowledge base entry was found for this enquiry.";

  const approvalLine = policy.requiresApproval
    ? `\nApproval required before execution: ${policy.approvalReason}.`
    : "";

  const assistantReply = [
    groundedSummary,
    `\n${policy.verificationNotice}`,
    approvalLine,
  ]
    .join("")
    .trim();

  const inserted = await pool.query(
    `INSERT INTO automation_conversations
       (tenant_id, user_id, channel, customer_message, assistant_reply,
        requires_approval, approval_reason, escalated_to_human, matched_entry_ids)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::uuid[])
     RETURNING id, user_id, channel, customer_message, assistant_reply,
             requires_approval, approval_reason, escalated_to_human,
             matched_entry_ids, created_at`,
    [
      user.tenant_id,
      user.id,
      parsed.data.channel,
      parsed.data.message,
      assistantReply,
      policy.requiresApproval,
      policy.approvalReason,
      policy.escalatedToHuman,
      matchedIds,
    ]
  );

  return NextResponse.json(
    {
      conversation: inserted.rows[0],
      policy,
    },
    { status: 201 }
  );
}
