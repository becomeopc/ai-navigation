import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Effect } from "effect";
import { SignJWT } from "jose";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import { computeLocalVector } from "../src/db/vectors";
import { parseClampedInt } from "../src/lib/validation";
import {
  ADMIN_SESSION_COOKIE,
  isAdminRequest,
  issueAdminSessionToken,
  verifyAdminSessionToken,
} from "../src/server/auth";
import {
  createTool,
  deleteTool,
  getToolById,
  recordToolLike,
  recordToolVisit,
  searchTools,
  updateTool,
} from "../src/server/catalog";
import { handleMcpRequest } from "../src/server/effect/mcp";
import { assertSafePublicUrlEffect } from "../src/server/effect/url-guard";
import { runWithRuntimeEnv } from "../src/server/runtime-env";

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext(":memory:");
  await seedDatabase(ctx, { force: true });
});

afterAll(() => {
  ctx.client.close();
});

describe("Concurrency & Atomicity Verification", () => {
  it("allows exactly 1 winner under 10 concurrent duplicate URL submissions", async () => {
    const raceUrl = "https://example.org/concurrent-race-tool";
    const attempts = Array.from({ length: 10 }, (_, idx) =>
      createTool(
        {
          name: `Concurrent Tool ${idx}`,
          url: `${raceUrl}?utm_source=race_${idx}`,
          tagline: "并发重复提交竞态测试工具",
          taglineEn: "Concurrent duplicate submission test tool",
          description:
            "Verifies SQLite UNIQUE constraint atomicity under concurrent createTool calls.",
          descriptionEn:
            "Verifies SQLite UNIQUE constraint atomicity under concurrent createTool calls.",
          categorySlug: "coding-agents",
          resourceType: "agent",
          pricing: "open-source",
          tags: ["concurrency", "race"],
          platforms: ["cli"],
          openSource: true,
          mcpSupport: false,
          apiAvailable: false,
          localFirst: true,
          chineseFriendly: true,
          githubRepo: null,
          installCommand: null,
          docsUrl: null,
          iconUrl: null,
        },
        { status: "pending", sourceName: "race-test" },
        ctx,
      ),
    );

    const settled = await Promise.allSettled(attempts);
    const fulfilled = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(9);

    const rowCount = await ctx.client.execute({
      sql: "SELECT COUNT(*) AS cnt FROM tools WHERE url = ?",
      args: [raceUrl],
    });
    expect(Number(rowCount.rows[0]?.cnt)).toBe(1);

    if (fulfilled[0]?.status === "fulfilled") {
      await deleteTool(fulfilled[0].value.id, ctx);
    }
  });

  it("preserves exact counts across 25 concurrent visits and 25 concurrent likes", async () => {
    const target = await createTool(
      {
        name: "Counter Atomicity Tool",
        url: "https://example.org/counter-atomicity-tool",
        tagline: "并发计数原子性验证工具",
        taglineEn: "Concurrent counter atomicity test tool",
        description: "Verifies no lost updates under concurrent visit and like increments.",
        descriptionEn: "Verifies no lost updates under concurrent visit and like increments.",
        categorySlug: "local-infra",
        resourceType: "infra",
        pricing: "free",
        tags: ["atomicity"],
        platforms: ["web"],
        openSource: false,
        mcpSupport: false,
        apiAvailable: true,
        localFirst: false,
        chineseFriendly: false,
        githubRepo: null,
        installCommand: null,
        docsUrl: null,
        iconUrl: null,
      },
      { status: "approved", sourceName: "race-test" },
      ctx,
    );

    await Promise.all([
      ...Array.from({ length: 25 }, () => recordToolVisit(target.id, ctx)),
      ...Array.from({ length: 25 }, () => recordToolLike(target.id, ctx)),
    ]);

    const after = await getToolById(target.id, ctx);
    expect(after?.visits).toBe(25);
    expect(after?.likes).toBe(25);

    await deleteTool(target.id, ctx);
  });

  it("handles 20 concurrent mixed search, update, and MCP requests without lock errors", async () => {
    const target = await createTool(
      {
        name: "Mixed Workload Probe",
        url: "https://example.org/mixed-workload-probe",
        tagline: "并发读写混合压测探针",
        taglineEn: "Concurrent read/write workload probe",
        description: "Tests FTS5 and F32_BLOB hybrid reads alongside updates and MCP calls.",
        descriptionEn: "Tests FTS5 and F32_BLOB hybrid reads alongside updates and MCP calls.",
        categorySlug: "mcp-ecosystem",
        resourceType: "mcp",
        pricing: "open-source",
        tags: ["mcp", "probe"],
        platforms: ["api"],
        openSource: true,
        mcpSupport: true,
        apiAvailable: true,
        localFirst: false,
        chineseFriendly: true,
        githubRepo: null,
        installCommand: null,
        docsUrl: null,
        iconUrl: null,
      },
      { status: "approved", sourceName: "race-test" },
      ctx,
    );

    const ops = Array.from({ length: 20 }, (_, i) => {
      if (i % 4 === 0) {
        return updateTool(target.id, { editorialNote: `rev-${i}` }, ctx);
      }
      if (i % 4 === 1) {
        return handleMcpRequest(
          new Request("http://localhost:3000/api/mcp", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: i,
              method: "tools/call",
              params: { name: "search_tools", arguments: { query: "mcp", limit: 5 } },
            }),
          }),
          ctx,
        );
      }
      return searchTools({ q: i % 2 === 0 ? "Mixed Workload" : "本地 开源", pageSize: 6 }, ctx);
    });

    const results = await Promise.all(ops);
    expect(results.length).toBe(20);
    await deleteTool(target.id, ctx);
  });
});

describe("Boundary, Regression & Negative Security Verification", () => {
  it("returns zero matches for punctuation-only queries without false concept-0 vector hits", async () => {
    expect(computeLocalVector("??? !!! ---")).toEqual([]);
    const res = await searchTools({ q: "??? *** () []" }, ctx);
    expect(res.items.length).toBe(0);
    expect(res.total).toBe(0);
  });

  it("clamps non-numeric and out-of-range query integers safely", () => {
    expect(parseClampedInt("abc", 18, 1, 50)).toBe(18);
    expect(parseClampedInt("NaN", 18, 1, 50)).toBe(18);
    expect(parseClampedInt("-99", 18, 1, 50)).toBe(1);
    expect(parseClampedInt("999", 18, 1, 50)).toBe(50);
    expect(parseClampedInt("24", 18, 1, 50)).toBe(24);
  });

  it("rejects oversized (>128KB) and malformed MCP requests", async () => {
    const hugeBody = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "search_tools", arguments: { query: "a".repeat(140 * 1024) } },
    });
    const res413 = await handleMcpRequest(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: hugeBody,
      }),
      ctx,
    );
    expect(res413.status).toBe(413);

    const resMalformed = await handleMcpRequest(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      }),
      ctx,
    );
    expect(resMalformed.status).toBe(400);

    const resArray = await handleMcpRequest(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "[]",
      }),
      ctx,
    );
    expect(resArray.status).toBe(400);
  });

  it("fails closed on JWT verification with wrong secret, expired token, or missing server secret", async () => {
    // Missing secrets -> fail closed (verify returns false, issue throws)
    await runWithRuntimeEnv(
      { JWT_SECRET: "", ADMIN_PASSWORD: "", ADMIN_API_TOKEN: "" },
      async () => {
        expect(await verifyAdminSessionToken("anything.at.all")).toBe(false);
      },
    );

    // Wrong signing secret & expired token -> rejected
    await runWithRuntimeEnv(
      { JWT_SECRET: "correct-secret-longer-than-32-characters!!", ADMIN_API_TOKEN: "good-token" },
      async () => {
        const forged = await new SignJWT({ role: "admin" })
          .setProtectedHeader({ alg: "HS256" })
          .setIssuer("ai-navigation")
          .setExpirationTime("1h")
          .sign(new TextEncoder().encode("wrong-secret-longer-than-32-characters!!"));
        expect(await verifyAdminSessionToken(forged)).toBe(false);

        const expired = await new SignJWT({ role: "admin" })
          .setProtectedHeader({ alg: "HS256" })
          .setIssuer("ai-navigation")
          .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
          .sign(new TextEncoder().encode("correct-secret-longer-than-32-characters!!"));
        expect(await verifyAdminSessionToken(expired)).toBe(false);

        const valid = await issueAdminSessionToken();
        expect(await verifyAdminSessionToken(valid)).toBe(true);

        const badBearer = new Request("http://localhost:3000/api/admin/tools", {
          headers: { authorization: "Bearer wrong-token" },
        });
        expect(await isAdminRequest(badBearer)).toBe(false);

        const badCookie = new Request("http://localhost:3000/api/admin/tools", {
          headers: { cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(forged)}` },
        });
        expect(await isAdminRequest(badCookie)).toBe(false);
      },
    );
  });

  it("blocks subtle SSRF bypass vectors (IPv4-mapped IPv6, uppercase host, .internal)", async () => {
    const vectors = [
      "http://[::ffff:169.254.169.254]/latest/meta-data",
      "HTTP://LOCALHOST:3000/api/health",
      "https://service.cluster.internal/secret",
      "http://0.0.0.0:3000/",
    ];
    for (const v of vectors) {
      const res = await Effect.runPromise(Effect.either(assertSafePublicUrlEffect(v)));
      expect(res._tag).toBe("Left");
    }
  });
});
