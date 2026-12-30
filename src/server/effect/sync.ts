import { Effect } from "effect";
import { type DbContext, getDbContext, sqlVectorExpr, toSqlBool } from "~/db";
import { ensureSeeded, rebuildFtsIndex } from "~/db/seed";
import { buildToolEmbeddingText, computeLocalVector, serializeVectorLiteral } from "~/db/vectors";
import type { DataSourceKind, PricingTier, ResourceType, SyncRunDTO } from "~/lib/types";
import { getRuntimeEnv } from "../runtime-env";
import {
  type AiCuratedResult,
  curateCandidateWithAi,
  isLowSignalGitHubRepo,
  isQuantizedOrNoisyHfModel,
  isTrustedOpenRouterVendor,
  probeCoverImageEffect,
} from "./curate";
import { SyncSourceError } from "./errors";
import { normalizePublicUrl, safeFetchEffect } from "./url-guard";

interface SyncStats {
  fetched: number;
  added: number;
  updated: number;
  failed: number;
  message: string;
}

interface SourceConfig {
  autoApprove?: boolean;
  autoApproveMinStars?: number;
  trustedVendorsOnly?: boolean;
  topics?: string[];
  discoverLimit?: number;
  minStars?: number;
  limit?: number;
  modelLimit?: number;
  spaceLimit?: number;
  minTrendingScore?: number;
  minPoints?: number;
  batchSize?: number;
  concurrency?: number;
}

async function resolveCtx(override?: DbContext): Promise<DbContext> {
  if (override) return override;
  const ctx = await getDbContext();
  await ensureSeeded(ctx);
  return ctx;
}

function makeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `item-${Date.now().toString(36)}`
  );
}

function parseConfig(raw: unknown): SourceConfig {
  if (typeof raw !== "string" || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SourceConfig) : {};
  } catch {
    return {};
  }
}

async function loadCategoryIdMap(ctx: DbContext): Promise<Map<string, number>> {
  const res = await ctx.client.execute("SELECT id, slug FROM categories");
  const map = new Map<string, number>();
  for (const r of res.rows) {
    map.set(String(r.slug), Number(r.id));
  }
  return map;
}

/**
 * Deterministic bilingual AI classifier so newly ingested items from GitHub,
 * Hugging Face, and Hacker News land in the right category automatically.
 */
function classifyIngestedTool(text: string): {
  categorySlug: string;
  resourceType: ResourceType;
  mcpSupport: boolean;
  localFirst: boolean;
} {
  const lower = text.toLowerCase();
  const mcpSupport = /\b(mcp|model[- ]?context[- ]?protocol)\b/.test(lower);
  const localFirst = /\b(local|ollama|gguf|mlx|llama\.cpp|self[- ]?host|offline|vllm)\b/.test(
    lower,
  );

  if (mcpSupport) {
    return { categorySlug: "mcp-ecosystem", resourceType: "mcp", mcpSupport: true, localFirst };
  }
  if (/\b(coding|code editor|ide|copilot|codex|cursor|swe|debugger|refactor)\b/.test(lower)) {
    return { categorySlug: "coding-agents", resourceType: "agent", mcpSupport, localFirst };
  }
  if (
    /\b(agent framework|multi[- ]?agent|orchestrat|workflow|langgraph|autogen|crew)\b/.test(lower)
  ) {
    return { categorySlug: "agent-frameworks", resourceType: "framework", mcpSupport, localFirst };
  }
  if (
    /\b(ollama|vllm|inference|quantiz|gguf|mlx|runtime|router|gateway|sqlite|vector db)\b/.test(
      lower,
    )
  ) {
    return { categorySlug: "local-infra", resourceType: "infra", mcpSupport, localFirst: true };
  }
  if (
    /\b(text-to-image|image-to-image|diffusion|flux|comfy|svg|design|figma|canvas|pixel art)\b/.test(
      lower,
    )
  ) {
    return { categorySlug: "image-design", resourceType: "app", mcpSupport, localFirst };
  }
  if (/\b(text-to-video|image-to-video|video|motion|avatar|animation|remotion)\b/.test(lower)) {
    return { categorySlug: "video-motion", resourceType: "app", mcpSupport, localFirst };
  }
  if (
    /\b(text-to-speech|automatic-speech-recognition|tts|stt|voice|audio|music|whisper)\b/.test(
      lower,
    )
  ) {
    return { categorySlug: "audio-voice", resourceType: "app", mcpSupport, localFirst };
  }
  if (
    /\b(rag|search|research|paper|arxiv|leaderboard|eval|benchmark|wiki|knowledge)\b/.test(lower)
  ) {
    return { categorySlug: "research-knowledge", resourceType: "app", mcpSupport, localFirst };
  }
  if (/\b(meeting|notes|dictation|slides|writing|markdown|productivity)\b/.test(lower)) {
    return { categorySlug: "writing-productivity", resourceType: "app", mcpSupport, localFirst };
  }
  return { categorySlug: "models-chat", resourceType: "model", mcpSupport, localFirst };
}

async function findExistingToolId(
  ctx: DbContext,
  url: string,
  sourceName: string,
  sourceExternalId: string,
  githubRepo?: string | null,
): Promise<number | null> {
  const normalizedUrl = normalizePublicUrl(url);
  const dup = await ctx.client.execute({
    sql: `SELECT id FROM tools
          WHERE url = ?
             OR (source_name = ? AND source_external_id = ?)
             ${githubRepo ? "OR github_repo = ?" : ""}
          LIMIT 1`,
    args: githubRepo
      ? [normalizedUrl, sourceName, sourceExternalId, githubRepo]
      : [normalizedUrl, sourceName, sourceExternalId],
  });
  return dup.rows.length > 0 ? Number(dup.rows[0].id) : null;
}

function shouldRejectByAi(draft: AiCuratedResult | null): boolean {
  if (!draft) return false;
  return !draft.isRealTool || draft.qualityScore < 65;
}

async function upsertIngestedTool(
  ctx: DbContext,
  catMap: Map<string, number>,
  item: {
    slug: string;
    name: string;
    tagline: string;
    taglineEn: string;
    description: string;
    descriptionEn: string;
    url: string;
    iconUrl?: string | null;
    coverUrl?: string | null;
    categorySlug: string;
    resourceType: ResourceType;
    pricing: PricingTier;
    tags: string[];
    platforms: string[];
    capabilities: string[];
    openSource: boolean;
    mcpSupport: boolean;
    apiAvailable: boolean;
    localFirst: boolean;
    chineseFriendly?: boolean;
    githubRepo?: string | null;
    githubStars?: number;
    license?: string | null;
    installCommand?: string | null;
    docsUrl?: string | null;
    status: "approved" | "pending";
    sourceName: string;
    sourceExternalId: string;
  },
): Promise<"added" | "updated"> {
  const normalizedUrl = normalizePublicUrl(item.url);
  const existingId = await findExistingToolId(
    ctx,
    normalizedUrl,
    item.sourceName,
    item.sourceExternalId,
    item.githubRepo,
  );

  const now = new Date().toISOString();
  if (existingId !== null) {
    await ctx.client.execute({
      sql: `UPDATE tools
            SET github_stars = MAX(github_stars, ?),
                license = COALESCE(?, license),
                icon_url = COALESCE(icon_url, ?),
                cover_url = COALESCE(cover_url, ?),
                install_command = COALESCE(install_command, ?),
                updated_at = ?
            WHERE id = ?`,
      args: [
        item.githubStars ?? 0,
        item.license ?? null,
        item.iconUrl ?? null,
        item.coverUrl ?? null,
        item.installCommand ?? null,
        now,
        existingId,
      ],
    });
    return "updated";
  }

  const categoryId = catMap.get(item.categorySlug) ?? catMap.get("models-chat") ?? 1;
  const vec = serializeVectorLiteral(
    computeLocalVector(
      buildToolEmbeddingText({
        name: item.name,
        tagline: item.tagline,
        taglineEn: item.taglineEn,
        description: item.description,
        descriptionEn: item.descriptionEn,
        categorySlug: item.categorySlug,
        resourceType: item.resourceType,
        pricing: item.pricing,
        tags: item.tags,
        platforms: item.platforms,
        capabilities: item.capabilities,
        openSource: item.openSource,
        mcpSupport: item.mcpSupport,
        localFirst: item.localFirst,
        chineseFriendly: item.chineseFriendly,
      }),
    ),
  );

  await ctx.client.execute({
    sql: `INSERT OR IGNORE INTO tools (
            slug, name, tagline, tagline_en, description, description_en, url, icon_url, cover_url,
            category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
            open_source, mcp_support, api_available, local_first, chinese_friendly,
            github_repo, github_stars, license, install_command, docs_url,
            status, featured, source_name, source_external_id, health_status,
            vec_local, created_at, updated_at
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, 0, ?, ?, 'healthy',
            ${sqlVectorExpr(ctx)}, ?, ?
          )`,
    args: [
      item.slug,
      item.name.slice(0, 80),
      item.tagline.slice(0, 160),
      item.taglineEn.slice(0, 160),
      item.description.slice(0, 1000),
      item.descriptionEn.slice(0, 1000),
      normalizedUrl,
      item.iconUrl ?? null,
      item.coverUrl ?? null,
      categoryId,
      item.resourceType,
      item.pricing,
      JSON.stringify(item.tags.slice(0, 8)),
      JSON.stringify(item.platforms.slice(0, 6)),
      JSON.stringify(item.capabilities.slice(0, 6)),
      toSqlBool(item.openSource),
      toSqlBool(item.mcpSupport),
      toSqlBool(item.apiAvailable),
      toSqlBool(item.localFirst),
      toSqlBool(item.chineseFriendly),
      item.githubRepo ?? null,
      item.githubStars ?? 0,
      item.license ?? null,
      item.installCommand ?? null,
      item.docsUrl ?? null,
      item.status,
      item.sourceName,
      item.sourceExternalId,
      vec,
      now,
      now,
    ],
  });
  return "added";
}

function resolveModelPricing(isFree: boolean, isOpen: boolean): PricingTier {
  if (isFree) return "free";
  if (isOpen) return "open-source";
  return "paid";
}

function classifyHttpHealth(status: number, latencyMs: number): "healthy" | "degraded" {
  const isReachable = status < 400 || status === 401 || status === 403 || status === 405;
  if (!isReachable || latencyMs > 3000) return "degraded";
  return "healthy";
}

/**
 * Adapter 1: Refreshes GitHub stars/license for tracked repos AND discovers
 * high-star repos across multiple AI topics with smart classification.
 */
function syncGitHubEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const token = getRuntimeEnv("GITHUB_TOKEN");
    const headers: Record<string, string> = {
      accept: "application/vnd.github+json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };

    const catMap = yield* Effect.promise(() => loadCategoryIdMap(ctx));
    const repoRefreshLimit = ctx.dialect === "d1" ? 6 : 12;
    const tracked = yield* Effect.tryPromise({
      try: () =>
        ctx.client.execute({
          sql: "SELECT id, github_repo FROM tools WHERE github_repo IS NOT NULL AND github_repo != '' ORDER BY updated_at ASC LIMIT ?",
          args: [repoRefreshLimit],
        }),
      catch: (e) =>
        new SyncSourceError({
          sourceSlug: "github-sync",
          message: e instanceof Error ? e.message : "Failed querying tracked GitHub repos",
        }),
    });

    let fetched = 0;
    let updated = 0;
    let added = 0;
    let failed = 0;
    let rateLimited = false;

    // 1. Refresh stars sequentially in small batches with immediate halt on GitHub 403 rate limit
    for (const row of tracked.rows) {
      if (rateLimited) break;
      const repo = String(row.github_repo);
      const id = Number(row.id);
      fetched += 1;

      const probe = yield* safeFetchEffect(`https://api.github.com/repos/${repo}`, {
        headers,
        timeoutMs: 6000,
        maxBytes: 64 * 1024,
        retries: 0,
      }).pipe(Effect.either);

      if (probe._tag === "Left") {
        if (probe.left._tag === "UpstreamRateLimitError") {
          rateLimited = true;
          break;
        }
        failed += 1;
        continue;
      }

      const res = probe.right;
      if (res.status === 403 && res.bodyText.toLowerCase().includes("rate limit")) {
        rateLimited = true;
        break;
      }
      if (!res.ok) {
        failed += 1;
        continue;
      }

      try {
        const json = JSON.parse(res.bodyText) as {
          stargazers_count?: number;
          license?: { spdx_id?: string } | null;
        };
        const stars = Number(json.stargazers_count ?? 0);
        const license =
          json.license?.spdx_id && json.license.spdx_id !== "NOASSERTION"
            ? json.license.spdx_id
            : null;
        yield* Effect.promise(() =>
          ctx.client.execute({
            sql: "UPDATE tools SET github_stars = ?, license = COALESCE(?, license), updated_at = ? WHERE id = ?",
            args: [stars, license, new Date().toISOString(), id],
          }),
        );
        updated += 1;
      } catch {
        failed += 1;
      }
    }

    // 2. Discover trending AI repos across multiple topics with AI editorial curation & cover probing
    const topics = config.topics ?? ["mcp-server", "ai-agent", "coding-agent", "local-llm"];
    const minStars = config.minStars ?? 5000;
    const perTopic = config.discoverLimit ?? 5;
    const autoApproveMinStars = config.autoApproveMinStars ?? 10000;
    let aiBudget = ctx.dialect === "d1" ? 4 : 8;
    let coverBudget = ctx.dialect === "d1" ? 3 : 6;
    let aiCuratedCount = 0;
    let aiRejectedCount = 0;

    const searchResponses = yield* Effect.all(
      topics.map((topic) =>
        safeFetchEffect(
          `https://api.github.com/search/repositories?q=topic:${encodeURIComponent(topic)}+stars:>${minStars}+archived:false&sort=updated&order=desc&per_page=${perTopic}`,
          { headers, timeoutMs: 7000, maxBytes: 160 * 1024, retries: 1 },
        ).pipe(
          Effect.map((r) => ({ topic, res: r })),
          Effect.catchAll(() => Effect.succeed({ topic, res: null })),
        ),
      ),
      { concurrency: 2 },
    );

    for (const { topic, res } of searchResponses) {
      if (!res?.ok) continue;
      try {
        const payload = JSON.parse(res.bodyText) as {
          items?: Array<{
            id: number;
            name: string;
            full_name: string;
            html_url: string;
            homepage?: string | null;
            description?: string | null;
            stargazers_count?: number;
            archived?: boolean;
            license?: { spdx_id?: string } | null;
            topics?: string[];
          }>;
        };

        for (const repo of payload.items ?? []) {
          fetched += 1;
          const stars = Number(repo.stargazers_count ?? 0);
          const desc = (repo.description || "").trim();
          if (
            isLowSignalGitHubRepo({
              name: repo.name,
              fullName: repo.full_name,
              description: desc,
              topics: repo.topics,
              archived: repo.archived,
            })
          ) {
            continue;
          }

          const targetUrl = repo.homepage?.startsWith("http") ? repo.homepage : repo.html_url;
          const cls = classifyIngestedTool(
            `${repo.name} ${desc} ${topic} ${(repo.topics ?? []).join(" ")}`,
          );
          const tags = Array.from(
            new Set([topic, "open-source", ...(repo.topics ?? []).slice(0, 4)]),
          );

          const existingId = yield* Effect.promise(() =>
            findExistingToolId(ctx, targetUrl, "github-sync", String(repo.id), repo.full_name),
          );

          let aiDraft: AiCuratedResult | null = null;
          if (existingId === null) {
            if (aiBudget <= 0) {
              // Defer remaining unseen candidates to the next scheduled sync tick so 100% are AI-curated
              continue;
            }
            aiBudget -= 1;
            aiDraft = yield* Effect.promise(() =>
              curateCandidateWithAi({
                sourceName: "github-sync",
                name: repo.name,
                url: targetUrl,
                rawDescription: desc,
                tags,
                githubStars: stars,
                suggestedCategorySlug: cls.categorySlug,
                suggestedResourceType: cls.resourceType,
              }),
            );
            if (shouldRejectByAi(aiDraft)) {
              aiRejectedCount += 1;
              continue;
            }
            if (aiDraft) aiCuratedCount += 1;
          }

          const aiPassedAutoBar = aiDraft ? aiDraft.isRealTool && aiDraft.qualityScore >= 78 : true;
          const shouldApprove =
            Boolean(config.autoApprove) && stars >= autoApproveMinStars && aiPassedAutoBar;

          let coverUrl: string | null = null;
          if (
            existingId === null &&
            shouldApprove &&
            coverBudget > 0 &&
            targetUrl !== repo.html_url
          ) {
            coverBudget -= 1;
            coverUrl = yield* probeCoverImageEffect(targetUrl);
          }

          const outcome = yield* Effect.promise(() =>
            upsertIngestedTool(ctx, catMap, {
              slug: makeSlug(`gh-${repo.name}-${repo.id}`),
              name: aiDraft?.name ?? repo.name,
              tagline: aiDraft?.tagline ?? desc,
              taglineEn: aiDraft?.taglineEn ?? desc,
              description: aiDraft?.description ?? desc,
              descriptionEn: aiDraft?.descriptionEn ?? desc,
              url: targetUrl,
              coverUrl,
              categorySlug: aiDraft?.categorySlug ?? cls.categorySlug,
              resourceType: aiDraft?.resourceType ?? cls.resourceType,
              pricing: "open-source",
              tags,
              platforms: ["cli", "web"],
              capabilities: [
                "open-source",
                ...(cls.mcpSupport ? ["mcp-native"] : []),
                ...(cls.localFirst ? ["local-deploy"] : []),
              ],
              openSource: true,
              mcpSupport: cls.mcpSupport,
              apiAvailable: true,
              localFirst: cls.localFirst,
              chineseFriendly: aiDraft?.chineseFriendly ?? false,
              githubRepo: repo.full_name,
              githubStars: stars,
              license:
                repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION"
                  ? repo.license.spdx_id
                  : null,
              docsUrl: repo.html_url,
              status: shouldApprove ? "approved" : "pending",
              sourceName: "github-sync",
              sourceExternalId: String(repo.id),
            }),
          );
          if (outcome === "added") added += 1;
          else updated += 1;
        }
      } catch {
        failed += 1;
      }
    }

    return {
      fetched,
      added,
      updated,
      failed,
      message: `GitHub: updated ${updated}, added ${added} (AI curated ${aiCuratedCount}, rejected ${aiRejectedCount})${
        rateLimited ? " (rate limit reached; set GITHUB_TOKEN for higher quota)" : ""
      }`,
    };
  });
}

/**
 * Adapter 2: Syncs active servers from the Official MCP Registry (2025-12-11 schema),
 * extracting title, icon, remote Streamable HTTP endpoint, and install snippet.
 */
function syncMcpRegistryEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const limit = config.limit ?? 15;
    const res = yield* safeFetchEffect(
      `https://registry.modelcontextprotocol.io/v0/servers?limit=${limit}`,
      { timeoutMs: 8000, maxBytes: 384 * 1024, retries: 1 },
    ).pipe(
      Effect.mapError(
        (e) =>
          new SyncSourceError({
            sourceSlug: "mcp-registry",
            message: "message" in e ? e.message : "Failed reaching MCP Registry",
          }),
      ),
    );

    if (!res.ok) {
      return yield* new SyncSourceError({
        sourceSlug: "mcp-registry",
        message: `MCP Registry returned HTTP ${res.status}`,
      });
    }

    const catMap = yield* Effect.promise(() => loadCategoryIdMap(ctx));
    const parsed = JSON.parse(res.bodyText) as {
      servers?: Array<{
        server?: {
          name?: string;
          title?: string;
          description?: string;
          websiteUrl?: string;
          icons?: Array<{ src?: string }>;
          remotes?: Array<{ type?: string; url?: string }>;
          repository?: { url?: string };
        };
        _meta?: {
          "io.modelcontextprotocol.registry/official"?: { status?: string };
        };
      }>;
    };

    let fetched = 0;
    let added = 0;
    let updated = 0;
    let failed = 0;
    let aiBudget = ctx.dialect === "d1" ? 2 : 4;

    for (const entry of parsed.servers ?? []) {
      const s = entry.server;
      if (!s) continue;
      fetched += 1;

      const officialStatus = entry._meta?.["io.modelcontextprotocol.registry/official"]?.status;
      if (officialStatus && officialStatus !== "active") continue;

      const remoteUrl = s.remotes?.find((r) => r.url?.startsWith("http"))?.url;
      const rawUrl = s.websiteUrl || s.repository?.url || remoteUrl;
      if (!rawUrl?.startsWith("http")) continue;

      try {
        const shortId = s.name?.split("/").pop() || s.name || "mcp-server";
        const displayName = (s.title || shortId).trim().slice(0, 70);
        const desc = (s.description || `Official MCP Registry server: ${s.name}`).trim();
        const ghMatch = (s.repository?.url ?? "").match(/github\.com\/([^/]+\/[^/]+)/i);
        const ghRepo = ghMatch?.[1]?.replace(/\.git$/, "") ?? null;
        const iconUrl = s.icons?.find((ic) => ic.src?.startsWith("http"))?.src ?? null;
        const installCommand = remoteUrl
          ? `claude mcp add --transport http ${makeSlug(shortId)} ${remoteUrl}`
          : null;
        const extId = s.name ?? rawUrl;
        const existingId = yield* Effect.promise(() =>
          findExistingToolId(ctx, rawUrl, "mcp-registry", extId, ghRepo),
        );

        let aiDraft: AiCuratedResult | null = null;
        if (existingId === null && aiBudget > 0) {
          aiBudget -= 1;
          aiDraft = yield* Effect.promise(() =>
            curateCandidateWithAi({
              sourceName: "mcp-registry",
              name: displayName,
              url: rawUrl,
              rawDescription: desc,
              tags: ["mcp", "official-registry"],
              suggestedCategorySlug: "mcp-ecosystem",
              suggestedResourceType: "mcp",
            }),
          );
          if (shouldRejectByAi(aiDraft)) continue;
        }

        const outcome = yield* Effect.promise(() =>
          upsertIngestedTool(ctx, catMap, {
            slug: makeSlug(`mcp-${s.name ?? displayName}`),
            name: aiDraft?.name ?? displayName,
            tagline: aiDraft?.tagline ?? desc,
            taglineEn: aiDraft?.taglineEn ?? desc,
            description: aiDraft?.description ?? desc,
            descriptionEn: aiDraft?.descriptionEn ?? desc,
            url: rawUrl,
            iconUrl,
            categorySlug: "mcp-ecosystem",
            resourceType: "mcp",
            pricing: ghRepo ? "open-source" : "freemium",
            tags: ["mcp", "official-registry", ...(remoteUrl ? ["remote-mcp"] : [])],
            platforms: ["api", "ide", "cli"],
            capabilities: ["mcp-native", ...(remoteUrl ? ["streamable-http"] : [])],
            openSource: Boolean(ghRepo),
            mcpSupport: true,
            apiAvailable: true,
            localFirst: !remoteUrl,
            githubRepo: ghRepo,
            installCommand,
            status: config.autoApprove ? "approved" : "pending",
            sourceName: "mcp-registry",
            sourceExternalId: s.name ?? rawUrl,
          }),
        );
        if (outcome === "added") added += 1;
        else updated += 1;
      } catch {
        failed += 1;
      }
    }

    return {
      fetched,
      added,
      updated,
      failed,
      message: `MCP Registry: inspected ${fetched} servers, added ${added}, updated ${updated}`,
    };
  });
}

/**
 * Adapter 3: Syncs newest flagship models from OpenRouter's live catalog API,
 * capturing open-weights flag, context length, multimodal capabilities, and pricing.
 */
function syncOpenRouterEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const res = yield* safeFetchEffect("https://openrouter.ai/api/v1/models", {
      timeoutMs: 9000,
      maxBytes: 1024 * 1024,
      retries: 1,
    }).pipe(
      Effect.mapError(
        (e) =>
          new SyncSourceError({
            sourceSlug: "openrouter-models",
            message: "message" in e ? e.message : "Failed reaching OpenRouter models API",
          }),
      ),
    );

    if (!res.ok) {
      return yield* new SyncSourceError({
        sourceSlug: "openrouter-models",
        message: `OpenRouter returned HTTP ${res.status}`,
      });
    }

    const catMap = yield* Effect.promise(() => loadCategoryIdMap(ctx));
    const parsed = JSON.parse(res.bodyText) as {
      data?: Array<{
        id: string;
        name: string;
        description?: string;
        created?: number;
        context_length?: number;
        is_open_weight?: boolean;
        architecture?: { input_modalities?: string[]; output_modalities?: string[] };
        pricing?: { prompt?: string };
      }>;
    };

    const limit = config.limit ?? 12;
    const trustedOnly = config.trustedVendorsOnly !== false;
    const models = (parsed.data ?? [])
      .filter((m) => {
        if (!m.id || !m.name || m.id.includes(":") || m.id.startsWith("~")) return false;
        if (trustedOnly) return isTrustedOpenRouterVendor(m.id);
        return true;
      })
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .slice(0, limit);

    let added = 0;
    let updated = 0;
    let failed = 0;
    let aiBudget = ctx.dialect === "d1" ? 4 : 8;
    let aiCuratedCount = 0;

    for (const m of models) {
      try {
        const modelUrl = `https://openrouter.ai/${m.id}`;
        const existingId = yield* Effect.promise(() =>
          findExistingToolId(ctx, modelUrl, "openrouter-models", m.id),
        );

        const ctxLabel = m.context_length
          ? `${Math.round(m.context_length / 1000)}K ctx`
          : "LLM API";
        const isFree = m.pricing?.prompt === "0";
        const isOpen = Boolean(m.is_open_weight);
        const modalities = m.architecture?.input_modalities ?? [];
        const tags = Array.from(
          new Set([
            "llm",
            "openrouter",
            "api",
            ...(isOpen ? ["open-weights"] : []),
            ...(modalities.includes("image") ? ["vision"] : []),
            ...(modalities.includes("video") ? ["video"] : []),
          ]),
        );

        const rawDesc = (
          m.description || `${m.name} (${ctxLabel}) hosted on OpenRouter unified API.`
        ).trim();
        const fallbackTagline = `${m.name} · ${ctxLabel}${isOpen ? " · Open Weights" : ""}`;
        const trustedVendor = isTrustedOpenRouterVendor(m.id);

        let aiDraft: AiCuratedResult | null = null;
        if (existingId === null) {
          if (aiBudget <= 0) {
            // Defer remaining unseen models to the next 6-hour tick so 100% get AI Chinese copy
            continue;
          }
          aiBudget -= 1;
          aiDraft = yield* Effect.promise(() =>
            curateCandidateWithAi({
              sourceName: "openrouter-models",
              name: m.name,
              url: modelUrl,
              rawDescription: rawDesc,
              tags,
              suggestedCategorySlug: "models-chat",
              suggestedResourceType: "model",
            }),
          );
          if (shouldRejectByAi(aiDraft)) {
            continue;
          }
          if (aiDraft) aiCuratedCount += 1;
        }

        const aiPassedBar = aiDraft ? aiDraft.isRealTool && aiDraft.qualityScore >= 75 : true;
        const shouldApprove = Boolean(config.autoApprove) && trustedVendor && aiPassedBar;

        const outcome = yield* Effect.promise(() =>
          upsertIngestedTool(ctx, catMap, {
            slug: makeSlug(`or-${m.id}`),
            name: (aiDraft?.name ?? m.name).slice(0, 75),
            tagline: aiDraft?.tagline ?? fallbackTagline,
            taglineEn: aiDraft?.taglineEn ?? fallbackTagline,
            description: aiDraft?.description ?? rawDesc,
            descriptionEn: aiDraft?.descriptionEn ?? rawDesc,
            url: modelUrl,
            categorySlug: aiDraft?.categorySlug ?? "models-chat",
            resourceType: "model",
            pricing: resolveModelPricing(isFree, isOpen),
            tags,
            platforms: ["web", "api"],
            capabilities: ["api-compatible", ...(isOpen ? ["open-weights"] : [])],
            openSource: isOpen,
            mcpSupport: false,
            apiAvailable: true,
            localFirst: isOpen,
            chineseFriendly:
              aiDraft?.chineseFriendly ||
              /qwen|deepseek|kimi|glm|moonshot|minimax|zhipu|tencent|hunyuan/i.test(m.name),
            status: shouldApprove ? "approved" : "pending",
            sourceName: "openrouter-models",
            sourceExternalId: m.id,
          }),
        );
        if (outcome === "added") added += 1;
        else updated += 1;
      } catch {
        failed += 1;
      }
    }

    return {
      fetched: models.length,
      added,
      updated,
      failed,
      message: `OpenRouter: synced ${models.length} flagship models (added ${added}, updated ${updated}, AI curated ${aiCuratedCount})`,
    };
  });
}

/**
 * Adapter 4: Syncs live trending open-weights models and interactive Spaces
 * directly from Hugging Face's public REST API (zero key needed).
 */
function syncHuggingFaceEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const modelLimit = config.modelLimit ?? 8;
    const spaceLimit = config.spaceLimit ?? 4;
    const minScore = config.minTrendingScore ?? 100;

    const [modelsRes, spacesRes] = yield* Effect.all(
      [
        safeFetchEffect(
          `https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=${modelLimit}`,
          { timeoutMs: 8000, maxBytes: 256 * 1024, retries: 1 },
        ).pipe(Effect.catchAll(() => Effect.succeed(null))),
        safeFetchEffect(
          `https://huggingface.co/api/spaces?sort=trendingScore&direction=-1&limit=${spaceLimit}`,
          { timeoutMs: 8000, maxBytes: 128 * 1024, retries: 1 },
        ).pipe(Effect.catchAll(() => Effect.succeed(null))),
      ],
      { concurrency: 2 },
    );

    if (!modelsRes?.ok && !spacesRes?.ok) {
      return yield* new SyncSourceError({
        sourceSlug: "huggingface-trending",
        message: "Failed reaching Hugging Face trending APIs",
      });
    }

    const catMap = yield* Effect.promise(() => loadCategoryIdMap(ctx));
    let fetched = 0;
    let added = 0;
    let updated = 0;
    let failed = 0;

    if (modelsRes?.ok) {
      try {
        const models = JSON.parse(modelsRes.bodyText) as Array<{
          id: string;
          likes?: number;
          downloads?: number;
          trendingScore?: number;
          pipeline_tag?: string;
          tags?: string[];
        }>;

        for (const m of models) {
          fetched += 1;
          // Skip raw community quantizations (GGUF/AWQ/GPTQ/EXL2/MLX) that clutter a tool directory
          if (isQuantizedOrNoisyHfModel(m.id)) {
            continue;
          }
          const score = Number(m.trendingScore ?? 0);
          const pipeline = m.pipeline_tag ?? "text-generation";
          const licenseTag = (m.tags ?? []).find((t) => t.startsWith("license:"));
          const license = licenseTag ? licenseTag.slice("license:".length).toUpperCase() : null;
          const cleanTags = (m.tags ?? []).filter((t) => !t.startsWith("arxiv:"));
          const isGeneralLlm = pipeline === "text-generation" || pipeline === "image-text-to-text";
          const cls = isGeneralLlm
            ? {
                categorySlug: "models-chat",
                resourceType: "model" as ResourceType,
                mcpSupport: false,
                localFirst: true,
              }
            : classifyIngestedTool(`${m.id} ${pipeline} ${cleanTags.join(" ")}`);
          const shortName = m.id.split("/").pop() || m.id;
          const desc = `Trending open-weights model on Hugging Face (${m.id}) · ${pipeline} · ${(m.likes ?? 0).toLocaleString()} likes.`;

          const outcome = yield* Effect.promise(() =>
            upsertIngestedTool(ctx, catMap, {
              slug: makeSlug(`hf-model-${m.id}`),
              name: shortName,
              tagline: `${m.id} — Hugging Face 热门开源模型 (${pipeline})`,
              taglineEn: `${m.id} — Trending open-weights model (${pipeline})`,
              description: desc,
              descriptionEn: desc,
              url: `https://huggingface.co/${m.id}`,
              categorySlug: cls.categorySlug,
              resourceType: "model",
              pricing: "open-source",
              tags: Array.from(new Set(["huggingface", "open-weights", pipeline])).slice(0, 6),
              platforms: ["local", "api", "web"],
              capabilities: ["open-weights", "local-deploy"],
              openSource: true,
              mcpSupport: false,
              apiAvailable: true,
              localFirst: true,
              chineseFriendly: /qwen|deepseek|glm|kimi|baichuan|intern/i.test(m.id),
              license,
              status: config.autoApprove && score >= minScore ? "approved" : "pending",
              sourceName: "huggingface-trending",
              sourceExternalId: `model:${m.id}`,
            }),
          );
          if (outcome === "added") added += 1;
          else updated += 1;
        }
      } catch {
        failed += 1;
      }
    }

    if (spacesRes?.ok) {
      try {
        const spaces = JSON.parse(spacesRes.bodyText) as Array<{
          id: string;
          likes?: number;
          trendingScore?: number;
          sdk?: string;
        }>;
        for (const sp of spaces) {
          fetched += 1;
          const score = Number(sp.trendingScore ?? 0);
          const shortName = sp.id.split("/").pop() || sp.id;
          const cls = classifyIngestedTool(`${sp.id} space demo`);
          const desc = `Trending interactive AI Space on Hugging Face (${sp.id}) · ${(sp.likes ?? 0).toLocaleString()} likes.`;

          const outcome = yield* Effect.promise(() =>
            upsertIngestedTool(ctx, catMap, {
              slug: makeSlug(`hf-space-${sp.id}`),
              name: shortName,
              tagline: `${sp.id} — Hugging Face 热门交互 Space`,
              taglineEn: `${sp.id} — Trending Hugging Face Space`,
              description: desc,
              descriptionEn: desc,
              url: `https://huggingface.co/spaces/${sp.id}`,
              categorySlug: cls.categorySlug,
              resourceType: "app",
              pricing: "free",
              tags: ["huggingface", "space", ...(sp.sdk ? [sp.sdk] : [])],
              platforms: ["web"],
              capabilities: ["interactive-demo"],
              openSource: true,
              mcpSupport: false,
              apiAvailable: false,
              localFirst: false,
              status: config.autoApprove && score >= minScore ? "approved" : "pending",
              sourceName: "huggingface-trending",
              sourceExternalId: `space:${sp.id}`,
            }),
          );
          if (outcome === "added") added += 1;
          else updated += 1;
        }
      } catch {
        failed += 1;
      }
    }

    return {
      fetched,
      added,
      updated,
      failed,
      message: `Hugging Face: synced ${fetched} trending models & spaces (added ${added}, updated ${updated})`,
    };
  });
}

/**
 * Adapter 5: Discovers high-signal developer AI launches from Hacker News Show HN
 * via Algolia's free public API (defaults to pending queue for editorial review).
 */
function syncHnShowAiEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const limit = config.limit ?? 8;
    const minPoints = config.minPoints ?? 80;
    const res = yield* safeFetchEffect(
      `https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&query=AI&numericFilters=points>${minPoints}&hitsPerPage=${limit}`,
      { timeoutMs: 7000, maxBytes: 192 * 1024, retries: 1 },
    ).pipe(
      Effect.mapError(
        (e) =>
          new SyncSourceError({
            sourceSlug: "hn-show-ai",
            message: "message" in e ? e.message : "Failed reaching HN Algolia API",
          }),
      ),
    );

    if (!res.ok) {
      return yield* new SyncSourceError({
        sourceSlug: "hn-show-ai",
        message: `HN Algolia API returned HTTP ${res.status}`,
      });
    }

    const catMap = yield* Effect.promise(() => loadCategoryIdMap(ctx));
    const parsed = JSON.parse(res.bodyText) as {
      hits?: Array<{
        objectID: string;
        title?: string;
        url?: string | null;
        points?: number;
      }>;
    };

    let fetched = 0;
    let added = 0;
    let updated = 0;
    let failed = 0;
    let aiBudget = ctx.dialect === "d1" ? 2 : 4;

    const aiSignalRe =
      /\b(ai|llm|llms|gpt|claude|gemini|deepseek|qwen|agent|agents|mcp|model|models|rag|inference|diffusion|embedding|vector|copilot|ollama|neural|whisper|tts)\b/i;

    for (const hit of parsed.hits ?? []) {
      fetched += 1;
      if (!hit.url?.startsWith("http") || !hit.title) continue;
      if (hit.url.endsWith(".pdf")) continue;
      if (!aiSignalRe.test(hit.title)) continue;

      try {
        const hitUrl = hit.url;
        const cleanTitle = hit.title.replace(/^Show HN:\s*/i, "").trim();
        const shortName =
          cleanTitle
            .split(/[:\-–—|]/)[0]
            ?.trim()
            .slice(0, 60) || cleanTitle.slice(0, 60);
        const ghMatch = hitUrl.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
        const ghRepo = ghMatch?.[1]?.replace(/\.git$/, "") ?? null;
        const cls = classifyIngestedTool(cleanTitle);
        const desc = `${cleanTitle} (Featured on Show HN with ${hit.points ?? minPoints} points).`;

        const existingId = yield* Effect.promise(() =>
          findExistingToolId(ctx, hitUrl, "hn-show-ai", hit.objectID, ghRepo),
        );

        let aiDraft: AiCuratedResult | null = null;
        if (existingId === null && aiBudget > 0) {
          aiBudget -= 1;
          aiDraft = yield* Effect.promise(() =>
            curateCandidateWithAi({
              sourceName: "hn-show-ai",
              name: shortName,
              url: hitUrl,
              rawDescription: desc,
              tags: ["show-hn", "new-launch"],
              suggestedCategorySlug: cls.categorySlug,
              suggestedResourceType: cls.resourceType,
            }),
          );
          if (shouldRejectByAi(aiDraft)) continue;
        }

        const outcome = yield* Effect.promise(() =>
          upsertIngestedTool(ctx, catMap, {
            slug: makeSlug(`hn-${shortName}-${hit.objectID}`),
            name: aiDraft?.name ?? shortName,
            tagline: aiDraft?.tagline ?? cleanTitle.slice(0, 150),
            taglineEn: aiDraft?.taglineEn ?? cleanTitle.slice(0, 150),
            description: aiDraft?.description ?? desc,
            descriptionEn: aiDraft?.descriptionEn ?? desc,
            url: hitUrl,
            categorySlug: aiDraft?.categorySlug ?? cls.categorySlug,
            resourceType: aiDraft?.resourceType ?? cls.resourceType,
            pricing: ghRepo ? "open-source" : "freemium",
            tags: Array.from(
              new Set(["show-hn", "new-launch", ...(ghRepo ? ["open-source"] : [])]),
            ),
            platforms: ["web"],
            capabilities: cls.mcpSupport ? ["mcp-native"] : [],
            openSource: Boolean(ghRepo),
            mcpSupport: cls.mcpSupport,
            apiAvailable: false,
            localFirst: cls.localFirst,
            githubRepo: ghRepo,
            docsUrl: `https://news.ycombinator.com/item?id=${hit.objectID}`,
            status: config.autoApprove ? "approved" : "pending",
            sourceName: "hn-show-ai",
            sourceExternalId: hit.objectID,
          }),
        );
        if (outcome === "added") added += 1;
        else updated += 1;
      } catch {
        failed += 1;
      }
    }

    return {
      fetched,
      added,
      updated,
      failed,
      message: `Show HN AI: inspected ${fetched} launches, added ${added}, updated ${updated}`,
    };
  });
}

/**
 * Adapter 6: Batched SSRF-safe link health, latency, and `/llms.txt` monitor.
 * Caps per-run batch size and `/llms.txt` probes on Cloudflare Workers (`dialect === "d1"`)
 * so scheduled 6-hour runs stay safely inside the Free-tier 50 subrequest ceiling.
 */
function runHealthChecksEffect(
  ctx: DbContext,
  config: SourceConfig,
): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const isWorkersD1 = ctx.dialect === "d1";
    const configuredBatch = config.batchSize ?? 25;
    const batchSize = isWorkersD1 ? Math.min(configuredBatch, 8) : configuredBatch;
    const configuredConcurrency = config.concurrency ?? 5;
    const concurrency = isWorkersD1 ? Math.min(configuredConcurrency, 4) : configuredConcurrency;
    let llmsProbeBudget = isWorkersD1 ? 4 : batchSize;

    const rowsRes = yield* Effect.tryPromise({
      try: () =>
        ctx.client.execute({
          sql: `SELECT id, url, llms_txt_url, health_status, source_name, featured
                FROM tools
                WHERE status = 'approved'
                ORDER BY COALESCE(last_checked_at, '') ASC
                LIMIT ?`,
          args: [batchSize],
        }),
      catch: (e) =>
        new SyncSourceError({
          sourceSlug: "health-check",
          message: e instanceof Error ? e.message : "Failed querying tools for health check",
        }),
    });

    const results = yield* Effect.all(
      rowsRes.rows.map((row) =>
        Effect.gen(function* () {
          const id = Number(row.id);
          const url = String(row.url);
          const existingLlms = row.llms_txt_url ? String(row.llms_txt_url) : null;
          const prevHealth = String(row.health_status ?? "unknown");
          const sourceName = String(row.source_name ?? "curated");
          const isFeatured = Boolean(Number(row.featured ?? 0));

          const probe = yield* safeFetchEffect(url, {
            method: "HEAD",
            timeoutMs: 6000,
            retries: 0,
          }).pipe(
            Effect.catchTag("NetworkFetchError", () =>
              safeFetchEffect(url, {
                method: "GET",
                timeoutMs: 6000,
                maxBytes: 4096,
                retries: 0,
              }),
            ),
            Effect.either,
          );

          const now = new Date().toISOString();
          if (probe._tag === "Right") {
            const r = probe.right;
            const healthStatus = classifyHttpHealth(r.status, r.latencyMs);

            let llmsUrl = existingLlms;
            if (!llmsUrl && llmsProbeBudget > 0) {
              llmsProbeBudget -= 1;
              const origin = new URL(r.finalUrl).origin;
              const llmsProbe = yield* safeFetchEffect(`${origin}/llms.txt`, {
                method: "HEAD",
                timeoutMs: 2500,
                retries: 0,
              }).pipe(Effect.either);
              if (llmsProbe._tag === "Right" && llmsProbe.right.ok) {
                llmsUrl = `${origin}/llms.txt`;
              }
            }

            yield* Effect.promise(() =>
              ctx.client.execute({
                sql: `UPDATE tools
                      SET health_status = ?, http_status = ?, latency_ms = ?,
                          llms_txt_url = COALESCE(?, llms_txt_url), last_checked_at = ?
                      WHERE id = ?`,
                args: [healthStatus, r.status, r.latencyMs, llmsUrl, now, id],
              }),
            );
            return { healthy: true, demoted: false };
          }

          // Auto-demote non-curated, non-featured sites after 2 consecutive failed health checks
          const shouldDemote = prevHealth === "down" && sourceName !== "curated" && !isFeatured;
          yield* Effect.promise(() =>
            ctx.client.execute({
              sql: shouldDemote
                ? "UPDATE tools SET status = 'pending', health_status = 'down', last_checked_at = ? WHERE id = ?"
                : "UPDATE tools SET health_status = 'down', last_checked_at = ? WHERE id = ?",
              args: [now, id],
            }),
          );
          return { healthy: false, demoted: shouldDemote };
        }),
      ),
      { concurrency },
    );

    const updated = results.filter((r) => r.healthy).length;
    const failed = results.length - updated;
    const demoted = results.filter((r) => r.demoted).length;

    return {
      fetched: results.length,
      added: 0,
      updated,
      failed,
      message: `Checked ${results.length} sites: ${updated} reachable, ${failed} unreachable${
        demoted > 0 ? `, auto-demoted ${demoted} dead entries` : ""
      }`,
    };
  });
}

/**
 * Effect Pipeline #2: Dispatches a data-source sync adapter with full `sync_runs`
 * observability, configurable `autoApprove` policy, and `data_sources` status updates.
 */
export function runDataSourceSyncEffect(
  sourceSlugOrKind: string,
  overrideCtx?: DbContext,
  options: { skipFtsRebuild?: boolean } = {},
): Effect.Effect<SyncRunDTO, SyncSourceError> {
  return Effect.gen(function* () {
    const ctx = yield* Effect.promise(() => resolveCtx(overrideCtx));
    const startedMs = performance.now();
    const startedAt = new Date().toISOString();

    const srcRes = yield* Effect.promise(() =>
      ctx.client.execute({
        sql: "SELECT slug, kind, config_json FROM data_sources WHERE slug = ? OR kind = ? LIMIT 1",
        args: [sourceSlugOrKind, sourceSlugOrKind],
      }),
    );
    const srcRow = srcRes.rows[0];
    const slug = srcRow ? String(srcRow.slug) : sourceSlugOrKind;
    const kind = (srcRow ? String(srcRow.kind) : sourceSlugOrKind) as DataSourceKind;
    const config = parseConfig(srcRow?.config_json);

    const runInsert = yield* Effect.promise(() =>
      ctx.client.execute({
        sql: "INSERT INTO sync_runs (source_slug, status, started_at) VALUES (?, 'running', ?) RETURNING id",
        args: [slug, startedAt],
      }),
    );
    const runId = Number(runInsert.rows[0]?.id ?? 0);

    let adapter: Effect.Effect<SyncStats, SyncSourceError>;
    switch (kind) {
      case "github-sync":
        adapter = syncGitHubEffect(ctx, config);
        break;
      case "mcp-registry":
        adapter = syncMcpRegistryEffect(ctx, config);
        break;
      case "openrouter-models":
        adapter = syncOpenRouterEffect(ctx, config);
        break;
      case "huggingface-trending":
        adapter = syncHuggingFaceEffect(ctx, config);
        break;
      case "hn-show-ai":
        adapter = syncHnShowAiEffect(ctx, config);
        break;
      case "health-check":
        adapter = runHealthChecksEffect(ctx, config);
        break;
      default:
        return yield* new SyncSourceError({
          sourceSlug: slug,
          message: `Unknown sync source kind: ${kind}`,
        });
    }

    const outcome = yield* Effect.either(adapter);
    const finishedAt = new Date().toISOString();
    const durationMs = Math.max(1, Math.round(performance.now() - startedMs));

    if (outcome._tag === "Right") {
      const s = outcome.right;
      if (!options.skipFtsRebuild && kind !== "health-check" && s.added + s.updated > 0) {
        yield* Effect.promise(() => rebuildFtsIndex(ctx));
      }
      yield* Effect.promise(() =>
        ctx.client.execute({
          sql: `UPDATE sync_runs
                SET status = 'success', fetched_count = ?, added_count = ?, updated_count = ?,
                    failed_count = ?, duration_ms = ?, message = ?, finished_at = ?
                WHERE id = ?`,
          args: [s.fetched, s.added, s.updated, s.failed, durationMs, s.message, finishedAt, runId],
        }),
      );
      yield* Effect.promise(() =>
        ctx.client.execute({
          sql: `UPDATE data_sources
                SET last_synced_at = ?, last_status = 'success', last_error = NULL,
                    items_synced = ?, updated_at = ?
                WHERE slug = ?`,
          args: [finishedAt, s.added + s.updated, finishedAt, slug],
        }),
      );
      return {
        id: runId,
        sourceSlug: slug,
        status: "success",
        fetchedCount: s.fetched,
        addedCount: s.added,
        updatedCount: s.updated,
        failedCount: s.failed,
        durationMs,
        message: s.message,
        startedAt,
        finishedAt,
      };
    }

    const errMsg = outcome.left.message;
    yield* Effect.promise(() =>
      ctx.client.execute({
        sql: `UPDATE sync_runs
              SET status = 'error', duration_ms = ?, message = ?, finished_at = ?
              WHERE id = ?`,
        args: [durationMs, errMsg, finishedAt, runId],
      }),
    );
    yield* Effect.promise(() =>
      ctx.client.execute({
        sql: `UPDATE data_sources
              SET last_synced_at = ?, last_status = 'error', last_error = ?, updated_at = ?
              WHERE slug = ?`,
        args: [finishedAt, errMsg, finishedAt, slug],
      }),
    );
    return {
      id: runId,
      sourceSlug: slug,
      status: "error",
      fetchedCount: 0,
      addedCount: 0,
      updatedCount: 0,
      failedCount: 1,
      durationMs,
      message: errMsg,
      startedAt,
      finishedAt,
    };
  });
}

export function runAllEnabledSyncsEffect(
  overrideCtx?: DbContext,
): Effect.Effect<SyncRunDTO[], SyncSourceError> {
  return Effect.gen(function* () {
    const ctx = yield* Effect.promise(() => resolveCtx(overrideCtx));
    const sources = yield* Effect.promise(() =>
      ctx.client.execute("SELECT slug FROM data_sources WHERE enabled = 1 ORDER BY id ASC"),
    );
    const runs = yield* Effect.all(
      sources.rows.map((r) =>
        runDataSourceSyncEffect(String(r.slug), ctx, { skipFtsRebuild: true }),
      ),
      { concurrency: 2 },
    );

    const anyCatalogChanges = runs.some(
      (run) =>
        run.status === "success" &&
        run.sourceSlug !== "health-check" &&
        run.addedCount + run.updatedCount > 0,
    );
    if (anyCatalogChanges) {
      yield* Effect.promise(() => rebuildFtsIndex(ctx));
    }

    return runs;
  });
}
