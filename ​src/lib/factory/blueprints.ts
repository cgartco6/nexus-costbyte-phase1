export type FactoryCategory =
  | "WEBSITE"
  | "WEB_APP"
  | "MOBILE_APP"
  | "DESKTOP_APP"
  | "ECOMMERCE"
  | "SAAS"
  | "BUSINESS_MANAGEMENT"
  | "WHITE_LABEL";

export type FactoryBlueprint = {
  category: FactoryCategory;
  topology: string;
  modules: string[];
  isolatedValidationGates: string[];
  securityControls: string[];
  readinessDisclaimer: string;
};

const CATEGORY_MODULES: Record<FactoryCategory, string[]> = {
  WEBSITE: ["src/app/page.tsx", "src/components/Header.tsx", "src/lib/seo.ts"],
  WEB_APP: ["src/app/layout.tsx", "src/lib/auth.ts", "src/app/api/health/route.ts"],
  MOBILE_APP: ["app/_layout.tsx", "src/api/client.ts", "src/storage/secureStore.ts"],
  DESKTOP_APP: ["src/main/index.ts", "src/preload/bridge.ts", "src/renderer/App.tsx"],
  ECOMMERCE: ["src/lib/catalog.ts", "src/lib/cart.ts", "src/app/api/webhooks/route.ts"],
  SAAS: ["src/lib/tenants.ts", "src/lib/credits.ts", "src/app/api/billing/route.ts"],
  BUSINESS_MANAGEMENT: ["src/lib/rbac.ts", "src/app/api/ledger/route.ts", "src/app/reports/page.tsx"],
  WHITE_LABEL: ["src/lib/theme.ts", "src/lib/domains.ts", "src/app/api/owner/tenants/route.ts"],
};

export function buildFactoryBlueprint(params: {
  name: string;
  category: FactoryCategory;
  promptSpec: string;
}): FactoryBlueprint {
  const modules = CATEGORY_MODULES[params.category] ?? CATEGORY_MODULES.WEB_APP;

  return {
    category: params.category,
    topology: "Modular monolith starter with tenant-scoped data access and env-based config",
    modules,
    isolatedValidationGates: [
      "Run dependency audit and static typecheck inside an ephemeral container/sandbox",
      "Execute automated unit and API contract tests against an isolated test DB",
      "Verify production build before any ZIP export or authorized GitHub push",
    ],
    securityControls: [
      "Server-side authentication and RBAC checks on every mutating route",
      "Parameterized SQL queries and tenant_id isolation predicates",
      "Zero hardcoded secrets; webhook signature verification on payment callbacks",
    ],
    readinessDisclaimer:
      "GENERATED_UNVERIFIED: Source blueprints are not production-ready until isolated tests, security scans, and build validation pass.",
  };
}
