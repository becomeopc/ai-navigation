import {
  ArrowsDownUp,
  ArrowUpRight,
  CaretDown,
  CaretUp,
  Eye,
  Heart,
  MagnifyingGlass,
  Star,
} from "@phosphor-icons/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { z } from "zod";
import { HealthDot, recordVisitBeacon } from "~/components/explore/ToolCard";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { TabsList, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
import { localize } from "~/i18n/messages";
import { cn } from "~/lib/cn";
import type { ToolDTO } from "~/lib/types";
import { getRankingsDataFn } from "~/server/functions";

const rankingsSearchSchema = z.object({
  board: z.enum(["popular", "stars", "mcp", "newest"]).optional().catch("popular"),
});

export const Route = createFileRoute("/rankings")({
  validateSearch: (search: Record<string, unknown>) => rankingsSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ board: search.board ?? "popular" }),
  loader: ({ deps }) => getRankingsDataFn({ data: deps.board }),
  component: RankingsPage,
});

function getBoardMetricValue(tool: ToolDTO, board: string): number {
  if (board === "stars") return tool.githubStars;
  if (board === "mcp") return tool.githubStars > 0 ? tool.githubStars : tool.visits;
  return tool.visits;
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-brand-soft text-brand-signal";
  if (rank <= 3) return "bg-muted text-foreground";
  return "text-subtle-foreground";
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") {
    return <CaretUp className="h-3 w-3 text-brand-signal" weight="fill" />;
  }
  if (direction === "desc") {
    return <CaretDown className="h-3 w-3 text-brand-signal" weight="fill" />;
  }
  return <ArrowsDownUp className="h-3 w-3 opacity-50" />;
}

function RankingsPage() {
  const { locale, t } = useI18n();
  const { board, items } = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const topThree = items.slice(0, 3);
  const showPodium =
    globalFilter.trim().length === 0 && sorting.length === 0 && topThree.length >= 3;

  const columns = useMemo<ColumnDef<ToolDTO>[]>(
    () => [
      {
        id: "rank",
        header: t.rankings.colRank,
        enableSorting: false,
        cell: ({ row }) => {
          const rank = row.index + 1;
          return (
            <span
              className={cn(
                "inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 font-mono text-[11.5px] font-semibold num",
                getRankBadgeClass(rank),
              )}
            >
              {String(rank).padStart(2, "0")}
            </span>
          );
        },
      },
      {
        accessorKey: "name",
        header: t.rankings.colTool,
        cell: ({ row }) => {
          const tool = row.original;
          return (
            <Link
              to="/tool/$slug"
              params={{ slug: tool.slug }}
              className="flex items-center gap-3 min-w-[220px] group"
            >
              <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-[13.5px] text-foreground group-hover:text-brand-signal transition-colors truncate">
                    {tool.name}
                  </span>
                  <HealthDot status={tool.healthStatus} label={t.explore[tool.healthStatus]} />
                  {tool.mcpSupport && (
                    <span className="rounded border border-border px-1 py-px font-mono text-[10px] text-muted-foreground">
                      MCP
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate max-w-[320px]">
                  {locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline}
                </p>
              </div>
            </Link>
          );
        },
      },
      {
        accessorKey: "categoryName",
        header: t.rankings.colCategory,
        cell: ({ row }) => (
          <span className="text-xs text-foreground-secondary whitespace-nowrap">
            {locale === "en" ? row.original.categoryNameEn : row.original.categoryName}
          </span>
        ),
      },
      {
        accessorKey: "pricing",
        header: t.rankings.colPricing,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {t.pricing[row.original.pricing]}
          </span>
        ),
      },
      {
        accessorKey: "githubStars",
        header: t.rankings.colStars,
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-1 font-mono text-xs text-foreground-secondary num w-full">
            {row.original.githubStars > 0 ? (
              <>
                <Star className="h-3 w-3 text-subtle-foreground" weight="fill" />
                {row.original.githubStars.toLocaleString()}
              </>
            ) : (
              <span className="text-subtle-foreground">—</span>
            )}
          </span>
        ),
      },
      {
        accessorKey: "visits",
        header: t.rankings.colVisits,
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="block text-right font-mono text-xs text-foreground-secondary num">
            {row.original.visits.toLocaleString()}
          </span>
        ),
      },
      {
        accessorKey: "likes",
        header: t.rankings.colLikes,
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="inline-flex items-center justify-end gap-1 font-mono text-xs text-foreground-secondary num w-full">
            <Heart className="h-3.5 w-3.5 text-subtle-foreground" />
            {row.original.likes.toLocaleString()}
          </span>
        ),
      },
      {
        id: "open",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <a
            href={row.original.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => recordVisitBeacon(row.original.id)}
            aria-label={`${t.explore.visit} ${row.original.name}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-surface text-subtle-foreground hover:border-border-strong hover:text-foreground transition-colors"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        ),
      },
    ],
    [locale, t],
  );

  const table = useReactTable({
    data: items,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _colId, filterValue) => {
      const q = String(filterValue).toLowerCase();
      const item = row.original;
      return (
        item.name.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.taglineEn.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.categoryNameEn.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="container-app max-w-[1160px] py-8 space-y-7">
      {/* Header + Controls */}
      <header className="space-y-4 border-b border-border pb-5">
        <div className="space-y-1.5">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-foreground">
            {t.rankings.title}
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl">{t.rankings.subtitle}</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsRoot
            value={board}
            onValueChange={(next) => {
              setSorting([]);
              void navigate({
                search: { board: next as "popular" | "stars" | "mcp" | "newest" },
                replace: true,
              });
            }}
          >
            <TabsList className="overflow-x-auto max-w-full">
              <TabTrigger value="popular">{t.rankings.boardPopular}</TabTrigger>
              <TabTrigger value="stars">{t.rankings.boardStars}</TabTrigger>
              <TabTrigger value="mcp">{t.rankings.boardMcp}</TabTrigger>
              <TabTrigger value="newest">{t.rankings.boardNewest}</TabTrigger>
            </TabsList>
          </TabsRoot>

          <div className="relative w-full sm:w-72">
            <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground" />
            <input
              type="search"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={t.rankings.filterPlaceholder}
              className="h-9 w-full rounded-xl border border-border bg-field pl-9 pr-3 text-[13px] text-foreground placeholder:text-subtle-foreground shadow-xs focus:border-brand-signal focus:outline-none"
            />
          </div>
        </div>
      </header>

      {/* Top-3 Editorial Leaders Strip (no clipped bar, no decorative progress meters) */}
      {showPodium && (
        <section className="space-y-3">
          <h2 className="text-[13px] font-medium text-muted-foreground">
            {t.rankings.topPodiumTitle}
          </h2>
          <div className="editorial-frame overflow-hidden rounded-lg grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
            {topThree.map((tool, index) => {
              const rank = index + 1;
              const isLeader = rank === 1;
              const metric = getBoardMetricValue(tool, board);
              const tagline = localize(locale, tool.tagline, tool.taglineEn);
              const categoryName = localize(locale, tool.categoryName, tool.categoryNameEn);
              const isStarBoard = board === "stars" || (board === "mcp" && tool.githubStars > 0);
              return (
                <article
                  key={tool.id}
                  className="group flex flex-col justify-between p-5 space-y-4 transition-colors duration-150 hover:bg-hover"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold num",
                          isLeader
                            ? "bg-primary text-primary-foreground"
                            : "bg-shell text-muted-foreground",
                        )}
                      >
                        #{rank}
                      </span>
                      <a
                        href={tool.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordVisitBeacon(tool.id)}
                        aria-label={`${t.explore.visit} ${tool.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-hover hover:text-foreground"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </div>

                    <Link
                      to="/tool/$slug"
                      params={{ slug: tool.slug }}
                      className="flex items-center gap-3"
                    >
                      <ToolIcon
                        name={tool.name}
                        url={tool.url}
                        iconUrl={tool.iconUrl}
                        categorySlug={tool.categorySlug}
                        size="md"
                      />
                      <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-semibold text-foreground transition-colors group-hover:text-brand-signal">
                          {tool.name}
                        </h3>
                        <p className="text-[11.5px] text-subtle-foreground truncate">
                          {categoryName}
                        </p>
                      </div>
                    </Link>

                    <p className="line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground text-pretty">
                      {tagline}
                    </p>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-t border-border-subtle pt-3">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[14px] font-semibold text-foreground num">
                      {isStarBoard ? (
                        <Star className="h-3.5 w-3.5 text-subtle-foreground" weight="fill" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 text-subtle-foreground" />
                      )}
                      {metric.toLocaleString()}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-subtle-foreground num">
                      <Heart className="h-3.5 w-3.5" />
                      {tool.likes}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Leaderboard TanStack Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-medium text-muted-foreground">
            {t.rankings.allRankingsTitle}
          </h2>
          <span className="font-mono text-xs text-subtle-foreground num">
            {table.getRowModel().rows.length} / {items.length}
          </span>
        </div>

        <div className="editorial-frame overflow-x-auto rounded-lg">
          <table className="w-full border-collapse text-left">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-border bg-shell/85">
                  {hg.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    const sortDir = header.column.getIsSorted();
                    const isNumeric = Boolean(
                      (header.column.columnDef.meta as { numeric?: boolean } | undefined)?.numeric,
                    );
                    return (
                      <th
                        key={header.id}
                        onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                        className={cn(
                          "px-4 py-3 text-[11.5px] font-medium text-subtle-foreground whitespace-nowrap",
                          canSort && "cursor-pointer select-none hover:text-foreground",
                          isNumeric && "text-right",
                        )}
                      >
                        <span
                          className={cn(
                            "inline-flex items-center gap-1",
                            isNumeric && "justify-end",
                          )}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {canSort && <SortIcon direction={sortDir} />}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-hover transition-colors">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
