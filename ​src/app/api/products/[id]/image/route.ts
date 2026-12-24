import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const idSchema = z.string().uuid();

const ALLOWED_SERVE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isWithinRoot(targetPath: string, rootPath: string): boolean {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedTarget = path.resolve(targetPath);
  return (
    resolvedTarget === resolvedRoot ||
    resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
  );
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
  }

  const res = await pool.query(
    `SELECT image_storage_path, image_mime_type
     FROM products
     WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
    [id, user.tenant_id, user.id]
  );

  const product = res.rows[0];
  if (!product?.image_storage_path || !product?.image_mime_type) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  const mimeType = ALLOWED_SERVE_MIMES.has(product.image_mime_type)
    ? product.image_mime_type
    : "application/octet-stream";

  const storageRoot = path.resolve(process.env.STORAGE_DIR || "./storage/uploads");
  const expectedTenantRoot = path.join(storageRoot, user.tenant_id);

  if (!isWithinRoot(product.image_storage_path, expectedTenantRoot)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const bytes = await fs.readFile(product.image_storage_path);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Stored file missing" }, { status: 404 });
  }
}
