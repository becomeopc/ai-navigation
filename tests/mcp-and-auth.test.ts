import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import {
  ADMIN_SESSION_COOKIE,
  isAdminRequest,
  issueAdminSessionToken,
  timingSafeStringEqual,
  verifyAdminSessionToken,
} from "../src/server/auth";
import { handleMcpRequest } from "../src/server/effect/mcp";
import { checkRateLimit, resetRateLimitsForTests } from "../src/server/rate-limit";
import { runWithRuntimeEnv } from "../src/server/runtime-env";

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
