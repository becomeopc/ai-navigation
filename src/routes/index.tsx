import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FadersHorizontal,
  MagnifyingGlass,
  PlugsConnected,
  Rows,
  Sparkle,
  SquaresFour,
  X,
} from "@phosphor-icons/react";
import { useDebouncedCallback } from "@tanstack/react-pacer";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  DesktopCategoryRail,
  MobileFilterDrawer,
  type RailFilterState,
} from "~/components/explore/CategoryRail";
import { SpotlightCard, ToolCard, ToolCompactRow } from "~/components/explore/ToolCard";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Select } from "~/components/ui/select";
import { useI18n } from "~/i18n/context";
import { formatMessage, localize } from "~/i18n/messages";
import { cn } from "~/lib/cn";
import {
  type CategoryDTO,
  type Locale,
  SORT_OPTIONS,
  type SortOption,
  type ToolDTO,
} from "~/lib/types";
import { type ExploreSearchParams, exploreSearchSchema } from "~/lib/validation";
import { getExploreDataFn } from "~/server/functions";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => exploreSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({
    q: search.q,
    category: search.category,
    type: search.type,
    pricing: search.pricing,
    mcp: search.mcp,
    openSource: search.openSource,
    localFirst: search.localFirst,
    chineseFriendly: search.chineseFriendly,
    sort: search.sort ?? "featured",
    page: search.page ?? 1,
  }),
  loader: ({ deps }) => getExploreDataFn({ data: deps }),
  component: ExplorePage,
});

function getSpotlightPriority(tool: ToolDTO): number {
  if (tool.editorialNote && tool.installCommand) return 3;
  if (tool.installCommand) return 2;
  return 1;
}

function getCatalogSectionHeading(
  locale: Locale,
  query: string | undefined,
  activeCategory: CategoryDTO | undefined,
): string {
  if (query) {
    return localize(locale, `「${query}」的检索结果`, `Search results for "${query}"`);
  }
  if (activeCategory) {
    return localize(locale, activeCategory.name, activeCategory.nameEn);
  }
  return localize(locale, "全部收录", "All Curated Tools");
}

function ExplorePage() {
  const { locale, t } = useI18n();
  const search = Route.useSearch();
  const { catalog, categories, stats } = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });

  const [queryInput, setQueryInput] = useState(search.q ?? "");
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"cards" | "compact">(search.view ?? "cards");
  const [copiedMcp, setCopiedMcp] = useState(false);

  useEffect(() => {
    setQueryInput(search.q ?? "");
  }, [search.q]);

  const updateSearch = (patch: Partial<ExploreSearchParams>) => {
    void navigate({
      search: (prev) => {
        const next: Record<string, unknown> = {
          ...prev,
          ...patch,
          page: patch.page ?? 1,
        };
        for (const [k, v] of Object.entries(next)) {
          if (v === undefined || v === "" || v === false) delete next[k];
        }
        if (next.page === 1) delete next.page;
        if (next.sort === "featured") delete next.sort;
        return next as ExploreSearchParams;
      },
      replace: true,
    });
  };

  const debouncedQueryNav = useDebouncedCallback(
    (value: string) => {
      updateSearch({ q: value.trim() || undefined, page: 1 });
    },
    { wait: 220 },
  );

  const handleQueryChange = (value: string) => {
    setQueryInput(value);
    debouncedQueryNav(value);
  };

  const clearAllFilters = () => {
    setQueryInput("");
    void navigate({ search: {}, replace: true });
  };

  const copyMcpUrl = async () => {
    try {
      const origin = typeof window === "undefined" ? "" : window.location.origin;
      await navigator.clipboard.writeText(`${origin}/api/mcp`);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const railFilters: RailFilterState = {
    category: search.category,
    type: search.type,
    pricing: search.pricing,
    mcp: search.mcp,
    openSource: search.openSource,
    localFirst: search.localFirst,
    chineseFriendly: search.chineseFriendly,
  };

  const activeCategory = categories.find((c) => c.slug === search.category);
  const activeFilterCount = [
    search.category,
    search.type,
    search.pricing,
    search.mcp,
    search.openSource,
    search.localFirst,
    search.chineseFriendly,
  ].filter(Boolean).length;

  const isDefaultOverview =
    !search.q &&
    activeFilterCount === 0 &&
    (search.sort ?? "featured") === "featured" &&
    catalog.page === 1;

  // Curated 3-card Editorial Spotlight — prioritize tools with BOTH editorial note & install command
  const spotlightTools = isDefaultOverview
    ? [...catalog.items]
        .filter((item) => item.editorialNote || item.installCommand)
        .sort((a, b) => getSpotlightPriority(b) - getSpotlightPriority(a))
        .slice(0, 3)
    : [];
  const spotlightIds = new Set(spotlightTools.map((t) => t.id));
  const mainGridTools = isDefaultOverview
    ? catalog.items.filter((item) => !spotlightIds.has(item.id))
    : catalog.items;

  const searchModeBadges: Record<typeof catalog.searchMode, string | null> = {
    hybrid: t.explore.hybridBadge,
    fts: t.explore.ftsBadge,
    vector: t.explore.vectorBadge,
    browse: null,
  };
  const searchModeBadge = searchModeBadges[catalog.searchMode];

  const mastheadTitle = activeCategory
    ? localize(locale, activeCategory.name, activeCategory.nameEn)
    : t.explore.title;
  const mastheadSubtitle = activeCategory
    ? localize(locale, activeCategory.description, activeCategory.descriptionEn)
    : t.explore.subtitle;
  const sectionHeading = getCatalogSectionHeading(locale, search.q, activeCategory);

  const quickPills = [
    {
      key: "mcp",
      label: t.explore.mcpOnly,
      active: Boolean(search.mcp),
      onToggle: () => updateSearch({ mcp: search.mcp ? undefined : true }),
    },
    {
      key: "openSource",
      label: t.explore.openSourceOnly,
      active: Boolean(search.openSource),
      onToggle: () => updateSearch({ openSource: search.openSource ? undefined : true }),
    },
    {
      key: "localFirst",
      label: t.explore.localFirstOnly,
      active: Boolean(search.localFirst),
      onToggle: () => updateSearch({ localFirst: search.localFirst ? undefined : true }),
    },
    {
      key: "chineseFriendly",
      label: t.explore.chineseFriendlyOnly,
      active: Boolean(search.chineseFriendly),
      onToggle: () => updateSearch({ chineseFriendly: search.chineseFriendly ? undefined : true }),
    },
  ];

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">
      <DesktopCategoryRail
        categories={categories}
        totalApproved={stats.totalApproved}
        filters={railFilters}
        collapsed={railCollapsed}
        onToggleCollapse={() => setRailCollapsed((c) => !c)}
        onPatchFilters={(patch) => updateSearch(patch)}
        onClearFilters={clearAllFilters}
      />

      <MobileFilterDrawer
        open={mobileDrawerOpen}
        onOpenChange={setMobileDrawerOpen}
        categories={categories}
        totalApproved={stats.totalApproved}
        filters={railFilters}
        onPatchFilters={(patch) => updateSearch(patch)}
        onClearFilters={clearAllFilters}
      />

      <div className="min-w-0 flex-1 relative">
        {/* Quiet architectural dot-grid veil behind discovery masthead */}
        <div
          aria-hidden="true"
          className="masthead-grid pointer-events-none absolute inset-x-0 top-0 h-56"
        />

        <div className="relative mx-auto max-w-[1160px] px-4 py-7 sm:px-6 lg:px-8 space-y-7">
          {/* Discovery Masthead */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div className="space-y-1.5 min-w-0">
                <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-tight text-foreground">
                  {mastheadTitle}
                </h1>
                <p className="text-[14px] text-muted-foreground max-w-2xl">{mastheadSubtitle}</p>
              </div>

              {/* Quiet Live Protocol & Catalog Telemetry Strip */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-surface/90 px-2.5 py-1.5 font-mono text-[11.5px] text-muted-foreground shadow-xs num">
                  <span className="h-1.5 w-1.5 rounded-full bg-success-dot" />
                  <span>
                    {stats.totalApproved} {locale === "en" ? "tools" : "收录"}
                  </span>
                  <span className="opacity-40">·</span>
                  <span>{stats.totalMcp} MCP</span>
                  <span className="opacity-40">·</span>
                  <span>
                    {stats.totalOpenSource} {t.common.openSource}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={copyMcpUrl}
                  title="Copy Streamable HTTP MCP Endpoint"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11.5px] font-medium text-foreground-secondary shadow-xs hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
                >
                  <PlugsConnected className="h-3.5 w-3.5 text-brand-signal" weight="duotone" />
                  <span>/api/mcp</span>
                  {copiedMcp ? (
                    <Check className="h-3 w-3 text-success" />
                  ) : (
                    <Copy className="h-3 w-3 text-subtle-foreground" />
                  )}
                </button>
              </div>
            </div>

            {/* Command-Grade Search Bar + Quick Capability Chips */}
            <div className="space-y-2.5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1 min-w-0">
                  <MagnifyingGlass className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground" />
                  <input
                    type="search"
                    value={queryInput}
                    onChange={(e) => handleQueryChange(e.target.value)}
                    placeholder={t.nav.searchPlaceholder}
                    aria-label={t.nav.searchPlaceholder}
                    className="h-11 w-full rounded-xl border border-border bg-surface pl-10 pr-28 text-[14px] text-foreground placeholder:text-subtle-foreground shadow-sm transition-[border-color,box-shadow] focus:border-brand-signal focus:outline-none"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                    {queryInput && (
                      <button
                        type="button"
                        onClick={() => handleQueryChange("")}
                        aria-label="Clear search"
                        className="rounded-md p-1 text-subtle-foreground hover:bg-hover hover:text-foreground cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <Link
                      to="/discover"
                      search={{ q: queryInput.trim() || undefined }}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-soft border border-brand-border px-2.5 py-1 text-[11.5px] font-medium text-brand-signal hover:opacity-90 transition-opacity"
                    >
                      <Sparkle className="h-3 w-3" weight="fill" />
                      <span>{t.nav.discover}</span>
                    </Link>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setMobileDrawerOpen(true)}
                    className="lg:hidden h-11 px-3.5 rounded-xl"
                  >
                    <FadersHorizontal className="h-4 w-4" />
                    <span>{t.explore.filters}</span>
                    {activeFilterCount > 0 && (
                      <span className="ml-0.5 rounded-full bg-brand px-1.5 text-[10px] font-mono text-white num">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>

                  <Select<SortOption>
                    aria-label="Sort tools"
                    value={search.sort ?? "featured"}
                    onValueChange={(next) => updateSearch({ sort: next })}
                    options={SORT_OPTIONS.map((opt) => ({ value: opt, label: t.sort[opt] }))}
                    className="h-11 min-w-[124px] rounded-xl"
                  />

                  <div className="inline-flex h-11 items-center rounded-xl border border-border bg-surface p-1 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setViewMode("cards")}
                      aria-label={t.explore.cardsView}
                      title={t.explore.cardsView}
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
                        viewMode === "cards"
                          ? "bg-muted text-foreground"
                          : "text-subtle-foreground hover:text-foreground",
                      )}
                    >
                      <SquaresFour className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("compact")}
                      aria-label={t.explore.compactView}
                      title={t.explore.compactView}
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer",
                        viewMode === "compact"
                          ? "bg-muted text-foreground"
                          : "text-subtle-foreground hover:text-foreground",
                      )}
                    >
                      <Rows className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline capability strip (shown on mobile or when desktop rail is collapsed; active chips always visible) */}
              {(railCollapsed || activeFilterCount > 0 || searchModeBadge) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickPills.map((pill) => (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={pill.onToggle}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer",
                          !railCollapsed && !pill.active && "lg:hidden",
                          pill.active
                            ? "border-brand-border bg-brand-soft text-brand-signal"
                            : "border-border-subtle bg-surface/80 text-muted-foreground hover:border-border-strong hover:text-foreground",
                        )}
                      >
                        <span>{pill.label}</span>
                        {pill.active && <X className="h-3 w-3" />}
                      </button>
                    ))}

                    {search.pricing && (
                      <button
                        type="button"
                        onClick={() => updateSearch({ pricing: undefined })}
                        className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-[12px] font-medium text-brand-signal cursor-pointer"
                      >
                        {t.pricing[search.pricing]} <X className="h-3 w-3" />
                      </button>
                    )}
                    {search.type && (
                      <button
                        type="button"
                        onClick={() => updateSearch({ type: undefined })}
                        className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-[12px] font-medium text-brand-signal cursor-pointer"
                      >
                        {t.resourceTypes[search.type]} <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {searchModeBadge && (
                      <Badge tone="brand">
                        {searchModeBadge} · {catalog.tookMs}ms
                      </Badge>
                    )}
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="text-xs font-medium text-brand-signal hover:underline cursor-pointer"
                      >
                        {t.explore.clearFilters}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Mobile-only quick capability pills when desktop rail is expanded and no filters are active */}
              {!railCollapsed && activeFilterCount === 0 && !searchModeBadge && (
                <div className="flex lg:hidden flex-wrap items-center gap-1.5">
                  {quickPills.map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={pill.onToggle}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface/80 px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
                    >
                      <span>{pill.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile horizontal category pill strip (scrollbar hidden cleanly) */}
            <div className="no-scrollbar flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
              <button
                type="button"
                onClick={() => updateSearch({ category: undefined })}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
                  search.category
                    ? "border-border bg-surface text-muted-foreground"
                    : "border-primary bg-primary text-primary-foreground",
                )}
              >
                {t.explore.allCategories}
              </button>
              {categories.map((cat) => {
                const active = search.category === cat.slug;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => updateSearch({ category: active ? undefined : cat.slug })}
                    className={cn(
                      "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-border bg-surface text-muted-foreground",
                    )}
                  >
                    {localize(locale, cat.name, cat.nameEn)}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Curated Editorial Spotlight (default page 1 only — breaks uniform grid monotony) */}
          {spotlightTools.length > 0 && viewMode === "cards" && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[13.5px] font-semibold text-foreground">
                  {localize(locale, "编辑精选", "Editorial Spotlight")}
                </h2>
                <Link
                  to="/rankings"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  {localize(locale, "查看完整榜单 →", "View full rankings →")}
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                {spotlightTools.map((tool) => (
                  <SpotlightCard key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          )}

          {/* Main Catalog Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-foreground">{sectionHeading}</h2>
              <span className="font-mono text-xs text-subtle-foreground num">
                {formatMessage(t.explore.resultsCount, { count: catalog.total })}
              </span>
            </div>

            {catalog.items.length === 0 && (
              <div className="rounded-2xl border border-border bg-surface px-6 py-16 text-center shadow-xs space-y-3">
                <h3 className="text-base font-semibold text-foreground">{t.explore.emptyTitle}</h3>
                <p className="mx-auto max-w-md text-sm text-muted-foreground">
                  {t.explore.emptyDesc}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <Button variant="secondary" onClick={clearAllFilters}>
                    {t.explore.clearFilters}
                  </Button>
                  <Link to="/discover" search={{ q: search.q }}>
                    <Button variant="brand">
                      <Sparkle className="h-4 w-4" weight="fill" />
                      {t.explore.askAiCta}
                    </Button>
                  </Link>
                </div>
              </div>
            )}

            {catalog.items.length > 0 && viewMode === "cards" && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {mainGridTools.map((tool) => (
                  <ToolCard key={tool.id} tool={tool} />
                ))}
              </div>
            )}

            {catalog.items.length > 0 && viewMode === "compact" && (
              <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs divide-y divide-border-subtle">
                {catalog.items.map((tool) => (
                  <ToolCompactRow key={tool.id} tool={tool} />
                ))}
              </div>
            )}
          </section>

          {/* Server Pagination */}
          {catalog.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border-subtle pt-5">
              <Button
                variant="secondary"
                size="sm"
                disabled={catalog.page <= 1}
                onClick={() => updateSearch({ page: catalog.page - 1 })}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.explore.prevPage}
              </Button>

              <span className="font-mono text-xs text-muted-foreground num">
                {formatMessage(t.explore.pageInfo, {
                  page: catalog.page,
                  totalPages: catalog.totalPages,
                })}
              </span>

              <Button
                variant="secondary"
                size="sm"
                disabled={catalog.page >= catalog.totalPages}
                onClick={() => updateSearch({ page: catalog.page + 1 })}
              >
                {t.explore.nextPage}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
