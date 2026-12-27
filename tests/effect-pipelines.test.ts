import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Effect } from "effect";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import { getAllApprovedTools, getCategoriesWithCounts } from "../src/server/catalog";
import { recommendStackEffect } from "../src/server/effect/recommend";
import {
  assertSafePublicUrlEffect,
  isPrivateOrReservedIp,
  normalizePublicUrl,
} from "../src/server/effect/url-guard";
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildRssXml,
  buildSitemapXml,
} from "../src/server/llms";

let ctx: DbContext;

beforeAll(async () => {
  ctx = await createDbContext(":memory:");
  await seedDatabase(ctx, { force: true });
});

afterAll(() => {
  ctx.client.close();
});

describe("Effect-TS SSRF Guard", () => {
  it("blocks loopback, private networks, metadata endpoints, and non-HTTP protocols", async () => {
    const blockedUrls = [
      "http://127.0.0.1:8080/secret",
      "http://localhost/admin",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.5/internal",
      "http://192.168.1.1/",
      "http://172.16.0.10/",
      "http://[::1]:3000/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://user:pass@example.com/",
    ];

    for (const url of blockedUrls) {
      const outcome = await Effect.runPromise(Effect.either(assertSafePublicUrlEffect(url)));
      expect(outcome._tag).toBe("Left");
      if (outcome._tag === "Left") {
        expect(outcome.left._tag).toBe("SsrfBlockedError");
      }
    }
  });

  it("identifies private vs public IP literals accurately", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.20.30.40")).toBe(true);
    expect(isPrivateOrReservedIp("172.20.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
  });

  it("normalizes public URLs by stripping tracking query params and fragments", () => {
    expect(normalizePublicUrl("https://claude.ai/?utm_source=hn&ref=badge#hero")).toBe(
      "https://claude.ai",
    );
    expect(
      normalizePublicUrl("https://github.com/upstash/context7?tab=readme&utm_medium=email"),
    ).toBe("https://github.com/upstash/context7?tab=readme");
  });
});

describe("Effect-TS Grounded AI Stack Recommender (Zero-Key Fallback)", () => {
  it("composes a strictly grounded multi-tool stack with zero hallucinated slugs", async () => {
    const result = await Effect.runPromise(
      recommendStackEffect(
        {
          query: "一人公司全栈开发，需要 AI 编程 Agent、MCP 连接器和本地开源模型",
          locale: "zh",
          preferOpenSource: true,
          needMcp: true,
          limit: 5,
        },
        ctx,
      ),
    );

    expect(result.stack.length).toBe(5);
    expect(result.workflowSummary.length).toBeGreaterThan(5);
    const approved = await getAllApprovedTools(ctx);
    const validSlugs = new Set(approved.map((t) => t.slug));
    for (const item of result.stack) {
      expect(validSlugs.has(item.tool.slug)).toBe(true);
      expect(item.tool.url.startsWith("https://")).toBe(true);
    }
  });
});

describe("Machine-Readable Protocols (llms.txt, RSS, Sitemap, robots.txt)", () => {
  it("generates standards-compliant llms.txt, llms-full.txt, XML sitemap, and RSS feed", async () => {
    const [categories, tools] = await Promise.all([
      getCategoriesWithCounts(ctx),
      getAllApprovedTools(ctx),
    ]);

    const llms = buildLlmsTxt(categories, tools);
    expect(llms).toContain("# AI Nav");
    expect(llms).toContain("/api/mcp");
    expect(llms).toContain("/llms-full.txt");

    const llmsFull = buildLlmsFullTxt(categories, tools);
    expect(llmsFull).toContain("Claude Code");
    expect(llmsFull).toContain("Ollama");

    const sitemap = buildSitemapXml(tools);
    expect(sitemap).toContain("<urlset");
    expect(sitemap).toContain("/tool/claude-code");

    const rss = buildRssXml(tools);
    expect(rss).toContain('<rss version="2.0">');

    const robots = buildRobotsTxt();
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toContain("Sitemap:");
  });
});
