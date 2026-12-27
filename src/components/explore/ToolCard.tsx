import { ArrowUpRight, Check, Copy, Eye, Heart, Star, TerminalWindow } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "~/components/ui/badge";
import { useI18n } from "~/i18n/context";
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

/**
 * Editorial Spotlight Card — showcased at top of Explore index to break uniform
 * grid monotony and highlight curated tools with editorial notes and CLI commands.
 */
export function SpotlightCard({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const [copied, setCopied] = useState(false);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const host = getDisplayHost(tool.url);
  const healthLabel = t.explore[tool.healthStatus];

  const spotlightCommand = tool.installCommand || `mcp://get_tool/${tool.slug}`;

  const copyCommand = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(spotlightCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <article className="card-tactile group relative flex flex-col justify-between rounded-2xl p-5">
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <Link
            to="/tool/$slug"
            params={{ slug: tool.slug }}
            className="flex min-w-0 flex-1 items-center gap-3.5"
          >
            <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-[15px] font-semibold tracking-tight text-foreground group-hover:text-brand-signal transition-colors">
                  {tool.name}
                </h3>
                <HealthDot status={tool.healthStatus} label={healthLabel} />
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-subtle-foreground">
                <span className="truncate">{categoryName}</span>
                {host && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate font-mono text-[11px]">{host}</span>
                  </>
                )}
              </div>
            </div>
          </Link>

          <a
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => recordVisitBeacon(tool.id)}
            aria-label={`${t.explore.visit} ${tool.name}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-background/60 text-subtle-foreground transition-all duration-150 hover:border-border-strong hover:bg-surface hover:text-foreground"
          >
            <ArrowUpRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[1px] group-hover:-translate-y-[1px]" />
          </a>
        </div>

        <Link to="/tool/$slug" params={{ slug: tool.slug }} className="block space-y-2">
          <p className="line-clamp-2 text-[13px] leading-[1.6] text-foreground-secondary">
            {tagline}
          </p>
          {tool.editorialNote && locale === "zh" && (
            <p className="line-clamp-1 text-[12px] font-medium text-brand-signal">
              “{tool.editorialNote}”
            </p>
          )}
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        <button
          type="button"
          onClick={copyCommand}
          title={spotlightCommand}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-code-border bg-code px-3 py-1.5 text-left font-mono text-[11px] text-code-foreground transition-opacity hover:opacity-92 cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <TerminalWindow className="h-3.5 w-3.5 shrink-0 text-code-muted" />
            <span className="truncate">{spotlightCommand}</span>
          </span>
          {copied ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0 text-code-muted" />
          )}
        </button>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {tool.mcpSupport && <Badge tone="brand">{t.common.mcp}</Badge>}
            {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
            {tool.localFirst && <Badge tone="neutral">{t.common.local}</Badge>}
          </div>

          <div className="flex items-center gap-2.5 text-[11.5px] text-subtle-foreground font-mono num">
            {tool.githubStars > 0 && (
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
                {formatCompactNumber(tool.githubStars)}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3.5 w-3.5" />
              {tool.likes}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Primary Directory Card — Raycast Store / Linear Integrations inspired:
 * clean 2-zone tactile surface, zero internal divider clutter, zero redundant
 * "Details" text link, clearly icon-labeled telemetry, and hover-elevated launch.
 */
export function ToolCard({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const { likes, liked, pending, onLike } = useLikeAction(tool);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const host = getDisplayHost(tool.url);
  const healthLabel = t.explore[tool.healthStatus];

  return (
    <article className="card-tactile group relative flex flex-col justify-between rounded-xl p-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <Link
            to="/tool/$slug"
            params={{ slug: tool.slug }}
            className="flex min-w-0 flex-1 items-center gap-3"
          >
            <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate text-[14px] font-semibold tracking-tight text-foreground group-hover:text-brand-signal transition-colors">
                  {tool.name}
                </h3>
                <HealthDot status={tool.healthStatus} label={healthLabel} />
              </div>
              <p className="truncate text-[11.5px] text-subtle-foreground">
                <span>{categoryName}</span>
                {host && (
                  <span className="ml-1.5 font-mono text-[10.5px] opacity-80">· {host}</span>
                )}
              </p>
            </div>
          </Link>

          <a
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => recordVisitBeacon(tool.id)}
            aria-label={`${t.explore.visit} ${tool.name}`}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-subtle-foreground opacity-70 transition-all duration-150 group-hover:opacity-100 hover:bg-hover hover:text-foreground"
          >
            <ArrowUpRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-[1px] group-hover:-translate-y-[1px]" />
          </a>
        </div>

        <Link to="/tool/$slug" params={{ slug: tool.slug }} className="block">
          <p className="line-clamp-2 text-[13px] leading-[1.6] text-foreground-secondary">
            {tagline}
          </p>
        </Link>
      </div>

      {/* Bottom metadata row — clean proximity grouping, no harsh horizontal divider */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {tool.mcpSupport && <Badge tone="brand">{t.common.mcp}</Badge>}
          {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
          {tool.localFirst && <Badge tone="neutral">{t.common.local}</Badge>}
          {!(tool.openSource && tool.pricing === "open-source") && (
            <Badge tone="outline">{t.pricing[tool.pricing]}</Badge>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px] text-subtle-foreground font-mono num">
          {tool.githubStars > 0 ? (
            <span className="inline-flex items-center gap-1" title={t.tool.starsLabel}>
              <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
              {formatCompactNumber(tool.githubStars)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1" title={t.tool.visitsLabel}>
              <Eye className="h-3.5 w-3.5" />
              {formatCompactNumber(tool.visits)}
            </span>
          )}

          <button
            type="button"
            onClick={onLike}
            disabled={pending}
            aria-label={`${t.explore.like} ${tool.name}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-mono transition-colors cursor-pointer num",
              liked
                ? "bg-destructive-soft text-destructive"
                : "text-subtle-foreground hover:bg-hover hover:text-foreground",
            )}
          >
            <Heart className="h-3.5 w-3.5" weight={liked ? "fill" : "regular"} />
            <span>{likes}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Unified Compact List Row — sits inside a single elevated list surface with
 * crisp hairline dividers (Raycast Extensions directory style).
 */
export function ToolCompactRow({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const { likes, liked, pending, onLike } = useLikeAction(tool);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const healthLabel = t.explore[tool.healthStatus];

  return (
    <article className="@container group flex items-center gap-3.5 px-4 py-3 transition-colors duration-150 hover:bg-hover">
      <Link
        to="/tool/$slug"
        params={{ slug: tool.slug }}
        className="flex min-w-0 flex-1 items-center gap-3.5"
      >
        <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="truncate text-[13.5px] font-semibold text-foreground group-hover:text-brand-signal transition-colors">
              {tool.name}
            </h3>
            <HealthDot status={tool.healthStatus} label={healthLabel} />
            <span className="hidden @[480px]:inline shrink-0 text-[11px] text-subtle-foreground">
              {categoryName}
            </span>
          </div>
          <p className="truncate text-[12.5px] text-muted-foreground">{tagline}</p>
        </div>
      </Link>

      <div className="hidden @[560px]:flex items-center gap-1.5 shrink-0">
        {tool.mcpSupport && <Badge tone="brand">{t.common.mcp}</Badge>}
        {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
        {!(tool.openSource && tool.pricing === "open-source") && (
          <Badge tone="outline">{t.pricing[tool.pricing]}</Badge>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {tool.githubStars > 0 && (
          <span className="hidden @[440px]:inline-flex items-center gap-1 font-mono text-[11px] text-subtle-foreground num">
            <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
            {formatCompactNumber(tool.githubStars)}
          </span>
        )}
        <button
          type="button"
          onClick={onLike}
          disabled={pending}
          aria-label={`${t.explore.like} ${tool.name}`}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-mono cursor-pointer transition-colors num",
            liked
              ? "bg-destructive-soft text-destructive"
              : "text-subtle-foreground hover:bg-active hover:text-foreground",
          )}
        >
          <Heart className="h-3.5 w-3.5" weight={liked ? "fill" : "regular"} />
          {likes}
        </button>
        <a
          href={tool.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordVisitBeacon(tool.id)}
          aria-label={`${t.explore.visit} ${tool.name}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-surface text-subtle-foreground hover:border-border-strong hover:text-foreground transition-colors"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
