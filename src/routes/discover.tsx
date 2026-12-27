import { ArrowUpRight, Check, Copy, Sparkle } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { SwitchField } from "~/components/ui/switch";
import { useI18n } from "~/i18n/context";
import { formatMessage } from "~/i18n/messages";
import type { RecommendationResult } from "~/lib/types";

const discoverSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/discover")({
  validateSearch: (search: Record<string, unknown>) => discoverSearchSchema.parse(search),
  component: DiscoverPage,
});

const PRESETS = {
  zh: [
    "搭建一套一人公司（OPC）全栈开发与发布工作流，需要编程 Agent、MCP 文档和低成本模型路由",
    "本地隐私优先的开源编程与个人知识库方案，尽量零 API 费用",
    "从产品文案到宣传视频和配音的内容自动化生产流水线",
    "给 Claude Code 和 Cursor 配备最实用的 MCP 服务器组合",
  ],
  en: [
    "Solo full-stack engineering workflow with a coding agent, MCP docs, and multi-model API router",
    "Local-first open-source coding and private Markdown knowledge stack with minimal API cost",
    "End-to-end launch content pipeline from UI design to programmatic product video and voiceover",
    "Essential MCP server stack for Claude Code and Cursor daily engineering",
  ],
};

function DiscoverPage() {
  const { locale, t } = useI18n();
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q ?? "");
  const [preferOpenSource, setPreferOpenSource] = useState(false);
  const [needMcp, setNeedMcp] = useState(false);
  const [needLocal, setNeedLocal] = useState(false);
  const [copied, setCopied] = useState(false);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    mutation.mutate(query.trim());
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
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const engineLabel =
    mutation.data?.engine === "anthropic"
      ? t.discover.engineAnthropic
      : mutation.data?.engine === "openai-compatible"
        ? t.discover.engineOpenAi
        : t.discover.engineLocal;

  return (
    <div className="container-app max-w-[960px] py-8 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">{t.discover.title}</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">{t.discover.subtitle}</p>
      </div>

      {/* Prompt Composer */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-xs space-y-4"
      >
        <textarea
          rows={3}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.discover.inputPlaceholder}
          className="w-full resize-none rounded-lg border border-border bg-field p-3 text-sm text-foreground placeholder:text-subtle-foreground focus:border-brand-signal focus:outline-none"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-4 text-[13px] text-foreground-secondary">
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

          <Button
            type="submit"
            variant="brand"
            size="md"
            disabled={mutation.isPending || query.trim().length < 2}
          >
            <Sparkle className="h-4 w-4" weight="fill" />
            {mutation.isPending ? t.discover.loadingButton : t.discover.submitButton}
          </Button>
        </div>
      </form>

      {/* Presets */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-subtle-foreground">{t.discover.presetsTitle}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PRESETS[locale].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                mutation.mutate(preset);
              }}
              className="rounded-lg border border-border bg-surface px-3.5 py-2.5 text-left text-[13px] text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {mutation.isError && (
        <div className="rounded-lg border border-destructive-border bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {mutation.error.message}
        </div>
      )}

      {/* Result Stack */}
      {mutation.data && (
        <section className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">{engineLabel}</Badge>
                {mutation.data.model && <Badge tone="outline">{mutation.data.model}</Badge>}
                <span className="font-mono text-xs text-subtle-foreground num">
                  {mutation.data.tookMs}ms
                </span>
              </div>

              <Button variant="secondary" size="xs" onClick={copyStackMarkdown}>
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? t.tool.copied : t.discover.copyStackMd}
              </Button>
            </div>

            <p className="text-sm text-foreground">{mutation.data.summary}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {mutation.data.workflowSummary}
            </p>
          </div>

          <div className="space-y-2.5">
            {mutation.data.stack.map((item) => (
              <div
                key={item.tool.slug}
                className="flex flex-col gap-3 sm:flex-row sm:items-center justify-between rounded-xl border border-border bg-surface p-4 shadow-xs"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold text-foreground num">
                    {item.step}
                  </div>
                  <ToolIcon name={item.tool.name} url={item.tool.url} iconUrl={item.tool.iconUrl} />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/tool/$slug"
                        params={{ slug: item.tool.slug }}
                        className="text-sm font-semibold text-foreground hover:text-brand-signal transition-colors"
                      >
                        {item.tool.name}
                      </Link>
                      <Badge tone="brand">{item.role}</Badge>
                      {item.tool.mcpSupport && <Badge tone="outline">MCP</Badge>}
                      {item.tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
                    </div>
                    <p className="text-[13px] text-foreground-secondary">{item.reason}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 pl-10 sm:pl-0">
                  <Link to="/tool/$slug" params={{ slug: item.tool.slug }}>
                    <Button variant="secondary" size="xs">
                      {t.explore.details}
                    </Button>
                  </Link>
                  <a href={item.tool.url} target="_blank" rel="noopener noreferrer">
                    <Button variant="primary" size="xs">
                      {t.explore.visit}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!mutation.data && !mutation.isPending && (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
          {formatMessage(t.discover.emptyHint, {})}
        </div>
      )}
    </div>
  );
}
