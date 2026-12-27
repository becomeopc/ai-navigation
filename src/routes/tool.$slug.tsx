import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  FileCode,
  GithubLogo,
  Heart,
  Star,
  TerminalWindow,
} from "@phosphor-icons/react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { ToolCard } from "~/components/explore/ToolCard";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { useI18n } from "~/i18n/context";
import { cn } from "~/lib/cn";
import { getToolDetailFn } from "~/server/functions";

export const Route = createFileRoute("/tool/$slug")({
  loader: async ({ params }) => {
    const data = await getToolDetailFn({ data: params.slug });
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.tool.name} — AI Nav` : "Tool — AI Nav" },
      { name: "description", content: loaderData?.tool.tagline ?? "" },
    ],
  }),
  component: ToolDetailPage,
});

function ToolDetailPage() {
  const { locale, t } = useI18n();
  const { tool, related, origin } = Route.useLoaderData();
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedInstall, setCopiedInstall] = useState(false);
  const [likes, setLikes] = useState(tool.likes);
  const [liked, setLiked] = useState(false);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const description = locale === "en" ? tool.descriptionEn || tool.description : tool.description;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;

  const copyMarkdown = async () => {
    try {
      const res = await fetch(`/api/v1/tools/${tool.slug}?format=md`);
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyInstall = async () => {
    if (!tool.installCommand) return;
    try {
      await navigator.clipboard.writeText(tool.installCommand);
      setCopiedInstall(true);
      setTimeout(() => setCopiedInstall(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleLike = async () => {
    if (liked) return;
    setLiked(true);
    setLikes((n) => n + 1);
    try {
      const res = await fetch(`/api/tools/${tool.id}/like`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; likes?: number };
      if (data.ok && typeof data.likes === "number") setLikes(data.likes);
    } catch {
      setLiked(false);
      setLikes(tool.likes);
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_tool", arguments: { slug: tool.slug } },
    },
    null,
    2,
  );

  const healthTone =
    tool.healthStatus === "healthy"
      ? "success"
      : tool.healthStatus === "degraded"
        ? "warning"
        : tool.healthStatus === "down"
          ? "destructive"
          : "neutral";

  return (
    <div className="container-app max-w-[1040px] py-8 space-y-8">
      <div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.tool.backToExplore}
        </Link>
      </div>

      {/* Header block */}
      <div className="rounded-xl border border-border bg-surface p-6 shadow-xs space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="lg" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-foreground">{tool.name}</h1>
                <Badge tone={healthTone}>{t.explore[tool.healthStatus]}</Badge>
                {tool.featured && <Badge tone="brand">{t.common.featured}</Badge>}
              </div>
              <p className="text-sm text-foreground-secondary max-w-2xl">{tagline}</p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-subtle-foreground">
                <Link
                  to="/"
                  search={{ category: tool.categorySlug }}
                  className="hover:text-foreground transition-colors"
                >
                  {categoryName}
                </Link>
                <span>·</span>
                <span>{t.resourceTypes[tool.resourceType]}</span>
                <span>·</span>
                <span>{t.pricing[tool.pricing]}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={tool.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (typeof navigator.sendBeacon === "function") {
                  navigator.sendBeacon(`/api/tools/${tool.id}/visit`);
                }
              }}
            >
              <Button variant="primary" size="md">
                {t.tool.visitWebsite}
                <ArrowUpRight className="h-4 w-4" />
              </Button>
            </a>

            <Button
              variant="secondary"
              size="md"
              onClick={handleLike}
              className={cn(
                liked && "border-destructive-border bg-destructive-soft text-destructive",
              )}
            >
              <Heart className="h-4 w-4" weight={liked ? "fill" : "regular"} />
              <span className="font-mono text-xs num">{likes}</span>
            </Button>

            <Button variant="secondary" size="md" onClick={copyMarkdown}>
              {copiedMd ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
              {copiedMd ? t.tool.copied : t.tool.copyMarkdown}
            </Button>
          </div>
        </div>

        <p className="text-[14px] leading-7 text-foreground-secondary max-w-[74ch]">
          {description}
        </p>

        {tool.editorialNote && (
          <div className="rounded-lg border border-brand-border bg-brand-soft px-4 py-3 text-[13px] text-foreground">
            <span className="font-semibold text-brand-signal mr-2">{t.tool.editorialNote}:</span>
            {tool.editorialNote}
          </div>
        )}

        {/* Tags & Capabilities */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {tool.mcpSupport && <Badge tone="brand">MCP Native</Badge>}
          {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
          {tool.localFirst && <Badge tone="neutral">{t.common.local}</Badge>}
          {tool.apiAvailable && <Badge tone="neutral">{t.common.api}</Badge>}
          {tool.tags.map((tag) => (
            <Badge key={tag} tone="outline">
              #{tag}
            </Badge>
          ))}
        </div>
      </div>

      {/* Telemetry + Install / Links Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Telemetry */}
        <div className="rounded-xl border border-border bg-surface p-5 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-foreground">{t.tool.telemetryTitle}</h2>
          <dl className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">{t.tool.visitsLabel}</dt>
              <dd className="font-mono font-medium num">{tool.visits.toLocaleString()}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">{t.tool.likesLabel}</dt>
              <dd className="font-mono font-medium num">{likes.toLocaleString()}</dd>
            </div>
            {tool.githubStars > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">{t.tool.starsLabel}</dt>
                <dd className="inline-flex items-center gap-1 font-mono font-medium num">
                  <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
                  {tool.githubStars.toLocaleString()}
                </dd>
              </div>
            )}
            {tool.license && (
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">{t.tool.licenseLabel}</dt>
                <dd className="font-mono text-xs">{tool.license}</dd>
              </div>
            )}
            {tool.latencyMs !== null && (
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">{t.tool.latencyLabel}</dt>
                <dd className="font-mono text-xs num">{tool.latencyMs}ms</dd>
              </div>
            )}
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">{t.tool.platformsLabel}</dt>
              <dd className="font-mono text-xs">{tool.platforms.join(", ")}</dd>
            </div>
          </dl>

          {/* External reference links */}
          <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-3">
            {tool.githubRepo && (
              <a
                href={`https://github.com/${tool.githubRepo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors"
              >
                <GithubLogo className="h-3.5 w-3.5" />
                {t.tool.githubLink}
              </a>
            )}
            {tool.docsUrl && (
              <a
                href={tool.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {t.tool.docsLink}
              </a>
            )}
            {tool.llmsTxtUrl && (
              <a
                href={tool.llmsTxtUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 font-mono text-xs font-medium text-brand-signal"
              >
                <FileCode className="h-3.5 w-3.5" />
                {t.tool.llmsLink}
              </a>
            )}
          </div>
        </div>

        {/* Install + MCP Query Snippet */}
        <div className="md:col-span-2 rounded-xl border border-border bg-surface p-5 space-y-4 shadow-xs">
          {tool.installCommand && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <TerminalWindow className="h-4 w-4 text-subtle-foreground" />
                  {t.tool.installTitle}
                </h2>
                <Button variant="ghost" size="xs" onClick={copyInstall}>
                  {copiedInstall ? (
                    <Check className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedInstall ? t.tool.copied : t.tool.copyInstall}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border bg-shell px-3.5 py-2.5 font-mono text-xs text-foreground">
                <code>{tool.installCommand}</code>
              </pre>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">{t.tool.mcpSnippetTitle}</h2>
              <span className="font-mono text-[11px] text-subtle-foreground">
                POST {origin}/api/mcp
              </span>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-border bg-shell px-3.5 py-3 font-mono text-[12px] leading-relaxed text-foreground-secondary">
              <code>{mcpSnippet}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Related tools */}
      {related.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-foreground">{t.tool.relatedTitle}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {related.map((item) => (
              <ToolCard key={item.id} tool={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
