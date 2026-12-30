import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { LOCALE_COOKIE } from "~/lib/theme";
import type { Locale, SearchFilters } from "~/lib/types";
import {
  getCategoriesWithCounts,
  getFeaturedCoverTools,
  getFooterLinks,
  getOverviewStats,
  getRankings,
  getRelatedTools,
  getSiteSettings,
  getToolBySlug,
  searchTools,
} from "./catalog";
import { getPublicOrigin } from "./runtime-env";

function resolveSsrLocale(): Locale {
  try {
    const cookieVal = getCookie(LOCALE_COOKIE);
    if (cookieVal === "en" || cookieVal === "zh") return cookieVal;
    const acceptLang = getRequestHeader("accept-language") ?? "";
    if (acceptLang && !acceptLang.toLowerCase().startsWith("zh")) {
      return "en";
    }
  } catch {
    // Fallback when invoked outside HTTP request context
  }
  return "zh";
}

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
    locale: resolveSsrLocale(),
  };
});

export const getExploreDataFn = createServerFn({ method: "GET" })
  .validator((input: SearchFilters) => input)
  .handler(async ({ data }) => {
    const [catalog, featuredShowcase, categories, stats] = await Promise.all([
      searchTools({ ...data, status: "approved", pageSize: data.pageSize ?? 24 }),
      getFeaturedCoverTools(9),
      getCategoriesWithCounts(),
      getOverviewStats(),
    ]);
    return { catalog, featuredShowcase, categories, stats };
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
