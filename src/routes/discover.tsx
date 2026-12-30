import { ArrowRight, ArrowUpRight, Check, Copy, TerminalWindow } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { recordVisitBeacon } from "~/components/explore/ToolCard";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { SwitchField } from "~/components/ui/switch";
import { useI18n } from "~/i18n/context";
import { cn } from "~/lib/cn";
import type { RecommendationResult } from "~/lib/types";

const discoverSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/discover")({
  validateSearch: (search: Record<string, unknown>) => discoverSearchSchema.parse(search),
  component: DiscoverPage,
});

const PRESET_CARDS = {
  zh: [
    {
      title: "一人公司全栈工程栈",
      prompt:
        "搭建一套一人公司（OPC）全栈开发与发布工作流，需要编程 Agent、MCP 文档和低成本模型路由",
    },
    {
      title: "本地隐私与零成本开源",
      prompt: "本地隐私优先的开源编程与个人知识库方案，尽量零 API 费用",
    },
    {
      title: "产品文案到视频配音流水线",
      prompt: "从产品文案到宣传视频和配音的内容自动化生产流水线",
    },
    {
      title: "Claude Code & Cursor MCP 套装",
      prompt: "为 Claude Code 与 Cursor 配备实用 MCP 服务器套装",
    },
  ],
  en: [
    {
      title: "Solo Full-Stack Engineering",
      prompt:
        "Solo full-stack engineering workflow with a coding agent, MCP docs, and multi-model API router",
    },
    {
      title: "Local-First Open Source",
      prompt:
        "Local-first open-source coding and private Markdown knowledge stack with minimal API cost",
    },
    {
      title: "Launch Video & Audio Pipeline",
      prompt:
        "End-to-end launch content pipeline from UI design to programmatic product video and voiceover",
    },
    {
      title: "Essential MCP Server Stack",
      prompt: "Essential MCP server stack for Claude Code and Cursor daily engineering",
    },
  ],
};

function DiscoverPage() {
  const { locale, t } = useI18n();
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q ?? "");
  const [preferOpenSource, setPreferOpenSource] = useState(false);
  const [needMcp, setNeedMcp] = useState(false);
  const [needLocal, setNeedLocal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const mutation = useMutation({
    mutationFn: async (promptText: string) => {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query: promptText,
          locale,
          preferOpenSource,
          needMcp,
          needLocal,
          limit: 5,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        result?: RecommendationResult;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.result) {
        throw new Error(json.error || t.common.error);
      }
      return json.result;
    },
  });

  useEffect(() => {
    if (search.q && !autoRanRef.current) {
      autoRanRef.current = true;
      setQuery(search.q);
      mutation.mutate(search.q);
    }
  }, [search.q, mutation]);

  const submitQuery = () => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || mutation.isPending) return;
    mutation.mutate(trimmed);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery();
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyStackMarkdown = async () => {
    const res = mutation.data;
    if (!res) return;
    const md = [
      `# AI Stack: ${res.query}`,
      "",
      res.summary,
      "",
      res.workflowSummary,
      "",
      ...res.stack.map(
        (item) =>
          `${item.step}. **${item.tool.name}** (${item.role}) — ${item.tool.url}\n   - ${item.reason}`,
      ),
    ].join("\n");
    await copyValue("stack-md", md);
  };

  const engineLabels: Record<RecommendationResult["engine"], string> = {
    anthropic: t.discover.engineAnthropic,
    "openai-compatible": t.discover.engineOpenAi,
    "cloudflare-ai": t.discover.engineCloudflare,
    "hybrid-local": t.discover.engineLocal,
  };
  const engineLabel = engineLabels[mutation.data?.engine ?? "hybrid-local"];

  const presets = PRESET_CARDS[locale];

  return (
    <div className="container-app max-w-[840px] py-8 sm:py-11 space-y-7">
      <header className="space-y-2 border-b border-border pb-5">
        <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-[-0.03em] text-foreground leading-tight">
          {t.discover.title}
        </h1>
        <p className="text-[14px] leading-relaxed text-muted-foreground max-w-[60ch] text-pretty">
          {t.discover.subtitle}
        </p>
      </header>

      {/* Framed Workbench Composer */}
      <form
        onSubmit={handleSubmit}
        className="editorial-frame overflow-hidden rounded-lg transition-shadow focus-within:ring-2 focus-within:ring-foreground/15"
      >
        <div className="p-4 sm:p-5">
          <textarea
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submitQuery();
              }
            }}
            placeholder={t.discover.inputPlaceholder}
            className="w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-foreground placeholder:text-subtle-foreground focus:outline-none focus-visible:shadow-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-shell/65 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-foreground-secondary">
            <SwitchField
              label={t.discover.preferOpenSource}
              checked={preferOpenSource}
              onCheckedChange={setPreferOpenSource}
            />
            <SwitchField
              label={t.discover.needMcp}
              checked={needMcp}
              onCheckedChange={setNeedMcp}
            />
            <SwitchField
              label={t.discover.needLocal}
              checked={needLocal}
              onCheckedChange={setNeedLocal}
            />
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <span className="hidden sm:inline font-mono text-[11px] text-subtle-foreground">
              {t.discover.shortcutHint}
            </span>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={mutation.isPending || query.trim().length < 2}
            >
              <span>{mutation.isPending ? t.discover.loadingButton : t.discover.submitButton}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </form>

      {/* Error state */}
      {mutation.isError && (
        <div className="rounded-lg border border-destructive-border bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {mutation.error.message}
        </div>
      )}

      {/* Clean 2x2 Starter Scenario Index (zero decorative numbering) */}
      {mutation.data ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-subtle-foreground mr-1">{t.discover.presetsTitle}:</span>
          {presets.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => {
                setQuery(preset.prompt);
                mutation.mutate(preset.prompt);
              }}
              className="rounded-md border border-border bg-surface px-2.5 py-1 text-[11.5px] text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
            >
              {preset.title}
            </button>
          ))}
        </div>
      ) : (
        <section className="space-y-3">
          <h2 className="text-[12.5px] font-medium text-muted-foreground">
            {t.discover.presetsTitle}
          </h2>
          <div className="editorial-frame overflow-hidden rounded-lg grid grid-cols-1 sm:grid-cols-2 divide-y divide-border sm:divide-y-0">
            {presets.map((preset, idx) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => {
                  setQuery(preset.prompt);
                  mutation.mutate(preset.prompt);
                }}
                className={cn(
                  "group flex flex-col justify-start gap-2 p-4 sm:p-5 text-left transition-colors hover:bg-hover cursor-pointer",
                  idx % 2 === 0 && "sm:border-r sm:border-border",
                  idx < 2 && "sm:border-b sm:border-border",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold text-foreground group-hover:text-brand-signal transition-colors">
                    {preset.title}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground opacity-50 transition-all group-hover:opacity-100 group-hover:translate-x-[1px] group-hover:-translate-y-[1px] group-hover:text-foreground" />
                </div>
                <span className="line-clamp-2 block text-[12.5px] leading-relaxed text-muted-foreground text-pretty">
                  {preset.prompt}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Loading skeleton */}
      {mutation.isPending && (
        <div className="space-y-3">
          {[1, 2, 3].map((step) => (
            <div
              key={step}
              className="flex items-center gap-4 rounded-2xl bg-surface p-4 shadow-[var(--elevation-xs)] animate-pulse"
            >
              <div className="h-9 w-9 rounded-xl bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-40 rounded bg-muted" />
                <div className="h-3 w-4/5 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Connected Vertical Workflow Timeline Results */}
      {mutation.data && !mutation.isPending && (
        <section className="space-y-5">
          {/* Synthesis Header Card */}
          <div className="rounded-2xl bg-surface p-5 shadow-[var(--elevation-sm)] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">{engineLabel}</Badge>
                {mutation.data.model && <Badge tone="outline">{mutation.data.model}</Badge>}
                <span className="font-mono text-xs text-subtle-foreground num">
                  {mutation.data.tookMs}ms
                </span>
              </div>

              <Button variant="secondary" size="xs" onClick={copyStackMarkdown}>
                {copiedKey === "stack-md" ? (
                  <Check className="h-3.5 w-3.5 text-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "stack-md" ? t.tool.copied : t.discover.copyStackMd}
              </Button>
            </div>

            <p className="text-[14.5px] leading-relaxed text-foreground">{mutation.data.summary}</p>

            {/* Visual Chain Pills */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border-subtle pt-3">
              {mutation.data.stack.map((item, idx) => (
                <div key={item.tool.slug} className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono text-[11.5px] font-medium text-foreground">
                    <span className="text-subtle-foreground num">0{item.step}</span>
                    <span>{item.tool.name}</span>
                  </span>
                  {idx < mutation.data.stack.length - 1 && (
                    <ArrowRight className="h-3 w-3 text-subtle-foreground" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Connected Vertical Timeline */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle-foreground">
              {t.discover.workflowTitle}
            </h2>

            <ol className="relative space-y-3.5">
              {mutation.data.stack.map((item, idx) => {
                const isLast = idx === mutation.data.stack.length - 1;
                const cmdKey = `cmd-${item.tool.slug}`;
                return (
                  <li key={item.tool.slug} className="relative flex items-stretch gap-3 sm:gap-4">
                    {/* Spine column — continuously bridges across row gap into next circle */}
                    <div className="relative flex w-7 flex-col items-center shrink-0 pt-4">
                      <span className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full border border-brand-border bg-surface font-mono text-[11px] font-semibold text-brand-signal shadow-xs num">
                        0{item.step}
                      </span>
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="absolute top-11 -bottom-8 left-1/2 w-px -translate-x-1/2 bg-border-strong/75"
                        />
                      )}
                    </div>

                    {/* Tactile Step Card */}
                    <div className="card-tactile flex-1 min-w-0 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <ToolIcon
                            name={item.tool.name}
                            url={item.tool.url}
                            iconUrl={item.tool.iconUrl}
                            size="md"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to="/tool/$slug"
                                params={{ slug: item.tool.slug }}
                                className="text-[15px] font-semibold text-foreground hover:text-brand-signal transition-colors"
                              >
                                {item.tool.name}
                              </Link>
                              <Badge tone="brand">{item.role}</Badge>
                              {item.tool.mcpSupport && <Badge tone="outline">MCP</Badge>}
                              {item.tool.openSource && (
                                <Badge tone="success">{t.common.openSource}</Badge>
                              )}
                            </div>
                            <p className="text-[13.5px] leading-relaxed text-foreground-secondary">
                              {item.reason}
                            </p>
                          </div>
                        </div>

                        <a
                          href={item.tool.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => recordVisitBeacon(item.tool.id)}
                          aria-label={`${t.explore.visit} ${item.tool.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-shell/70 text-muted-foreground hover:border-border-strong hover:text-foreground transition-colors"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </a>
                      </div>

                      {item.tool.installCommand && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-code-border bg-code px-3 py-2 text-code-foreground">
                          <div className="flex items-center gap-2 min-w-0 font-mono text-[11.5px]">
                            <TerminalWindow className="h-3.5 w-3.5 shrink-0 text-code-muted" />
                            <code className="truncate">{item.tool.installCommand}</code>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyValue(cmdKey, item.tool.installCommand ?? "")}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                          >
                            {copiedKey === cmdKey ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedKey === cmdKey ? t.tool.copied : t.tool.copyInstall}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}
