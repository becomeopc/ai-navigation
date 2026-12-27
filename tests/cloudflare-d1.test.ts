import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Effect } from "effect";
import {
  createD1DbContext,
  type DbContext,
  getDbContext,
  resolveDatabaseLabel,
  setDbContextForTests,
} from "../src/db/index";
import { resetSeedFlagForTests, seedDatabase } from "../src/db/seed";
import { cosineDistance, parseStoredVector } from "../src/db/vectors";
import { buildSessionCookieHeader, parseCookie } from "../src/server/auth";
import {
  createTool,
  deleteTool,
  getCategoriesWithCounts,
  getOverviewStats,
  getRelatedTools,
  getToolBySlug,
  recordToolLike,
  recordToolVisit,
  searchTools,
  updateTool,
} from "../src/server/catalog";
import { handleMcpRequest } from "../src/server/effect/mcp";
import { recommendStackEffect } from "../src/server/effect/recommend";
import {
  type D1DatabaseBinding,
  type D1PreparedStatementLike,
  type D1QueryResultLike,
  getPublicOrigin,
  runWithRuntimeEnv,
} from "../src/server/runtime-env";

/**
 * Standard SQLite-backed Cloudflare D1 test harness (strictly standard SQLite + FTS5;
 * does NOT implement libSQL `vector32()` or `vector_distance_cos()` so any accidental
 * libSQL-only SQL leak immediately fails tests).
 */
function createSqliteD1Binding(): { d1: D1DatabaseBinding; raw: Database } {
  const raw = new Database(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;");

  interface BoundQuery {
    sql: string;
    params: unknown[];
  }

  const executeOne = <T = Record<string, unknown>>(q: BoundQuery): D1QueryResultLike<T> => {
    const stmt = raw.query(q.sql);
    const trimmed = q.sql.trim().toUpperCase();
    const returnsRows =
      trimmed.startsWith("SELECT") || trimmed.startsWith("PRAGMA") || trimmed.includes("RETURNING");

    if (returnsRows) {
      const results = stmt.all(...(q.params as never[])) as T[];
      return {
        results,
        success: true,
        meta: { changes: results.length, last_row_id: 0 },
      };
    }

    const info = stmt.run(...(q.params as never[]));
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
      },
    };
  };

  const makeStatement = (sql: string, params: unknown[] = []): D1PreparedStatementLike => {
    const handle: D1PreparedStatementLike & { __query: BoundQuery } = {
      __query: { sql, params },
      bind(...values: unknown[]) {
        return makeStatement(sql, values);
      },
      async all<T = Record<string, unknown>>() {
        return executeOne<T>({ sql, params });
      },
    };
    return handle;
  };

  const d1: D1DatabaseBinding = {
    prepare(query: string) {
      return makeStatement(query);
    },
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      const tx = raw.transaction(() =>
        statements.map((stmt) => {
          const bound = (stmt as D1PreparedStatementLike & { __query: BoundQuery }).__query;
          return executeOne<T>(bound);
        }),
      );
      return tx();
    },
  };

  return { d1, raw };
}

let rawSqlite: Database;
let d1Binding: D1DatabaseBinding;
let d1Ctx: DbContext;

beforeAll(async () => {
  const created = createSqliteD1Binding();
  rawSqlite = created.raw;
  d1Binding = created.d1;
  d1Ctx = await createD1DbContext(d1Binding);
  await seedDatabase(d1Ctx, { force: true });
});

afterAll(() => {
  rawSqlite.close();
});

describe("Cloudflare D1 Native Database Dialect", () => {
  it("initializes schema and seeds all 84 tools + 10 categories + 6 sources via D1 batch()", async () => {
    expect(d1Ctx.dialect).toBe("d1");
    expect(d1Ctx.supportsNativeVector).toBe(false);
    expect(resolveDatabaseLabel(d1Ctx)).toBe("cloudflare-d1");

    const stats = await getOverviewStats(d1Ctx);
    const categories = await getCategoriesWithCounts(d1Ctx);
    expect(categories.length).toBe(10);
    expect(stats.totalApproved).toBeGreaterThanOrEqual(80);
    expect(stats.totalMcp).toBeGreaterThan(20);
  });

  it("performs bilingual FTS5 + portable V8 cosine vector RRF hybrid search on D1", async () => {
    // Verify vector serialization/parsing round-trip & cosine math
    const vec = parseStoredVector("[1,0,0,0]");
    expect(vec).toEqual([1, 0, 0, 0]);
    expect(cosineDistance([1, 0], [1, 0])).toBeCloseTo(0, 5);
    expect(cosineDistance([1, 0], [0, 1])).toBeCloseTo(1, 5);

    const enRes = await searchTools({ q: "Claude Code MCP", pageSize: 10 }, d1Ctx);
    expect(enRes.items[0]?.slug).toBe("claude-code");
    expect(enRes.searchMode).toBe("hybrid");

    const zhRes = await searchTools({ q: "本地 离线 开源 模型", pageSize: 10 }, d1Ctx);
    expect(zhRes.items.map((t) => t.slug)).toContain("ollama");
    expect(zhRes.searchMode).toBe("hybrid");

    // Long >60-byte UTF-8 Chinese prompt (must not trigger D1 LIKE pattern length error)
    const longPrompt =
      "搭建一套一人公司（OPC）全栈开发与发布工作流，需要编程 Agent、MCP 文档和低成本开源模型路由";
    const longRes = await searchTools({ q: longPrompt, pageSize: 10 }, d1Ctx);
    expect(longRes.items.length).toBeGreaterThan(0);
  });

  it("computes related tools, CRUD, atomic FTS5 updates, visits/likes, MCP, and AI recommend on D1", async () => {
    const claude = await getToolBySlug("claude-code", d1Ctx);
    expect(claude).not.toBeNull();
    if (claude) {
      const related = await getRelatedTools(claude, 3, d1Ctx);
      expect(related.length).toBe(3);
      expect(related.every((r) => r.slug !== "claude-code")).toBe(true);
    }

    const created = await createTool(
      {
        name: "D1 Edge Agent",
        url: "https://example.org/d1-edge-agent",
        tagline: "基于 Cloudflare D1 的边缘 AI 工具",
        taglineEn: "Edge AI tool verified on Cloudflare D1",
        description: "End-to-end CRUD and FTS5 verification running directly on D1 dialect.",
        descriptionEn: "End-to-end CRUD and FTS5 verification running directly on D1 dialect.",
        categorySlug: "mcp-ecosystem",
        resourceType: "mcp",
        pricing: "open-source",
        tags: ["cloudflare", "d1", "mcp"],
        platforms: ["web", "api"],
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
      { status: "approved", sourceName: "d1-test" },
      d1Ctx,
    );

    expect(created.id).toBeGreaterThan(0);
    const found = await searchTools({ q: "D1 Edge Agent" }, d1Ctx);
    expect(found.items.some((t) => t.id === created.id)).toBe(true);

    const updated = await updateTool(created.id, { editorialNote: "Verified on D1" }, d1Ctx);
    expect(updated?.editorialNote).toBe("Verified on D1");

    expect(await recordToolVisit(created.id, d1Ctx)).toBe(1);
    expect(await recordToolLike(created.id, d1Ctx)).toBe(1);

    const mcpRes = await handleMcpRequest(
      new Request("https://ainav.example.com/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 99,
          method: "tools/call",
          params: { name: "search_tools", arguments: { query: "D1 Edge Agent", limit: 3 } },
        }),
      }),
      d1Ctx,
    );
    const mcpJson = (await mcpRes.json()) as {
      result: { structuredContent: { items: Array<{ slug: string }> } };
    };
    expect(mcpJson.result.structuredContent.items[0]?.slug).toBe(created.slug);

    const rec = await Effect.runPromise(
      recommendStackEffect({ query: "MCP 编程 Agent", locale: "zh", limit: 3 }, d1Ctx),
    );
    expect(rec.stack.length).toBe(3);

    expect(await deleteTool(created.id, d1Ctx)).toBe(true);
  });

  it("auto-selects Cloudflare D1 via AsyncLocalStorage env.DB in Worker fetch lifecycle", async () => {
    const isolated = createSqliteD1Binding();
    setDbContextForTests(null);
    resetSeedFlagForTests();

    try {
      const result = await runWithRuntimeEnv(
        {},
        async () => {
          const activeCtx = await getDbContext();
          const stats = await getOverviewStats();
          return { dialect: activeCtx.dialect, label: resolveDatabaseLabel(activeCtx), stats };
        },
        { db: isolated.d1 },
      );

      expect(result.dialect).toBe("d1");
      expect(result.label).toBe("cloudflare-d1");
      expect(result.stats.totalApproved).toBeGreaterThanOrEqual(80);
    } finally {
      setDbContextForTests(null);
      resetSeedFlagForTests();
      isolated.raw.close();
    }
  });

  it("derives getPublicOrigin from live requestOrigin when PUBLIC_ORIGIN is unset, and hardens cookies", async () => {
    const inferred = await runWithRuntimeEnv({ PUBLIC_ORIGIN: "" }, async () => getPublicOrigin(), {
      requestOrigin: "https://ai-navigation.becomeopc.workers.dev",
    });
    expect(inferred).toBe("https://ai-navigation.becomeopc.workers.dev");

    const explicit = await runWithRuntimeEnv(
      { PUBLIC_ORIGIN: "https://nav.becomeopc.com/" },
      async () => getPublicOrigin(),
      { requestOrigin: "https://ai-navigation.becomeopc.workers.dev" },
    );
    expect(explicit).toBe("https://nav.becomeopc.com");

    // Malformed percent encoding in Cookie header must return null instead of throwing URIError
    expect(parseCookie("ai_nav_admin=%E0%A4%A", "ai_nav_admin")).toBeNull();

    // Reverse-proxy HTTPS via x-forwarded-proto must include Secure flag
    const proxiedReq = new Request("http://internal-app:3000/api/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(buildSessionCookieHeader("tok", proxiedReq)).toContain("Secure");
  });

  it("performs zero D1 write batches on cold-start ensureSeeded when database is already populated", async () => {
    let writeBatchCount = 0;
    const countingClient: DbContext = {
      ...d1Ctx,
      client: {
        execute: (stmt) => d1Ctx.client.execute(stmt),
        batch: async (stmts, mode) => {
          writeBatchCount += 1;
          return d1Ctx.client.batch(stmts, mode);
        },
        close: () => {},
      },
    };
    const res = await seedDatabase(countingClient, { force: false });
    expect(res.skipped).toBe(true);
    expect(writeBatchCount).toBe(0);
  });
});
