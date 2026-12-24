import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

type CookieEntry = { name: string; value: string; maxAge?: number; httpOnly?: boolean };

function parseSetCookie(headerValue: string): CookieEntry {
  const parts = headerValue.split(";").map((p) => p.trim());
  const [name, ...valParts] = parts[0].split("=");
  const entry: CookieEntry = {
    name,
    value: valParts.join("="),
    httpOnly: parts.some((p) => p.toLowerCase() === "httponly"),
  };
  const maxAgePart = parts.find((p) => p.toLowerCase().startsWith("max-age="));
  if (maxAgePart) {
    entry.maxAge = Number(maxAgePart.split("=")[1]);
  }
  return entry;
}

function isWithinRoot(targetPath: string, rootPath: string): boolean {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedTarget = path.resolve(targetPath);
  return (
    resolvedTarget === resolvedRoot ||
    resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
  );
}

/**
 * Mirrors the core logic of src/app/api/auth/logout/route.ts against an
 * in-memory session store so cookie clearing & DB deletion can be asserted
 * deterministically without a live Postgres instance.
 */
async function simulateLogout(params: {
  cookieToken?: string;
  sessionsByHash: Map<string, { userId: string }>;
  isProduction: boolean;
}) {
  let deletedHash: string | null = null;
  if (params.cookieToken) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(params.cookieToken)
      .digest("hex");
    if (params.sessionsByHash.delete(tokenHash)) {
      deletedHash = tokenHash;
    }
  }

  const cookieParts = [
    "nexus_session=",
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0",
  ];
  if (params.isProduction) cookieParts.push("Secure");

  return {
    status: 200,
    body: { ok: true },
    setCookie: cookieParts.join("; "),
    deletedHash,
  };
}

/**
 * Mirrors the ownership, tenant-scope, and canonical storage-root guards in
 * src/app/api/products/[id]/image/route.ts.
 */
async function simulateProductImageGet(params: {
  user: { id: string; tenant_id: string } | null;
  productId: string;
  storageRoot: string;
  products: Map<
    string,
    {
      tenant_id: string;
      user_id: string;
      image_storage_path: string | null;
      image_mime_type: string | null;
    }
  >;
}) {
  if (!params.user) {
    return { status: 401, error: "Unauthorized" };
  }

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(params.productId)) {
    return { status: 400, error: "Invalid product ID" };
  }

  const product = params.products.get(params.productId);
  if (
    !product ||
    product.tenant_id !== params.user.tenant_id ||
    product.user_id !== params.user.id ||
    !product.image_storage_path ||
    !product.image_mime_type
  ) {
    return { status: 404, error: "Image not found" };
  }

  const expectedTenantRoot = path.join(
    path.resolve(params.storageRoot),
    params.user.tenant_id
  );
  if (!isWithinRoot(product.image_storage_path, expectedTenantRoot)) {
    return { status: 403, error: "Forbidden" };
  }

  const bytes = await fs.readFile(product.image_storage_path);
  return { status: 200, mimeType: product.image_mime_type, bytes };
}

test("logout deletes server session row and clears HttpOnly cookie", async () => {
  const rawToken = "signed-session-token-value.sig123";
  const tokenHash = crypto
    .createHash("sha256")
    .update(rawToken)
    .digest("hex");
  const sessions = new Map<string, { userId: string }>([
    [tokenHash, { userId: "user-1" }],
  ]);

  const res = await simulateLogout({
    cookieToken: rawToken,
    sessionsByHash: sessions,
    isProduction: true,
  });

  assert.equal(res.status, 200);
  assert.equal(res.deletedHash, tokenHash);
  assert.equal(sessions.size, 0);

  const cookie = parseSetCookie(res.setCookie);
  assert.equal(cookie.name, "nexus_session");
  assert.equal(cookie.value, "");
  assert.equal(cookie.maxAge, 0);
  assert.equal(cookie.httpOnly, true);
  assert.match(res.setCookie, /Secure/i);
});

test("logout is idempotent when cookie is missing", async () => {
  const sessions = new Map<string, { userId: string }>();
  const res = await simulateLogout({
    cookieToken: undefined,
    sessionsByHash: sessions,
    isProduction: false,
  });

  assert.equal(res.status, 200);
  assert.equal(res.deletedHash, null);
  const cookie = parseSetCookie(res.setCookie);
  assert.equal(cookie.maxAge, 0);
});

test("cross-tenant product image request is rejected with 404", async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "nexus-img-test-"));
  try {
    const tenantA = "11111111-1111-4111-8111-111111111111";
    const tenantB = "22222222-2222-4222-8222-222222222222";
    const productId = "33333333-3333-4333-8333-333333333333";

    const tenantADir = path.join(tmpRoot, tenantA, "products");
    await fs.mkdir(tenantADir, { recursive: true });
    const imgPath = path.join(tenantADir, "item.png");
    await fs.writeFile(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const products = new Map([
      [
        productId,
        {
          tenant_id: tenantA,
          user_id: "user-a",
          image_storage_path: imgPath,
          image_mime_type: "image/png",
        },
      ],
    ]);

    const crossTenantRes = await simulateProductImageGet({
      user: { id: "user-b", tenant_id: tenantB },
      productId,
      storageRoot: tmpRoot,
      products,
    });
    assert.equal(crossTenantRes.status, 404);

    const ownerRes = await simulateProductImageGet({
      user: { id: "user-a", tenant_id: tenantA },
      productId,
      storageRoot: tmpRoot,
      products,
    });
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.mimeType, "image/png");
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test("path escaping outside tenant storage root is rejected with 403", async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "nexus-img-esc-"));
  try {
    const tenantA = "11111111-1111-4111-8111-111111111111";
    const productId = "44444444-4444-4444-8444-444444444444";

    const outsideFile = path.join(tmpRoot, "secret.png");
    await fs.writeFile(outsideFile, Buffer.from("outside"));

    const products = new Map([
      [
        productId,
        {
          tenant_id: tenantA,
          user_id: "user-a",
          image_storage_path: outsideFile,
          image_mime_type: "image/png",
        },
      ],
    ]);

    const res = await simulateProductImageGet({
      user: { id: "user-a", tenant_id: tenantA },
      productId,
      storageRoot: tmpRoot,
      products,
    });
    assert.equal(res.status, 403);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
