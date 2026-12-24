import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  consumeReservedCredits,
  CreditError,
  refundReservedCredits,
  reserveCredits,
} from "@/lib/credits";
import { generateAdCopy, getProviderRegistry, type ProviderId } from "@/lib/ai/registry";

const schema = z.object({
  productId: z.string().uuid(),
  platform: z.enum(["Facebook", "Instagram", "Instagram Story", "TikTok", "Flyer"]),
  style: z.string().min(2).max(80),
  language: z.enum(["en-ZA", "af-ZA"]).default("en-ZA"),
  provider: z.enum(["openai", "gemini", "anthropic", "deepseek", "xai", "ollama"]).default("openai"),
  requestArtwork: z.boolean().default(false),
  idempotencyKey: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const input = parsed.data;
  const providerId = input.provider as ProviderId;
  const registry = getProviderRegistry()[providerId];
  const artworkSupported = Boolean(registry?.configured && registry?.image);
  const artworkStatus = !input.requestArtwork
    ? "NOT_REQUESTED"
    : artworkSupported
      ? "UNAVAILABLE_IN_PHASE1_TEXT_ONLY"
      : "UNAVAILABLE_CAPABILITY";

  const creditCost = 2;
  const client = await pool.connect();
  let jobId: string | null = null;

  try {
    await client.query("BEGIN");

    const prodRes = await client.query(
      `SELECT id, name, business_type, description, price_cents, currency
       FROM products WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
      [input.productId, user.tenant_id, user.id]
    );
    const product = prodRes.rows[0];
    if (!product) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const jobRes = await client.query(
      `INSERT INTO ad_jobs
         (tenant_id, user_id, product_id, platform, style, language, provider,
          requested_artwork, artwork_status, status, reserved_credits)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'QUEUED',$10)
       RETURNING id`,
      [
        user.tenant_id,
        user.id,
        product.id,
        input.platform,
        input.style,
        input.language,
        providerId,
        input.requestArtwork,
        artworkStatus,
        creditCost,
      ]
    );
    jobId = jobRes.rows[0].id as string;

    await reserveCredits(client, {
      tenantId: user.tenant_id,
      userId: user.id,
      amount: creditCost,
      idempotencyKey: `job-reserve:${input.idempotencyKey}`,
      referenceId: jobId,
    });

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    if (err instanceof CreditError) {
      const status = err.code === "DUPLICATE_OPERATION" ? 409 : 402;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    return NextResponse.json({ error: "Failed to queue ad job" }, { status: 500 });
  } finally {
    client.release();
  }

  // Execute external AI outside DB transaction lock
  try {
    const adCopy = await generateAdCopy({
      provider: providerId,
      productName: productNameSafe(input.productId),
      businessType: "SME",
      description: input.style,
      priceCents: 0,
      currency: "ZAR",
      platform: input.platform,
      style: input.style,
      language: input.language,
    });

    const storageDir = process.env.STORAGE_DIR || "./storage/uploads";
    await fs.mkdir(path.join(storageDir, user.tenant_id), { recursive: true });
    const filePath = path.join(storageDir, user.tenant_id, `${jobId}.txt`);
    await fs.writeFile(filePath, adCopy, "utf8");

    const finishClient = await pool.connect();
    try {
      await finishClient.query("BEGIN");
      await finishClient.query(
        `UPDATE ad_jobs SET status = 'COMPLETED', ad_copy = $1 WHERE id = $2`,
        [adCopy, jobId]
      );
      await finishClient.query(
        `INSERT INTO assets (tenant_id, user_id, job_id, kind, storage_path, mime_type)
         VALUES ($1, $2, $3, 'AD_COPY_TXT', $4, 'text/plain; charset=utf-8')`,
        [user.tenant_id, user.id, jobId, filePath]
      );
      await consumeReservedCredits(finishClient, {
        tenantId: user.tenant_id,
        userId: user.id,
        amount: creditCost,
        idempotencyKey: `job-consume:${input.idempotencyKey}`,
        referenceId: jobId!,
      });
      await finishClient.query("COMMIT");
    } finally {
      finishClient.release();
    }

    return NextResponse.json({
      jobId,
      status: "COMPLETED",
      artworkStatus,
      adCopy,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI generation failed";
    const refundClient = await pool.connect();
    try {
      await refundClient.query("BEGIN");
      await refundClient.query(
        `UPDATE ad_jobs SET status = 'FAILED', error_message = $1 WHERE id = $2`,
        [message, jobId]
      );
      await refundReservedCredits(refundClient, {
        tenantId: user.tenant_id,
        userId: user.id,
        amount: creditCost,
        idempotencyKey: `job-refund:${input.idempotencyKey}`,
        referenceId: jobId!,
      });
      await refundClient.query("COMMIT");
    } finally {
      refundClient.release();
    }
    return NextResponse.json(
      { jobId, status: "FAILED", artworkStatus, error: message, refundedCredits: creditCost },
      { status: 502 }
    );
  }
}

function productNameSafe(id: string) {
  return `Product-${id.slice(0, 8)}`;
}
