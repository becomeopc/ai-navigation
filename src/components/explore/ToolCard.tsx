import { ArrowUpRight, Heart, Star } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useI18n } from "~/i18n/context";
import { localize } from "~/i18n/messages";
import { cn } from "~/lib/cn";
import type { HealthStatus, ToolDTO } from "~/lib/types";
import { ToolIcon } from "./ToolIcon";

function formatCompactNumber(value: number): string {
  if (value >= 100_000) return `${(value / 1000).toFixed(0)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

function getDisplayHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const HEALTH_DOT_COLOR: Record<HealthStatus, string> = {
  healthy: "bg-success-dot",
  degraded: "bg-warning-dot",
  down: "bg-destructive-dot",
  unknown: "bg-subtle-foreground/40",
};

export function HealthDot({ status, label }: { status: HealthStatus; label: string }) {
  return (
    <span
      role="img"
      className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", HEALTH_DOT_COLOR[status])}
      title={label}
      aria-label={label}
    />
  );
}

export function recordVisitBeacon(toolId: number): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon(`/api/tools/${toolId}/visit`);
      return;
    }
    void fetch(`/api/tools/${toolId}/visit`, { method: "POST", keepalive: true });
  } catch {
    // non-blocking telemetry
  }
}

function useLikeAction(tool: ToolDTO) {
  const storageKey = `ainav:liked:${tool.id}`;
  const [likes, setLikes] = useState(tool.likes);
  const [liked, setLiked] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const ts = Number(window.localStorage.getItem(storageKey) ?? "0");
      return ts > 0 && Date.now() - ts < 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });
  const [pending, setPending] = useState(false);

  const onLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (liked || pending) return;
    setPending(true);
    setLiked(true);
    setLikes((n) => n + 1);

    try {
      const res = await fetch(`/api/tools/${tool.id}/like`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; likes?: number; alreadyLiked?: boolean };
      if (data.ok && typeof data.likes === "number") {
        setLikes(data.likes);
        window.localStorage.setItem(storageKey, String(Date.now()));
      } else if (data.alreadyLiked) {
        setLikes(tool.likes);
        window.localStorage.setItem(storageKey, String(Date.now()));
      } else {
        setLiked(false);
        setLikes(tool.likes);
      }
    } catch {
      setLiked(false);
      setLikes(tool.likes);
    } finally {
      setPending(false);
    }
  };

  return { likes, liked, pending, onLike };
}

function buildMetaTokens(
  tool: ToolDTO,
  mcpLabel: string,
  ossLabel: string,
  localLabel: string,
): string[] {
  const parts: string[] = [];
  if (tool.mcpSupport) parts.push(mcpLabel);
  if (tool.openSource) parts.push(ossLabel);
  if (tool.localFirst && parts.length < 2) parts.push(localLabel);
  return parts;
}

/**
 * Featured Visual Showcase Card — Curated.design × Raycast Store discipline:
 * crisp 16:10 real product preview framed by a sharp hairline + quiet metadata strip.
 */
export function SpotlightCard({ tool }: { tool: ToolDTO; index?: number }) {
  const { locale } = useI18n();
  const tagline = localize(locale, tool.tagline, tool.taglineEn);
  const categoryName = localize(locale, tool.categoryName, tool.categoryNameEn);

  return (
    <Link
      to="/tool/$slug"
      params={{ slug: tool.slug }}
      className="card-tactile group flex shrink-0 snap-start flex-col overflow-hidden rounded-lg w-[84vw] max-w-[360px] sm:w-[356px] lg:w-[calc((100%-32px)/3)] lg:max-w-none"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border-subtle bg-shell">
        {tool.coverUrl ? (
          <img
            src={tool.coverUrl}
            alt={tool.name}
            loading="eager"
            decoding="async"
            className="h-full w-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.018]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-shell">
            <ToolIcon
              name={tool.name}
              url={tool.url}
              iconUrl={tool.iconUrl}
              categorySlug={tool.categorySlug}
              size="xl"
            />
          </div>
        )}
      </div>

      <div className="flex flex-1 items-start gap-3 p-4">
        <ToolIcon
          name={tool.name}
          url={tool.url}
          iconUrl={tool.iconUrl}
          categorySlug={tool.categorySlug}
          size="md"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="truncate text-[14px] font-semibold tracking-[-0.015em] text-foreground transition-colors group-hover:text-brand-signal">
              {tool.name}
            </h3>
            {tool.githubStars > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-subtle-foreground num">
                <Star className="h-3 w-3 text-subtle-foreground" weight="fill" />
                {formatCompactNumber(tool.githubStars)}
              </span>
            ) : (
              <span className="shrink-0 text-[11px] text-subtle-foreground">{categoryName}</span>
            )}
          </div>
          <p className="line-clamp-2 text-[12.5px] leading-[1.58] text-muted-foreground text-pretty">
            {tagline}
          </p>
        </div>
      </div>
    </Link>
  );
}

/**
 * Precision Directory Card — Linear Integrations × Raycast Store anatomy:
 * compact horizontal identity header (no wasted icon whitespace, no pill clutter),
 * crisp 2-line summary, whisper-quiet footer metadata.
 */
export function ToolCard({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const tagline = localize(locale, tool.tagline, tool.taglineEn);
  const categoryName = localize(locale, tool.categoryName, tool.categoryNameEn);
  const host = getDisplayHost(tool.url);
  const metaTokens = buildMetaTokens(tool, t.common.mcp, t.common.openSource, t.common.local);

  return (
    <article className="card-tactile group relative flex flex-col justify-between rounded-lg p-4 gap-3.5">
      <Link to="/tool/$slug" params={{ slug: tool.slug }} className="flex flex-col gap-3 flex-1">
        <div className="flex items-center gap-3 min-w-0">
          <ToolIcon
            name={tool.name}
            url={tool.url}
            iconUrl={tool.iconUrl}
            categorySlug={tool.categorySlug}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[14px] font-semibold tracking-[-0.015em] text-foreground transition-colors group-hover:text-brand-signal">
              {tool.name}
            </h3>
            <p className="truncate text-[11.5px] text-subtle-foreground">{categoryName}</p>
          </div>
        </div>

        <p className="line-clamp-2 text-[13px] leading-[1.58] text-muted-foreground text-pretty">
          {tagline}
        </p>
      </Link>

      <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-2.5 text-[11.5px] text-subtle-foreground">
        <span className="truncate">{metaTokens.length > 0 ? metaTokens.join(" · ") : host}</span>

        <div className="flex items-center gap-2 shrink-0">
          {tool.githubStars > 0 && (
            <span
              className="inline-flex items-center gap-1 font-mono text-[11px] text-subtle-foreground num"
              title={t.tool.starsLabel}
            >
              <Star className="h-3 w-3" weight="fill" />
              {formatCompactNumber(tool.githubStars)}
            </span>
          )}
          <a
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => recordVisitBeacon(tool.id)}
            aria-label={`${t.explore.visit} ${tool.name}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-subtle-foreground opacity-65 transition-all hover:bg-hover hover:text-foreground hover:opacity-100"
          >
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-[1px] group-hover:-translate-y-[1px]" />
          </a>
        </div>
      </div>
    </article>
  );
}

/**
 * Clean Compact List Row — sits inside a single hairline surface with crisp row dividers.
 */
export function ToolCompactRow({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const { likes, liked, pending, onLike } = useLikeAction(tool);

  const tagline = localize(locale, tool.tagline, tool.taglineEn);
  const categoryName = localize(locale, tool.categoryName, tool.categoryNameEn);

  return (
    <article className="@container group flex items-center gap-3.5 px-4 py-3 transition-colors duration-150 hover:bg-hover">
      <Link
        to="/tool/$slug"
        params={{ slug: tool.slug }}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <ToolIcon
          name={tool.name}
          url={tool.url}
          iconUrl={tool.iconUrl}
          categorySlug={tool.categorySlug}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="truncate text-[13.5px] font-semibold text-foreground group-hover:text-brand-signal transition-colors">
              {tool.name}
            </h3>
            <span className="hidden @[480px]:inline shrink-0 text-[11.5px] text-subtle-foreground">
              {categoryName}
            </span>
          </div>
          <p className="truncate text-[12.5px] text-muted-foreground">{tagline}</p>
        </div>
      </Link>

      <div className="hidden @[640px]:flex items-center gap-2 shrink-0 text-[11.5px] text-subtle-foreground">
        {tool.mcpSupport && <span className="font-mono">MCP</span>}
        {tool.openSource && <span>{t.common.openSource}</span>}
      </div>

      <div className="flex items-center gap-2 shrink-0 font-mono text-[11.5px] text-subtle-foreground num">
        {tool.githubStars > 0 && (
          <span className="hidden @[560px]:inline-flex items-center gap-1">
            <Star className="h-3 w-3" weight="fill" />
            {formatCompactNumber(tool.githubStars)}
          </span>
        )}
        <button
          type="button"
          onClick={onLike}
          disabled={pending}
          aria-label={`${t.explore.like} ${tool.name}`}
          className={cn(
            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors cursor-pointer",
            liked
              ? "bg-destructive-soft text-destructive"
              : "text-subtle-foreground hover:bg-hover hover:text-foreground",
          )}
        >
          <Heart className="h-3.5 w-3.5" weight={liked ? "fill" : "regular"} />
          <span>{likes}</span>
        </button>
        <a
          href={tool.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordVisitBeacon(tool.id)}
          aria-label={`${t.explore.visit} ${tool.name}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-subtle-foreground hover:bg-hover hover:text-foreground transition-colors"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
