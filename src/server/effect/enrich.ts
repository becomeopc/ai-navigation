import { Effect } from "effect";
import type { EnrichedUrlMetadata, PricingTier, ResourceType } from "~/lib/types";
import { completeStructuredJson } from "../ai-provider";
import { getRuntimeEnv } from "../runtime-env";
import type { NetworkFetchError, SsrfBlockedError, UpstreamRateLimitError } from "./errors";
import { normalizePublicUrl, safeFetchEffect } from "./url-guard";

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMeta(html: string, attrName: string, attrVal: string): string {
  const patterns = [
    new RegExp(`<meta[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']*)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrVal}["'][^>]*>`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1]);
  }
  return "";
}

function extractSiteName(html: string): string {
  return (
    extractMeta(html, "property", "og:site_name") ||
    extractMeta(html, "name", "application-name") ||
    ""
  );
}

function extractTitle(html: string): string {
  const og = extractMeta(html, "property", "og:title");
  if (og) return og;
  const tw = extractMeta(html, "name", "twitter:title");
  if (tw) return tw;
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m?.[1] ? decodeEntities(m[1]) : "";
}

function extractDescription(html: string): string {
  return (
    extractMeta(html, "property", "og:description") ||
    extractMeta(html, "name", "description") ||
    extractMeta(html, "name", "twitter:description") ||
    ""
  );
}

function extractIcon(html: string, baseUrl: string): string | null {
  const relPatterns = [
    /<link[^>]*rel=["'](?:apple-touch-icon|shortcut icon|icon)["'][^>]*href=["']([^"']+)["'][^>]*>/i,
    /<link[^>]*href=["']([^"']+)["'][^>]*rel=["'](?:apple-touch-icon|shortcut icon|icon)["'][^>]*>/i,
  ];
  for (const re of relPatterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        return new URL(m[1], baseUrl).toString();
      } catch {
        return null;
      }
    }
  }
  return null;
}

const IGNORED_GITHUB_OWNERS = new Set([
  "sponsors",
  "features",
  "login",
  "signup",
  "settings",
  "marketplace",
  "pricing",
  "about",
  "orgs",
  "topics",
  "trending",
  "pacocoursey",
  "vercel",
  "tailwindlabs",
  "radix-ui",
]);

/**
 * Extracts a GitHub `owner/repo` strictly from the target URL itself or from real
 * `<a href="https://github.com/...">` links after stripping `<script>` / `<style>`
 * blocks so bundled dependency credits are never mistaken for the product's repo.
 */
export function parseGitHubRepo(url: string, html: string): string | null {
  const parsed = new URL(url);
  if (parsed.hostname === "github.com" || parsed.hostname === "www.github.com") {
    const segs = parsed.pathname.split("/").filter(Boolean);
    if (segs.length >= 2 && !IGNORED_GITHUB_OWNERS.has(segs[0].toLowerCase())) {
      return `${segs[0]}/${segs[1].replace(/\.git$/, "")}`;
    }
    return null;
  }

  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");

  const anchorRe =
    /<a\b[^>]*href=["']https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[/?#"']|$)/gi;
  const hostStem =
    parsed.hostname
      .replace(/^www\./, "")
      .split(".")[0]
      ?.toLowerCase() ?? "";

  const candidates: string[] = [];
  for (const match of stripped.matchAll(anchorRe)) {
    const owner = match[1];
    const repo = match[2].replace(/\.git$/, "");
    if (!owner || !repo) continue;
    if (IGNORED_GITHUB_OWNERS.has(owner.toLowerCase())) continue;
    const full = `${owner}/${repo}`;
    // Prefer a repo whose owner or name matches the site domain stem
    if (
      hostStem.length >= 3 &&
      (owner.toLowerCase().includes(hostStem) || repo.toLowerCase().includes(hostStem))
    ) {
      return full;
    }
    candidates.push(full);
  }

  return candidates[0] ?? null;
}

function cleanProductName(params: {
  url: string;
  siteName: string;
  rawTitle: string;
  githubRepo: string | null;
  ghApiName?: string;
}): string {
  const parsed = new URL(params.url);
  const isGitHubUrl = parsed.hostname === "github.com" || parsed.hostname === "www.github.com";

  if (isGitHubUrl && params.githubRepo) {
    return (params.ghApiName || params.githubRepo.split("/")[1] || params.githubRepo).slice(0, 60);
  }

  if (
    params.siteName &&
    params.siteName.toLowerCase() !== "github" &&
    params.siteName.length <= 48
  ) {
    return params.siteName.trim();
  }

  // Strip GitHub prefix if page title is a repo title
  const strippedTitle = params.rawTitle.replace(/^GitHub\s*[-–—:]\s*[^:]+:\s*/i, "").trim();
  const segments = strippedTitle
    .split(/\s*[|·–—]\s*|\s+-\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Choose the shortest brand-like segment if the first segment is a long marketing sentence
  if (
    segments.length >= 2 &&
    segments[0].length > 32 &&
    segments[segments.length - 1].length <= 30
  ) {
    return segments[segments.length - 1];
  }
  if (segments[0] && segments[0].length <= 42) {
    return segments[0];
  }

  // Fallback to capitalized domain label (e.g. cursor.com -> Cursor)
  const host = parsed.hostname.replace(/^www\./, "").split(".")[0] ?? "AI Tool";
  return host.charAt(0).toUpperCase() + host.slice(1);
}

function inferHeuristics(
  text: string,
  githubRepo: string | null,
): {
  categorySlug: string;
  resourceType: ResourceType;
  pricing: PricingTier;
  tags: string[];
  platforms: string[];
  openSource: boolean;
  mcpSupport: boolean;
  apiAvailable: boolean;
  localFirst: boolean;
} {
  const lower = text.toLowerCase();
  const openSource =
    Boolean(githubRepo) ||
    /\b(open[- ]?source|mit license|apache-2|open[- ]?weights)\b/.test(lower);
  const mcpSupport = /\b(mcp|model context protocol)\b/.test(lower);
  const apiAvailable = /\b(api|sdk|endpoint|rest|graphql)\b/.test(lower);
  const localFirst = /\b(local|offline|ollama|self[- ]?host|docker|cli)\b/.test(lower);

  let categorySlug = "models-chat";
  let resourceType: ResourceType = "app";

  if (mcpSupport || lower.includes("mcp server")) {
    categorySlug = "mcp-ecosystem";
    resourceType = "mcp";
  } else if (/\b(ide|coding|code editor|copilot|cursor|cli agent|developer)\b/.test(lower)) {
    categorySlug = "coding-agents";
    resourceType = "agent";
  } else if (/\b(agent framework|workflow|langgraph|orchestrat|automation|sdk)\b/.test(lower)) {
    categorySlug = "agent-frameworks";
    resourceType = "framework";
  } else if (/\b(inference|ollama|vllm|router|gpu|sqlite|database|runtime)\b/.test(lower)) {
    categorySlug = "local-infra";
    resourceType = "infra";
  } else if (/\b(image|design|figma|svg|draw|flux|diffusion|art)\b/.test(lower)) {
    categorySlug = "image-design";
    resourceType = "app";
  } else if (/\b(video|motion|film|cinema|avatar|animation)\b/.test(lower)) {
    categorySlug = "video-motion";
    resourceType = "app";
  } else if (/\b(voice|audio|speech|music|tts|podcast|sound)\b/.test(lower)) {
    categorySlug = "audio-voice";
    resourceType = "app";
  } else if (/\b(search|research|paper|rag|knowledge|wiki|citation)\b/.test(lower)) {
    categorySlug = "research-knowledge";
    resourceType = apiAvailable ? "api" : "app";
  } else if (/\b(writing|notes|meeting|slides|presentation|productivity|dictation)\b/.test(lower)) {
    categorySlug = "writing-productivity";
    resourceType = "app";
  }

  const tags = new Set<string>();
  if (mcpSupport) tags.add("mcp");
  if (openSource) tags.add("open-source");
  if (localFirst) tags.add("local");
  if (apiAvailable) tags.add("api");
  if (lower.includes("agent")) tags.add("agent");
  if (lower.includes("cli")) tags.add("cli");
  if (lower.includes("rag")) tags.add("rag");
  if (tags.size === 0) tags.add("ai");

  const platforms = new Set<string>(["web"]);
  if (/\b(cli|terminal|npm|brew|npx)\b/.test(lower)) platforms.add("cli");
  if (apiAvailable) platforms.add("api");
  if (/\b(macos|windows|desktop|electron|app)\b/.test(lower)) platforms.add("desktop");

  const pricing: PricingTier = openSource ? "open-source" : "freemium";

  return {
    categorySlug,
    resourceType,
    pricing,
    tags: Array.from(tags).slice(0, 6),
    platforms: Array.from(platforms),
    openSource,
    mcpSupport,
    apiAvailable,
    localFirst,
  };
}

interface AiEnrichPatch {
  name?: string;
  tagline?: string;
  taglineEn?: string;
  description?: string;
  descriptionEn?: string;
  suggestedCategorySlug?: string;
  tags?: string[];
}

async function tryAiEnrich(context: {
  url: string;
  title: string;
  description: string;
  githubRepo: string | null;
}): Promise<AiEnrichPatch | null> {
  const prompt = `Analyze this AI tool webpage metadata and return STRICT JSON only (no markdown fences):
URL: ${context.url}
Title: ${context.title}
Description: ${context.description}
GitHub: ${context.githubRepo ?? "none"}

Categories: models-chat, coding-agents, mcp-ecosystem, agent-frameworks, local-infra, image-design, video-motion, audio-voice, research-knowledge, writing-productivity.

Return JSON object with keys:
{"name":"short product name","tagline":"concise Chinese tagline <= 40 chars","taglineEn":"concise English tagline <= 80 chars","description":"Chinese summary <= 120 chars","descriptionEn":"English summary <= 180 chars","suggestedCategorySlug":"one of the category slugs above","tags":["up to 5 lowercase tags"]}`;

  const result = await completeStructuredJson<AiEnrichPatch>({
    prompt,
    maxTokens: 450,
    temperature: 0.2,
    tier: "fast",
  });
  return result?.data ?? null;
}

/**
 * Effect Pipeline #1b: Smart URL enricher combining SSRF-safe HTML extraction,
 * parallel `/llms.txt` detection (skipped for generic code hosting roots),
 * GitHub repo metadata lookup, and optional Claude / OpenAI summarization.
 */
export function enrichUrlEffect(
  rawUrl: string,
): Effect.Effect<
  EnrichedUrlMetadata,
  SsrfBlockedError | NetworkFetchError | UpstreamRateLimitError
> {
  return Effect.gen(function* () {
    const page = yield* safeFetchEffect(rawUrl, {
      timeoutMs: 8000,
      maxBytes: 256 * 1024,
      retries: 1,
    });

    const normalizedUrl = normalizePublicUrl(page.finalUrl);
    const parsedUrl = new URL(normalizedUrl);
    const origin = parsedUrl.origin;
    const isCodeHost =
      parsedUrl.hostname === "github.com" ||
      parsedUrl.hostname === "www.github.com" ||
      parsedUrl.hostname === "gitlab.com";

    const siteName = extractSiteName(page.bodyText);
    const rawTitle = extractTitle(page.bodyText) || parsedUrl.hostname;
    const rawDesc = extractDescription(page.bodyText)
      .replace(/^Contribute to [^ ]+ development by creating an account on GitHub\.?$/i, "")
      .trim();
    const iconUrl = extractIcon(page.bodyText, normalizedUrl);
    const githubRepo = parseGitHubRepo(normalizedUrl, page.bodyText);

    // Parallel probes: /llms.txt (only on product own-domains, not github.com root) + GitHub API stats
    const [llmsCheck, ghInfo] = yield* Effect.all(
      [
        isCodeHost
          ? Effect.succeed(null)
          : safeFetchEffect(`${origin}/llms.txt`, {
              method: "HEAD",
              timeoutMs: 3500,
              retries: 0,
            }).pipe(
              Effect.map((r) => (r.ok && r.status < 400 ? `${origin}/llms.txt` : null)),
              Effect.catchAll(() => Effect.succeed(null)),
            ),
        githubRepo
          ? safeFetchEffect(`https://api.github.com/repos/${githubRepo}`, {
              timeoutMs: 4500,
              maxBytes: 64 * 1024,
              retries: 0,
              headers: {
                accept: "application/vnd.github+json",
                ...(getRuntimeEnv("GITHUB_TOKEN")
                  ? { authorization: `Bearer ${getRuntimeEnv("GITHUB_TOKEN")}` }
                  : {}),
              },
            }).pipe(
              Effect.map((r) => {
                if (!r.ok) return null;
                try {
                  return JSON.parse(r.bodyText) as {
                    name?: string;
                    description?: string;
                    stargazers_count?: number;
                    license?: { spdx_id?: string } | null;
                    topics?: string[];
                  };
                } catch {
                  return null;
                }
              }),
              Effect.catchAll(() => Effect.succeed(null)),
            )
          : Effect.succeed(null),
      ],
      { concurrency: 2 },
    );

    const cleanName = cleanProductName({
      url: normalizedUrl,
      siteName,
      rawTitle,
      githubRepo,
      ghApiName: ghInfo?.name,
    });

    const cleanTitleSummary = rawTitle.replace(/^GitHub\s*[-–—:]\s*[^:]+:\s*/i, "").trim();
    const combinedDesc =
      rawDesc || ghInfo?.description || cleanTitleSummary || `${cleanName} — AI tool & resource.`;
    const heuristics = inferHeuristics(
      `${cleanName} ${rawTitle} ${combinedDesc} ${(ghInfo?.topics ?? []).join(" ")}`,
      githubRepo,
    );

    const aiPatch = yield* Effect.promise(() =>
      tryAiEnrich({
        url: normalizedUrl,
        title: rawTitle,
        description: combinedDesc,
        githubRepo,
      }),
    );

    const mergedTags = Array.from(
      new Set([
        ...(aiPatch?.tags ?? []),
        ...(ghInfo?.topics ?? []).slice(0, 4),
        ...heuristics.tags,
      ]),
    ).slice(0, 8);

    return {
      url: rawUrl,
      normalizedUrl,
      name: (aiPatch?.name || cleanName).slice(0, 80),
      tagline: (aiPatch?.tagline || combinedDesc).slice(0, 150),
      taglineEn: (aiPatch?.taglineEn || combinedDesc).slice(0, 150),
      description: (aiPatch?.description || combinedDesc).slice(0, 1000),
      descriptionEn: (aiPatch?.descriptionEn || combinedDesc).slice(0, 1000),
      iconUrl,
      suggestedCategorySlug: aiPatch?.suggestedCategorySlug || heuristics.categorySlug,
      resourceType: heuristics.resourceType,
      pricing: heuristics.pricing,
      tags: mergedTags,
      platforms: heuristics.platforms,
      openSource: heuristics.openSource,
      mcpSupport: heuristics.mcpSupport,
      apiAvailable: heuristics.apiAvailable,
      localFirst: heuristics.localFirst,
      githubRepo,
      githubStars: Number(ghInfo?.stargazers_count ?? 0),
      license:
        ghInfo?.license?.spdx_id && ghInfo.license.spdx_id !== "NOASSERTION"
          ? ghInfo.license.spdx_id
          : null,
      llmsTxtUrl: llmsCheck,
      aiEnhanced: Boolean(aiPatch),
    };
  });
}
