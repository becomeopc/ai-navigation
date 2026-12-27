import { ArrowsDownUp, ArrowUpRight, Heart, MagnifyingGlass, Star } from "@phosphor-icons/react";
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
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { TabsList, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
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

function RankingsPage() {
  const { locale, t } = useI18n();
  const { board, items } = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const columns = useMemo<ColumnDef<ToolDTO>[]>(
    () => [
      {
        id: "rank",
        header: t.rankings.colRank,
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-subtle-foreground num">{row.index + 1}</span>
        ),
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
              className="flex items-center gap-3 min-w-[200px] group"
            >
              <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-[13.5px] text-foreground group-hover:text-brand-signal transition-colors truncate">
                    {tool.name}
                  </span>
                  {tool.mcpSupport && <Badge tone="brand">MCP</Badge>}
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
          <Badge tone={row.original.openSource ? "success" : "outline"}>
            {t.pricing[row.original.pricing]}
          </Badge>
        ),
      },
      {
        accessorKey: "githubStars",
        header: t.rankings.colStars,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-foreground-secondary num">
            {row.original.githubStars > 0 ? (
              <>
                <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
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
        cell: ({ row }) => (
          <span className="font-mono text-xs text-foreground-secondary num">
            {row.original.visits.toLocaleString()}
          </span>
        ),
      },
      {
        accessorKey: "likes",
        header: t.rankings.colLikes,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-foreground-secondary num">
            <Heart className="h-3.5 w-3.5 text-subtle-foreground" />
            {row.original.likes.toLocaleString()}
          </span>
        ),
      },
      {
        id: "launch",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <a
            href={row.original.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.explore.visit} ${row.original.name}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-subtle text-subtle-foreground hover:border-border-strong hover:text-foreground transition-colors"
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
    <div className="container-app max-w-[1120px] py-8 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">{t.rankings.title}</h1>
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
            className="h-9 w-full rounded-lg border border-border bg-field pl-9 pr-3 text-[13px] text-foreground placeholder:text-subtle-foreground shadow-xs focus:border-brand-signal focus:outline-none"
          />
        </div>
      </div>

      {/* TanStack Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
        <table className="w-full border-collapse text-left">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-border bg-shell/80">
                {hg.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  return (
                    <th
                      key={header.id}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                      className={`px-3.5 py-2.5 text-[11.5px] font-medium text-subtle-foreground whitespace-nowrap ${
                        canSort ? "cursor-pointer select-none hover:text-foreground" : ""
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {canSort && <ArrowsDownUp className="h-3 w-3 opacity-60" />}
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
                  <td key={cell.id} className="px-3.5 py-3 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
