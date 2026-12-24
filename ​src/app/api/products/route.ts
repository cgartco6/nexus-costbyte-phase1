import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(120),
  businessType: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(1500),
  priceZar: z.coerce.number().finite().min(0).max(10_000_000),
  currency: z.string().trim().length(3).default("ZAR"),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, name, business_type, description, price_cents, currency,
            image_mime_type, (image_storage_path IS NOT NULL) AS has_image,
            created_at
     FROM products
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ products: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") ?? "";
  let rawInput: Record<string, unknown> = {};
  let uploadedFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    rawInput = {
      name: form.get("name"),
      businessType: form.get("businessType"),
      description: form.get("description"),
      priceZar: form.get("priceZar"),
      currency: form.get("currency") ?? "ZAR",
    };
    const candidate = form.get("image");
    if (candidate instanceof File && candidate.size > 0) {
      uploadedFile = candidate;
    }
  } else {
    rawInput = await req.json();
  }

  const parsed = createProductSchema.safeParse(rawInput);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid product payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let storagePath: string | null = null;
  let mimeType: string | null = null;

  if (uploadedFile) {
    const ext = ALLOWED_IMAGE_MIMES.get(uploadedFile.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Unsupported image type. Use JPEG, PNG, or WebP." },
        { status: 400 }
      );
    }
    if (uploadedFile.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds the 5 MB limit." },
        { status: 400 }
      );
    }

    const storageRoot = path.resolve(process.env.STORAGE_DIR || "./storage/uploads");
    const tenantDir = path.join(storageRoot, user.tenant_id, "products");
    await fs.mkdir(tenantDir, { recursive: true });

    const fileName = `${crypto.randomUUID()}${ext}`;
    const fullPath = path.join(tenantDir, fileName);
    const buffer = Buffer.from(await uploadedFile.arrayBuffer());
    await fs.writeFile(fullPath, buffer);

    storagePath = fullPath;
    mimeType = uploadedFile.type;
  }

  const priceCents = Math.round(parsed.data.priceZar * 100);
  const currency = parsed.data.currency.toUpperCase();

  try {
    const inserted = await pool.query(
      `INSERT INTO products
         (tenant_id, user_id, name, business_type, description, price_cents, currency,
          image_storage_path, image_mime_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, name, business_type, description, price_cents, currency,
                 image_mime_type, (image_storage_path IS NOT NULL) AS has_image,
                 created_at`,
      [
        user.tenant_id,
        user.id,
        parsed.data.name,
        parsed.data.businessType,
        parsed.data.description,
        priceCents,
        currency,
        storagePath,
        mimeType,
      ]
    );

    return NextResponse.json({ product: inserted.rows[0] }, { status: 201 });
  } catch {
    if (storagePath) {
      await fs.unlink(storagePath).catch(() => undefined);
    }
    return NextResponse.json({ error: "Failed to save product" }, { status: 500 });
  }
}
