import Anthropic from "@anthropic-ai/sdk";
import { Effect } from "effect";
import type { DbContext } from "~/db";
import type { Locale, RecommendationResult, RecommendedToolItem, ToolDTO } from "~/lib/types";
import { getAllApprovedTools, searchTools } from "../catalog";
import { getRuntimeEnv } from "../runtime-env";
import { DatabaseError } from "./errors";

export interface RecommendInput {
  query: string;
  locale: Locale;
  preferOpenSource?: boolean;
  needMcp?: boolean;
  needLocal?: boolean;
  limit?: number;
}

interface IntentRule {
  keywords: string[];
  categories: string[];
  roleZh: string;
  roleEn: string;
  reasonZh: string;
  reasonEn: string;
}

const WORKFLOW_INTENT_RULES: readonly IntentRule[] = [
  {
    keywords: ["代码", "编程", "开发", "全栈", "ide", "code", "coding", "fullstack", "dev", "工程"],
    categories: ["coding-agents"],
    roleZh: "核心编程 Agent",
    roleEn: "Core Coding Agent",
    reasonZh: "负责代码仓库理解、跨文件实现、测试驱动迭代与重构。",
    reasonEn: "Handles repository comprehension, multi-file editing, and test-driven iteration.",
  },
  {
    keywords: [
      "mcp",
      "连接",
      "插件",
      "工具",
      "协议",
      "书签",
      "浏览器",
      "connector",
      "browser",
      "crawl",
    ],
    categories: ["mcp-ecosystem"],
    roleZh: "MCP 工具连接层",
    roleEn: "MCP Tool Layer",
    reasonZh: "通过标准 MCP 协议为 Agent 扩展实时文档、抓取或浏览器操作能力。",
    reasonEn: "Extends your agent over standard MCP with live docs, crawling, or browser control.",
  },
  {
    keywords: [
      "本地",
      "隐私",
      "离线",
      "开源",
      "模型",
      "路由",
      "低成本",
      "local",
      "ollama",
      "router",
      "api",
      "llm",
    ],
    categories: ["local-infra", "models-chat"],
    roleZh: "模型与推理底座",
    roleEn: "Model & Inference Layer",
    reasonZh: "提供稳定、低成本或本地私有化的模型推理与统一路由能力。",
    reasonEn: "Provides fast, cost-efficient, or private local model inference and routing.",
  },
  {
    keywords: [
      "工作流",
      "自动化",
      "智能体",
      "框架",
      "agent",
      "workflow",
      "automation",
      "sdk",
      "rag",
    ],
    categories: ["agent-frameworks"],
    roleZh: "智能体与工作流编排",
    roleEn: "Workflow Orchestration",
    reasonZh: "把多步骤任务、RAG 检索和外部触发器编排为可靠自动化流水线。",
    reasonEn: "Orchestrates multi-step pipelines, RAG memory, and automated triggers.",
  },
  {
    keywords: ["设计", "图像", "画图", "海报", "ui", "logo", "svg", "image", "design", "visual"],
    categories: ["image-design"],
    roleZh: "视觉与图像创作",
    roleEn: "Visual & Image Creation",
    reasonZh: "快速产出高一致性的品牌视觉、可编辑矢量素材或产品界面原型。",
    reasonEn: "Generates cohesive visual assets, editable SVGs, and interface concepts.",
  },
  {
    keywords: ["视频", "短片", "动画", "宣传片", "剪辑", "video", "motion", "clip", "reel"],
    categories: ["video-motion"],
    roleZh: "视频与动态生成",
    roleEn: "Video & Motion Studio",
    reasonZh: "将脚本文案或代码组件转化为高质量产品宣传片与短视频素材。",
    reasonEn: "Turns scripts or React compositions into polished launch and social videos.",
  },
  {
    keywords: ["语音", "音频", "配音", "音乐", "播客", "voice", "audio", "music", "tts", "speech"],
    categories: ["audio-voice"],
    roleZh: "语音与音频层",
    roleEn: "Audio & Voice Layer",
    reasonZh: "提供高拟真旁白配音、实时语音交互或原创配乐。",
    reasonEn: "Delivers lifelike voiceovers, realtime voice interactions, or soundtracks.",
  },
  {
    keywords: [
      "研究",
      "搜索",
      "资料",
      "论文",
      "知识库",
      "文档",
      "research",
      "search",
      "knowledge",
      "docs",
    ],
    categories: ["research-knowledge"],
    roleZh: "检索与深度研究",
    roleEn: "Research & Grounding",
    reasonZh: "提供带来源引用的实时调研、论文验证或代码库架构解析。",
    reasonEn: "Provides citation-backed research, semantic web retrieval, or repo wikis.",
  },
  {
    keywords: [
      "写作",
      "会议",
      "笔记",
      "ppt",
      "效率",
      "一人公司",
      "opc",
      "writing",
      "meeting",
      "slides",
      "solo",
    ],
    categories: ["writing-productivity"],
    roleZh: "效率与内容交付",
    roleEn: "Productivity & Delivery",
    reasonZh: "加速语音口述、会议决策整理、演示文稿输出与个人知识沉淀。",
    reasonEn: "Accelerates dictation, meeting notes, slide decks, and knowledge capture.",
  },
];

interface LlmStackOutput {
  summary: string;
  workflowSummary: string;
  picks: Array<{
    slug: string;
    role: string;
    reason: string;
  }>;
}

async function tryLlmRecommend(
  input: RecommendInput,
  candidates: ToolDTO[],
): Promise<{
  output: LlmStackOutput;
  engine: "anthropic" | "openai-compatible";
  model: string;
} | null> {
  const catalogContext = candidates
    .slice(0, 24)
    .map(
      (t) =>
        `- slug: ${t.slug} | name: ${t.name} | category: ${t.categorySlug} | type: ${t.resourceType} | pricing: ${t.pricing} | mcp: ${t.mcpSupport} | oss: ${t.openSource} | local: ${t.localFirst} | tagline: ${input.locale === "en" ? t.taglineEn || t.tagline : t.tagline}`,
    )
    .join("\n");

  const langRule =
    input.locale === "en"
      ? "Write all text in clear, concise English."
      : "全部文案请使用简洁专业的中文。";
  const prompt = `You are an AI tools architect. Recommend a practical, step-by-step AI stack of ${input.limit ?? 5} tools STRICTLY from the catalog list below (never invent slugs or URLs).
${langRule}

User request: ${input.query}
Constraints: preferOpenSource=${Boolean(input.preferOpenSource)}, needMcp=${Boolean(input.needMcp)}, needLocal=${Boolean(input.needLocal)}

Catalog candidates:
${catalogContext}

Return STRICT JSON only (no markdown fences):
{"summary":"1-2 sentence overview","workflowSummary":"how the selected tools connect step by step","picks":[{"slug":"exact_slug_from_list","role":"short role title","reason":"1 sentence concrete rationale"}]}`;

  const anthropicKey = getRuntimeEnv("ANTHROPIC_API_KEY");
  if (anthropicKey) {
    const model = getRuntimeEnv("ANTHROPIC_MODEL") || "claude-sonnet-5-6";
    try {
      const client = new Anthropic({ apiKey: anthropicKey });
      const res = await client.messages.create({
        model,
        max_tokens: 900,
        messages: [{ role: "user", content: prompt }],
      });
      const textBlock = res.content.find((b) => b.type === "text");
      if (textBlock && textBlock.type === "text") {
        const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as LlmStackOutput;
          if (Array.isArray(parsed.picks) && parsed.picks.length > 0) {
            return { output: parsed, engine: "anthropic", model };
          }
        }
      }
    } catch {
      // fallback gracefully
    }
  }

  const openaiKey = getRuntimeEnv("OPENAI_API_KEY");
  const openaiBase = getRuntimeEnv("OPENAI_BASE_URL") || "https://api.openai.com/v1";
  if (openaiKey) {
    const model = getRuntimeEnv("OPENAI_MODEL") || "gpt-4o-mini";
    try {
      const res = await fetch(`${openaiBase.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content ?? "";
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as LlmStackOutput;
          if (Array.isArray(parsed.picks) && parsed.picks.length > 0) {
            return { output: parsed, engine: "openai-compatible", model };
          }
        }
      }
    } catch {
      // fallback gracefully
    }
  }

  return null;
}

function buildDeterministicStack(
  input: RecommendInput,
  hybridCandidates: ToolDTO[],
  allTools: ToolDTO[],
): RecommendationResult {
  const limit = Math.min(8, Math.max(2, input.limit ?? 5));
  const lower = input.query.toLowerCase();
  const matchedRules = WORKFLOW_INTENT_RULES.filter((rule) =>
    rule.keywords.some((kw) => lower.includes(kw)),
  );

  // Build candidate pool prioritizing hybrid matches while preserving diversity across intents
  const bySlug = new Map<string, ToolDTO>();
  for (const t of hybridCandidates) bySlug.set(t.slug, t);
  for (const t of allTools) {
    if (!bySlug.has(t.slug)) bySlug.set(t.slug, t);
  }
  const pool = Array.from(bySlug.values());

  const scoreTool = (t: ToolDTO, hybridIndex: number): number => {
    let score = hybridIndex >= 0 ? 120 - hybridIndex * 3 : 20;
    if (input.preferOpenSource && t.openSource) score += 28;
    if (input.needMcp && t.mcpSupport) score += 32;
    if (input.needLocal && t.localFirst) score += 32;
    if (t.featured) score += 10;
    score += Math.min(18, Math.log10(t.visits + 10) * 5);
    if (t.githubStars > 0) score += Math.min(12, Math.log10(t.githubStars + 10) * 2.5);
    return score;
  };

  const hybridPos = new Map<string, number>();
  for (const [i, t] of hybridCandidates.entries()) {
    hybridPos.set(t.slug, i);
  }

  const picked: RecommendedToolItem[] = [];
  const usedSlugs = new Set<string>();

  // First pass: fill one strongest grounded tool per detected workflow step
  for (const rule of matchedRules) {
    if (picked.length >= limit) break;
    const ruleCandidates = pool
      .filter((t) => !usedSlugs.has(t.slug) && rule.categories.includes(t.categorySlug))
      .sort(
        (a, b) =>
          scoreTool(b, hybridPos.get(b.slug) ?? -1) - scoreTool(a, hybridPos.get(a.slug) ?? -1),
      );

    const best = ruleCandidates[0];
    if (best) {
      usedSlugs.add(best.slug);
      picked.push({
        tool: best,
        step: picked.length + 1,
        role: input.locale === "en" ? rule.roleEn : rule.roleZh,
        reason:
          input.locale === "en"
            ? `${best.taglineEn || best.tagline} — ${rule.reasonEn}`
            : `${best.tagline} — ${rule.reasonZh}`,
      });
    }
  }

  // Second pass: top remaining hybrid matches
  const remaining = pool
    .filter((t) => !usedSlugs.has(t.slug))
    .sort(
      (a, b) =>
        scoreTool(b, hybridPos.get(b.slug) ?? -1) - scoreTool(a, hybridPos.get(a.slug) ?? -1),
    );

  for (const tool of remaining) {
    if (picked.length >= limit) break;
    usedSlugs.add(tool.slug);
    const matchingRule = WORKFLOW_INTENT_RULES.find((r) =>
      r.categories.includes(tool.categorySlug),
    );
    picked.push({
      tool,
      step: picked.length + 1,
      role:
        input.locale === "en"
          ? (matchingRule?.roleEn ?? tool.categoryNameEn)
          : (matchingRule?.roleZh ?? tool.categoryName),
      reason: input.locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline,
    });
  }

  const names = picked.map((p) => p.tool.name).join(" → ");
  const isEn = input.locale === "en";

  return {
    query: input.query,
    summary: isEn
      ? `Matched ${picked.length} grounded tools from the live catalog using SQLite FTS5 + F32_BLOB cosine hybrid search.`
      : `基于实时目录的 SQLite FTS5 + F32_BLOB 向量混合检索，为你匹配了 ${picked.length} 款可直接落地的真实 AI 工具组合。`,
    workflowSummary: isEn ? `Suggested workflow chain: ${names}` : `推荐协同链路：${names}`,
    engine: "hybrid-local",
    tookMs: 0,
    stack: picked,
  };
}

/**
 * Effect Pipeline #3: Grounded AI Task-to-Stack Recommender.
 * Retrieves hybrid candidates from libSQL, optionally invokes Claude / OpenAI-compatible
 * reasoning, and guarantees zero hallucinated URLs via strict slug grounding.
 */
export function recommendStackEffect(
  input: RecommendInput,
  overrideCtx?: DbContext,
): Effect.Effect<RecommendationResult, DatabaseError> {
  return Effect.gen(function* () {
    const started = performance.now();
    const limit = Math.min(8, Math.max(2, input.limit ?? 5));

    const [hybridRes, allApproved] = yield* Effect.tryPromise({
      try: () =>
        Promise.all([
          searchTools(
            {
              q: input.query,
              openSource: input.preferOpenSource || undefined,
              mcp: input.needMcp || undefined,
              localFirst: input.needLocal || undefined,
              page: 1,
              pageSize: 24,
            },
            overrideCtx,
          ),
          getAllApprovedTools(overrideCtx),
        ]),
      catch: (err) =>
        new DatabaseError({
          operation: "recommendStack.retrieve",
          message: err instanceof Error ? err.message : "Database retrieval failed",
        }),
    });

    const candidateList = hybridRes.items.length >= limit ? hybridRes.items : allApproved;
    const llmRes = yield* Effect.promise(() => tryLlmRecommend(input, candidateList));

    if (llmRes) {
      const bySlug = new Map(allApproved.map((t) => [t.slug, t]));
      const grounded: RecommendedToolItem[] = [];
      for (const pick of llmRes.output.picks) {
        const tool = bySlug.get(pick.slug);
        if (!tool) continue;
        if (grounded.some((g) => g.tool.slug === tool.slug)) continue;
        grounded.push({
          tool,
          step: grounded.length + 1,
          role: pick.role,
          reason: pick.reason,
        });
        if (grounded.length >= limit) break;
      }

      if (grounded.length > 0) {
        return {
          query: input.query,
          summary: llmRes.output.summary,
          workflowSummary: llmRes.output.workflowSummary,
          engine: llmRes.engine,
          model: llmRes.model,
          tookMs: Math.max(1, Math.round(performance.now() - started)),
          stack: grounded,
        };
      }
    }

    const fallback = buildDeterministicStack(input, hybridRes.items, allApproved);
    return {
      ...fallback,
      tookMs: Math.max(1, Math.round(performance.now() - started)),
    };
  });
}
