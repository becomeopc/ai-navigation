import {
  ArrowUpRight,
  Check,
  Copy,
  Play,
  PlugsConnected,
  TerminalWindow,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { TabsList, TabsPanel, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
import { cn } from "~/lib/cn";
import { getShellDataFn } from "~/server/functions";

export const Route = createFileRoute("/mcp")({
  loader: () => getShellDataFn(),
  component: McpHubPage,
});

const MCP_TOOLS_DOC = [
  {
    name: "search_tools",
    args: "{ query?, category?, type?, pricing?, mcp?, openSource?, localFirst?, limit? }",
    descZh: "SQLite FTS5 + 语义向量 RRF 混合检索目录",
    descEn: "SQLite FTS5 + cosine vector RRF hybrid search",
  },
  {
    name: "get_tool",
    args: "{ slug }",
    descZh: "按 slug 获取工具完整元信息、安装命令与健康状态",
    descEn: "Fetch full metadata, install command, and health status by slug",
  },
  {
    name: "list_categories",
    args: "{}",
    descZh: "获取全部双语分类与实时收录计数",
    descEn: "List bilingual taxonomy with live approved tool counts",
  },
  {
    name: "recommend_stack",
    args: "{ query, locale?, preferOpenSource?, needMcp?, needLocal?, limit? }",
    descZh: "描述任务场景，编排零幻觉多工具协同栈",
    descEn: "Compose a grounded multi-tool workflow stack for a task",
  },
  {
    name: "trending_tools",
    args: '{ board?: "popular" | "stars" | "mcp" | "newest", limit? }',
    descZh: "获取热度、GitHub 星标、MCP 生态或最新榜单",
    descEn: "Fetch ranked boards by traffic, GitHub stars, MCP, or newest",
  },
  {
    name: "submit_tool",
    args: "{ name, url, tagline, description, categorySlug, ... }",
    descZh: "由 Agent 提交新工具进入待审核队列（强制 pending）",
    descEn: "Submit a new AI tool into the pending moderation queue",
  },
];

const PLAYGROUND_PRESETS = [
  {
    label: "tools/list",
    payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  },
  {
    label: "search_tools",
    payload: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "search_tools", arguments: { query: "coding mcp", mcp: true, limit: 5 } },
    },
  },
  {
    label: "recommend_stack",
    payload: {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "recommend_stack",
        arguments: {
          query: "local open-source coding agent workflow",
          preferOpenSource: true,
          limit: 4,
        },
      },
    },
  },
  {
    label: "resources/read",
    payload: {
      jsonrpc: "2.0",
      id: 4,
      method: "resources/read",
      params: { uri: "ainav://catalog/summary" },
    },
  },
];

function McpHubPage() {
  const { locale, t } = useI18n();
  const { origin } = Route.useLoaderData();
  const endpoint = `${origin}/api/mcp`;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState(PLAYGROUND_PRESETS[1].label);
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(PLAYGROUND_PRESETS[1].payload, null, 2),
  );
  const [lastMeta, setLastMeta] = useState<{ status: number; ms: number } | null>(null);

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const playgroundMutation = useMutation({
    mutationFn: async (rawBody: string) => {
      const started = performance.now();
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: rawBody,
      });
      const text = await res.text();
      setLastMeta({ status: res.status, ms: Math.max(1, Math.round(performance.now() - started)) });
      try {
        return JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        return text;
      }
    },
  });

  const claudeCodeSnippet = `claude mcp add --transport http ai-nav ${endpoint}`;
  const cursorSnippet = JSON.stringify(
    {
      mcpServers: {
        "ai-nav": {
          url: endpoint,
        },
      },
    },
    null,
    2,
  );
  const codexSnippet = `[mcp_servers.ai-nav]\nurl = "${endpoint}"`;

  const clientTabs = [
    {
      value: "claude-code",
      label: "Claude Code",
      filename: "Terminal",
      snippet: claudeCodeSnippet,
      prefix: "$ ",
    },
    {
      value: "cursor",
      label: "Cursor / Claude",
      filename: "~/.cursor/mcp.json",
      snippet: cursorSnippet,
      prefix: "",
    },
    {
      value: "codex",
      label: "Codex CLI",
      filename: "~/.codex/config.toml",
      snippet: codexSnippet,
      prefix: "",
    },
  ];

  const machineEndpoints = [
    { path: "/llms.txt", format: "TXT", label: "llms.txt", desc: t.mcp.epLlms },
    { path: "/llms-full.txt", format: "MD", label: "llms-full.txt", desc: t.mcp.epLlmsFull },
    { path: "/api/v1/tools", format: "JSON", label: "GET /api/v1/tools", desc: t.mcp.epApiTools },
    {
      path: "/api/v1/categories",
      format: "JSON",
      label: "GET /api/v1/categories",
      desc: t.mcp.epApiCats,
    },
    {
      path: "/api/v1/trending",
      format: "JSON",
      label: "GET /api/v1/trending",
      desc: t.mcp.epApiTrending,
    },
    { path: "/rss.xml", format: "RSS", label: "rss.xml", desc: t.mcp.epRss },
    { path: "/sitemap.xml", format: "XML", label: "sitemap.xml", desc: t.mcp.epSitemap },
    { path: "/api/health", format: "JSON", label: "GET /api/health", desc: t.mcp.epHealth },
  ];

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="masthead-grid pointer-events-none absolute inset-x-0 top-0 h-56"
      />

      <div className="container-app relative max-w-[1080px] py-8 space-y-9">
        {/* Studio Header */}
        <header className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-foreground">
                {t.mcp.title}
              </h1>
              <p className="text-sm text-muted-foreground max-w-3xl">{t.mcp.subtitle}</p>
            </div>

            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border-subtle bg-surface px-3 py-1 font-mono text-[11px] text-foreground-secondary shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-success-dot" />
              <span>{t.mcp.statusReady}</span>
              <span className="text-subtle-foreground">· Streamable HTTP</span>
            </span>
          </div>

          {/* Sleek Dark Endpoint Command Bar */}
          <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
              <span className="inline-flex items-center gap-1.5">
                <PlugsConnected className="h-3.5 w-3.5 text-sky-400" weight="duotone" />
                <span>{t.mcp.endpointTitle}</span>
              </span>
              <span>JSON-RPC 2.0</span>
            </div>

            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300 border border-sky-400/25">
                  POST
                </span>
                <code className="truncate font-mono text-[13px] text-code-foreground">
                  {endpoint}
                </code>
              </div>

              <button
                type="button"
                onClick={() => copy("endpoint", endpoint)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-3 py-1.5 font-mono text-xs text-code-foreground hover:bg-white/12 transition-colors cursor-pointer"
              >
                {copiedKey === "endpoint" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === "endpoint" ? t.tool.copied : t.tool.copyInstall}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Client Configuration Studio */}
        <section className="space-y-3">
          <h2 className="text-[16px] font-semibold text-foreground">{t.mcp.clientsTitle}</h2>

          <TabsRoot defaultValue="claude-code" className="space-y-3">
            <TabsList className="max-w-full overflow-x-auto">
              {clientTabs.map((tab) => (
                <TabTrigger key={tab.value} value={tab.value}>
                  {tab.label}
                </TabTrigger>
              ))}
            </TabsList>

            {clientTabs.map((tab) => (
              <TabsPanel key={tab.value} value={tab.value}>
                <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-sm">
                  <div className="flex items-center justify-between border-b border-code-border px-4 py-2 text-[11px] font-mono text-code-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <TerminalWindow className="h-3.5 w-3.5" />
                      <span>{tab.filename}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copy(tab.value, tab.snippet)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedKey === tab.value ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKey === tab.value ? t.tool.copied : t.tool.copyInstall}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-relaxed">
                    <code>
                      {tab.prefix && (
                        <span className="select-none text-code-muted">{tab.prefix}</span>
                      )}
                      {tab.snippet}
                    </code>
                  </pre>
                </div>
              </TabsPanel>
            ))}
          </TabsRoot>
        </section>

        {/* Interactive Dark API Console Playground */}
        <section className="space-y-3">
          <div className="space-y-1">
            <h2 className="text-[16px] font-semibold text-foreground">{t.mcp.playgroundTitle}</h2>
            <p className="text-xs text-muted-foreground">{t.mcp.playgroundSubtitle}</p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-code-border bg-code text-code-foreground shadow-md">
            {/* Console Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-code-border bg-white/[0.02] px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {PLAYGROUND_PRESETS.map((preset) => {
                  const isActive = activePreset === preset.label;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setActivePreset(preset.label);
                        setPayloadText(JSON.stringify(preset.payload, null, 2));
                      }}
                      className={cn(
                        "rounded-lg px-2.5 py-1 font-mono text-[11.5px] transition-colors cursor-pointer border",
                        isActive
                          ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                          : "border-white/10 bg-white/[0.03] text-code-muted hover:border-white/20 hover:text-code-foreground",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                {lastMeta && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] num border",
                      lastMeta.status >= 200 && lastMeta.status < 300
                        ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                        : "border-rose-400/30 bg-rose-500/15 text-rose-300",
                    )}
                  >
                    <span>{lastMeta.status} OK</span>
                    <span>· {lastMeta.ms}ms</span>
                  </span>
                )}

                <Button
                  variant="brand"
                  size="sm"
                  disabled={playgroundMutation.isPending}
                  onClick={() => playgroundMutation.mutate(payloadText)}
                >
                  <Play className="h-3.5 w-3.5" weight="fill" />
                  {playgroundMutation.isPending ? t.mcp.runningButton : t.mcp.runButton}
                </Button>
              </div>
            </div>

            {/* Split Request / Response Panes */}
            <div className="grid grid-cols-1 divide-y divide-code-border lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
              <div className="flex flex-col">
                <div className="flex items-center justify-between border-b border-code-border/70 px-4 py-2 font-mono text-[11px] text-code-muted">
                  <span>{t.mcp.reqHeader}</span>
                  <span>POST /api/mcp</span>
                </div>
                <textarea
                  rows={12}
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                  spellCheck={false}
                  className="w-full flex-1 resize-none bg-transparent p-4 font-mono text-[12px] leading-relaxed text-code-foreground focus:outline-none focus-visible:shadow-none"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-center justify-between border-b border-code-border/70 px-4 py-2 font-mono text-[11px] text-code-muted">
                  <span>{t.mcp.resHeader}</span>
                  {playgroundMutation.data && (
                    <button
                      type="button"
                      onClick={() => copy("pg-res", playgroundMutation.data ?? "")}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-code-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedKey === "pg-res" ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === "pg-res" ? t.tool.copied : t.tool.copyInstall}</span>
                    </button>
                  )}
                </div>
                <pre className="h-[268px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-code-foreground/90">
                  <code>{playgroundMutation.data ?? t.mcp.emptyRespHint}</code>
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* Exposed MCP Tools Reference */}
        <section className="space-y-3">
          <h2 className="text-[16px] font-semibold text-foreground">{t.mcp.toolsTitle}</h2>
          <div className="overflow-x-auto rounded-2xl bg-surface shadow-[var(--elevation-sm)]">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border bg-shell/85 text-[11.5px] text-subtle-foreground">
                  <th className="px-4 py-3 font-medium">{t.mcp.colTool}</th>
                  <th className="px-4 py-3 font-medium">{t.mcp.colArgs}</th>
                  <th className="px-4 py-3 font-medium">{t.mcp.colDesc}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {MCP_TOOLS_DOC.map((item) => (
                  <tr key={item.name} className="hover:bg-hover transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-brand-signal whitespace-nowrap">
                      {item.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-muted-foreground">
                      {item.args}
                    </td>
                    <td className="px-4 py-3 text-foreground-secondary">
                      {locale === "en" ? item.descEn : item.descZh}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Other Machine-Readable Endpoints */}
        <section className="space-y-3">
          <h2 className="text-[16px] font-semibold text-foreground">
            {t.mcp.machineEndpointsTitle}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {machineEndpoints.map((ep) => (
              <a
                key={ep.path}
                href={ep.path}
                target="_blank"
                rel="noopener noreferrer"
                className="card-tactile group flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-7 w-11 shrink-0 items-center justify-center rounded-lg bg-muted font-mono text-[10px] font-semibold text-foreground-secondary">
                    {ep.format}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-foreground group-hover:text-brand-signal transition-colors truncate">
                      {ep.label}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">{ep.desc}</div>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-subtle-foreground group-hover:text-foreground group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
