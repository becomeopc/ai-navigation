export type Locale = "zh" | "en";

export const RESOURCE_TYPES = [
  "app",
  "model",
  "agent",
  "mcp",
  "framework",
  "api",
  "infra",
  "community",
] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const PRICING_TIERS = ["free", "freemium", "paid", "open-source"] as const;
export type PricingTier = (typeof PRICING_TIERS)[number];

export const TOOL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ToolStatus = (typeof TOOL_STATUSES)[number];

export const HEALTH_STATUSES = ["healthy", "degraded", "down", "unknown"] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const SORT_OPTIONS = ["featured", "popular", "stars", "likes", "newest"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const DATA_SOURCE_KINDS = [
  "github-sync",
  "mcp-registry",
  "openrouter-models",
  "huggingface-trending",
  "hn-show-ai",
  "health-check",
] as const;
export type DataSourceKind = (typeof DATA_SOURCE_KINDS)[number];

export interface CategoryDTO {
  id: number;
  slug: string;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  icon: string;
  sortOrder: number;
  toolCount?: number;
}

export interface ToolDTO {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  taglineEn: string;
  description: string;
  descriptionEn: string;
  url: string;
  iconUrl: string | null;
  coverUrl: string | null;
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  categoryNameEn: string;
  resourceType: ResourceType;
  pricing: PricingTier;
  tags: string[];
  platforms: string[];
  capabilities: string[];
  openSource: boolean;
  mcpSupport: boolean;
  apiAvailable: boolean;
  localFirst: boolean;
  chineseFriendly: boolean;
  githubRepo: string | null;
  githubStars: number;
  license: string | null;
  installCommand: string | null;
  docsUrl: string | null;
  llmsTxtUrl: string | null;
  status: ToolStatus;
  featured: boolean;
  editorialNote: string | null;
  sourceName: string;
  healthStatus: HealthStatus;
  httpStatus: number | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  visits: number;
  likes: number;
  createdAt: string;
  updatedAt: string;
  score?: number;
  matchMode?: "hybrid" | "fts" | "vector" | "browse";
}

export interface PaginatedToolsResult {
  items: ToolDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  searchMode: "hybrid" | "fts" | "vector" | "browse";
  tookMs: number;
}

export interface SearchFilters {
  q?: string;
  category?: string;
  type?: ResourceType;
  pricing?: PricingTier;
  mcp?: boolean;
  openSource?: boolean;
  localFirst?: boolean;
  chineseFriendly?: boolean;
  featured?: boolean;
  status?: ToolStatus | "all";
  sort?: SortOption;
  page?: number;
  pageSize?: number;
}

export interface DataSourceDTO {
  id: number;
  slug: string;
  name: string;
  kind: DataSourceKind;
  endpoint: string;
  enabled: boolean;
  autoApprove: boolean;
  lastSyncedAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  itemsSynced: number;
}

export interface SyncRunDTO {
  id: number;
  sourceSlug: string;
  status: "running" | "success" | "error";
  fetchedCount: number;
  addedCount: number;
  updatedCount: number;
  failedCount: number;
  durationMs: number;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface FooterLinkDTO {
  id: number;
  title: string;
  url: string;
  sortOrder: number;
  isExternal: boolean;
}

export interface SiteSettingsDTO {
  siteTitle: string;
  siteTitleEn: string;
  siteDescription: string;
  siteDescriptionEn: string;
  copyright: string;
  icpBeian: string;
  allowSubmissions: boolean;
  mcpEnabled: boolean;
}

export interface OverviewStatsDTO {
  totalApproved: number;
  totalPending: number;
  totalMcp: number;
  totalOpenSource: number;
  totalHealthy: number;
  totalCategories: number;
}

export interface RecommendedToolItem {
  tool: ToolDTO;
  role: string;
  reason: string;
  step: number;
}

export interface RecommendationResult {
  query: string;
  summary: string;
  workflowSummary: string;
  engine: "anthropic" | "openai-compatible" | "cloudflare-ai" | "hybrid-local";
  model?: string;
  tookMs: number;
  stack: RecommendedToolItem[];
}

export interface EnrichedUrlMetadata {
  url: string;
  normalizedUrl: string;
  name: string;
  tagline: string;
  taglineEn: string;
  description: string;
  descriptionEn: string;
  iconUrl: string | null;
  suggestedCategorySlug: string;
  resourceType: ResourceType;
  pricing: PricingTier;
  tags: string[];
  platforms: string[];
  openSource: boolean;
  mcpSupport: boolean;
  apiAvailable: boolean;
  localFirst: boolean;
  githubRepo: string | null;
  githubStars: number;
  license: string | null;
  llmsTxtUrl: string | null;
  aiEnhanced: boolean;
}
