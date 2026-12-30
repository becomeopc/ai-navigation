import {
  ArrowLeft,
  ArrowRight,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  FadersHorizontal,
  MagnifyingGlass,
  PlugsConnected,
  Rows,
  SquaresFour,
  X,
} from "@phosphor-icons/react";
import { useDebouncedCallback } from "@tanstack/react-pacer";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { MobileFilterDrawer, type RailFilterState } from "~/components/explore/CategoryRail";
import { SpotlightCard, ToolCard, ToolCompactRow } from "~/components/explore/ToolCard";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Select } from "~/components/ui/select";
import { useI18n } from "~/i18n/context";
import { formatMessage, localize } from "~/i18n/messages";
import { cn } from "~/lib/cn";
import { type CategoryDTO, type Locale, SORT_OPTIONS, type SortOption } from "~/lib/types";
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

function getCatalogSectionHeading(
  locale: Locale,
  query: string | undefined,
  activeCategory: CategoryDTO | undefined,
): string {
  if (query) {
    return localize(locale, `「${query}」的搜索结果`, `Search results for "${query}"`);
  }
  if (activeCategory) {
    return localize(locale, activeCategory.name, activeCategory.nameEn);
  }
  return localize(locale, "全部工具", "All tools");
}

function getSearchModeBadge(
  mode: string | undefined,
  labels: { hybridBadge: string; ftsBadge: string; vectorBadge: string },
): string | null {
  switch (mode) {
    case "hybrid":
      return labels.hybridBadge;
    case "fts":
      return labels.ftsBadge;
    case "vector":
      return labels.vectorBadge;
    default:
      return null;
  }
}

function ExplorePage() {
  const { locale, t } = useI18n();
  const search = Route.useSearch();
  const { catalog, featuredShowcase, categories, stats } = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });
  const carouselRef = useRef<HTMLDivElement>(null);

  const [queryInput, setQueryInput] = useState(search.q ?? "");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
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
          page: patch.page === undefined ? 1 : patch.page,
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

  const scrollCarousel = (direction: "prev" | "next") => {
    const el = carouselRef.current;
    if (!el) return;
    const distance = Math.max(320, Math.round(el.clientWidth * 0.85));
    el.scrollBy({
      left: direction === "next" ? distance : -distance,
      behavior: "smooth",
    });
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
  const secondaryFilterCount = [
    search.type,
    search.pricing,
    search.mcp,
    search.openSource,
    search.localFirst,
    search.chineseFriendly,
  ].filter(Boolean).length;
  const activeFilterCount = secondaryFilterCount + (search.category ? 1 : 0);

  const isDefaultOverview =
    !search.q &&
    activeFilterCount === 0 &&
    (search.sort ?? "featured") === "featured" &&
    catalog.page === 1;

  const showCarousel = isDefaultOverview && viewMode === "cards" && featuredShowcase.length > 0;
  const leadShowcaseIds = new Set(featuredShowcase.slice(0, 3).map((item) => item.id));
  const mainGridItems = showCarousel
    ? [
        ...catalog.items.filter((item) => !leadShowcaseIds.has(item.id)),
        ...catalog.items.filter((item) => leadShowcaseIds.has(item.id)),
      ]
    : catalog.items;
  const searchModeBadge = getSearchModeBadge(catalog.searchMode, t.explore);

  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (search.type) {
    activeChips.push({
      key: "type",
      label: t.resourceTypes[search.type],
      onClear: () => updateSearch({ type: undefined }),
    });
  }
  if (search.pricing) {
    activeChips.push({
      key: "pricing",
      label: t.pricing[search.pricing],
      onClear: () => updateSearch({ pricing: undefined }),
    });
  }
  if (search.mcp) {
    activeChips.push({
      key: "mcp",
      label: t.explore.mcpOnly,
      onClear: () => updateSearch({ mcp: undefined }),
    });
  }
  if (search.openSource) {
    activeChips.push({
      key: "openSource",
      label: t.explore.openSourceOnly,
      onClear: () => updateSearch({ openSource: undefined }),
    });
  }
  if (search.localFirst) {
    activeChips.push({
      key: "localFirst",
      label: t.explore.localFirstOnly,
      onClear: () => updateSearch({ localFirst: undefined }),
    });
  }
  if (search.chineseFriendly) {
    activeChips.push({
      key: "chineseFriendly",
      label: t.explore.chineseFriendlyOnly,
      onClear: () => updateSearch({ chineseFriendly: undefined }),
    });
  }

  const mastheadTitle = activeCategory
    ? localize(locale, activeCategory.name, activeCategory.nameEn)
    : localize(locale, "发现真正好用的 AI 工具", "Discover the AI tools builders actually use");
  const mastheadSubtitle = activeCategory
    ? localize(locale, activeCategory.description, activeCategory.descriptionEn)
    : localize(
        locale,
        `精选 ${stats.totalApproved} 款活跃 AI 产品与编程 Agent，剔除停服与过时项目，原生支持 MCP 直连。`,
        `${stats.totalApproved} handpicked active AI tools and coding agents — pruned of stale launches and native to MCP.`,
      );
  const sectionHeading = getCatalogSectionHeading(locale, search.q, activeCategory);

  return (
    <div className="container-app py-6 sm:py-9 space-y-6 sm:space-y-8">
      {/* Shared Filter Sheet (Desktop & Mobile) */}
      <MobileFilterDrawer
        open={filterDrawerOpen}
        onOpenChange={setFilterDrawerOpen}
        categories={categories}
        totalApproved={stats.totalApproved}
        filters={railFilters}
        onPatchFilters={(patch) => updateSearch(patch)}
        onClearFilters={clearAllFilters}
      />

      {/* ── Architectural Editorial Masthead ───────────────────────────────── */}
      <section className="space-y-5 pt-1 sm:pt-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <h1 className="text-[28px] sm:text-[36px] font-semibold tracking-[-0.034em] text-foreground leading-[1.12]">
              {mastheadTitle}
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] text-muted-foreground max-w-[58ch] leading-relaxed text-pretty">
              {mastheadSubtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={copyMcpUrl}
            title="Copy Streamable HTTP MCP Endpoint"
            className="hidden sm:inline-flex shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
          >
            <PlugsConnected className="h-3.5 w-3.5 text-subtle-foreground" weight="regular" />
            <span>/api/mcp</span>
            {copiedMcp ? (
              <Check className="h-3 w-3 text-success" />
            ) : (
              <Copy className="h-3 w-3 text-subtle-foreground" />
            )}
          </button>
        </div>

        {/* Architectural Search & Filter Control Row */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex w-full lg:max-w-[540px] items-center">
            <MagnifyingGlass className="pointer-events-none absolute left-3.5 h-4 w-4 text-subtle-foreground" />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder={t.nav.searchPlaceholder}
              aria-label={t.nav.searchPlaceholder}
              className="h-10 w-full rounded-lg border border-border bg-surface pl-9.5 pr-28 text-[13.5px] text-foreground placeholder:text-subtle-foreground shadow-xs transition-[border-color,box-shadow] focus:border-border-strong focus:outline-none"
            />
            <div className="absolute right-1.5 flex items-center gap-1">
              {queryInput && (
                <button
                  type="button"
                  onClick={() => handleQueryChange("")}
                  aria-label="Clear search"
                  className="rounded p-1 text-subtle-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <Link
                to="/discover"
                search={{ q: queryInput.trim() || undefined }}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-foreground hover:bg-primary-hover transition-colors"
              >
                <span>{t.nav.discover}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 lg:justify-end">
            <button
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium transition-colors cursor-pointer",
                secondaryFilterCount > 0
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-foreground-secondary hover:border-border-strong hover:text-foreground",
              )}
            >
              <FadersHorizontal className="h-3.5 w-3.5" />
              <span>{t.explore.filters}</span>
              {secondaryFilterCount > 0 && (
                <span className="font-mono text-[11px] num">({secondaryFilterCount})</span>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <Select<SortOption>
                aria-label="Sort tools"
                value={search.sort ?? "featured"}
                onValueChange={(next) => updateSearch({ sort: next })}
                options={SORT_OPTIONS.map((opt) => ({ value: opt, label: t.sort[opt] }))}
                className="h-9 min-w-[116px] rounded-lg text-[12.5px]"
              />

              <div className="inline-flex h-9 items-center rounded-lg border border-border bg-surface p-0.5">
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
                  <SquaresFour className="h-3.5 w-3.5" />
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
                  <Rows className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Architectural Hairline Category Tab Strip (Zero Pill Soup) ──────── */}
      <nav aria-label="Categories" className="border-b border-border -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="no-scrollbar flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => updateSearch({ category: undefined })}
            className={cn(
              "relative shrink-0 pb-2.5 pt-0.5 text-[13px] transition-colors cursor-pointer whitespace-nowrap",
              search.category
                ? "text-muted-foreground hover:text-foreground"
                : "font-medium text-foreground",
            )}
          >
            <span>{t.explore.allCategories}</span>
            {!search.category && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-foreground"
              />
            )}
          </button>
          {categories.map((cat) => {
            const active = search.category === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => updateSearch({ category: active ? undefined : cat.slug })}
                className={cn(
                  "relative shrink-0 pb-2.5 pt-0.5 text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                  active
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{localize(locale, cat.name, cat.nameEn)}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-foreground"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── Active Filter & Hybrid Search Mode Chips (only when active) ── */}
      {(activeChips.length > 0 || searchModeBadge) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand-signal cursor-pointer"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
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

      {/* ── Featured Real Visual Showcase Carousel ───────────────────────────── */}
      {showCarousel && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-foreground">
              {localize(locale, "精选推荐", "Featured")}
            </h2>
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollCarousel("prev")}
                aria-label="Scroll featured left"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
              >
                <CaretLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel("next")}
                aria-label="Scroll featured right"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
              >
                <CaretRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            ref={carouselRef}
            className="no-scrollbar flex gap-4 overflow-x-auto snap-x snap-mandatory pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
          >
            {featuredShowcase.map((tool, idx) => (
              <SpotlightCard key={tool.id} tool={tool} index={idx} />
            ))}
          </div>
        </section>
      )}

      {/* ── Main 4-Column Precision Directory Grid ─────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-foreground truncate">
              {sectionHeading}
            </h2>
            <span className="font-mono text-xs text-subtle-foreground num shrink-0">
              {formatMessage(t.explore.resultsCount, { count: catalog.total })}
            </span>
          </div>

          <Link
            to="/rankings"
            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            {localize(locale, "查看榜单 →", "Rankings →")}
          </Link>
        </div>

        {catalog.items.length === 0 && (
          <div className="editorial-frame rounded-lg px-6 py-16 text-center space-y-3">
            <h3 className="text-base font-semibold text-foreground">{t.explore.emptyTitle}</h3>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">{t.explore.emptyDesc}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button variant="secondary" onClick={clearAllFilters}>
                {t.explore.clearFilters}
              </Button>
              <Link to="/discover" search={{ q: search.q }}>
                <Button variant="primary">
                  <span>{t.explore.askAiCta}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        )}

        {catalog.items.length > 0 && viewMode === "cards" && (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {mainGridItems.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        )}

        {catalog.items.length > 0 && viewMode === "compact" && (
          <div className="editorial-frame overflow-hidden rounded-lg divide-y divide-border-subtle">
            {catalog.items.map((tool) => (
              <ToolCompactRow key={tool.id} tool={tool} />
            ))}
          </div>
        )}
      </section>

      {/* ── Pagination ─────────────────────────────────────────────────────── */}
      {catalog.totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between border-t border-border-subtle pt-5"
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={catalog.page <= 1}
            onClick={() => updateSearch({ page: Math.max(1, catalog.page - 1) })}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.explore.prevPage}
          </Button>
          <span className="font-mono text-xs text-muted-foreground num">
            {catalog.page} / {catalog.totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={catalog.page >= catalog.totalPages}
            onClick={() => updateSearch({ page: Math.min(catalog.totalPages, catalog.page + 1) })}
          >
            {t.explore.nextPage}
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </nav>
      )}
    </div>
  );
}
