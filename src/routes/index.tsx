import {
  ArrowLeft,
  ArrowRight,
  FadersHorizontal,
  MagnifyingGlass,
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
import { ToolCard, ToolCompactRow } from "~/components/explore/ToolCard";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Select } from "~/components/ui/select";
import { useI18n } from "~/i18n/context";
import { formatMessage } from "~/i18n/messages";
import { cn } from "~/lib/cn";
import { SORT_OPTIONS, type SortOption } from "~/lib/types";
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

function ExplorePage() {
  const { locale, t } = useI18n();
  const search = Route.useSearch();
  const { catalog, categories, stats } = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });

  const [queryInput, setQueryInput] = useState(search.q ?? "");
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"cards" | "compact">(search.view ?? "cards");

  useEffect(() => {
    setQueryInput(search.q ?? "");
  }, [search.q]);

  const updateSearch = (patch: Partial<ExploreSearchParams>) => {
    void navigate({
      search: (prev) => {
        const next: Record<string, unknown> = {
          ...prev,
          ...patch,
          page: patch.page !== undefined ? patch.page : 1,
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

  const searchModeBadge =
    catalog.searchMode === "hybrid"
      ? t.explore.hybridBadge
      : catalog.searchMode === "fts"
        ? t.explore.ftsBadge
        : catalog.searchMode === "vector"
          ? t.explore.vectorBadge
          : null;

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

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
          {/* Compact Workspace Masthead */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-border-subtle pb-5">
            <div className="space-y-1 min-w-0">
              <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-foreground">
                {activeCategory
                  ? locale === "en"
                    ? activeCategory.nameEn
                    : activeCategory.name
                  : t.explore.title}
              </h1>
              <p className="text-[13.5px] text-muted-foreground max-w-2xl">
                {activeCategory
                  ? locale === "en"
                    ? activeCategory.descriptionEn
                    : activeCategory.description
                  : t.explore.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link to="/discover">
                <Button variant="brand" size="sm">
                  <Sparkle className="h-3.5 w-3.5" weight="fill" />
                  {t.nav.discover}
                </Button>
              </Link>
              <Link to="/mcp">
                <Button variant="secondary" size="sm">
                  MCP
                </Button>
              </Link>
            </div>
          </div>

          {/* Inline Search + Controls Toolbar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-0">
              <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground" />
              <input
                type="search"
                value={queryInput}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder={t.nav.searchPlaceholder}
                aria-label={t.nav.searchPlaceholder}
                className="h-9 w-full rounded-lg border border-border bg-field pl-9 pr-9 text-[13.5px] text-foreground placeholder:text-subtle-foreground shadow-xs transition-colors focus:border-brand-signal focus:outline-none"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={() => handleQueryChange("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-subtle-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden h-9"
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
                className="min-w-[118px]"
              />

              <div className="inline-flex h-9 items-center rounded-lg border border-border bg-surface p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  aria-label={t.explore.cardsView}
                  title={t.explore.cardsView}
                  className={cn(
                    "inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer",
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
                    "inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer",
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

          {/* Mobile quick category strip */}
          <div className="no-scrollbar flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
            <button
              type="button"
              onClick={() => updateSearch({ category: undefined })}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
                !search.category
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-muted-foreground",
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
                  {locale === "en" ? cat.nameEn : cat.name}
                </button>
              );
            })}
          </div>

          {/* Active results telemetry & active filter chips */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground-secondary num">
                {formatMessage(t.explore.resultsCount, { count: catalog.total })}
              </span>
              {searchModeBadge && (
                <Badge tone="brand">
                  {searchModeBadge} · {catalog.tookMs}ms
                </Badge>
              )}
              {search.mcp && (
                <button
                  type="button"
                  onClick={() => updateSearch({ mcp: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-signal cursor-pointer"
                >
                  {t.explore.mcpOnly} <X className="h-3 w-3" />
                </button>
              )}
              {search.openSource && (
                <button
                  type="button"
                  onClick={() => updateSearch({ openSource: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success cursor-pointer"
                >
                  {t.explore.openSourceOnly} <X className="h-3 w-3" />
                </button>
              )}
              {search.localFirst && (
                <button
                  type="button"
                  onClick={() => updateSearch({ localFirst: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground cursor-pointer"
                >
                  {t.explore.localFirstOnly} <X className="h-3 w-3" />
                </button>
              )}
              {search.chineseFriendly && (
                <button
                  type="button"
                  onClick={() => updateSearch({ chineseFriendly: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground cursor-pointer"
                >
                  {t.explore.chineseFriendlyOnly} <X className="h-3 w-3" />
                </button>
              )}
              {search.pricing && (
                <button
                  type="button"
                  onClick={() => updateSearch({ pricing: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground cursor-pointer"
                >
                  {t.pricing[search.pricing]} <X className="h-3 w-3" />
                </button>
              )}
              {search.type && (
                <button
                  type="button"
                  onClick={() => updateSearch({ type: undefined })}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground cursor-pointer"
                >
                  {t.resourceTypes[search.type]} <X className="h-3 w-3" />
                </button>
              )}
            </div>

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

          {/* Catalog Grid / Compact List / Empty State */}
          {catalog.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-16 text-center space-y-3">
              <h2 className="text-base font-semibold text-foreground">{t.explore.emptyTitle}</h2>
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
          ) : viewMode === "cards" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {catalog.items.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {catalog.items.map((tool) => (
                <ToolCompactRow key={tool.id} tool={tool} />
              ))}
            </div>
          )}

          {/* Server Pagination */}
          {catalog.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border-subtle pt-4">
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
