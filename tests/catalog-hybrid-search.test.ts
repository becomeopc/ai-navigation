import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import {
  createCategory,
  createTool,
  deleteCategory,
  deleteTool,
  getCategoriesWithCounts,
  getOverviewStats,
  getRankings,
  getToolBySlug,
  recordToolLike,
  recordToolVisit,
  searchTools,
  updateTool,
} from "../src/server/catalog";

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext(":memory:");
  await seedDatabase(ctx, { force: true });
});

afterAll(() => {
  ctx.client.close();
});

describe("libSQL Catalog & Hybrid FTS5 + F32_BLOB Vector Search", () => {
  it("seeds curated 2026 categories and tools with native F32_BLOB vectors", async () => {
    const categories = await getCategoriesWithCounts(ctx);
    const stats = await getOverviewStats(ctx);

    expect(categories.length).toBe(10);
    expect(stats.totalApproved).toBeGreaterThanOrEqual(45);
    expect(stats.totalMcp).toBeGreaterThan(10);
    expect(stats.totalOpenSource).toBeGreaterThan(15);

    const vecCheck = await ctx.client.execute(
      "SELECT COUNT(*) AS cnt FROM tools WHERE vec_local IS NOT NULL",
    );
    expect(Number(vecCheck.rows[0]?.cnt)).toBe(stats.totalApproved);
  });

  it("ranks exact and semantic bilingual queries via FTS5 + F32_BLOB RRF", async () => {
    const res = await searchTools({ q: "Claude Code MCP", pageSize: 10 }, ctx);
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items[0]?.slug).toBe("claude-code");
    expect(res.searchMode).toBe("hybrid");

    // Cross-lingual Chinese concept query matching local open-source LLM runners
    const localCn = await searchTools({ q: "本地 离线 开源 模型", pageSize: 10 }, ctx);
    expect(localCn.items.length).toBeGreaterThan(0);
    const slugs = localCn.items.map((i) => i.slug);
    expect(slugs).toContain("ollama");
  });

  it("applies facet filters and pagination accurately", async () => {
    const mcpOss = await searchTools({ mcp: true, openSource: true, page: 1, pageSize: 5 }, ctx);
    expect(mcpOss.items.length).toBeGreaterThan(0);
    expect(mcpOss.items.length).toBeLessThanOrEqual(5);
    for (const item of mcpOss.items) {
      expect(item.mcpSupport).toBe(true);
      expect(item.openSource).toBe(true);
    }
  });

  it("supports tool CRUD with automatic FTS5 index sync and telemetry increments", async () => {
    const created = await createTool(
      {
        name: "TestAgent CLI",
        url: "https://example.org/test-agent-cli?utm_source=twitter",
        tagline: "测试专用命令行编程智能体",
        taglineEn: "Test CLI coding agent for verification",
        description:
          "A test coding agent verifying normalized URLs, FTS5 sync, and vector indexing.",
        descriptionEn:
          "A test coding agent verifying normalized URLs, FTS5 sync, and vector indexing.",
        categorySlug: "coding-agents",
        resourceType: "agent",
        pricing: "open-source",
        tags: ["cli", "testing"],
        platforms: ["cli"],
        openSource: true,
        mcpSupport: true,
        apiAvailable: false,
        localFirst: true,
        chineseFriendly: true,
        githubRepo: null,
        installCommand: "bunx test-agent",
        docsUrl: null,
        iconUrl: null,
      },
      { status: "pending", sourceName: "community" },
      ctx,
    );

    // URL tracking param stripped and status forced pending
    expect(created.url).toBe("https://example.org/test-agent-cli");
    expect(created.status).toBe("pending");

    // Not visible in public approved search until approved
    const hidden = await searchTools({ q: "TestAgent CLI" }, ctx);
    expect(hidden.items.some((t) => t.id === created.id)).toBe(false);

    // Approve & verify instant searchability
    const approved = await updateTool(created.id, { status: "approved" }, ctx);
    expect(approved?.status).toBe("approved");

    const found = await searchTools({ q: "TestAgent CLI" }, ctx);
    expect(found.items.some((t) => t.id === created.id)).toBe(true);

    const visits = await recordToolVisit(created.id, ctx);
    const likes = await recordToolLike(created.id, ctx);
    expect(visits).toBe(1);
    expect(likes).toBe(1);

    const deleted = await deleteTool(created.id, ctx);
    expect(deleted).toBe(true);
    expect(await getToolBySlug(created.slug, ctx)).toBeNull();
  });

  it("returns distinct ranking boards and supports empty category lifecycle", async () => {
    const starsBoard = await getRankings("stars", 10, ctx);
    expect(starsBoard.length).toBe(10);
    expect(starsBoard[0]?.githubStars ?? 0).toBeGreaterThanOrEqual(starsBoard[1]?.githubStars ?? 0);

    const cat = await createCategory(
      { slug: "temp-robotics", name: "具身智能", nameEn: "Robotics" },
      ctx,
    );
    expect(cat.slug).toBe("temp-robotics");
    expect(await deleteCategory(cat.id, ctx)).toBe(true);
  });
});
