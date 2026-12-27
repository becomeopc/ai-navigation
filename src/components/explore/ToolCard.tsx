import { ArrowUpRight, Heart, Star } from "@phosphor-icons/react";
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

function HealthDot({ status, label }: { status: HealthStatus; label: string }) {
  const color =
    status === "healthy"
      ? "bg-success-dot"
      : status === "degraded"
        ? "bg-warning-dot"
        : status === "down"
          ? "bg-destructive-dot"
          : "bg-subtle-foreground/40";
  return (
    <span
      role="img"
      className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", color)}
      title={label}
      aria-label={label}
    />
  );
}

function recordVisitBeacon(toolId: number): void {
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

export function ToolCard({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const { likes, liked, pending, onLike } = useLikeAction(tool);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const healthLabel = t.explore[tool.healthStatus];

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-4 shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-sm">
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <Link
            to="/tool/$slug"
            params={{ slug: tool.slug }}
            className="flex min-w-0 flex-1 items-center gap-3"
          >
            <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate text-[14px] font-semibold text-foreground group-hover:text-brand-signal transition-colors">
                  {tool.name}
                </h3>
                <HealthDot status={tool.healthStatus} label={healthLabel} />
              </div>
              <p className="truncate text-[12px] text-subtle-foreground">{categoryName}</p>
            </div>
          </Link>

          <a
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => recordVisitBeacon(tool.id)}
            aria-label={`${t.explore.visit} ${tool.name}`}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-subtle-foreground transition-colors hover:border-border hover:bg-hover hover:text-foreground"
          >
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>

        <Link to="/tool/$slug" params={{ slug: tool.slug }} className="mt-3 block">
          <p className="line-clamp-2 text-[13px] leading-[1.55] text-foreground-secondary">
            {tagline}
          </p>
        </Link>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {tool.mcpSupport && <Badge tone="brand">{t.common.mcp}</Badge>}
          {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
          {tool.localFirst && <Badge tone="neutral">{t.common.local}</Badge>}
          {!(tool.openSource && tool.pricing === "open-source") && (
            <Badge tone="outline">{t.pricing[tool.pricing]}</Badge>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between border-t border-border-subtle pt-2.5 text-[12px] text-subtle-foreground">
        <div className="flex items-center gap-3 num">
          {tool.githubStars > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px]">
              <Star className="h-3.5 w-3.5" weight="fill" />
              {formatCompactNumber(tool.githubStars)}
            </span>
          )}
          <span className="font-mono text-[11px]">{formatCompactNumber(tool.visits)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onLike}
            disabled={pending}
            aria-label={`${t.explore.like} ${tool.name}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer num",
              liked
                ? "bg-destructive-soft text-destructive"
                : "text-subtle-foreground hover:bg-hover hover:text-foreground",
            )}
          >
            <Heart className="h-3.5 w-3.5" weight={liked ? "fill" : "regular"} />
            <span className="font-mono text-[11px]">{likes}</span>
          </button>

          <Link
            to="/tool/$slug"
            params={{ slug: tool.slug }}
            className="rounded-md px-2 py-1 text-[12px] font-medium text-muted-foreground hover:bg-hover hover:text-foreground transition-colors"
          >
            {t.explore.details}
          </Link>
        </div>
      </div>
    </article>
  );
}

export function ToolCompactRow({ tool }: { tool: ToolDTO }) {
  const { locale, t } = useI18n();
  const { likes, liked, pending, onLike } = useLikeAction(tool);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const healthLabel = t.explore[tool.healthStatus];

  return (
    <article className="group flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5 transition-[border-color,background-color] duration-150 hover:border-border-strong hover:bg-surface-elevated">
      <Link
        to="/tool/$slug"
        params={{ slug: tool.slug }}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13.5px] font-semibold text-foreground group-hover:text-brand-signal transition-colors">
              {tool.name}
            </h3>
            <HealthDot status={tool.healthStatus} label={healthLabel} />
            <span className="hidden sm:inline text-[11px] text-subtle-foreground">
              {categoryName}
            </span>
          </div>
          <p className="truncate text-[12.5px] text-muted-foreground">{tagline}</p>
        </div>
      </Link>

      <div className="hidden md:flex items-center gap-1.5 shrink-0">
        {tool.mcpSupport && <Badge tone="brand">{t.common.mcp}</Badge>}
        {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
        {!(tool.openSource && tool.pricing === "open-source") && (
          <Badge tone="outline">{t.pricing[tool.pricing]}</Badge>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {tool.githubStars > 0 && (
          <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-subtle-foreground num pr-1">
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
            "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-mono cursor-pointer transition-colors num",
            liked
              ? "bg-destructive-soft text-destructive"
              : "text-subtle-foreground hover:bg-hover hover:text-foreground",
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
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-subtle text-subtle-foreground hover:border-border-strong hover:text-foreground transition-colors"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
