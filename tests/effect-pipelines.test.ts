import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Effect } from "effect";
import { createDbContext, type DbContext } from "../src/db/index";
import { seedDatabase } from "../src/db/seed";
import { getAllApprovedTools, getCategoriesWithCounts } from "../src/server/catalog";
import {
  curateCandidateWithAi,
  extractOgImageUrl,
  isLowSignalGitHubRepo,
  isQuantizedOrNoisyHfModel,
  isTrustedOpenRouterVendor,
} from "../src/server/effect/curate";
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
import { runWithRuntimeEnv } from "../src/server/runtime-env";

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

describe("Autonomous AI Editorial Curation & Pre-Filters", () => {
  it("filters out awesome-lists, tutorials, archived repos, OpenRouter variants, and HF quantizations", () => {
    expect(
      isLowSignalGitHubRepo({
        name: "awesome-ai-agents",
        description: "A curated list of awesome AI agents and papers",
      }),
    ).toBe(true);
    expect(
      isLowSignalGitHubRepo({
        name: "JavaGuide",
        description: "Interview preparation guide and tutorial roadmap for backend devs",
      }),
    ).toBe(true);
    expect(
      isLowSignalGitHubRepo({
        name: "daytona",
        description: "Secure sandbox infrastructure for running AI code",
        archived: true,
      }),
    ).toBe(true);
    expect(
      isLowSignalGitHubRepo({
        name: "opencode",
        description: "The open source coding agent for terminal and desktop",
        archived: false,
      }),
    ).toBe(false);

    expect(isTrustedOpenRouterVendor("anthropic/claude-opus-5.6")).toBe(true);
    expect(isTrustedOpenRouterVendor("deepseek/deepseek-v4.1-flash")).toBe(true);
    expect(isTrustedOpenRouterVendor("anthropic/claude-opus-5.6:batch")).toBe(false);
    expect(isTrustedOpenRouterVendor("tencent/hy4.1-flash:tee")).toBe(false);
    expect(isTrustedOpenRouterVendor("~google/gemini-helium-latest")).toBe(false);
    expect(isTrustedOpenRouterVendor("random-startup/obscure-model")).toBe(false);

    expect(isQuantizedOrNoisyHfModel("ISTA-DASLab/Muse-Glimmer-1.5-30B-GSQ-RCO-GGUF")).toBe(true);
    expect(isQuantizedOrNoisyHfModel("Qwen/Qwen4-35B-A3B-AWQ")).toBe(true);
    expect(isQuantizedOrNoisyHfModel("Qwen/Qwen4-35B-A3B")).toBe(false);
  });

  it("extracts valid HTTPS og:image URLs and rejects favicons or data URIs", () => {
    const html = `<html><head><meta property="og:image" content="/assets/preview.png" /></head></html>`;
    expect(extractOgImageUrl(html, "https://opencode.ai/docs")).toBe(
      "https://opencode.ai/assets/preview.png",
    );

    const svgHtml = `<meta property="og:image" content="https://example.com/icon.svg" />`;
    expect(extractOgImageUrl(svgHtml, "https://example.com")).toBeNull();
  });

  it("vets, localizes into Chinese + English, and classifies candidates via Cloudflare Workers AI", async () => {
    const result = await runWithRuntimeEnv(
      { ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "" },
      () =>
        curateCandidateWithAi({
          sourceName: "github-sync",
          name: "opencode",
          url: "https://opencode.ai",
          rawDescription: "The open source coding agent for terminal and desktop",
          tags: ["coding-agent", "mcp"],
          githubStars: 237000,
          suggestedCategorySlug: "coding-agents",
          suggestedResourceType: "agent",
        }),
      {
        ai: {
          run: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    isRealTool: true,
                    qualityScore: 95,
                    displayName: "OpenCode",
                    taglineZh: "支持任意模型的开源终端与桌面编程 Agent",
                    taglineEn: "Open-source terminal and desktop coding agent for any model",
                    descriptionZh: "社区领先的开源编程智能体，支持多模型路由与原生 MCP。",
                    descriptionEn:
                      "Leading open-source coding agent with multi-model routing and MCP.",
                    categorySlug: "coding-agents",
                    resourceType: "agent",
                    chineseFriendly: true,
                  }),
                },
              },
            ],
          }),
        },
      },
    );

    expect(result).not.toBeNull();
    expect(result?.isRealTool).toBe(true);
    expect(result?.qualityScore).toBe(95);
    expect(result?.tagline).toBe("支持任意模型的开源终端与桌面编程 Agent");
    expect(result?.categorySlug).toBe("coding-agents");
  });
});
