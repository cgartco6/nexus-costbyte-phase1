import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getProviderRegistry } from "@/lib/ai/registry";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const usageRes = await pool.query(
    `SELECT provider, status, COUNT(*)::int AS jobs_count
     FROM ad_jobs
     WHERE tenant_id = $1
     GROUP BY provider, status
     ORDER BY provider ASC`,
    [user.tenant_id]
  );

  const registry = Object.values(getProviderRegistry()).map((item) => ({
    id: item.id,
    label: item.label,
    configured: item.configured,
    capabilities: {
      text: item.text,
      image: item.image,
      video: item.video,
    },
  }));

  return NextResponse.json({
    defaultProvider: process.env.AI_DEFAULT_PROVIDER || "openai",
    providers: registry,
    usageByProvider: usageRes.rows,
  });
}
