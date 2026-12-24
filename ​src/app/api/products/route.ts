import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(140),
  businessType: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(2000),
  priceCents: z.number().int().min(0).max(50_000_000).default(0),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).default("ZAR"),
  hasImage: z.boolean().default(false),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, user_id, name, business_type, description,
            price_cents, currency, has_image, created_at
     FROM products
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 100`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ products: res.rows });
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

  const parsed = createProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid product payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const inserted = await pool.query(
    `INSERT INTO products
       (tenant_id, user_id, name, business_type, description, price_cents, currency, has_image)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, name, business_type, description,
               price_cents, currency, has_image, created_at`,
    [
      user.tenant_id,
      user.id,
      parsed.data.name,
      parsed.data.businessType,
      parsed.data.description,
      parsed.data.priceCents,
      parsed.data.currency.toUpperCase(),
      parsed.data.hasImage,
    ]
  );

  return NextResponse.json({ product: inserted.rows[0] }, { status: 201 });
}
