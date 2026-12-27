import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle,
  Code,
  Copy,
  Cpu,
  Eye,
  FileCode,
  FileText,
  GitBranch,
  GithubLogo,
  Globe,
  Heart,
  PlugsConnected,
  Quotes,
  Star,
  TerminalWindow,
  Translate,
} from "@phosphor-icons/react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { HealthDot, recordVisitBeacon, ToolCard } from "~/components/explore/ToolCard";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { TabsList, TabsPanel, TabsRoot, TabTrigger } from "~/components/ui/tabs";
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

function getDisplayHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function ToolDetailPage() {
  const { locale, t } = useI18n();
  const { tool, related, origin } = Route.useLoaderData();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [likes, setLikes] = useState(tool.likes);
  const [liked, setLiked] = useState(false);

  const tagline = locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline;
  const description = locale === "en" ? tool.descriptionEn || tool.description : tool.description;
  const categoryName = locale === "en" ? tool.categoryNameEn : tool.categoryName;
  const host = getDisplayHost(tool.url);
  const healthLabel = t.explore[tool.healthStatus];

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyMarkdown = async () => {
    try {
      const res = await fetch(`/api/v1/tools/${tool.slug}?format=md`);
      const text = await res.text();
      await copyText("md", text);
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

  const claudeCodeSnippet = `claude mcp add --transport http ai-nav ${origin}/api/mcp\n# Query this tool directly via get_tool(slug: "${tool.slug}")`;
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
  const markdownApiSnippet = `curl -s "${origin}/api/v1/tools/${tool.slug}?format=md"`;

  const capabilities = [
    { key: "mcp", enabled: tool.mcpSupport, label: t.explore.mcpOnly, icon: PlugsConnected },
    { key: "oss", enabled: tool.openSource, label: t.explore.openSourceOnly, icon: GitBranch },
    { key: "local", enabled: tool.localFirst, label: t.explore.localFirstOnly, icon: Cpu },
    { key: "api", enabled: tool.apiAvailable, label: t.common.api, icon: Code },
    {
      key: "cn",
      enabled: tool.chineseFriendly,
      label: t.explore.chineseFriendlyOnly,
      icon: Translate,
    },
  ];

  const activeCapabilities = capabilities.filter((c) => c.enabled);

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="masthead-grid pointer-events-none absolute inset-x-0 top-0 h-48"
      />

      <div className="container-app relative max-w-[1120px] py-7 space-y-8">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.tool.backToExplore}
          </Link>
          <span className="text-subtle-foreground/60">/</span>
          <Link
            to="/"
            search={{ category: tool.categorySlug }}
            className="hover:text-foreground transition-colors"
          >
            {categoryName}
          </Link>
          <span className="text-subtle-foreground/60">/</span>
          <span className="text-foreground font-medium truncate">{tool.name}</span>
        </nav>

        {/* Main 2-Column Editorial Product Sheet */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
          {/* Left Main Column */}
          <div className="min-w-0 space-y-7">
            {/* Unboxed Product Hero */}
            <header className="space-y-5 border-b border-border-subtle pb-7">
              <div className="flex items-start gap-4 sm:gap-5">
                <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="xl" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-tight text-foreground leading-tight">
                      {tool.name}
                    </h1>
                    {tool.featured && <Badge tone="brand">{t.common.featured}</Badge>}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[11px] text-muted-foreground">
                      <HealthDot status={tool.healthStatus} label={healthLabel} />
                      <span>{healthLabel}</span>
                      {tool.latencyMs !== null && (
                        <span className="font-mono text-subtle-foreground num">
                          · {tool.latencyMs}ms
                        </span>
                      )}
                    </span>
                  </div>

                  <p className="text-[15px] leading-relaxed text-foreground-secondary max-w-[62ch]">
                    {tagline}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 font-mono text-[11.5px] text-subtle-foreground">
                    <span>{host}</span>
                    <span>·</span>
                    <span>{t.resourceTypes[tool.resourceType]}</span>
                    <span>·</span>
                    <span>{t.pricing[tool.pricing]}</span>
                  </div>
                </div>
              </div>

              {/* Primary Action Row */}
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={tool.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordVisitBeacon(tool.id)}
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
                  {copiedKey === "md" ? (
                    <Check className="h-4 w-4 text-success" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copiedKey === "md" ? t.tool.copied : t.tool.copyMarkdown}
                </Button>
              </div>
            </header>

            {/* Editorial Note Callout (clean full-perimeter hairline, no clipped left stripe) */}
            {tool.editorialNote && (
              <div className="rounded-2xl border border-brand-border/80 bg-brand-soft/60 px-5 py-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-signal">
                  <Quotes className="h-4 w-4" weight="duotone" />
                  <span>{t.tool.editorialNote}</span>
                </div>
                <p className="text-[14px] leading-relaxed text-foreground">{tool.editorialNote}</p>
              </div>
            )}

            {/* Overview Prose + Interactive Tags */}
            <section className="space-y-4">
              <h2 className="text-[15px] font-semibold text-foreground">{t.tool.overviewTitle}</h2>
              <p className="text-[14.5px] leading-[1.75] text-foreground-secondary max-w-[65ch]">
                {description}
              </p>

              {tool.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {tool.tags.map((tag) => (
                    <Link
                      key={tag}
                      to="/"
                      search={{ q: tag }}
                      className="inline-flex items-center rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Quick CLI Install Terminal */}
            {tool.installCommand && (
              <section className="space-y-2.5">
                <h2 className="text-[15px] font-semibold text-foreground">{t.tool.installTitle}</h2>
                <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
                  <div className="flex items-center justify-between border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <TerminalWindow className="h-3.5 w-3.5" />
                      <span>Shell</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("install", tool.installCommand ?? "")}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedKey === "install" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKey === "install" ? t.tool.copied : t.tool.copyInstall}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px] leading-relaxed">
                    <code>
                      <span className="select-none text-code-muted mr-2">$</span>
                      {tool.installCommand}
                    </code>
                  </pre>
                </div>
              </section>
            )}

            {/* Developer & Agent Integration Studio */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-foreground">
                  {t.tool.agentConnectTitle}
                </h2>
                <span className="font-mono text-[11px] text-subtle-foreground">
                  POST {origin}/api/mcp
                </span>
              </div>

              <TabsRoot defaultValue="mcp-rpc" className="space-y-3">
                <TabsList className="max-w-full overflow-x-auto">
                  <TabTrigger value="mcp-rpc">{t.tool.jsonRpcTab}</TabTrigger>
                  <TabTrigger value="claude-code">{t.tool.claudeCodeTab}</TabTrigger>
                  <TabTrigger value="markdown-api">{t.tool.markdownApiTab}</TabTrigger>
                </TabsList>

                <TabsPanel value="mcp-rpc">
                  <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
                    <div className="flex items-center justify-between border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
                      <span>POST /api/mcp · JSON-RPC 2.0</span>
                      <button
                        type="button"
                        onClick={() => copyText("mcp-rpc", mcpSnippet)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedKey === "mcp-rpc" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === "mcp-rpc" ? t.tool.copied : t.tool.copyInstall}</span>
                      </button>
                    </div>
                    <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12px] leading-relaxed">
                      <code>{mcpSnippet}</code>
                    </pre>
                  </div>
                </TabsPanel>

                <TabsPanel value="claude-code">
                  <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
                    <div className="flex items-center justify-between border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
                      <span>Claude Code CLI</span>
                      <button
                        type="button"
                        onClick={() => copyText("claude-code", claudeCodeSnippet)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedKey === "claude-code" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedKey === "claude-code" ? t.tool.copied : t.tool.copyInstall}
                        </span>
                      </button>
                    </div>
                    <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12px] leading-relaxed">
                      <code>{claudeCodeSnippet}</code>
                    </pre>
                  </div>
                </TabsPanel>

                <TabsPanel value="markdown-api">
                  <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
                    <div className="flex items-center justify-between border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
                      <span>GET /api/v1/tools/{tool.slug}?format=md</span>
                      <button
                        type="button"
                        onClick={() => copyText("md-api", markdownApiSnippet)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedKey === "md-api" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === "md-api" ? t.tool.copied : t.tool.copyInstall}</span>
                      </button>
                    </div>
                    <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12px] leading-relaxed">
                      <code>
                        <span className="select-none text-code-muted mr-2">$</span>
                        {markdownApiSnippet}
                      </code>
                    </pre>
                  </div>
                </TabsPanel>
              </TabsRoot>
            </section>
          </div>

          {/* Right Sticky Spec Sheet */}
          <aside className="lg:sticky lg:top-20 rounded-2xl bg-surface shadow-[var(--elevation-sm)] divide-y divide-border-subtle overflow-hidden">
            {/* Key Specs */}
            <div className="p-5 space-y-3.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle-foreground">
                {t.tool.specSheetTitle}
              </h2>
              <dl className="space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t.tool.categoryLabel}</dt>
                  <dd className="text-right font-medium text-foreground">
                    <Link
                      to="/"
                      search={{ category: tool.categorySlug }}
                      className="hover:text-brand-signal transition-colors"
                    >
                      {categoryName}
                    </Link>
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t.tool.typeLabel}</dt>
                  <dd className="text-right text-foreground-secondary">
                    {t.resourceTypes[tool.resourceType]}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t.tool.pricingLabel}</dt>
                  <dd>
                    <Badge tone={tool.openSource ? "success" : "outline"}>
                      {t.pricing[tool.pricing]}
                    </Badge>
                  </dd>
                </div>

                {tool.githubStars > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">{t.tool.starsLabel}</dt>
                    <dd className="inline-flex items-center gap-1 font-mono font-medium text-foreground num">
                      <Star className="h-3.5 w-3.5 text-warning" weight="fill" />
                      {tool.githubStars.toLocaleString()}
                    </dd>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t.tool.visitsLabel}</dt>
                  <dd className="inline-flex items-center gap-1 font-mono text-xs text-foreground-secondary num">
                    <Eye className="h-3.5 w-3.5 text-subtle-foreground" />
                    {tool.visits.toLocaleString()}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t.tool.likesLabel}</dt>
                  <dd className="font-mono text-xs text-foreground-secondary num">
                    {likes.toLocaleString()}
                  </dd>
                </div>

                {tool.license && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">{t.tool.licenseLabel}</dt>
                    <dd className="font-mono text-xs text-foreground-secondary">{tool.license}</dd>
                  </div>
                )}

                {tool.platforms.length > 0 && (
                  <div className="flex items-start justify-between gap-3 pt-0.5">
                    <dt className="text-muted-foreground shrink-0">{t.tool.platformsLabel}</dt>
                    <dd className="flex flex-wrap justify-end gap-1">
                      {tool.platforms.map((platform) => (
                        <span
                          key={platform}
                          className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-foreground-secondary"
                        >
                          {platform}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Capabilities */}
            {activeCapabilities.length > 0 && (
              <div className="p-5 space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle-foreground">
                  {t.tool.capabilitiesTitle}
                </h2>
                <ul className="grid grid-cols-1 gap-2">
                  {activeCapabilities.map((cap) => {
                    const Icon = cap.icon;
                    return (
                      <li
                        key={cap.key}
                        className="flex items-center justify-between text-[13px] text-foreground"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="h-4 w-4 text-brand-signal" weight="duotone" />
                          <span>{cap.label}</span>
                        </span>
                        <CheckCircle className="h-4 w-4 text-success" weight="fill" />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Official Links */}
            <div className="p-5 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle-foreground">
                {t.tool.linksTitle}
              </h2>
              <div className="space-y-1">
                <a
                  href={tool.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordVisitBeacon(tool.id)}
                  className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Globe className="h-4 w-4 shrink-0 text-subtle-foreground" />
                    <span className="truncate">{host}</span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </a>

                {tool.githubRepo && (
                  <a
                    href={`https://github.com/${tool.githubRepo}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <GithubLogo className="h-4 w-4 shrink-0 text-subtle-foreground" />
                      <span className="truncate font-mono text-xs">{tool.githubRepo}</span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </a>
                )}

                {tool.docsUrl && (
                  <a
                    href={tool.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <BookOpen className="h-4 w-4 shrink-0 text-subtle-foreground" />
                      <span>{t.tool.docsLink}</span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </a>
                )}

                {tool.llmsTxtUrl && (
                  <a
                    href={tool.llmsTxtUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-brand-signal hover:bg-brand-soft transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 font-mono text-xs font-medium">
                      <FileCode className="h-4 w-4 shrink-0" />
                      <span>{t.tool.llmsLink}</span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </a>
                )}

                <a
                  href={`/api/v1/tools/${tool.slug}?format=md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors"
                >
                  <span className="inline-flex items-center gap-2 font-mono text-xs">
                    <FileText className="h-4 w-4 shrink-0 text-subtle-foreground" />
                    <span>{t.tool.markdownApiTab}</span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </a>
              </div>
            </div>
          </aside>
        </div>

        {/* Related & Complementary Tools (balanced 3-up row, no orphan row) */}
        {related.length > 0 && (
          <section className="border-t border-border-subtle pt-7 space-y-4">
            <h2 className="text-[16px] font-semibold text-foreground">{t.tool.relatedTitle}</h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {related.slice(0, related.length >= 6 ? 6 : 3).map((item) => (
                <ToolCard key={item.id} tool={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
