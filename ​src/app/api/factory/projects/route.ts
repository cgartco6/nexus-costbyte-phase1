import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { buildFactoryBlueprint, type FactoryCategory } from "@/lib/factory/blueprint";

const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum([
    "WEBSITE",
    "WEB_APP",
    "MOBILE_APP",
    "DESKTOP_APP",
    "ECOMMERCE",
    "SAAS",
    "BUSINESS_MANAGEMENT",
    "WHITE_LABEL",
  ]),
  promptSpec: z.string().trim().min(15).max(8000),
  githubRepoUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("https://github.com/"), "Must be an https://github.com/ URL")
    .optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, name, category, prompt_spec, architecture_json,
            readiness_status, version, zip_export_ready, github_repo_url,
            created_at, updated_at
     FROM factory_projects
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 100`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ projects: res.rows });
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

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid factory project payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const blueprint = buildFactoryBlueprint({
    name: parsed.data.name,
    category: parsed.data.category as FactoryCategory,
    promptSpec: parsed.data.promptSpec,
  });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO factory_projects
         (tenant_id, user_id, name, category, prompt_spec, architecture_json,
          readiness_status, version, zip_export_ready, github_repo_url)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'GENERATED_UNVERIFIED', 1, FALSE, $7)
       RETURNING id, name, category, prompt_spec, architecture_json,
                 readiness_status, version, zip_export_ready, github_repo_url,
                 created_at, updated_at`,
      [
        user.tenant_id,
        user.id,
        parsed.data.name,
        parsed.data.category,
        parsed.data.promptSpec,
        JSON.stringify(blueprint),
        parsed.data.githubRepoUrl ?? null,
      ]
    );

    const project = inserted.rows[0];

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'FACTORY_PROJECT_GENERATED', 'factory_project', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        project.id,
        JSON.stringify({
          category: project.category,
          readinessStatus: project.readiness_status,
          version: project.version,
        }),
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json(
      {
        project,
        readinessDisclaimer: blueprint.readinessDisclaimer,
      },
      { status: 201 }
    );
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to create factory project" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
