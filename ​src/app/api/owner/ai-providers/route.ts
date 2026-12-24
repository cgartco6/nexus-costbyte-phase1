import { NextResponse } from "next/server";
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

  const providers = Object.values(getProviderRegistry());
  return NextResponse.json({
    defaultProvider: process.env.AI_DEFAULT_PROVIDER || "openai",
    providers,
  });
}
