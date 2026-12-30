import { type DbContext, getDbContext, type SqlParam, sqlVectorExpr, toSqlBool } from "~/db";
import { ensureSeeded } from "~/db/seed";
import {
  buildToolEmbeddingText,
  computeLocalVector,
  computeOptionalSemanticVector,
  cosineDistance,
  parseStoredVector,
  serializeVectorLiteral,
} from "~/db/vectors";
import type {
  CategoryDTO,
  DataSourceDTO,
  FooterLinkDTO,
  HealthStatus,
  OverviewStatsDTO,
  PaginatedToolsResult,
  PricingTier,
  ResourceType,
  SearchFilters,
  SiteSettingsDTO,
  SyncRunDTO,
  ToolDTO,
  ToolStatus,
} from "~/lib/types";
import type { SubmitToolInput } from "~/lib/validation";
import { normalizePublicUrl } from "./effect/url-guard";

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapToolRow(row: Record<string, unknown>): ToolDTO {
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    tagline: String(row.tagline ?? ""),
    taglineEn: String(row.tagline_en ?? ""),
    description: String(row.description ?? ""),
    descriptionEn: String(row.description_en ?? ""),
    url: String(row.url),
    iconUrl: row.icon_url ? String(row.icon_url) : null,
    coverUrl: row.cover_url ? String(row.cover_url) : null,
    categoryId: Number(row.category_id),
    categorySlug: String(row.category_slug ?? ""),
    categoryName: String(row.category_name ?? ""),
    categoryNameEn: String(row.category_name_en ?? ""),
    resourceType: String(row.resource_type ?? "app") as ResourceType,
    pricing: String(row.pricing ?? "freemium") as PricingTier,
    tags: parseJsonArray(row.tags_json),
    platforms: parseJsonArray(row.platforms_json),
    capabilities: parseJsonArray(row.capabilities_json),
    openSource: Boolean(Number(row.open_source ?? 0)),
    mcpSupport: Boolean(Number(row.mcp_support ?? 0)),
    apiAvailable: Boolean(Number(row.api_available ?? 0)),
    localFirst: Boolean(Number(row.local_first ?? 0)),
    chineseFriendly: Boolean(Number(row.chinese_friendly ?? 0)),
    githubRepo: row.github_repo ? String(row.github_repo) : null,
    githubStars: Number(row.github_stars ?? 0),
    license: row.license ? String(row.license) : null,
    installCommand: row.install_command ? String(row.install_command) : null,
    docsUrl: row.docs_url ? String(row.docs_url) : null,
    llmsTxtUrl: row.llms_txt_url ? String(row.llms_txt_url) : null,
    status: String(row.status ?? "pending") as ToolStatus,
    featured: Boolean(Number(row.featured ?? 0)),
    editorialNote: row.editorial_note ? String(row.editorial_note) : null,
    sourceName: String(row.source_name ?? "curated"),
    healthStatus: String(row.health_status ?? "unknown") as HealthStatus,
    httpStatus:
      row.http_status !== null && row.http_status !== undefined ? Number(row.http_status) : null,
    latencyMs:
      row.latency_ms !== null && row.latency_ms !== undefined ? Number(row.latency_ms) : null,
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
    visits: Number(row.visits ?? 0),
    likes: Number(row.likes ?? 0),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

const TOOL_SELECT_COLUMNS = `
  t.id, t.slug, t.name, t.tagline, t.tagline_en, t.description, t.description_en,
  t.url, t.icon_url, t.cover_url, t.category_id, c.slug AS category_slug, c.name AS category_name,
  c.name_en AS category_name_en, t.resource_type, t.pricing, t.tags_json,
  t.platforms_json, t.capabilities_json, t.open_source, t.mcp_support,
  t.api_available, t.local_first, t.chinese_friendly, t.github_repo, t.github_stars,
  t.license, t.install_command, t.docs_url, t.llms_txt_url, t.status, t.featured,
  t.editorial_note, t.source_name, t.health_status, t.http_status, t.latency_ms,
  t.last_checked_at, t.visits, t.likes, t.created_at, t.updated_at
`;

async function resolveCtx(override?: DbContext): Promise<DbContext> {
  if (override) return override;
  const ctx = await getDbContext();
  await ensureSeeded(ctx);
  return ctx;
}

function buildFtsQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .replace(/["'*:^(){}[\]\\/-]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 1)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens
    .map((token) => {
      const escaped = token.replace(/"/g, "");
      if (/^[a-zA-Z0-9]+$/.test(escaped) && escaped.length >= 2) {
        return `"${escaped}"*`;
      }
      return `"${escaped}"`;
    })
    .join(" OR ");
}

function buildWhereClause(filters: SearchFilters): { sql: string; args: SqlParam[] } {
  const conditions: string[] = [];
  const args: SqlParam[] = [];

  if (filters.status !== "all") {
    conditions.push("t.status = ?");
    args.push(filters.status ?? "approved");
  }
  if (filters.category) {
    conditions.push("c.slug = ?");
    args.push(filters.category);
  }
  if (filters.type) {
    conditions.push("t.resource_type = ?");
    args.push(filters.type);
  }
  if (filters.pricing) {
    conditions.push("t.pricing = ?");
    args.push(filters.pricing);
  }
  if (filters.mcp) {
    conditions.push("t.mcp_support = 1");
  }
  if (filters.openSource) {
    conditions.push("t.open_source = 1");
  }
  if (filters.localFirst) {
    conditions.push("t.local_first = 1");
  }
  if (filters.chineseFriendly) {
    conditions.push("t.chinese_friendly = 1");
  }
  if (filters.featured) {
    conditions.push("t.featured = 1");
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    args,
  };
}

function whereWith(baseWhere: string, extraCondition: string): string {
  if (baseWhere) return `${baseWhere} AND ${extraCondition}`;
  return `WHERE ${extraCondition}`;
}

function resolveMatchMode(hasFts: boolean, hasVec: boolean): "hybrid" | "fts" | "vector" {
  if (hasFts && hasVec) return "hybrid";
  if (hasFts) return "fts";
  return "vector";
}

function pickPatch<T>(value: T | undefined, fallback: T): T {
  return value === undefined ? fallback : value;
}

function orderByClause(sort: SearchFilters["sort"]): string {
  switch (sort) {
    case "popular":
      return "ORDER BY t.visits DESC, t.likes DESC, t.id ASC";
    case "stars":
      return "ORDER BY t.github_stars DESC, t.visits DESC, t.id ASC";
    case "likes":
      return "ORDER BY t.likes DESC, t.visits DESC, t.id ASC";
    case "newest":
      return "ORDER BY t.created_at DESC, t.id DESC";
    default:
      return "ORDER BY t.featured DESC, t.visits DESC, t.github_stars DESC, t.id ASC";
  }
}

/**
 * Hybrid search powered by SQLite FTS5 BM25 + libSQL native `F32_BLOB` cosine
 * vector similarity combined with Reciprocal Rank Fusion (RRF).
 * Falls back cleanly to paginated faceted browse when `q` is empty.
 */
export async function searchTools(
  filters: SearchFilters = {},
  overrideCtx?: DbContext,
): Promise<PaginatedToolsResult> {
  const started = performance.now();
  const ctx = await resolveCtx(overrideCtx);
  const { client } = ctx;
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, filters.pageSize ?? 18));
  const query = filters.q?.trim() ?? "";
  const where = buildWhereClause(filters);

  // Browse mode (no query string): direct indexed SQL pagination
  if (!query) {
    const countRes = await client.execute({
      sql: `SELECT COUNT(*) AS total FROM tools t JOIN categories c ON c.id = t.category_id ${where.sql}`,
      args: where.args,
    });
    const total = Number(countRes.rows[0]?.total ?? 0);
    const offset = (page - 1) * pageSize;

    const listRes = await client.execute({
      sql: `SELECT ${TOOL_SELECT_COLUMNS}
            FROM tools t
            JOIN categories c ON c.id = t.category_id
            ${where.sql}
            ${orderByClause(filters.sort)}
            LIMIT ? OFFSET ?`,
      args: [...where.args, pageSize, offset],
    });

    const items = listRes.rows.map((row) => ({
      ...mapToolRow(row as Record<string, unknown>),
      matchMode: "browse" as const,
    }));

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      searchMode: "browse",
      tookMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  // ── Hybrid Search Mode: FTS5 BM25 + LIKE substring + libSQL F32_BLOB Vector + RRF ──
  const ftsQuery = buildFtsQuery(query);
  const ftsRanks = new Map<number, number>();
  const vecRanks = new Map<number, number>();
  const vecDistances = new Map<number, number>();

  // 1. FTS5 BM25 ranking
  if (ftsQuery) {
    try {
      const ftsRes = await client.execute({
        sql: `SELECT t.id, bm25(tools_fts, 8.0, 4.0, 4.0, 2.0, 2.0, 3.0, 2.5, 1.5, 2.0) AS bm25_score
              FROM tools_fts
              JOIN tools t ON t.id = tools_fts.rowid
              JOIN categories c ON c.id = t.category_id
              ${whereWith(where.sql, "tools_fts MATCH ?")}
              ORDER BY bm25_score ASC
              LIMIT 60`,
        args: [...where.args, ftsQuery],
      });
      ftsRes.rows.forEach((row, idx) => {
        ftsRanks.set(Number(row.id), idx + 1);
      });
    } catch {
      // Malformed FTS syntax falls through safely to substring + vector retrieval
    }
  }

  // 2. Bilingual CJK substring boost using INSTR (avoids Cloudflare D1's 50-byte LIKE limit & wildcards)
  const needle = query.toLowerCase().slice(0, 120);
  const queryTerms = Array.from(
    new Set(
      needle
        .split(/\s+/)
        .map((term) => term.trim())
        .filter((term) => term.length >= 2),
    ),
  ).slice(0, 6);
  const effectiveTerms = queryTerms.length > 0 ? queryTerms : [needle];
  const haystackExpr =
    "LOWER(t.name || ' ' || t.tagline || ' ' || t.tagline_en || ' ' || t.description || ' ' || t.tags_json || ' ' || c.name || ' ' || c.name_en)";
  const termScoreExpr = effectiveTerms
    .map(() => `(CASE WHEN INSTR(${haystackExpr}, ?) > 0 THEN 1 ELSE 0 END)`)
    .join(" + ");
  const termAnyExpr = effectiveTerms.map(() => `INSTR(${haystackExpr}, ?) > 0`).join(" OR ");
  try {
    const substrRes = await client.execute({
      sql: `SELECT t.id, (${termScoreExpr}) AS term_hits
            FROM tools t
            JOIN categories c ON c.id = t.category_id
            ${whereWith(where.sql, `(${termAnyExpr})`)}
            ORDER BY term_hits DESC, t.featured DESC, t.visits DESC
            LIMIT 60`,
      args: [...effectiveTerms, ...where.args, ...effectiveTerms],
    });
    substrRes.rows.forEach((row, idx) => {
      const id = Number(row.id);
      const existing = ftsRanks.get(id);
      const rank = idx + 1;
      ftsRanks.set(id, existing ? Math.min(existing, rank) : rank);
    });
  } catch {
    // Non-fatal fallback to FTS5 + vector retrieval
  }

  // 3. Vector cosine distance ranking:
  //    - On libSQL: native SQL `vector_distance_cos(col, vector32(?))`
  //    - On Cloudflare D1: portable V8 cosine scoring over compact stored vectors
  const rankColumnByVector = async (
    column: "vec_semantic" | "vec_local",
    queryVec: number[],
    maxDistance: number,
  ): Promise<void> => {
    const nonNullWhere = whereWith(where.sql, `t.${column} IS NOT NULL`);
    if (ctx.supportsNativeVector) {
      const literal = serializeVectorLiteral(queryVec);
      try {
        const res = await client.execute({
          sql: `SELECT t.id, vector_distance_cos(t.${column}, vector32(?)) AS dist
                FROM tools t
                JOIN categories c ON c.id = t.category_id
                ${nonNullWhere}
                ORDER BY dist ASC
                LIMIT 40`,
          args: [literal, ...where.args],
        });
        res.rows.forEach((row, idx) => {
          const dist = Number(row.dist ?? 1);
          if (dist <= maxDistance) {
            const id = Number(row.id);
            vecRanks.set(id, idx + 1);
            vecDistances.set(id, dist);
          }
        });
      } catch {
        // fall through cleanly
      }
      return;
    }

    // Cloudflare D1 portable path: fetch only (id, vector) pairs and score in V8 (<1ms)
    try {
      const res = await client.execute({
        sql: `SELECT t.id, t.${column} AS vec
              FROM tools t
              JOIN categories c ON c.id = t.category_id
              ${nonNullWhere}`,
        args: where.args,
      });
      const scoredVecs: Array<{ id: number; dist: number }> = [];
      for (const row of res.rows) {
        const parsed = parseStoredVector(row.vec);
        if (!parsed || parsed.length !== queryVec.length) continue;
        const dist = cosineDistance(queryVec, parsed);
        if (dist <= maxDistance) {
          scoredVecs.push({ id: Number(row.id), dist });
        }
      }
      scoredVecs.sort((a, b) => a.dist - b.dist);
      scoredVecs.slice(0, 40).forEach((entry, idx) => {
        vecRanks.set(entry.id, idx + 1);
        vecDistances.set(entry.id, entry.dist);
      });
    } catch {
      // fall through cleanly
    }
  };

  const semanticVec = await computeOptionalSemanticVector(query);
  if (semanticVec && semanticVec.length === 1536) {
    await rankColumnByVector("vec_semantic", semanticVec, 0.65);
  }

  if (vecRanks.size === 0) {
    const localVec = computeLocalVector(query);
    if (localVec.length === 64) {
      await rankColumnByVector("vec_local", localVec, 0.72);
    }
  }

  // 4. Reciprocal Rank Fusion (RRF, k = 60) with name-authority lexical bonus
  const RRF_K = 60;
  const candidateIds = Array.from(new Set<number>([...ftsRanks.keys(), ...vecRanks.keys()]));
  const nameBonusById = new Map<number, number>();
  if (candidateIds.length > 0) {
    const idPlaceholders = candidateIds.map(() => "?").join(", ");
    try {
      const nameRows = await client.execute({
        sql: `SELECT id, LOWER(name) AS lname, LOWER(slug) AS lslug FROM tools WHERE id IN (${idPlaceholders})`,
        args: candidateIds,
      });
      for (const row of nameRows.rows) {
        const id = Number(row.id);
        const lname = String(row.lname ?? "").trim();
        const lslug = String(row.lslug ?? "").trim();
        if (!lname) continue;
        if (lname === needle || lslug === needle) {
          nameBonusById.set(id, 0.03);
        } else if (lname.length >= 3 && needle.includes(lname)) {
          nameBonusById.set(id, 0.024);
        } else if (needle.length >= 2 && lname.includes(needle)) {
          nameBonusById.set(id, 0.014);
        }
      }
    } catch {
      // Non-fatal: continue with pure RRF scores
    }
  }

  const scored: Array<{ id: number; score: number; mode: "hybrid" | "fts" | "vector" }> = [];

  for (const id of candidateIds) {
    const ftsRank = ftsRanks.get(id);
    const vecRank = vecRanks.get(id);
    const ftsScore = ftsRank ? 1.35 / (RRF_K + ftsRank) : 0;
    const vecScore = vecRank ? 1.0 / (RRF_K + vecRank) : 0;
    const proximityBonus = vecDistances.has(id) ? (1 - (vecDistances.get(id) ?? 1)) * 0.008 : 0;
    const nameBonus = nameBonusById.get(id) ?? 0;
    const score = ftsScore + vecScore + proximityBonus + nameBonus;

    const mode = resolveMatchMode(Boolean(ftsRank), Boolean(vecRank));
    scored.push({ id, score, mode });
  }

  scored.sort((a, b) => b.score - a.score);
  const total = scored.length;
  const offset = (page - 1) * pageSize;
  const pageSlice = scored.slice(offset, offset + pageSize);

  if (pageSlice.length === 0) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      totalPages: 1,
      searchMode: "hybrid",
      tookMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  const placeholders = pageSlice.map(() => "?").join(", ");
  const rowsRes = await client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.id IN (${placeholders})`,
    args: pageSlice.map((s) => s.id),
  });

  const byId = new Map<number, ToolDTO>();
  for (const row of rowsRes.rows) {
    const mapped = mapToolRow(row as Record<string, unknown>);
    byId.set(mapped.id, mapped);
  }

  const items: ToolDTO[] = [];
  for (const entry of pageSlice) {
    const tool = byId.get(entry.id);
    if (!tool) continue;
    items.push({
      ...tool,
      score: Number(entry.score.toFixed(5)),
      matchMode: entry.mode,
    });
  }

  const searchMode = resolveMatchMode(ftsRanks.size > 0, vecRanks.size > 0);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    searchMode,
    tookMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

export async function getToolBySlug(
  slug: string,
  overrideCtx?: DbContext,
): Promise<ToolDTO | null> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.slug = ?
          LIMIT 1`,
    args: [slug],
  });
  const row = res.rows[0];
  return row ? mapToolRow(row as Record<string, unknown>) : null;
}

export async function getToolById(id: number, overrideCtx?: DbContext): Promise<ToolDTO | null> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.id = ?
          LIMIT 1`,
    args: [id],
  });
  const row = res.rows[0];
  return row ? mapToolRow(row as Record<string, unknown>) : null;
}

export async function getRelatedTools(
  tool: ToolDTO,
  limit = 4,
  overrideCtx?: DbContext,
): Promise<ToolDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const queryVecArray = computeLocalVector(
    buildToolEmbeddingText({
      name: tool.name,
      tagline: tool.tagline,
      taglineEn: tool.taglineEn,
      description: tool.description,
      categorySlug: tool.categorySlug,
      tags: tool.tags,
      openSource: tool.openSource,
      mcpSupport: tool.mcpSupport,
    }),
  );

  if (ctx.supportsNativeVector && queryVecArray.length > 0) {
    try {
      const res = await ctx.client.execute({
        sql: `SELECT ${TOOL_SELECT_COLUMNS}, vector_distance_cos(t.vec_local, vector32(?)) AS dist
              FROM tools t
              JOIN categories c ON c.id = t.category_id
              WHERE t.status = 'approved' AND t.id != ? AND t.vec_local IS NOT NULL
              ORDER BY (CASE WHEN t.category_id = ? THEN 0 ELSE 0.15 END) + dist ASC
              LIMIT ?`,
        args: [serializeVectorLiteral(queryVecArray), tool.id, tool.categoryId, limit],
      });
      return res.rows.map((r) => mapToolRow(r as Record<string, unknown>));
    } catch {
      // fall through to portable fallback
    }
  }

  if (queryVecArray.length > 0) {
    try {
      const vecRows = await ctx.client.execute({
        sql: `SELECT t.id, t.category_id, t.vec_local
              FROM tools t
              WHERE t.status = 'approved' AND t.id != ? AND t.vec_local IS NOT NULL`,
        args: [tool.id],
      });
      const ranked = vecRows.rows
        .map((row) => {
          const parsed = parseStoredVector(row.vec_local);
          if (!parsed || parsed.length !== queryVecArray.length) return null;
          const catPenalty = Number(row.category_id) === tool.categoryId ? 0 : 0.15;
          return {
            id: Number(row.id),
            score: catPenalty + cosineDistance(queryVecArray, parsed),
          };
        })
        .filter((x): x is { id: number; score: number } => x !== null)
        .sort((a, b) => a.score - b.score)
        .slice(0, limit);

      if (ranked.length > 0) {
        const placeholders = ranked.map(() => "?").join(", ");
        const rowsRes = await ctx.client.execute({
          sql: `SELECT ${TOOL_SELECT_COLUMNS}
                FROM tools t
                JOIN categories c ON c.id = t.category_id
                WHERE t.id IN (${placeholders})`,
          args: ranked.map((r) => r.id),
        });
        const byId = new Map(
          rowsRes.rows.map((r) => {
            const mapped = mapToolRow(r as Record<string, unknown>);
            return [mapped.id, mapped] as const;
          }),
        );
        return ranked.map((r) => byId.get(r.id)).filter((t): t is ToolDTO => Boolean(t));
      }
    } catch {
      // fall through to category sort fallback
    }
  }

  const res = await ctx.client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.status = 'approved' AND t.id != ? AND t.category_id = ?
          ORDER BY t.visits DESC
          LIMIT ?`,
    args: [tool.id, tool.categoryId, limit],
  });
  return res.rows.map((r) => mapToolRow(r as Record<string, unknown>));
}

export async function getFeaturedCoverTools(
  limit = 9,
  overrideCtx?: DbContext,
): Promise<ToolDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.status = 'approved' AND t.cover_url IS NOT NULL AND t.cover_url != ''
          ORDER BY t.featured DESC, t.visits DESC, t.github_stars DESC
          LIMIT ?`,
    args: [limit],
  });
  return res.rows.map((r) => mapToolRow(r as Record<string, unknown>));
}

export async function getCategoriesWithCounts(overrideCtx?: DbContext): Promise<CategoryDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute(`
    SELECT
      c.id, c.slug, c.name, c.name_en, c.description, c.description_en, c.icon, c.sort_order,
      COUNT(CASE WHEN t.status = 'approved' THEN 1 END) AS tool_count
    FROM categories c
    LEFT JOIN tools t ON t.category_id = c.id
    GROUP BY c.id
    ORDER BY c.sort_order ASC, c.id ASC
  `);

  return res.rows.map((r) => ({
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    nameEn: String(r.name_en),
    description: String(r.description ?? ""),
    descriptionEn: String(r.description_en ?? ""),
    icon: String(r.icon ?? "Sparkle"),
    sortOrder: Number(r.sort_order ?? 0),
    toolCount: Number(r.tool_count ?? 0),
  }));
}

export async function getOverviewStats(overrideCtx?: DbContext): Promise<OverviewStatsDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const [toolRes, catRes] = await Promise.all([
    ctx.client.execute(`
      SELECT
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'approved' AND mcp_support = 1 THEN 1 ELSE 0 END) AS mcp,
        SUM(CASE WHEN status = 'approved' AND open_source = 1 THEN 1 ELSE 0 END) AS oss,
        SUM(CASE WHEN status = 'approved' AND health_status = 'healthy' THEN 1 ELSE 0 END) AS healthy
      FROM tools
    `),
    ctx.client.execute("SELECT COUNT(*) AS cnt FROM categories"),
  ]);

  const row = toolRes.rows[0] ?? {};
  return {
    totalApproved: Number(row.approved ?? 0),
    totalPending: Number(row.pending ?? 0),
    totalMcp: Number(row.mcp ?? 0),
    totalOpenSource: Number(row.oss ?? 0),
    totalHealthy: Number(row.healthy ?? 0),
    totalCategories: Number(catRes.rows[0]?.cnt ?? 0),
  };
}

export async function getRankings(
  board: "popular" | "stars" | "mcp" | "newest" = "popular",
  limit = 40,
  overrideCtx?: DbContext,
): Promise<ToolDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  let whereExtra = "";
  let orderBy = "ORDER BY t.visits DESC, t.likes DESC";

  if (board === "stars") {
    whereExtra = "AND t.github_stars > 0";
    orderBy = "ORDER BY t.github_stars DESC, t.visits DESC";
  } else if (board === "mcp") {
    whereExtra = "AND t.mcp_support = 1";
    orderBy = "ORDER BY t.featured DESC, t.github_stars DESC, t.visits DESC";
  } else if (board === "newest") {
    orderBy = "ORDER BY t.created_at DESC, t.id DESC";
  }

  const res = await ctx.client.execute({
    sql: `SELECT ${TOOL_SELECT_COLUMNS}
          FROM tools t
          JOIN categories c ON c.id = t.category_id
          WHERE t.status = 'approved' ${whereExtra}
          ${orderBy}
          LIMIT ?`,
    args: [limit],
  });

  return res.rows.map((r) => mapToolRow(r as Record<string, unknown>));
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const ascii = base
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return ascii.length >= 2 ? ascii : `tool-${Date.now().toString(36)}`;
}

async function syncSingleToolFts(ctx: DbContext, toolId: number): Promise<void> {
  await ctx.client.batch(
    [
      {
        sql: "DELETE FROM tools_fts WHERE rowid = ?",
        args: [toolId],
      },
      {
        sql: `INSERT INTO tools_fts (rowid, name, tagline, tagline_en, description, description_en, tags, category_slug, url, github_repo)
              SELECT
                t.id, t.name, t.tagline, t.tagline_en, t.description, t.description_en,
                t.tags_json, c.slug, t.url, COALESCE(t.github_repo, '')
              FROM tools t
              JOIN categories c ON c.id = t.category_id
              WHERE t.id = ?`,
        args: [toolId],
      },
    ],
    "write",
  );
}

export async function createTool(
  input: SubmitToolInput,
  options: {
    status?: ToolStatus;
    sourceName?: string;
    sourceExternalId?: string;
    featured?: boolean;
  } = {},
  overrideCtx?: DbContext,
): Promise<ToolDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const normalizedUrl = normalizePublicUrl(input.url);

  const dup = await ctx.client.execute({
    sql: "SELECT id FROM tools WHERE url = ? LIMIT 1",
    args: [normalizedUrl],
  });
  if (dup.rows.length > 0) {
    throw new Error("URL already exists in catalog");
  }

  const catRes = await ctx.client.execute({
    sql: "SELECT id, slug FROM categories WHERE slug = ? LIMIT 1",
    args: [input.categorySlug],
  });
  const catRow = catRes.rows[0];
  if (!catRow) {
    throw new Error(`Unknown category: ${input.categorySlug}`);
  }

  // Generate unique slug
  let slug = slugifyName(input.name);
  const slugCheck = await ctx.client.execute({
    sql: "SELECT id FROM tools WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  if (slugCheck.rows.length > 0) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  const now = new Date().toISOString();
  const embedText = buildToolEmbeddingText({
    name: input.name,
    tagline: input.tagline,
    taglineEn: input.taglineEn,
    description: input.description,
    descriptionEn: input.descriptionEn,
    categorySlug: input.categorySlug,
    resourceType: input.resourceType,
    pricing: input.pricing,
    tags: input.tags,
    platforms: input.platforms,
    openSource: input.openSource,
    mcpSupport: input.mcpSupport,
    localFirst: input.localFirst,
    chineseFriendly: input.chineseFriendly,
  });
  const vecLocal = serializeVectorLiteral(computeLocalVector(embedText));
  const optionalSemantic = await computeOptionalSemanticVector(embedText);
  const vecSemantic = optionalSemantic ? serializeVectorLiteral(optionalSemantic) : null;

  const vecExpr = sqlVectorExpr(ctx);
  const insertRes = await ctx.client.execute({
    sql: `INSERT INTO tools (
            slug, name, tagline, tagline_en, description, description_en, url, icon_url,
            category_id, resource_type, pricing, tags_json, platforms_json, capabilities_json,
            open_source, mcp_support, api_available, local_first, chinese_friendly,
            github_repo, github_stars, license, install_command, docs_url, llms_txt_url,
            status, featured, source_name, source_external_id, health_status,
            vec_local, vec_semantic, created_at, updated_at
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, '[]',
            ?, ?, ?, ?, ?,
            ?, 0, NULL, ?, ?, NULL,
            ?, ?, ?, ?, 'unknown',
            ${vecExpr}, ${vecSemantic ? vecExpr : "NULL"}, ?, ?
          )`,
    args: [
      slug,
      input.name,
      input.tagline,
      input.taglineEn || input.tagline,
      input.description,
      input.descriptionEn || input.description,
      normalizedUrl,
      input.iconUrl ?? null,
      Number(catRow.id),
      input.resourceType,
      input.pricing,
      JSON.stringify(input.tags),
      JSON.stringify(input.platforms),
      toSqlBool(input.openSource),
      toSqlBool(input.mcpSupport),
      toSqlBool(input.apiAvailable),
      toSqlBool(input.localFirst),
      toSqlBool(input.chineseFriendly),
      input.githubRepo ?? null,
      input.installCommand ?? null,
      input.docsUrl ?? null,
      options.status ?? "pending",
      toSqlBool(options.featured),
      options.sourceName ?? "community",
      options.sourceExternalId ?? null,
      vecLocal,
      ...(vecSemantic ? [vecSemantic] : []),
      now,
      now,
    ],
  });

  const newId = Number(insertRes.lastInsertRowid);
  await syncSingleToolFts(ctx, newId);
  const created = await getToolById(newId, ctx);
  if (!created) throw new Error("Failed to load created tool");
  return created;
}

export async function updateTool(
  id: number,
  patch: Partial<{
    name: string;
    url: string;
    tagline: string;
    taglineEn: string;
    description: string;
    descriptionEn: string;
    categorySlug: string;
    resourceType: ResourceType;
    pricing: PricingTier;
    tags: string[];
    platforms: string[];
    openSource: boolean;
    mcpSupport: boolean;
    apiAvailable: boolean;
    localFirst: boolean;
    chineseFriendly: boolean;
    status: ToolStatus;
    featured: boolean;
    editorialNote: string | null;
    githubRepo: string | null;
    installCommand: string | null;
    docsUrl: string | null;
  }>,
  overrideCtx?: DbContext,
): Promise<ToolDTO | null> {
  const ctx = await resolveCtx(overrideCtx);
  const existing = await getToolById(id, ctx);
  if (!existing) return null;

  let categoryId = existing.categoryId;
  let categorySlug = existing.categorySlug;
  if (patch.categorySlug && patch.categorySlug !== existing.categorySlug) {
    const catRes = await ctx.client.execute({
      sql: "SELECT id, slug FROM categories WHERE slug = ? LIMIT 1",
      args: [patch.categorySlug],
    });
    if (!catRes.rows[0]) throw new Error(`Unknown category: ${patch.categorySlug}`);
    categoryId = Number(catRes.rows[0].id);
    categorySlug = String(catRes.rows[0].slug);
  }

  const next = {
    name: patch.name ?? existing.name,
    url: patch.url ? normalizePublicUrl(patch.url) : existing.url,
    tagline: patch.tagline ?? existing.tagline,
    taglineEn: patch.taglineEn ?? existing.taglineEn,
    description: patch.description ?? existing.description,
    descriptionEn: patch.descriptionEn ?? existing.descriptionEn,
    resourceType: patch.resourceType ?? existing.resourceType,
    pricing: patch.pricing ?? existing.pricing,
    tags: patch.tags ?? existing.tags,
    platforms: patch.platforms ?? existing.platforms,
    openSource: patch.openSource ?? existing.openSource,
    mcpSupport: patch.mcpSupport ?? existing.mcpSupport,
    apiAvailable: patch.apiAvailable ?? existing.apiAvailable,
    localFirst: patch.localFirst ?? existing.localFirst,
    chineseFriendly: patch.chineseFriendly ?? existing.chineseFriendly,
    status: patch.status ?? existing.status,
    featured: patch.featured ?? existing.featured,
    editorialNote: pickPatch(patch.editorialNote, existing.editorialNote),
    githubRepo: pickPatch(patch.githubRepo, existing.githubRepo),
    installCommand: pickPatch(patch.installCommand, existing.installCommand),
    docsUrl: pickPatch(patch.docsUrl, existing.docsUrl),
  };

  const vecLocal = serializeVectorLiteral(
    computeLocalVector(
      buildToolEmbeddingText({
        ...next,
        categorySlug,
      }),
    ),
  );

  await ctx.client.execute({
    sql: `UPDATE tools SET
            name = ?, url = ?, tagline = ?, tagline_en = ?, description = ?, description_en = ?,
            category_id = ?, resource_type = ?, pricing = ?, tags_json = ?, platforms_json = ?,
            open_source = ?, mcp_support = ?, api_available = ?, local_first = ?, chinese_friendly = ?,
            status = ?, featured = ?, editorial_note = ?, github_repo = ?, install_command = ?, docs_url = ?,
            vec_local = ${sqlVectorExpr(ctx)}, updated_at = ?
          WHERE id = ?`,
    args: [
      next.name,
      next.url,
      next.tagline,
      next.taglineEn,
      next.description,
      next.descriptionEn,
      categoryId,
      next.resourceType,
      next.pricing,
      JSON.stringify(next.tags),
      JSON.stringify(next.platforms),
      toSqlBool(next.openSource),
      toSqlBool(next.mcpSupport),
      toSqlBool(next.apiAvailable),
      toSqlBool(next.localFirst),
      toSqlBool(next.chineseFriendly),
      next.status,
      toSqlBool(next.featured),
      next.editorialNote,
      next.githubRepo,
      next.installCommand,
      next.docsUrl,
      vecLocal,
      new Date().toISOString(),
      id,
    ],
  });

  await syncSingleToolFts(ctx, id);
  return getToolById(id, ctx);
}

export async function deleteTool(id: number, overrideCtx?: DbContext): Promise<boolean> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "DELETE FROM tools WHERE id = ?",
    args: [id],
  });
  await ctx.client.execute({
    sql: "DELETE FROM tools_fts WHERE rowid = ?",
    args: [id],
  });
  return (res.rowsAffected ?? 0) > 0;
}

export async function recordToolVisit(id: number, overrideCtx?: DbContext): Promise<number | null> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "UPDATE tools SET visits = visits + 1 WHERE id = ? RETURNING visits",
    args: [id],
  });
  const row = res.rows[0];
  return row ? Number(row.visits) : null;
}

export async function recordToolLike(id: number, overrideCtx?: DbContext): Promise<number | null> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "UPDATE tools SET likes = likes + 1 WHERE id = ? RETURNING likes",
    args: [id],
  });
  const row = res.rows[0];
  return row ? Number(row.likes) : null;
}

export async function createCategory(
  input: {
    slug: string;
    name: string;
    nameEn: string;
    description?: string;
    descriptionEn?: string;
    icon?: string;
    sortOrder?: number;
  },
  overrideCtx?: DbContext,
): Promise<CategoryDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const now = new Date().toISOString();
  const res = await ctx.client.execute({
    sql: `INSERT INTO categories (slug, name, name_en, description, description_en, icon, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          RETURNING id, slug, name, name_en, description, description_en, icon, sort_order`,
    args: [
      input.slug,
      input.name,
      input.nameEn,
      input.description ?? "",
      input.descriptionEn ?? "",
      input.icon ?? "Sparkle",
      input.sortOrder ?? 50,
      now,
      now,
    ],
  });
  const r = res.rows[0];
  return {
    id: Number(r.id),
    slug: String(r.slug),
    name: String(r.name),
    nameEn: String(r.name_en),
    description: String(r.description ?? ""),
    descriptionEn: String(r.description_en ?? ""),
    icon: String(r.icon ?? "Sparkle"),
    sortOrder: Number(r.sort_order ?? 0),
    toolCount: 0,
  };
}

export async function deleteCategory(id: number, overrideCtx?: DbContext): Promise<boolean> {
  const ctx = await resolveCtx(overrideCtx);
  const countRes = await ctx.client.execute({
    sql: "SELECT COUNT(*) AS cnt FROM tools WHERE category_id = ?",
    args: [id],
  });
  if (Number(countRes.rows[0]?.cnt ?? 0) > 0) {
    throw new Error("Category still contains tools; reassign tools before deleting");
  }
  const res = await ctx.client.execute({
    sql: "DELETE FROM categories WHERE id = ?",
    args: [id],
  });
  return (res.rowsAffected ?? 0) > 0;
}

export async function getDataSources(overrideCtx?: DbContext): Promise<DataSourceDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute("SELECT * FROM data_sources ORDER BY id ASC");
  return res.rows.map((r) => {
    let autoApprove = false;
    if (typeof r.config_json === "string" && r.config_json) {
      try {
        const cfg = JSON.parse(r.config_json) as { autoApprove?: boolean };
        autoApprove = Boolean(cfg.autoApprove);
      } catch {
        // ignore invalid config json
      }
    }
    return {
      id: Number(r.id),
      slug: String(r.slug),
      name: String(r.name),
      kind: String(r.kind) as DataSourceDTO["kind"],
      endpoint: String(r.endpoint),
      enabled: Boolean(Number(r.enabled ?? 1)),
      autoApprove,
      lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : null,
      lastStatus: r.last_status ? String(r.last_status) : null,
      lastError: r.last_error ? String(r.last_error) : null,
      itemsSynced: Number(r.items_synced ?? 0),
    };
  });
}

export async function updateDataSourcePolicy(
  slug: string,
  patch: { enabled?: boolean; autoApprove?: boolean },
  overrideCtx?: DbContext,
): Promise<DataSourceDTO | null> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "SELECT * FROM data_sources WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const row = res.rows[0];
  if (!row) return null;

  let config: Record<string, unknown> = {};
  if (typeof row.config_json === "string" && row.config_json) {
    try {
      config = JSON.parse(row.config_json) as Record<string, unknown>;
    } catch {
      config = {};
    }
  }
  if (patch.autoApprove !== undefined) {
    config.autoApprove = patch.autoApprove;
  }
  const nextEnabled =
    patch.enabled === undefined ? Number(row.enabled ?? 1) : toSqlBool(patch.enabled);

  await ctx.client.execute({
    sql: "UPDATE data_sources SET enabled = ?, config_json = ?, updated_at = ? WHERE slug = ?",
    args: [nextEnabled, JSON.stringify(config), new Date().toISOString(), slug],
  });

  const all = await getDataSources(ctx);
  return all.find((s) => s.slug === slug) ?? null;
}

export async function getRecentSyncRuns(
  limit = 20,
  overrideCtx?: DbContext,
): Promise<SyncRunDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?",
    args: [limit],
  });
  return res.rows.map((r) => ({
    id: Number(r.id),
    sourceSlug: String(r.source_slug),
    status: String(r.status) as SyncRunDTO["status"],
    fetchedCount: Number(r.fetched_count ?? 0),
    addedCount: Number(r.added_count ?? 0),
    updatedCount: Number(r.updated_count ?? 0),
    failedCount: Number(r.failed_count ?? 0),
    durationMs: Number(r.duration_ms ?? 0),
    message: r.message ? String(r.message) : null,
    startedAt: String(r.started_at),
    finishedAt: r.finished_at ? String(r.finished_at) : null,
  }));
}

export async function getSiteSettings(overrideCtx?: DbContext): Promise<SiteSettingsDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute("SELECT key, value FROM settings");
  const map = new Map<string, string>();
  for (const r of res.rows) {
    map.set(String(r.key), String(r.value));
  }
  return {
    siteTitle: map.get("siteTitle") ?? "AI Nav",
    siteTitleEn: map.get("siteTitleEn") ?? "AI Nav",
    siteDescription:
      map.get("siteDescription") ?? "面向开发者与 AI Agent 的实时 AI 工具索引与选型工作台",
    siteDescriptionEn:
      map.get("siteDescriptionEn") ?? "AI-Native Tool Index & Agent Discovery Workbench",
    copyright: map.get("copyright") ?? "© 2026 AI Nav",
    icpBeian: map.get("icpBeian") ?? "",
    allowSubmissions: (map.get("allowSubmissions") ?? "true") !== "false",
    mcpEnabled: (map.get("mcpEnabled") ?? "true") !== "false",
  };
}

export async function updateSiteSettings(
  patch: Partial<SiteSettingsDTO>,
  overrideCtx?: DbContext,
): Promise<SiteSettingsDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    await ctx.client.execute({
      sql: `INSERT INTO settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [key, String(value), now],
    });
  }
  return getSiteSettings(ctx);
}

export async function getFooterLinks(overrideCtx?: DbContext): Promise<FooterLinkDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute(
    "SELECT * FROM footer_links ORDER BY sort_order ASC, id ASC",
  );
  return res.rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title),
    url: String(r.url),
    sortOrder: Number(r.sort_order ?? 0),
    isExternal: Boolean(Number(r.is_external ?? 1)),
  }));
}

export async function createFooterLink(
  input: { title: string; url: string; isExternal?: boolean; sortOrder?: number },
  overrideCtx?: DbContext,
): Promise<FooterLinkDTO> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: `INSERT INTO footer_links (title, url, sort_order, is_external, created_at)
          VALUES (?, ?, ?, ?, ?)
          RETURNING id, title, url, sort_order, is_external`,
    args: [
      input.title,
      input.url,
      input.sortOrder ?? 10,
      input.isExternal === false ? 0 : 1,
      new Date().toISOString(),
    ],
  });
  const r = res.rows[0];
  return {
    id: Number(r.id),
    title: String(r.title),
    url: String(r.url),
    sortOrder: Number(r.sort_order ?? 0),
    isExternal: Boolean(Number(r.is_external ?? 1)),
  };
}

export async function deleteFooterLink(id: number, overrideCtx?: DbContext): Promise<boolean> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute({
    sql: "DELETE FROM footer_links WHERE id = ?",
    args: [id],
  });
  return (res.rowsAffected ?? 0) > 0;
}

export async function getAllApprovedTools(overrideCtx?: DbContext): Promise<ToolDTO[]> {
  const ctx = await resolveCtx(overrideCtx);
  const res = await ctx.client.execute(`
    SELECT ${TOOL_SELECT_COLUMNS}
    FROM tools t
    JOIN categories c ON c.id = t.category_id
    WHERE t.status = 'approved'
    ORDER BY c.sort_order ASC, t.featured DESC, t.visits DESC
  `);
  return res.rows.map((r) => mapToolRow(r as Record<string, unknown>));
}
