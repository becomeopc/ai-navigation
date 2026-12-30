import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { importJWK, SignJWT } from "jose";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import {
  ADMIN_SESSION_COOKIE,
  getRequestSession,
  isAdminRequest,
  issueAdminSessionToken,
  requireAdminResponse,
  timingSafeStringEqual,
  verifyAdminSessionToken,
} from "../src/server/auth";
import { handleMcpRequest } from "../src/server/effect/mcp";
import { checkRateLimit, resetRateLimitsForTests } from "../src/server/rate-limit";
import { runWithRuntimeEnv } from "../src/server/runtime-env";
import {
  createSsoLoginResponse,
  handleSsoCallback,
  OIDC_TX_COOKIE,
  sanitizeReturnTo,
} from "../src/server/sso";

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext(":memory:");
  await seedDatabase(ctx, { force: true });
});

afterAll(() => {
  ctx.client.close();
});

function mcpPost(payload: unknown): Request {
  return new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

describe("Effect-TS Streamable HTTP MCP Server", () => {
  it("handles initialize, tools/list, and resources/list cleanly", async () => {
    const initRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25" },
      }),
      ctx,
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initJson.result.protocolVersion).toBe("2025-11-25");
    expect(initJson.result.serverInfo.name).toBe("ai-nav");

    const toolsRes = await handleMcpRequest(
      mcpPost({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      ctx,
    );
    const toolsJson = (await toolsRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(toolsJson.result.tools.map((t) => t.name)).toEqual([
      "search_tools",
      "get_tool",
      "list_categories",
      "recommend_stack",
      "trending_tools",
      "submit_tool",
    ]);

    const resList = await handleMcpRequest(
      mcpPost({ jsonrpc: "2.0", id: 3, method: "resources/list", params: {} }),
      ctx,
    );
    const resListJson = (await resList.json()) as {
      result: { resources: Array<{ uri: string }> };
    };
    expect(resListJson.result.resources.length).toBe(3);
  });

  it("executes search_tools, get_tool, recommend_stack, and resources/read", async () => {
    const searchRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "search_tools", arguments: { query: "cursor", limit: 5 } },
      }),
      ctx,
    );
    const searchJson = (await searchRes.json()) as {
      result: { structuredContent: { items: Array<{ slug: string }> } };
    };
    expect(searchJson.result.structuredContent.items[0]?.slug).toBe("cursor");

    const detailRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "get_tool", arguments: { slug: "ollama" } },
      }),
      ctx,
    );
    const detailJson = (await detailRes.json()) as {
      result: { structuredContent: { name: string; localFirst: boolean } };
    };
    expect(detailJson.result.structuredContent.name).toBe("Ollama");
    expect(detailJson.result.structuredContent.localFirst).toBe(true);

    const summaryRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 12,
        method: "resources/read",
        params: { uri: "ainav://catalog/summary" },
      }),
      ctx,
    );
    const summaryJson = (await summaryRes.json()) as {
      result: { contents: Array<{ text: string }> };
    };
    expect(summaryJson.result.contents[0]?.text).toContain("totalApproved");
  });

  it("enforces pending status on agent submit_tool and rejects unknown methods", async () => {
    const submitRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 20,
        method: "tools/call",
        params: {
          name: "submit_tool",
          arguments: {
            name: "MCP Agent Submission",
            url: "https://example.org/mcp-agent-tool",
            tagline: "Submitted via MCP tool",
            description: "A test tool submitted directly by an AI agent into pending moderation.",
            categorySlug: "mcp-ecosystem",
          },
        },
      }),
      ctx,
    );
    const submitJson = (await submitRes.json()) as {
      result: { structuredContent: { submitted: boolean; status: string } };
    };
    expect(submitJson.result.structuredContent.submitted).toBe(true);
    expect(submitJson.result.structuredContent.status).toBe("pending");

    const badTool = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: { name: "drop_database", arguments: {} },
      }),
      ctx,
    );
    const badJson = (await badTool.json()) as { error: { code: number } };
    expect(badJson.error.code).toBe(-32601);
  });
});

describe("Admin Auth (HttpOnly JWT + Bearer Token) & Rate Limiting", () => {
  it("verifies signed JWT cookies, Bearer API tokens, and blocks unauthenticated requests", async () => {
    await runWithRuntimeEnv(
      {
        JWT_SECRET: "unit-test-secret-with-more-than-32-chars!!",
        ADMIN_PASSWORD: "super-secret-password",
        ADMIN_API_TOKEN: "cli-automation-token-12345",
      },
      async () => {
        expect(await timingSafeStringEqual("abc", "abc")).toBe(true);
        expect(await timingSafeStringEqual("abc", "abd")).toBe(false);

        const jwt = await issueAdminSessionToken();
        expect(await verifyAdminSessionToken(jwt)).toBe(true);
        expect(await verifyAdminSessionToken(`${jwt}tampered`)).toBe(false);

        const authedCookieReq = new Request("http://localhost:3000/api/admin/tools", {
          headers: { cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(jwt)}` },
        });
        expect(await isAdminRequest(authedCookieReq)).toBe(true);

        const authedBearerReq = new Request("http://localhost:3000/api/admin/tools", {
          headers: { authorization: "Bearer cli-automation-token-12345" },
        });
        expect(await isAdminRequest(authedBearerReq)).toBe(true);

        const anonReq = new Request("http://localhost:3000/api/admin/tools");
        expect(await isAdminRequest(anonReq)).toBe(false);
      },
    );
  });

  it("enforces sliding-window rate limits", () => {
    resetRateLimitsForTests();
    expect(checkRateLimit("k1", { limit: 2, windowMs: 60_000 }).allowed).toBe(true);
    expect(checkRateLimit("k1", { limit: 2, windowMs: 60_000 }).allowed).toBe(true);
    expect(checkRateLimit("k1", { limit: 2, windowMs: 60_000 }).allowed).toBe(false);
  });
});

function extractSetCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

function cookiePair(setCookieHeaders: string[], name: string): string {
  const found = setCookieHeaders.find((c) => c.startsWith(`${name}=`));
  return found ? (found.split(";")[0] ?? "") : "";
}

describe("BecomeOPC Main Site OIDC SSO", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateJwk = { ...privateKey.export({ format: "jwk" }), kid: "becomeopc-test-key" };
  const publicJwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: "becomeopc-test-key",
    use: "sig",
    alg: "RS256",
  };

  const baseEnv = {
    JWT_SECRET: "unit-test-secret-with-more-than-32-chars!!",
    PUBLIC_ORIGIN: "https://ainav.becomeopc.com",
    BECOMEOPC_ISSUER: "https://becomeopc.com/auth",
    BECOMEOPC_CLIENT_ID: "ai-navigation",
    BECOMEOPC_CLIENT_SECRET: "super-secret-oidc-client-secret",
    ADMIN_EMAILS: "allowlisted@becomeopc.com",
  };

  async function signTestIdToken(claims: Record<string, unknown>): Promise<string> {
    const signingKey = await importJWK(privateJwk, "RS256");
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "becomeopc-test-key", typ: "JWT" })
      .setIssuer(baseEnv.BECOMEOPC_ISSUER)
      .setAudience(baseEnv.BECOMEOPC_CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(signingKey);
  }

  async function startSsoFlow(returnTo = "/admin") {
    const loginRes = await createSsoLoginResponse(
      new Request(
        `https://ainav.becomeopc.com/api/auth/sso/login?return_to=${encodeURIComponent(returnTo)}`,
      ),
    );
    expect(loginRes.status).toBe(302);
    const authorizeUrl = new URL(loginRes.headers.get("location") ?? "");
    const txCookie = cookiePair(extractSetCookies(loginRes), OIDC_TX_COOKIE);
    expect(txCookie).toContain(`${OIDC_TX_COOKIE}=`);
    return {
      authorizeUrl,
      txCookie,
      state: authorizeUrl.searchParams.get("state") ?? "",
      nonce: authorizeUrl.searchParams.get("nonce") ?? "",
    };
  }

  it("sanitizes return_to and issues PKCE S256 authorize redirect", async () => {
    expect(sanitizeReturnTo("/admin")).toBe("/admin");
    expect(sanitizeReturnTo("https://evil.example")).toBe("/admin");
    expect(sanitizeReturnTo("//evil.example/path")).toBe("/admin");
    expect(sanitizeReturnTo("/admin\\bad")).toBe("/admin");

    await runWithRuntimeEnv(baseEnv, async () => {
      const { authorizeUrl } = await startSsoFlow("https://evil.example");
      expect(authorizeUrl.origin + authorizeUrl.pathname).toBe(
        "https://becomeopc.com/auth/authorize",
      );
      expect(authorizeUrl.searchParams.get("client_id")).toBe("ai-navigation");
      expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
        "https://ainav.becomeopc.com/api/auth/sso/callback",
      );
      expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe("S256");
      expect(authorizeUrl.searchParams.get("scope")).toContain("roles");
    });
  });

  function fetchTarget(input: string | URL | Request): string {
    if (typeof input === "string") return input;
    if (input instanceof URL) return input.href;
    return input.url;
  }

  function makeMockOidcFetch(accessToken: string, idToken: string): typeof fetch {
    return (async (input: string | URL | Request) => {
      const target = fetchTarget(input);
      if (target === "https://becomeopc.com/auth/token") {
        return Response.json({ access_token: accessToken, id_token: idToken });
      }
      if (target === "https://becomeopc.com/auth/jwks.json") {
        return Response.json({ keys: [publicJwk] });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;
  }

  it("authenticates allowed OIDC roles (super_admin/ops) with 24h cookies, blocks support/viewers with 403, and supports ADMIN_ROLES/ADMIN_EMAILS", async () => {
    await runWithRuntimeEnv(baseEnv, async () => {
      // 1. Main-site super_admin role gets admin with 24h session cookie
      const rbacFlow = await startSsoFlow("/admin");
      const rbacIdToken = await signTestIdToken({
        sub: "usr_rbac_admin",
        email: "ops@becomeopc.com",
        email_verified: true,
        name: "BecomeOPC Ops",
        nonce: rbacFlow.nonce,
        is_admin: true,
        roles: ["super_admin"],
      });

      const rbacCb = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_1&state=${encodeURIComponent(rbacFlow.state)}&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: rbacFlow.txCookie } },
        ),
        { fetchImpl: makeMockOidcFetch("acc_1", rbacIdToken) },
      );
      expect(rbacCb.status).toBe(302);
      expect(rbacCb.headers.get("location")).toBe("/admin");
      const rbacCookies = extractSetCookies(rbacCb);
      const rbacSessionHeader = rbacCookies.find((c) => c.startsWith(`${ADMIN_SESSION_COOKIE}=`));
      expect(rbacSessionHeader).toContain("Max-Age=86400");
      const rbacSessionCookie = cookiePair(rbacCookies, ADMIN_SESSION_COOKIE);
      const rbacReq = new Request("https://ainav.becomeopc.com/api/admin/tools", {
        headers: { cookie: rbacSessionCookie },
      });
      const rbacSession = await getRequestSession(rbacReq);
      expect(rbacSession?.role).toBe("admin");
      expect(rbacSession?.provider).toBe("becomeopc");
      expect(rbacSession?.email).toBe("ops@becomeopc.com");
      expect(await requireAdminResponse(rbacReq)).toBeNull();

      // 2. Main-site support role (even with is_admin=true) is NOT allowed into ainav admin -> 403
      const supportFlow = await startSsoFlow("/admin");
      const supportIdToken = await signTestIdToken({
        sub: "usr_support",
        email: "support@becomeopc.com",
        email_verified: true,
        name: "Support Agent",
        nonce: supportFlow.nonce,
        is_admin: true,
        roles: ["support"],
      });
      const supportCb = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_support&state=${encodeURIComponent(supportFlow.state)}&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: supportFlow.txCookie } },
        ),
        { fetchImpl: makeMockOidcFetch("acc_support", supportIdToken) },
      );
      const supportCookie = cookiePair(extractSetCookies(supportCb), ADMIN_SESSION_COOKIE);
      const supportReq = new Request("https://ainav.becomeopc.com/api/admin/tools", {
        headers: { cookie: supportCookie },
      });
      const supportSession = await getRequestSession(supportReq);
      expect(supportSession?.role).toBe("viewer");
      expect(supportSession?.roles).toEqual(["support"]);
      expect(await isAdminRequest(supportReq)).toBe(false);
      const supportForbidden = await requireAdminResponse(supportReq);
      expect(supportForbidden?.status).toBe(403);

      // 3. Regular user with no roles becomes viewer -> 403 on /api/admin/*
      const viewerFlow = await startSsoFlow("/admin");
      const viewerIdToken = await signTestIdToken({
        sub: "usr_viewer",
        email: "viewer@example.com",
        email_verified: true,
        name: "Regular User",
        nonce: viewerFlow.nonce,
        is_admin: false,
        roles: [],
      });
      const viewerCb = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_2&state=${encodeURIComponent(viewerFlow.state)}&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: viewerFlow.txCookie } },
        ),
        { fetchImpl: makeMockOidcFetch("acc_2", viewerIdToken) },
      );
      const viewerCookie = cookiePair(extractSetCookies(viewerCb), ADMIN_SESSION_COOKIE);
      const viewerReq = new Request("https://ainav.becomeopc.com/api/admin/tools", {
        headers: { cookie: viewerCookie },
      });
      const viewerSession = await getRequestSession(viewerReq);
      expect(viewerSession?.role).toBe("viewer");
      expect(await isAdminRequest(viewerReq)).toBe(false);
      const forbiddenRes = await requireAdminResponse(viewerReq);
      expect(forbiddenRes?.status).toBe(403);

      // 4. Allowlisted verified ADMIN_EMAILS user gets admin even without roles
      const allowFlow = await startSsoFlow("/admin");
      const allowIdToken = await signTestIdToken({
        sub: "usr_allow",
        email: "allowlisted@becomeopc.com",
        email_verified: true,
        nonce: allowFlow.nonce,
      });
      const allowCb = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_3&state=${encodeURIComponent(allowFlow.state)}&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: allowFlow.txCookie } },
        ),
        { fetchImpl: makeMockOidcFetch("acc_3", allowIdToken) },
      );
      const allowCookie = cookiePair(extractSetCookies(allowCb), ADMIN_SESSION_COOKIE);
      expect(
        await isAdminRequest(
          new Request("https://ainav.becomeopc.com/api/admin/tools", {
            headers: { cookie: allowCookie },
          }),
        ),
      ).toBe(true);
    });

    // 5. Custom ADMIN_ROLES overrides default role allowlist
    await runWithRuntimeEnv({ ...baseEnv, ADMIN_ROLES: "ainav_editor" }, async () => {
      const editorFlow = await startSsoFlow("/admin");
      const editorIdToken = await signTestIdToken({
        sub: "usr_editor",
        email: "editor@becomeopc.com",
        email_verified: true,
        nonce: editorFlow.nonce,
        roles: ["ainav_editor"],
      });
      const editorCb = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_ed&state=${encodeURIComponent(editorFlow.state)}&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: editorFlow.txCookie } },
        ),
        { fetchImpl: makeMockOidcFetch("acc_ed", editorIdToken) },
      );
      const editorCookie = cookiePair(extractSetCookies(editorCb), ADMIN_SESSION_COOKIE);
      expect(
        await isAdminRequest(
          new Request("https://ainav.becomeopc.com/api/admin/tools", {
            headers: { cookie: editorCookie },
          }),
        ),
      ).toBe(true);
    });
  });

  it("rejects tampered state and wrong issuer cleanly", async () => {
    await runWithRuntimeEnv(baseEnv, async () => {
      const flow = await startSsoFlow("/admin");
      const badState = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_x&state=tampered&iss=${encodeURIComponent(baseEnv.BECOMEOPC_ISSUER)}`,
          { headers: { cookie: flow.txCookie } },
        ),
      );
      expect(badState.status).toBe(302);
      expect(badState.headers.get("location")).toBe("/admin?auth_error=invalid_state");

      const badIss = await handleSsoCallback(
        new Request(
          `https://ainav.becomeopc.com/api/auth/sso/callback?code=code_x&state=${encodeURIComponent(flow.state)}&iss=https://evil.example/auth`,
          { headers: { cookie: flow.txCookie } },
        ),
      );
      expect(badIss.status).toBe(302);
      expect(badIss.headers.get("location")).toBe("/admin?auth_error=issuer_mismatch");
    });
  });
});
