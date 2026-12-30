import { customType, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * libSQL native F32_BLOB vector column type.
 * Stored via SQL `vector32('[...]')` and queried via `vector_distance_cos(...)`.
 */
const float32Blob = (dimensions: number) =>
  customType<{ data: number[] | null; driverData: Uint8Array | null }>({
    dataType() {
      return `F32_BLOB(${dimensions})`;
    },
  });

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    nameEn: text("name_en").notNull(),
    description: text("description").notNull().default(""),
    descriptionEn: text("description_en").notNull().default(""),
    icon: text("icon").notNull().default("Sparkle"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_categories_sort").on(table.sortOrder)],
);

export const tools = sqliteTable(
  "tools",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    tagline: text("tagline").notNull(),
    taglineEn: text("tagline_en").notNull().default(""),
    description: text("description").notNull(),
    descriptionEn: text("description_en").notNull().default(""),
    url: text("url").notNull().unique(),
    iconUrl: text("icon_url"),
    coverUrl: text("cover_url"),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    resourceType: text("resource_type").notNull().default("app"),
    pricing: text("pricing").notNull().default("freemium"),
    tagsJson: text("tags_json").notNull().default("[]"),
    platformsJson: text("platforms_json").notNull().default('["web"]'),
    capabilitiesJson: text("capabilities_json").notNull().default("[]"),
    openSource: integer("open_source", { mode: "boolean" }).notNull().default(false),
    mcpSupport: integer("mcp_support", { mode: "boolean" }).notNull().default(false),
    apiAvailable: integer("api_available", { mode: "boolean" }).notNull().default(false),
    localFirst: integer("local_first", { mode: "boolean" }).notNull().default(false),
    chineseFriendly: integer("chinese_friendly", { mode: "boolean" }).notNull().default(false),
    githubRepo: text("github_repo"),
    githubStars: integer("github_stars").notNull().default(0),
    license: text("license"),
    installCommand: text("install_command"),
    docsUrl: text("docs_url"),
    llmsTxtUrl: text("llms_txt_url"),
    status: text("status").notNull().default("pending"),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    editorialNote: text("editorial_note"),
    sourceName: text("source_name").notNull().default("curated"),
    sourceExternalId: text("source_external_id"),
    healthStatus: text("health_status").notNull().default("healthy"),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms"),
    lastCheckedAt: text("last_checked_at"),
    visits: integer("visits").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    vecLocal: float32Blob(64)("vec_local"),
    vecSemantic: float32Blob(1536)("vec_semantic"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_tools_category").on(table.categoryId),
    index("idx_tools_status").on(table.status),
    index("idx_tools_featured_visits").on(table.status, table.featured, table.visits),
    index("idx_tools_stars").on(table.status, table.githubStars),
    index("idx_tools_mcp").on(table.status, table.mcpSupport),
    index("idx_tools_source_ext").on(table.sourceName, table.sourceExternalId),
  ],
);

export const dataSources = sqliteTable("data_sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  endpoint: text("endpoint").notNull(),
  configJson: text("config_json").notNull().default("{}"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  lastSyncedAt: text("last_synced_at"),
  lastStatus: text("last_status"),
  lastError: text("last_error"),
  itemsSynced: integer("items_synced").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const syncRuns = sqliteTable(
  "sync_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceSlug: text("source_slug").notNull(),
    status: text("status").notNull().default("running"),
    fetchedCount: integer("fetched_count").notNull().default(0),
    addedCount: integer("added_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    message: text("message"),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at"),
  },
  (table) => [index("idx_sync_runs_started").on(table.startedAt)],
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const footerLinks = sqliteTable("footer_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  url: text("url").notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  isExternal: integer("is_external", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});
