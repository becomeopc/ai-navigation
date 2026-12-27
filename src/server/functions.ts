import { createServerFn } from "@tanstack/react-start";
import type { SearchFilters } from "~/lib/types";
import {
  getCategoriesWithCounts,
  getFooterLinks,
  getOverviewStats,
  getRankings,
  getRelatedTools,
  getSiteSettings,
  getToolBySlug,
  searchTools,
} from "./catalog";
import { getPublicOrigin } from "./runtime-env";

export const getShellDataFn = createServerFn({ method: "GET" }).handler(async () => {
  const [settings, footerLinks, stats] = await Promise.all([
    getSiteSettings(),
    getFooterLinks(),
    getOverviewStats(),
  ]);
  return {
    settings,
    footerLinks,
    stats,
    origin: getPublicOrigin(),
  };
});

export const getExploreDataFn = createServerFn({ method: "GET" })
  .validator((input: SearchFilters) => input)
  .handler(async ({ data }) => {
    const [catalog, categories, stats] = await Promise.all([
      searchTools({ ...data, status: "approved", pageSize: data.pageSize ?? 18 }),
      getCategoriesWithCounts(),
      getOverviewStats(),
    ]);
    return { catalog, categories, stats };
  });

export const getToolDetailFn = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }) => {
    const tool = await getToolBySlug(slug);
    if (tool?.status !== "approved") {
      return null;
    }
    const related = await getRelatedTools(tool, 4);
    return { tool, related, origin: getPublicOrigin() };
  });

export const getRankingsDataFn = createServerFn({ method: "GET" })
  .validator((board: "popular" | "stars" | "mcp" | "newest") => board)
  .handler(async ({ data: board }) => {
    const items = await getRankings(board, 50);
    return { board, items };
  });

export const getCategoriesFn = createServerFn({ method: "GET" }).handler(async () => {
  return getCategoriesWithCounts();
});
