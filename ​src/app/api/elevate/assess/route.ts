import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { evaluateCvAts } from "@/lib/elevate/ats";

const assessSchema = z.object({
  language: z.enum(["en-ZA", "af-ZA"]).default("en-ZA"),
  targetRole: z.string().trim().min(2).max(120),
  cvText: z.string().trim().min(40).max(20000),
  jobDescription: z.string().trim().max(10000).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, language, target_role, score, checks_json,
            matched_keywords, missing_keywords, created_at
     FROM elevate_cv_assessments
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 30`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ assessments: res.rows });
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

  const parsed = assessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid CV assessment payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = evaluateCvAts({
    cvText: parsed.data.cvText,
    jobDescription: parsed.data.jobDescription,
    language: parsed.data.language,
  });

  const inserted = await pool.query(
    `INSERT INTO elevate_cv_assessments
       (tenant_id, user_id, language, target_role, cv_text, job_description,
        score, checks_json, matched_keywords, missing_keywords)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::text[], $10::text[])
     RETURNING id, language, target_role, score, checks_json,
               matched_keywords, missing_keywords, created_at`,
    [
      user.tenant_id,
      user.id,
      parsed.data.language,
      parsed.data.targetRole,
      parsed.data.cvText,
      parsed.data.jobDescription ?? null,
      result.score,
      JSON.stringify(result.checks),
      result.matchedKeywords,
      result.missingKeywords,
    ]
  );

  return NextResponse.json(
    {
      assessment: inserted.rows[0],
      disclaimer: result.disclaimer,
    },
    { status: 201 }
  );
}
