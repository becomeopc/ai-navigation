import { Effect } from "effect";
import { RESOURCE_TYPES, type ResourceType } from "~/lib/types";
import { completeStructuredJson } from "../ai-provider";
import { safeFetchEffect } from "./url-guard";

const VALID_CATEGORY_SLUGS = new Set([
  "models-chat",
  "coding-agents",
  "mcp-ecosystem",
  "agent-frameworks",
  "local-infra",
  "image-design",
  "video-motion",
  "audio-voice",
  "research-knowledge",
  "writing-productivity",
]);

const VALID_RESOURCE_TYPES = new Set<string>(RESOURCE_TYPES);

/**
 * Frontier model labs whose canonical OpenRouter releases qualify for automated
 * daily publication (variant routing suffixes like `:batch` / `:tee` are always excluded).
 */
export const TRUSTED_OPENROUTER_VENDORS = new Set([
  "anthropic",
  "openai",
  "google",
  "deepseek",
  "qwen",
  "moonshotai",
  "z-ai",
  "minimax",
  "x-ai",
  "mistralai",
  "meta-llama",
  "meta",
]);

const LOW_SIGNAL_REPO_RE =
  /\b(awesome|roadmap|interview|tutorial|course|handbook|cheatsheet|cheat[- ]sheet|system[- ]prompts|curated list|collection of|study[- ]guide|paper[- ]list|leetcode|javaguide|free[- ]books|dotfiles|prompts[- ]list)\b/i;

const QUANTIZED_HF_RE =
  /(gguf|ggml|awq|gptq|exl2|q4_k|q5_k|q6_k|q8_0|int4|int8|nvfp4|fp8-dynamic|mlx-\d)/i;

export function isLowSignalGitHubRepo(input: {
  name: string;
  fullName?: string;
  description: string;
  topics?: string[];
  archived?: boolean;
}): boolean {
  if (input.archived) return true;
  const desc = input.description.trim();
  if (desc.length < 12) return true;
  const nameLower = input.name.toLowerCase();
  if (nameLower.startsWith("awesome-") || nameLower.endsWith("-awesome")) {
    return true;
  }
  const combined = `${input.name} ${input.fullName ?? ""} ${desc} ${(input.topics ?? []).join(" ")}`;
  return LOW_SIGNAL_REPO_RE.test(combined);
}

export function isTrustedOpenRouterVendor(modelId: string): boolean {
  if (!modelId || modelId.includes(":") || modelId.startsWith("~")) {
    return false;
  }
  const vendor = modelId.split("/")[0]?.toLowerCase() ?? "";
  return TRUSTED_OPENROUTER_VENDORS.has(vendor);
}

export function isQuantizedOrNoisyHfModel(modelId: string): boolean {
  return QUANTIZED_HF_RE.test(modelId);
}

export function extractOgImageUrl(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  ];

  for (const re of patterns) {
    const match = html.match(re);
    const raw = match?.[1]?.trim();
    if (!raw || raw.startsWith("data:")) continue;
    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.protocol !== "https:") continue;
      if (/\.(ico|svg)(\?|$)/i.test(resolved.pathname)) continue;
      return resolved.toString();
    } catch {
      // Ignore malformed meta image URLs
    }
  }
  return null;
}

/**
 * SSRF-safe single-shot cover image probe for newly auto-published tools.
 */
export function probeCoverImageEffect(url: string): Effect.Effect<string | null, never> {
  return safeFetchEffect(url, {
    method: "GET",
    timeoutMs: 4500,
    maxBytes: 48 * 1024,
    retries: 0,
  }).pipe(
    Effect.map((res) => (res.ok ? extractOgImageUrl(res.bodyText, res.finalUrl) : null)),
    Effect.catchAll(() => Effect.succeed(null)),
  );
}

export interface CandidateForCuration {
  sourceName: string;
  name: string;
  url: string;
  rawDescription: string;
  tags: string[];
  githubStars?: number;
  suggestedCategorySlug: string;
  suggestedResourceType: ResourceType;
}

export interface AiCuratedResult {
  isRealTool: boolean;
  qualityScore: number;
  name: string;
  tagline: string;
  taglineEn: string;
  description: string;
  descriptionEn: string;
  categorySlug: string;
  resourceType: ResourceType;
  chineseFriendly: boolean;
}

interface RawAiCurationJson {
  isRealTool?: boolean;
  qualityScore?: number;
  displayName?: string;
  taglineZh?: string;
  taglineEn?: string;
  descriptionZh?: string;
  descriptionEn?: string;
  categorySlug?: string;
  resourceType?: string;
  chineseFriendly?: boolean;
}

/**
 * Uses the unified 3-tier AI provider (Anthropic -> OpenAI-Compatible -> Cloudflare Workers AI)
 * to vet newly discovered candidates, reject tutorials/lists/spam, assign accurate categories,
 * and write concise idiomatic bilingual (ZH + EN) catalog copy.
 * Returns null gracefully when no AI engine is configured or on transient provider failures.
 */
export async function curateCandidateWithAi(
  candidate: CandidateForCuration,
): Promise<AiCuratedResult | null> {
  const prompt = [
    "You are the chief editorial curator for AI Nav, a high-signal AI tools directory for developers and builders.",
    "Evaluate this newly discovered candidate strictly. Reject tutorials, awesome-lists, interview guides, prompt dumps, toy demos, or thin API wrappers (set isRealTool=false, qualityScore<50).",
    "Chinese copy rules: keep proper brand/tech names in English (OpenAI, Anthropic, Claude, Google, DeepSeek, Agent, MCP — never write 开放AI or 代理), add spaces between Chinese and English words, and write natural, concise prose.",
    "Return ONLY valid JSON with these exact keys:",
    `{"isRealTool":boolean,"qualityScore":0-100,"displayName":"clean concise name","taglineZh":"自然克制、信息密度高的一句话中文定位(<=42字，不要营销腔)","taglineEn":"Crisp factual English one-liner (<=90 chars)","descriptionZh":"2句客观中文简介，说明核心功能与适用场景","descriptionEn":"2 factual English sentences explaining core capability and audience","categorySlug":"one of: models-chat | coding-agents | mcp-ecosystem | agent-frameworks | local-infra | image-design | video-motion | audio-voice | research-knowledge | writing-productivity","resourceType":"one of: app | model | agent | mcp | framework | api | infra | community","chineseFriendly":boolean}`,
    "",
    `Source: ${candidate.sourceName}`,
    `Name: ${candidate.name}`,
    `URL: ${candidate.url}`,
    `Stars: ${candidate.githubStars ?? 0}`,
    `Tags: ${candidate.tags.slice(0, 8).join(", ")}`,
    `Raw Description: ${candidate.rawDescription.slice(0, 500)}`,
    `Heuristic Category: ${candidate.suggestedCategorySlug} (${candidate.suggestedResourceType})`,
  ].join("\n");

  const completed = await completeStructuredJson<RawAiCurationJson>({
    prompt,
    maxTokens: 420,
    temperature: 0.15,
    tier: "fast",
  });

  if (!completed) return null;
  const d = completed.data;

  const isRealTool = d.isRealTool !== false;
  const rawScore = Number(d.qualityScore ?? 0);
  const qualityScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, rawScore)) : 0;

  const categorySlug =
    typeof d.categorySlug === "string" && VALID_CATEGORY_SLUGS.has(d.categorySlug)
      ? d.categorySlug
      : candidate.suggestedCategorySlug;

  const resourceType: ResourceType =
    typeof d.resourceType === "string" && VALID_RESOURCE_TYPES.has(d.resourceType)
      ? (d.resourceType as ResourceType)
      : candidate.suggestedResourceType;

  const cleanName = (d.displayName || candidate.name).trim().slice(0, 75) || candidate.name;
  const taglineZh = (d.taglineZh || d.taglineEn || candidate.rawDescription).trim().slice(0, 150);
  const taglineEn = (d.taglineEn || candidate.rawDescription).trim().slice(0, 150);
  const descZh = (d.descriptionZh || taglineZh).trim().slice(0, 800);
  const descEn = (d.descriptionEn || taglineEn).trim().slice(0, 800);

  return {
    isRealTool,
    qualityScore,
    name: cleanName,
    tagline: taglineZh,
    taglineEn,
    description: descZh,
    descriptionEn: descEn,
    categorySlug,
    resourceType,
    chineseFriendly: Boolean(d.chineseFriendly),
  };
}
