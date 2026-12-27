import { type Client, createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getRuntimeEnv } from "~/server/runtime-env";
import * as schema from "./schema";

export type AppDatabase = LibSQLDatabase<typeof schema>;

export interface DbContext {
  client: Client;
  db: AppDatabase;
  url: string;
}

const SCHEMA_STATEMENTS: readonly string[] = [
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
    vec_local F32_BLOB(64),
    vec_semantic F32_BLOB(1536),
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

let singleton: DbContext | null = null;
let initPromise: Promise<void> | null = null;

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

export async function initializeSchema(client: Client, url: string): Promise<void> {
  if (url.startsWith("file:") || url === ":memory:") {
    await client.execute("PRAGMA foreign_keys = ON");
    await client.execute("PRAGMA busy_timeout = 5000");
    if (url.startsWith("file:")) {
      await client.execute("PRAGMA journal_mode = WAL");
      await client.execute("PRAGMA synchronous = NORMAL");
    }
  }
  for (const sql of SCHEMA_STATEMENTS) {
    await client.execute(sql);
  }
}

/**
 * Create an isolated DbContext (used for tests with `:memory:` or CLI scripts).
 */
export async function createDbContext(url: string, authToken?: string): Promise<DbContext> {
  await ensureLocalDir(url);
  const client = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  });
  await initializeSchema(client, url);
  const db = drizzle(client, { schema });
  return { client, db, url };
}

export async function getDbContext(): Promise<DbContext> {
  const { url, authToken } = resolveDbConfig();
  if (singleton && singleton.url === url) {
    if (initPromise) await initPromise;
    return singleton;
  }

  await ensureLocalDir(url);
  const client = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  });
  const db = drizzle(client, { schema });
  singleton = { client, db, url };
  initPromise = initializeSchema(client, url);
  await initPromise;
  return singleton;
}

/**
 * Override singleton DB context (used by unit/integration tests).
 */
export function setDbContextForTests(ctx: DbContext | null): void {
  singleton = ctx;
  initPromise = null;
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
}

export * from "./schema";
