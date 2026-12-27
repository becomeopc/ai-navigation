import { Effect } from "effect";
import { type DbContext, getDbContext } from "~/db";
import { ensureSeeded, rebuildFtsIndex } from "~/db/seed";
import { buildToolEmbeddingText, computeLocalVector, serializeVectorLiteral } from "~/db/vectors";
import type { DataSourceKind, SyncRunDTO } from "~/lib/types";
import { getRuntimeEnv } from "../runtime-env";
import { SyncSourceError } from "./errors";
import { normalizePublicUrl, safeFetchEffect } from "./url-guard";

interface SyncStats {
  fetched: number;
  added: number;
  updated: number;
  failed: number;
  message: string;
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

/**
 * Adapter 1: Refreshes GitHub stars/license for tracked repos AND discovers
 * high-star AI Agent / MCP repos into the pending moderation queue.
 */
function syncGitHubEffect(ctx: DbContext): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const token = getRuntimeEnv("GITHUB_TOKEN");
    const headers: Record<string, string> = {
      accept: "application/vnd.github+json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };

    const tracked = yield* Effect.tryPromise({
      try: () =>
        ctx.client.execute(
          "SELECT id, github_repo FROM tools WHERE github_repo IS NOT NULL AND github_repo != '' LIMIT 18",
        ),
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

    // 1. Refresh stars concurrently (bounded concurrency = 4)
    const refreshResults = yield* Effect.all(
      tracked.rows.map((row) =>
        Effect.gen(function* () {
          const repo = String(row.github_repo);
          const id = Number(row.id);
          const res = yield* safeFetchEffect(`https://api.github.com/repos/${repo}`, {
            headers,
            timeoutMs: 6000,
            maxBytes: 64 * 1024,
            retries: 1,
          });
          if (!res.ok) return { ok: false as const };
          const json = JSON.parse(res.bodyText) as {
            stargazers_count?: number;
            license?: { spdx_id?: string } | null;
          };
          const stars = Number(json.stargazers_count ?? 0);
          const license =
            json.license?.spdx_id && json.license.spdx_id !== "NOASSERTION"
              ? json.license.spdx_id
              : null;

          yield* Effect.tryPromise({
            try: () =>
              ctx.client.execute({
                sql: "UPDATE tools SET github_stars = ?, license = COALESCE(?, license), updated_at = ? WHERE id = ?",
                args: [stars, license, new Date().toISOString(), id],
              }),
            catch: () =>
              new SyncSourceError({ sourceSlug: "github-sync", message: "Update failed" }),
          });
          return { ok: true as const };
        }).pipe(Effect.catchAll(() => Effect.succeed({ ok: false as const }))),
      ),
      { concurrency: 4 },
    );

    for (const r of refreshResults) {
      fetched += 1;
      if (r.ok) updated += 1;
      else failed += 1;
    }

    // 2. Discover trending MCP / AI agent repos into pending queue
    const discovery = yield* safeFetchEffect(
      "https://api.github.com/search/repositories?q=topic:mcp-server+stars:>800&sort=stars&order=desc&per_page=6",
      { headers, timeoutMs: 7000, maxBytes: 128 * 1024, retries: 1 },
    ).pipe(Effect.catchAll(() => Effect.succeed(null)));

    if (discovery?.ok) {
      try {
        const payload = JSON.parse(discovery.bodyText) as {
          items?: Array<{
            id: number;
            name: string;
            full_name: string;
            html_url: string;
            homepage?: string | null;
            description?: string | null;
            stargazers_count?: number;
            license?: { spdx_id?: string } | null;
            topics?: string[];
          }>;
        };

        const catRes = yield* Effect.promise(() =>
          ctx.client.execute("SELECT id FROM categories WHERE slug = 'mcp-ecosystem' LIMIT 1"),
        );
        const mcpCatId = Number(catRes.rows[0]?.id ?? 1);
        const now = new Date().toISOString();

        for (const repo of payload.items ?? []) {
          fetched += 1;
          const targetUrl = normalizePublicUrl(
            repo.homepage?.startsWith("http") ? repo.homepage : repo.html_url,
          );
          const dup = yield* Effect.promise(() =>
            ctx.client.execute({
              sql: "SELECT id FROM tools WHERE url = ? OR github_repo = ? LIMIT 1",
              args: [targetUrl, repo.full_name],
            }),
          );
          if (dup.rows.length > 0) continue;

          const desc = (repo.description || `Open-source MCP server ${repo.full_name}`).slice(
            0,
            300,
          );
          const tags = Array.from(
            new Set(["mcp", "open-source", ...(repo.topics ?? []).slice(0, 4)]),
          );
          const vec = serializeVectorLiteral(
            computeLocalVector(
              buildToolEmbeddingText({
                name: repo.name,
                tagline: desc,
                description: desc,
                categorySlug: "mcp-ecosystem",
                tags,
                openSource: true,
                mcpSupport: true,
              }),
            ),
          );

          yield* Effect.promise(() =>
            ctx.client.execute({
              sql: `INSERT OR IGNORE INTO tools (
                      slug, name, tagline, tagline_en, description, description_en, url,
                      category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
                      open_source, mcp_support, api_available, local_first, chinese_friendly,
                      github_repo, github_stars, license, status, featured, source_name,
                      source_external_id, health_status, vec_local, created_at, updated_at
                    ) VALUES (
                      ?, ?, ?, ?, ?, ?, ?,
                      ?, 'mcp', 'open-source', ?, '["cli","api"]', '["mcp-native"]',
                      1, 1, 1, 1, 0,
                      ?, ?, ?, 'pending', 0, 'github-sync',
                      ?, 'unknown', vector32(?), ?, ?
                    )`,
              args: [
                makeSlug(`gh-${repo.name}-${repo.id}`),
                repo.name,
                desc,
                desc,
                desc,
                desc,
                targetUrl,
                mcpCatId,
                JSON.stringify(tags),
                repo.full_name,
                Number(repo.stargazers_count ?? 0),
                repo.license?.spdx_id ?? null,
                String(repo.id),
                vec,
                now,
                now,
              ],
            }),
          );
          added += 1;
        }
      } catch {
        failed += 1;
      }
    }

    yield* Effect.promise(() => rebuildFtsIndex(ctx));

    return {
      fetched,
      added,
      updated,
      failed,
      message: `Refreshed ${updated} tracked repos, queued ${added} newly discovered MCP repos`,
    };
  });
}

/**
 * Adapter 2: Syncs newly published servers from the Official MCP Registry into
 * the pending moderation queue.
 */
function syncMcpRegistryEffect(ctx: DbContext): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const res = yield* safeFetchEffect(
      "https://registry.modelcontextprotocol.io/v0/servers?limit=15",
      { timeoutMs: 8000, maxBytes: 256 * 1024, retries: 1 },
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

    const parsed = JSON.parse(res.bodyText) as {
      servers?: Array<{
        server?: {
          name?: string;
          description?: string;
          websiteUrl?: string;
          repository?: { url?: string };
        };
        name?: string;
        description?: string;
        websiteUrl?: string;
        repository?: { url?: string };
      }>;
    };

    const catRes = yield* Effect.promise(() =>
      ctx.client.execute("SELECT id FROM categories WHERE slug = 'mcp-ecosystem' LIMIT 1"),
    );
    const mcpCatId = Number(catRes.rows[0]?.id ?? 1);
    const now = new Date().toISOString();

    let fetched = 0;
    let added = 0;
    let updated = 0;
    let failed = 0;

    for (const entry of parsed.servers ?? []) {
      const s = entry.server ?? entry;
      fetched += 1;
      const rawUrl = s.websiteUrl || s.repository?.url;
      if (!rawUrl?.startsWith("http")) continue;

      try {
        const url = normalizePublicUrl(rawUrl);
        const dup = yield* Effect.promise(() =>
          ctx.client.execute({ sql: "SELECT id FROM tools WHERE url = ? LIMIT 1", args: [url] }),
        );
        if (dup.rows.length > 0) {
          updated += 1;
          continue;
        }

        const displayName = (s.name?.split("/").pop() || s.name || "MCP Server").slice(0, 60);
        const desc = (s.description || `Official MCP Registry server: ${s.name}`).slice(0, 300);
        const ghMatch = (s.repository?.url ?? "").match(/github\.com\/([^/]+\/[^/]+)/i);
        const ghRepo = ghMatch?.[1]?.replace(/\.git$/, "") ?? null;
        const vec = serializeVectorLiteral(
          computeLocalVector(
            buildToolEmbeddingText({
              name: displayName,
              tagline: desc,
              description: desc,
              categorySlug: "mcp-ecosystem",
              tags: ["mcp", "registry"],
              mcpSupport: true,
              openSource: Boolean(ghRepo),
            }),
          ),
        );

        yield* Effect.promise(() =>
          ctx.client.execute({
            sql: `INSERT OR IGNORE INTO tools (
                    slug, name, tagline, tagline_en, description, description_en, url,
                    category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
                    open_source, mcp_support, api_available, local_first, chinese_friendly,
                    github_repo, status, featured, source_name, source_external_id,
                    health_status, vec_local, created_at, updated_at
                  ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    ?, 'mcp', 'open-source', '["mcp","registry"]', '["cli","api"]', '["mcp-native"]',
                    ?, 1, 1, 0, 0,
                    ?, 'pending', 0, 'mcp-registry', ?,
                    'unknown', vector32(?), ?, ?
                  )`,
            args: [
              makeSlug(`mcp-${displayName}-${fetched}`),
              displayName,
              desc,
              desc,
              desc,
              desc,
              url,
              mcpCatId,
              ghRepo ? 1 : 0,
              ghRepo,
              s.name ?? url,
              vec,
              now,
              now,
            ],
          }),
        );
        added += 1;
      } catch {
        failed += 1;
      }
    }

    yield* Effect.promise(() => rebuildFtsIndex(ctx));

    return {
      fetched,
      added,
      updated,
      failed,
      message: `Inspected ${fetched} MCP Registry entries, queued ${added} new servers`,
    };
  });
}

/**
 * Adapter 3: Syncs live flagship model metadata from OpenRouter's public API.
 */
function syncOpenRouterEffect(ctx: DbContext): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const res = yield* safeFetchEffect("https://openrouter.ai/api/v1/models", {
      timeoutMs: 8000,
      maxBytes: 512 * 1024,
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

    const parsed = JSON.parse(res.bodyText) as {
      data?: Array<{
        id: string;
        name: string;
        description?: string;
        context_length?: number;
      }>;
    };

    const models = (parsed.data ?? []).slice(0, 12);
    const catRes = yield* Effect.promise(() =>
      ctx.client.execute("SELECT id FROM categories WHERE slug = 'models-chat' LIMIT 1"),
    );
    const modelCatId = Number(catRes.rows[0]?.id ?? 1);
    const now = new Date().toISOString();

    let added = 0;
    let updated = 0;

    for (const m of models) {
      const modelUrl = normalizePublicUrl(`https://openrouter.ai/${m.id}`);
      const dup = yield* Effect.promise(() =>
        ctx.client.execute({ sql: "SELECT id FROM tools WHERE url = ? LIMIT 1", args: [modelUrl] }),
      );
      if (dup.rows.length > 0) {
        updated += 1;
        continue;
      }
      const ctxLabel = m.context_length
        ? `${Math.round(m.context_length / 1000)}K context`
        : "LLM API";
      const desc = (m.description || `${m.name} (${ctxLabel}) available via OpenRouter API.`).slice(
        0,
        300,
      );
      const vec = serializeVectorLiteral(
        computeLocalVector(
          buildToolEmbeddingText({
            name: m.name,
            tagline: desc,
            description: desc,
            categorySlug: "models-chat",
            tags: ["llm", "openrouter", "api"],
          }),
        ),
      );

      yield* Effect.promise(() =>
        ctx.client.execute({
          sql: `INSERT OR IGNORE INTO tools (
                  slug, name, tagline, tagline_en, description, description_en, url,
                  category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
                  open_source, mcp_support, api_available, local_first, chinese_friendly,
                  status, featured, source_name, source_external_id, health_status,
                  vec_local, created_at, updated_at
                ) VALUES (
                  ?, ?, ?, ?, ?, ?, ?,
                  ?, 'model', 'paid', '["llm","openrouter","api"]', '["web","api"]', '["api-compatible"]',
                  0, 0, 1, 0, 0,
                  'pending', 0, 'openrouter-models', ?, 'unknown',
                  vector32(?), ?, ?
                )`,
          args: [
            makeSlug(`or-${m.id}`),
            m.name.slice(0, 75),
            `${m.name} (${ctxLabel})`,
            `${m.name} (${ctxLabel})`,
            desc,
            desc,
            modelUrl,
            modelCatId,
            m.id,
            vec,
            now,
            now,
          ],
        }),
      );
      added += 1;
    }

    yield* Effect.promise(() => rebuildFtsIndex(ctx));

    return {
      fetched: models.length,
      added,
      updated,
      failed: 0,
      message: `Inspected ${models.length} OpenRouter models, queued ${added} new entries`,
    };
  });
}

/**
 * Adapter 4: Batched SSRF-safe link health, latency, and `/llms.txt` monitor.
 */
function runHealthChecksEffect(ctx: DbContext): Effect.Effect<SyncStats, SyncSourceError> {
  return Effect.gen(function* () {
    const rowsRes = yield* Effect.tryPromise({
      try: () =>
        ctx.client.execute(`
          SELECT id, url, llms_txt_url
          FROM tools
          WHERE status = 'approved'
          ORDER BY COALESCE(last_checked_at, '') ASC
          LIMIT 20
        `),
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
            const healthStatus =
              r.status < 400 || r.status === 401 || r.status === 403 || r.status === 405
                ? r.latencyMs > 3000
                  ? "degraded"
                  : "healthy"
                : "degraded";

            let llmsUrl = existingLlms;
            if (!llmsUrl) {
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
            return { healthy: true };
          }

          yield* Effect.promise(() =>
            ctx.client.execute({
              sql: "UPDATE tools SET health_status = 'down', last_checked_at = ? WHERE id = ?",
              args: [now, id],
            }),
          );
          return { healthy: false };
        }),
      ),
      { concurrency: 5 },
    );

    const updated = results.filter((r) => r.healthy).length;
    const failed = results.length - updated;

    return {
      fetched: results.length,
      added: 0,
      updated,
      failed,
      message: `Checked ${results.length} sites: ${updated} reachable, ${failed} unreachable`,
    };
  });
}

/**
 * Effect Pipeline #2: Dispatches a data-source sync adapter with full `sync_runs`
 * observability and `data_sources` status updates.
 */
export function runDataSourceSyncEffect(
  sourceSlugOrKind: string,
  overrideCtx?: DbContext,
): Effect.Effect<SyncRunDTO, SyncSourceError> {
  return Effect.gen(function* () {
    const ctx = yield* Effect.promise(() => resolveCtx(overrideCtx));
    const startedMs = performance.now();
    const startedAt = new Date().toISOString();

    const srcRes = yield* Effect.promise(() =>
      ctx.client.execute({
        sql: "SELECT slug, kind FROM data_sources WHERE slug = ? OR kind = ? LIMIT 1",
        args: [sourceSlugOrKind, sourceSlugOrKind],
      }),
    );
    const srcRow = srcRes.rows[0];
    const slug = srcRow ? String(srcRow.slug) : sourceSlugOrKind;
    const kind = (srcRow ? String(srcRow.kind) : sourceSlugOrKind) as DataSourceKind;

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
        adapter = syncGitHubEffect(ctx);
        break;
      case "mcp-registry":
        adapter = syncMcpRegistryEffect(ctx);
        break;
      case "openrouter-models":
        adapter = syncOpenRouterEffect(ctx);
        break;
      case "health-check":
        adapter = runHealthChecksEffect(ctx);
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
    return yield* Effect.all(
      sources.rows.map((r) => runDataSourceSyncEffect(String(r.slug), ctx)),
      { concurrency: 2 },
    );
  });
}
