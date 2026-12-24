import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const APEX_SERVICE_QUOTES_CENTS = new Map<string, number>([
  ["LOGO", 49900],
  ["BRAND_KIT", 149900],
  ["BUSINESS_CARD", 29900],
  ["FLYER", 34900],
  ["POSTER", 39900],
  ["BANNER", 49900],
  ["VEHICLE_WRAP", 199900],
  ["WEBSITE", 299900],
  ["LANDING_PAGE", 149900],
  ["ECOMMERCE", 499900],
  ["SOCIAL_CAMPAIGN", 99900],
  ["PROMO_VIDEO", 199900],
]);

const createBriefSchema = z.object({
  serviceType: z.enum([
    "LOGO",
    "BRAND_KIT",
    "BUSINESS_CARD",
    "FLYER",
    "POSTER",
    "BANNER",
    "VEHICLE_WRAP",
    "WEBSITE",
    "LANDING_PAGE",
    "ECOMMERCE",
    "SOCIAL_CAMPAIGN",
    "PROMO_VIDEO",
  ]),
  title: z.string().trim().min(3).max(120),
  briefText: z.string().trim().min(10).max(4000),
  printReadyRequired: z.boolean().default(false),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res =
    user.role === "OWNER"
      ? await pool.query(
          `SELECT b.id, b.user_id, u.email, b.service_type, b.title, b.brief_text,
                  b.quoted_amount_cents, b.currency, b.print_ready_required,
                  b.print_ready_verified, b.status, b.revision_count, b.qa_notes,
                  b.created_at, b.updated_at
           FROM apex_briefs b
           JOIN users u ON u.id = b.user_id AND u.tenant_id = b.tenant_id
           WHERE b.tenant_id = $1
           ORDER BY b.created_at DESC
           LIMIT 100`,
          [user.tenant_id]
        )
      : await pool.query(
          `SELECT id, user_id, service_type, title, brief_text,
                  quoted_amount_cents, currency, print_ready_required,
                  print_ready_verified, status, revision_count, qa_notes,
                  created_at, updated_at
           FROM apex_briefs
           WHERE tenant_id = $1 AND user_id = $2
           ORDER BY created_at DESC
           LIMIT 100`,
          [user.tenant_id, user.id]
        );

  return NextResponse.json({ briefs: res.rows });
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

  const parsed = createBriefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Apex brief payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const quotedAmountCents = APEX_SERVICE_QUOTES_CENTS.get(parsed.data.serviceType);
  if (quotedAmountCents === undefined) {
    return NextResponse.json({ error: "Unsupported serviceType" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO apex_briefs
         (tenant_id, user_id, service_type, title, brief_text,
          quoted_amount_cents, currency, print_ready_required,
          print_ready_verified, status, revision_count)
       VALUES ($1, $2, $3, $4, $5, $6, 'ZAR', $7, FALSE, 'DRAFT', 0)
       RETURNING id, user_id, service_type, title, brief_text,
                 quoted_amount_cents, currency, print_ready_required,
                 print_ready_verified, status, revision_count, qa_notes,
                 created_at, updated_at`,
      [
        user.tenant_id,
        user.id,
        parsed.data.serviceType,
        parsed.data.title,
        parsed.data.briefText,
        quotedAmountCents,
        parsed.data.printReadyRequired,
      ]
    );

    const brief = inserted.rows[0];

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'APEX_BRIEF_CREATED', 'apex_brief', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        brief.id,
        JSON.stringify({
          serviceType: brief.service_type,
          quotedAmountCents: brief.quoted_amount_cents,
          printReadyRequired: brief.print_ready_required,
        }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({ brief }, { status: 201 });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Failed to create brief" }, { status: 500 });
  } finally {
    client.release();
  }
}
