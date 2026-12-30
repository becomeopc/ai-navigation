import { type D1DatabaseBinding, getD1Database, getRuntimeEnv } from "~/server/runtime-env";

export type SqlParam = string | number | bigint | Uint8Array | boolean | null;
export type SqlInput = string | { sql: string; args?: SqlParam[] };

export interface SqlResultSet {
  rows: Array<Record<string, unknown>>;
  rowsAffected: number;
  lastInsertRowid?: bigint;
}

export interface SqlClient {
  execute(stmt: SqlInput): Promise<SqlResultSet>;
  batch(stmts: SqlInput[], mode?: "write" | "read" | "deferred"): Promise<SqlResultSet[]>;
  close(): void;
}

export type DbDialect = "d1" | "libsql";

export interface DbContext {
  client: SqlClient;
  url: string;
  dialect: DbDialect;
  supportsNativeVector: boolean;
}

/**
 * Returns the SQL expression for storing a serialized vector literal:
 * - On libSQL: `vector32(?)` (native `F32_BLOB`)
 * - On Cloudflare D1: `?` (portable compact JSON `TEXT`, scored in V8 via cosineDistance)
 */
export function sqlVectorExpr(ctx: DbContext, placeholder = "?"): string {
  return ctx.supportsNativeVector ? `vector32(${placeholder})` : placeholder;
}

export function toSqlBool(value?: boolean): 0 | 1 {
  return value ? 1 : 0;
}

export function resolveDatabaseLabel(
  ctx: Pick<DbContext, "dialect" | "url">,
): "cloudflare-d1" | "turso-remote" | "sqlite-local" {
  if (ctx.dialect === "d1") return "cloudflare-d1";
  if (ctx.url.startsWith("libsql://")) return "turso-remote";
  return "sqlite-local";
}

function getSchemaStatements(dialect: DbDialect): readonly string[] {
  const vecLocalCol = dialect === "libsql" ? "F32_BLOB(64)" : "TEXT";
  const vecSemanticCol = dialect === "libsql" ? "F32_BLOB(1536)" : "TEXT";

  return [
    `CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'Sparkle',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(sort_order)`,

    `CREATE TABLE IF NOT EXISTS tools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      tagline_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      description_en TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL UNIQUE,
      icon_url TEXT,
      cover_url TEXT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      resource_type TEXT NOT NULL DEFAULT 'app',
      pricing TEXT NOT NULL DEFAULT 'freemium',
      tags_json TEXT NOT NULL DEFAULT '[]',
      platforms_json TEXT NOT NULL DEFAULT '["web"]',
      capabilities_json TEXT NOT NULL DEFAULT '[]',
      open_source INTEGER NOT NULL DEFAULT 0,
      mcp_support INTEGER NOT NULL DEFAULT 0,
      api_available INTEGER NOT NULL DEFAULT 0,
      local_first INTEGER NOT NULL DEFAULT 0,
      chinese_friendly INTEGER NOT NULL DEFAULT 0,
      github_repo TEXT,
      github_stars INTEGER NOT NULL DEFAULT 0,
      license TEXT,
      install_command TEXT,
      docs_url TEXT,
      llms_txt_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      featured INTEGER NOT NULL DEFAULT 0,
      editorial_note TEXT,
      source_name TEXT NOT NULL DEFAULT 'curated',
      source_external_id TEXT,
      health_status TEXT NOT NULL DEFAULT 'healthy',
      http_status INTEGER,
      latency_ms INTEGER,
      last_checked_at TEXT,
      visits INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      vec_local ${vecLocalCol},
      vec_semantic ${vecSemanticCol},
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tools_category ON tools(category_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tools_status ON tools(status)`,
    `CREATE INDEX IF NOT EXISTS idx_tools_featured_visits ON tools(status, featured, visits)`,
    `CREATE INDEX IF NOT EXISTS idx_tools_stars ON tools(status, github_stars)`,
    `CREATE INDEX IF NOT EXISTS idx_tools_mcp ON tools(status, mcp_support)`,
    `CREATE INDEX IF NOT EXISTS idx_tools_source_ext ON tools(source_name, source_external_id)`,

    `CREATE VIRTUAL TABLE IF NOT EXISTS tools_fts USING fts5(
      name,
      tagline,
      tagline_en,
      description,
      description_en,
      tags,
      category_slug,
      url,
      github_repo
    )`,

    `CREATE TABLE IF NOT EXISTS data_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT,
      last_status TEXT,
      last_error TEXT,
      items_synced INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_slug TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      fetched_count INTEGER NOT NULL DEFAULT 0,
      added_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      message TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at)`,

    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS footer_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_external INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`,
  ];
}

function normalizeD1Arg(value: SqlParam | undefined): string | number | Uint8Array | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "bigint") return Number(value);
  return value;
}

function toD1Statement(d1: D1DatabaseBinding, input: SqlInput) {
  const sql = typeof input === "string" ? input : input.sql;
  const args = typeof input === "string" ? [] : (input.args ?? []);
  const stmt = d1.prepare(sql);
  return args.length > 0 ? stmt.bind(...args.map(normalizeD1Arg)) : stmt;
}

function mapD1Result(res: {
  results?: Array<Record<string, unknown>>;
  success?: boolean;
  error?: string;
  meta?: { changes?: number; last_row_id?: number };
}): SqlResultSet {
  if (res.success === false) {
    throw new Error(res.error || "Cloudflare D1 statement failed");
  }
  const lastRowId = res.meta?.last_row_id;
  return {
    rows: Array.isArray(res.results) ? res.results : [],
    rowsAffected: Number(res.meta?.changes ?? 0),
    lastInsertRowid:
      typeof lastRowId === "number" && Number.isFinite(lastRowId) ? BigInt(lastRowId) : undefined,
  };
}

/**
 * Zero-dependency SqlClient adapter over Cloudflare's native D1 binding (`env.DB`).
 */
export function createD1SqlClient(d1: D1DatabaseBinding): SqlClient {
  return {
    async execute(stmt: SqlInput): Promise<SqlResultSet> {
      const prepared = toD1Statement(d1, stmt);
      const res = await prepared.all();
      return mapD1Result(res);
    },
    async batch(stmts: SqlInput[]): Promise<SqlResultSet[]> {
      if (stmts.length === 0) return [];
      const prepared = stmts.map((s) => toD1Statement(d1, s));
      const results = await d1.batch(prepared);
      return results.map(mapD1Result);
    },
    close(): void {
      // Managed by Cloudflare Workers runtime
    },
  };
}

let singleton: DbContext | null = null;
let initPromise: Promise<void> | null = null;
let d1SchemaReady = false;

function resolveDbConfig(): { url: string; authToken?: string } {
  const raw = getRuntimeEnv("DATABASE_URL");
  // Guard against legacy PostgreSQL URLs left over in old local .env files
  const url =
    raw && !raw.startsWith("postgres://") && !raw.startsWith("postgresql://")
      ? raw
      : "file:./data/ai-navigation.db";
  const authToken = getRuntimeEnv("DATABASE_AUTH_TOKEN");
  return { url, authToken };
}

async function ensureLocalDir(url: string): Promise<void> {
  if (!url.startsWith("file:")) return;
  try {
    const { mkdirSync } = await import("node:fs");
    const { dirname } = await import("node:path");
    const filePath = url.slice("file:".length);
    if (filePath && filePath !== ":memory:") {
      mkdirSync(dirname(filePath), { recursive: true });
    }
  } catch {
    // Running on Cloudflare Workers or read-only runtime
  }
}

async function ensureToolsCoverColumn(client: SqlClient): Promise<void> {
  const cols = await client.execute("PRAGMA table_info(tools)");
  const hasCover = cols.rows.some((r) => String(r.name) === "cover_url");
  if (!hasCover) {
    await client.execute("ALTER TABLE tools ADD COLUMN cover_url TEXT");
  }
}

export async function initializeSchema(
  client: SqlClient,
  url: string,
  dialect: DbDialect = "libsql",
): Promise<void> {
  const statements = getSchemaStatements(dialect);
  if (dialect === "d1") {
    // Single atomic round-trip on Cloudflare D1 (D1 manages WAL/durability natively)
    await client.batch([...statements], "write");
    await ensureToolsCoverColumn(client);
    return;
  }

  if (url.startsWith("file:") || url === ":memory:") {
    await client.execute("PRAGMA foreign_keys = ON");
    await client.execute("PRAGMA busy_timeout = 5000");
    if (url.startsWith("file:")) {
      await client.execute("PRAGMA journal_mode = WAL");
      await client.execute("PRAGMA synchronous = NORMAL");
    }
  }
  for (const sql of statements) {
    await client.execute(sql);
  }
  await ensureToolsCoverColumn(client);
}

async function createLibsqlClient(url: string, authToken?: string): Promise<SqlClient> {
  const { createClient } = await import("@libsql/client");
  const raw = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  });
  return {
    async execute(stmt: SqlInput): Promise<SqlResultSet> {
      const res =
        typeof stmt === "string"
          ? await raw.execute(stmt)
          : await raw.execute({ sql: stmt.sql, args: stmt.args ?? [] });
      return {
        rows: res.rows as unknown as Array<Record<string, unknown>>,
        rowsAffected: res.rowsAffected,
        lastInsertRowid: res.lastInsertRowid,
      };
    },
    async batch(stmts: SqlInput[], mode?: "write" | "read" | "deferred"): Promise<SqlResultSet[]> {
      if (stmts.length === 0) return [];
      const mapped = stmts.map((s) =>
        typeof s === "string" ? s : { sql: s.sql, args: s.args ?? [] },
      );
      const results = await raw.batch(mapped, mode);
      return results.map((res) => ({
        rows: res.rows as unknown as Array<Record<string, unknown>>,
        rowsAffected: res.rowsAffected,
        lastInsertRowid: res.lastInsertRowid,
      }));
    },
    close(): void {
      raw.close();
    },
  };
}

/**
 * Create an isolated Cloudflare D1 DbContext (used for D1 runtime & Miniflare integration tests).
 */
export async function createD1DbContext(d1: D1DatabaseBinding): Promise<DbContext> {
  const client = createD1SqlClient(d1);
  await initializeSchema(client, "cloudflare:d1", "d1");
  return {
    client,
    url: "cloudflare:d1",
    dialect: "d1",
    supportsNativeVector: false,
  };
}

/**
 * Create an isolated libSQL DbContext (used for tests with `:memory:` or local CLI scripts).
 */
export async function createDbContext(url: string, authToken?: string): Promise<DbContext> {
  await ensureLocalDir(url);
  const client = await createLibsqlClient(url, authToken);
  await initializeSchema(client, url, "libsql");
  return {
    client,
    url,
    dialect: "libsql",
    supportsNativeVector: true,
  };
}

/**
 * Resolves the active database context:
 * 1. When running on Cloudflare Workers with `env.DB` bound: constructs a fresh per-request
 *    D1 DbContext (never caches request-bound D1 handles across Worker requests).
 * 2. Otherwise (local Bun/Docker/CLI/tests): returns the local SQLite/libSQL singleton.
 */
export async function getDbContext(): Promise<DbContext> {
  const d1 = getD1Database();
  if (d1) {
    const client = createD1SqlClient(d1);
    if (!d1SchemaReady) {
      await initializeSchema(client, "cloudflare:d1", "d1");
      d1SchemaReady = true;
    }
    return {
      client,
      url: "cloudflare:d1",
      dialect: "d1",
      supportsNativeVector: false,
    };
  }

  const { url, authToken } = resolveDbConfig();
  if (singleton && singleton.url === url) {
    if (initPromise) await initPromise;
    return singleton;
  }

  await ensureLocalDir(url);
  const client = await createLibsqlClient(url, authToken);
  singleton = {
    client,
    url,
    dialect: "libsql",
    supportsNativeVector: true,
  };
  initPromise = initializeSchema(client, url, "libsql");
  await initPromise;
  return singleton;
}

/**
 * Override singleton DB context (used by unit/integration tests).
 */
export function setDbContextForTests(ctx: DbContext | null): void {
  singleton = ctx;
  initPromise = null;
  d1SchemaReady = false;
}

export function closeDatabase(): void {
  if (singleton) {
    try {
      singleton.client.close();
    } catch {
      // ignore close errors
    }
    singleton = null;
    initPromise = null;
  }
  d1SchemaReady = false;
}

export * from "./schema";
