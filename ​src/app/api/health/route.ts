import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export async function GET() {
  const startedAt = Date.now();
  try {
    await pool.query("SELECT 1");
    return NextResponse.json(
      {
        status: "ok",
        db: "reachable",
        timezone: process.env.TZ || "Africa/Johannesburg",
        currency: process.env.DEFAULT_CURRENCY || "ZAR",
        latencyMs: Date.now() - startedAt,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        db: "unreachable",
        latencyMs: Date.now() - startedAt,
      },
      { status: 503 }
    );
  }
}
