import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const createEntrySchema = z.object({
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60).default("FAQ"),
  content: z.string().trim().min(5).max(8000),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, title, category, content, created_by, created_at, updated_at
     FROM business_knowledge_entries
     WHERE tenant_id = $1
     ORDER BY created_at DESC
     LIMIT 200`,
    [user.tenant_id]
  );

  return NextResponse.json({ entries: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json(
      { error: "Only OWNER accounts can update the business knowledge base" },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid knowledge entry payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO business_knowledge_entries
         (tenant_id, title, category, content, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, title, category, content, created_by, created_at, updated_at`,
      [
        user.tenant_id,
        parsed.data.title,
        parsed.data.category,
        parsed.data.content,
        user.id,
      ]
    );
    const entry = inserted.rows[0];

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'KB_ENTRY_CREATED', 'knowledge_entry', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        entry.id,
        JSON.stringify({ category: entry.category, title: entry.title }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({ entry }, { status: 201 });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to save knowledge entry" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
