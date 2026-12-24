import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const res = await pool.query(
    `SELECT storage_path, mime_type FROM assets
     WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
    [id, user.tenant_id, user.id]
  );
  const asset = res.rows[0];
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const content = await fs.readFile(asset.storage_path);
  return new NextResponse(content, {
    headers: {
      "Content-Type": asset.mime_type,
      "Content-Disposition": `attachment; filename="costbyte-${id}.txt"`,
    },
  });
}
