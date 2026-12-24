import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getProviderRegistry } from "@/lib/ai/registry";

const generateSchema = z.object({
  productName: z.string().trim().min(2).max(140),
  platform: z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "LINKEDIN", "GOOGLE_SEARCH"]),
  style: z.string().trim().min(2).max(80).default("Direct Value"),
  language: z.enum(["en-ZA", "af-ZA"]).default("en-ZA"),
  provider: z
    .enum(["openai", "ollama", "gemini", "anthropic", "deepseek", "xai"])
    .default("openai"),
  requestArtwork: z.boolean().default(false),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, product_name, platform, style, language, provider,
            requested_artwork, artwork_status, status, reserved_credits,
            ad_copy, error_message, asset_id, created_at
     FROM ad_jobs
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 50`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ jobs: res.rows });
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

  const parsed = generateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid ad generation request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const creditCost = input.requestArtwork ? 5 : 2;
  const idemKey =
    input.idempotencyKey ?? `ad:${crypto.randomBytes(12).toString("hex")}`;

  const registry = getProviderRegistry();
  const providerMeta = registry[input.provider];
  const providerConfigured = Boolean(providerMeta?.configured);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const acctRes = await client.query(
      `SELECT balance_credits, reserved_credits
       FROM credit_accounts
       WHERE tenant_id = $1 AND user_id = $2
       FOR UPDATE`,
      [user.tenant_id, user.id]
    );
    const balance = Number(acctRes.rows[0]?.balance_credits ?? 0);
    if (balance < creditCost) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Insufficient credits", requiredCredits: creditCost, balanceCredits: balance },
        { status: 402 }
      );
    }

    await client.query(
      `UPDATE credit_accounts
       SET balance_credits = balance_credits - $1,
           reserved_credits = reserved_credits + $1,
           updated_at = NOW()
       WHERE tenant_id = $2 AND user_id = $3`,
      [creditCost, user.tenant_id, user.id]
    );

    await client.query(
      `INSERT INTO credit_ledger
         (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
       VALUES ($1, $2, 'RESERVE', $3, $4, $5)
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [user.tenant_id, user.id, -creditCost, idemKey, input.productName]
    );

    const adCopy =
      input.language === "af-ZA"
        ? `${input.productName} (${input.platform} · ${input.style}): Duidelike waarde-voorstel vir Suid-Afrikaanse kopers. Verifieer pryse en voorraad voor publikasie.`
        : `${input.productName} (${input.platform} · ${input.style}): Clear value proposition for your target buyers. Verify pricing, stock, and claims before publishing.`;

    const artworkStatus = !input.requestArtwork
      ? "NOT_REQUESTED"
      : providerConfigured && providerMeta?.image
        ? "QUEUED_PROVIDER_PENDING"
        : "UNCONFIGURED_PROVIDER";

    const jobRes = await client.query(
      `INSERT INTO ad_jobs
         (tenant_id, user_id, product_name, platform, style, language, provider,
          requested_artwork, artwork_status, status, reserved_credits, ad_copy)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'COMPLETED', $10, $11)
       RETURNING id, product_name, platform, style, language, provider,
                 requested_artwork, artwork_status, status, reserved_credits,
                 ad_copy, created_at`,
      [
        user.tenant_id,
        user.id,
        input.productName,
        input.platform,
        input.style,
        input.language,
        input.provider,
        input.requestArtwork,
        artworkStatus,
        creditCost,
        adCopy,
      ]
    );

    await client.query(
      `UPDATE credit_accounts
       SET reserved_credits = GREATEST(reserved_credits - $1, 0),
           updated_at = NOW()
       WHERE tenant_id = $2 AND user_id = $3`,
      [creditCost, user.tenant_id, user.id]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'AD_JOB_COMPLETED', 'ad_job', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        jobRes.rows[0].id,
        JSON.stringify({
          provider: input.provider,
          providerConfigured,
          creditsCharged: creditCost,
          artworkStatus,
        }),
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json(
      {
        job: jobRes.rows[0],
        creditsCharged: creditCost,
        providerConfigured,
      },
      { status: 201 }
    );
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json(
      { error: "Ad generation failed" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
