import { type DbContext, type SqlInput, sqlVectorExpr, toSqlBool } from "./index";
import {
  CURATED_CATALOG_VERSION,
  DEFAULT_CATEGORIES,
  DEFAULT_DATA_SOURCES,
  DEFAULT_FOOTER_LINKS,
  DEFAULT_SETTINGS,
  DEFAULT_TOOLS,
  RETIRED_TOOL_SLUGS,
} from "./seed-data";
import { buildToolEmbeddingText, computeLocalVector, serializeVectorLiteral } from "./vectors";

export interface SeedSummary {
  categories: number;
  tools: number;
  sources: number;
  skipped: boolean;
}

const BATCH_CHUNK_SIZE = 25;

async function runInBatches(ctx: DbContext, statements: SqlInput[]): Promise<void> {
  for (let i = 0; i < statements.length; i += BATCH_CHUNK_SIZE) {
    const chunk = statements.slice(i, i + BATCH_CHUNK_SIZE);
    await ctx.client.batch(chunk, "write");
  }
}

/**
 * Idempotently seeds categories, late-2026 curated tools (with covers, FTS5 + vectors),
 * built-in data sources, site settings, and footer links.
 * Uses a `catalogVersion` marker in `settings` so:
 * - Already up-to-date databases perform ZERO write batches on cold starts.
 * - Existing production D1/SQLite databases cleanly auto-upgrade once when the curated
 *   catalog is refreshed (pruning retired/acquired tools & noisy raw model dumps).
 */
export async function seedDatabase(
  ctx: DbContext,
  options: { force?: boolean } = {},
): Promise<SeedSummary> {
  const { client } = ctx;
  const now = new Date().toISOString();
  const vecExpr = sqlVectorExpr(ctx);

  if (!options.force) {
    // Single lightweight read so Worker cold starts incur zero D1 writes when already up to date
    const countsRes = await client.execute(
      `SELECT
        (SELECT COUNT(*) FROM tools) AS tools_cnt,
        (SELECT COUNT(*) FROM data_sources) AS sources_cnt,
        (SELECT value FROM settings WHERE key = 'catalogVersion') AS catalog_ver`,
    );
    const toolsCount = Number(countsRes.rows[0]?.tools_cnt ?? 0);
    const sourcesCount = Number(countsRes.rows[0]?.sources_cnt ?? 0);
    const catalogVer = String(countsRes.rows[0]?.catalog_ver ?? "");

    if (toolsCount > 0 && catalogVer === CURATED_CATALOG_VERSION) {
      if (sourcesCount < DEFAULT_DATA_SOURCES.length) {
        await runInBatches(
          ctx,
          DEFAULT_DATA_SOURCES.map((src) => ({
            sql: `INSERT INTO data_sources (slug, name, kind, endpoint, config_json, enabled, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                  ON CONFLICT(slug) DO NOTHING`,
            args: [
              src.slug,
              src.name,
              src.kind,
              src.endpoint,
              JSON.stringify(src.config),
              now,
              now,
            ],
          })),
        );
      }
      return {
        categories: 0,
        tools: toolsCount,
        sources: DEFAULT_DATA_SOURCES.length,
        skipped: true,
      };
    }
  }

  // 1. Upsert categories in a single batch
  await runInBatches(
    ctx,
    DEFAULT_CATEGORIES.map((cat) => ({
      sql: `INSERT INTO categories (slug, name, name_en, description, description_en, icon, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(slug) DO UPDATE SET
              name = excluded.name,
              name_en = excluded.name_en,
              description = excluded.description,
              description_en = excluded.description_en,
              icon = excluded.icon,
              sort_order = excluded.sort_order,
              updated_at = excluded.updated_at`,
      args: [
        cat.slug,
        cat.name,
        cat.nameEn,
        cat.description,
        cat.descriptionEn,
        cat.icon,
        cat.sortOrder,
        now,
        now,
      ],
    })),
  );

  // 2. Remove retired/acquired tools and low-signal raw auto-synced dumps before upserting fresh catalog
  const cleanupStatements: SqlInput[] = [
    ...RETIRED_TOOL_SLUGS.map((slug) => ({
      sql: "DELETE FROM tools WHERE slug = ?",
      args: [slug],
    })),
    {
      sql: `DELETE FROM tools
            WHERE (slug LIKE 'or-%-batch' OR slug LIKE 'or-%-tee' OR slug LIKE 'or-%-free' OR slug LIKE 'hf-model-%-gguf%' OR slug LIKE 'hf-space-%')
              AND featured = 0`,
      args: [],
    },
    {
      sql: `DELETE FROM tools
            WHERE source_name = 'github-sync'
              AND slug IN ('gh-hermes-agent-1024554267', 'gh-cua-925270205', 'gh-qwen-code-1008713177', 'gh-career-ops-1201476594', 'gh-worldmonitor-1130564872', 'gh-dsh-go-1432967563', 'gh-nocobase-306829688', 'gh-funasr-569959091')`,
      args: [],
    },
  ];
  await runInBatches(ctx, cleanupStatements);

  const catRows = await client.execute("SELECT id, slug FROM categories");
  const catMap = new Map<string, number>();
  for (const row of catRows.rows) {
    catMap.set(String(row.slug), Number(row.id));
  }

  // 3. Upsert curated late-2026 tools with covers + portable/native vectors in chunked batches
  const toolStatements: SqlInput[] = [];
  for (const tool of DEFAULT_TOOLS) {
    const categoryId = catMap.get(tool.categorySlug);
    if (!categoryId) continue;

    const embedText = buildToolEmbeddingText({
      name: tool.name,
      tagline: tool.tagline,
      taglineEn: tool.taglineEn,
      description: tool.description,
      descriptionEn: tool.descriptionEn,
      categorySlug: tool.categorySlug,
      resourceType: tool.resourceType,
      pricing: tool.pricing,
      tags: tool.tags,
      platforms: tool.platforms,
      capabilities: tool.capabilities,
      openSource: tool.openSource,
      mcpSupport: tool.mcpSupport,
      localFirst: tool.localFirst,
      chineseFriendly: tool.chineseFriendly,
    });
    const vecLiteral = serializeVectorLiteral(computeLocalVector(embedText));

    toolStatements.push({
      sql: `INSERT INTO tools (
              slug, name, tagline, tagline_en, description, description_en, url, icon_url, cover_url,
              category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
              open_source, mcp_support, api_available, local_first, chinese_friendly,
              github_repo, github_stars, license, install_command, docs_url, llms_txt_url,
              status, featured, editorial_note, source_name, health_status, visits, likes,
              vec_local, created_at, updated_at
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              'approved', ?, ?, 'curated', 'healthy', ?, ?,
              ${vecExpr}, ?, ?
            )
            ON CONFLICT(slug) DO UPDATE SET
              name = excluded.name,
              tagline = excluded.tagline,
              tagline_en = excluded.tagline_en,
              description = excluded.description,
              description_en = excluded.description_en,
              url = excluded.url,
              cover_url = excluded.cover_url,
              category_id = excluded.category_id,
              resource_type = excluded.resource_type,
              pricing = excluded.pricing,
              tags_json = excluded.tags_json,
              platforms_json = excluded.platforms_json,
              capabilities_json = excluded.capabilities_json,
              open_source = excluded.open_source,
              mcp_support = excluded.mcp_support,
              api_available = excluded.api_available,
              local_first = excluded.local_first,
              chinese_friendly = excluded.chinese_friendly,
              github_repo = excluded.github_repo,
              github_stars = MAX(tools.github_stars, excluded.github_stars),
              license = excluded.license,
              install_command = excluded.install_command,
              docs_url = excluded.docs_url,
              llms_txt_url = excluded.llms_txt_url,
              featured = excluded.featured,
              editorial_note = excluded.editorial_note,
              visits = MAX(tools.visits, excluded.visits),
              likes = MAX(tools.likes, excluded.likes),
              vec_local = excluded.vec_local,
              updated_at = excluded.updated_at`,
      args: [
        tool.slug,
        tool.name,
        tool.tagline,
        tool.taglineEn,
        tool.description,
        tool.descriptionEn,
        tool.url,
        null,
        tool.coverUrl ?? null,
        categoryId,
        tool.resourceType,
        tool.pricing,
        JSON.stringify(tool.tags),
        JSON.stringify(tool.platforms),
        JSON.stringify(tool.capabilities),
        toSqlBool(tool.openSource),
        toSqlBool(tool.mcpSupport),
        toSqlBool(tool.apiAvailable),
        toSqlBool(tool.localFirst),
        toSqlBool(tool.chineseFriendly),
        tool.githubRepo ?? null,
        tool.githubStars ?? 0,
        tool.license ?? null,
        tool.installCommand ?? null,
        tool.docsUrl ?? null,
        tool.llmsTxtUrl ?? null,
        toSqlBool(tool.featured),
        tool.editorialNote ?? null,
        tool.visits ?? 0,
        tool.likes ?? 0,
        vecLiteral,
        now,
        now,
      ],
    });
  }
  await runInBatches(ctx, toolStatements);

  // 4. Rebuild FTS5 index atomically from live tools + categories
  await rebuildFtsIndex(ctx);

  // 5. Upsert default data sources, settings, catalogVersion marker, and footer links
  const metaStatements: SqlInput[] = [
    ...DEFAULT_DATA_SOURCES.map((src) => ({
      sql: `INSERT INTO data_sources (slug, name, kind, endpoint, config_json, enabled, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT(slug) DO UPDATE SET
              name = excluded.name,
              kind = excluded.kind,
              endpoint = excluded.endpoint,
              config_json = excluded.config_json,
              updated_at = excluded.updated_at`,
      args: [src.slug, src.name, src.kind, src.endpoint, JSON.stringify(src.config), now, now],
    })),
    ...Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({
      sql: `INSERT INTO settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO NOTHING`,
      args: [key, value, now],
    })),
    {
      sql: `INSERT INTO settings (key, value, updated_at)
            VALUES ('catalogVersion', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [CURATED_CATALOG_VERSION, now],
    },
    ...DEFAULT_FOOTER_LINKS.map((link) => ({
      sql: `INSERT INTO footer_links (title, url, sort_order, is_external, created_at)
            VALUES (?, ?, ?, 1, ?)
            ON CONFLICT(url) DO NOTHING`,
      args: [link.title, link.url, link.sortOrder, now],
    })),
  ];
  await runInBatches(ctx, metaStatements);

  return {
    categories: DEFAULT_CATEGORIES.length,
    tools: toolStatements.length,
    sources: DEFAULT_DATA_SOURCES.length,
    skipped: false,
  };
}

export async function rebuildFtsIndex(ctx: DbContext): Promise<void> {
  await ctx.client.batch(
    [
      "DELETE FROM tools_fts",
      `INSERT INTO tools_fts (rowid, name, tagline, tagline_en, description, description_en, tags, category_slug, url, github_repo)
       SELECT
         t.id,
         t.name,
         t.tagline,
         t.tagline_en,
         t.description,
         t.description_en,
         t.tags_json,
         c.slug,
         t.url,
         COALESCE(t.github_repo, '')
       FROM tools t
       JOIN categories c ON c.id = t.category_id`,
    ],
    "write",
  );
}

let seededOnce = false;

export async function ensureSeeded(ctx: DbContext): Promise<void> {
  if (seededOnce) return;
  await seedDatabase(ctx, { force: false });
  seededOnce = true;
}

export function resetSeedFlagForTests(): void {
  seededOnce = false;
}
