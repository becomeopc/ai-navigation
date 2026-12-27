import { ArrowUpRight, Check, Copy, Play, PlugsConnected } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { TabsList, TabsPanel, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
import { getShellDataFn } from "~/server/functions";

export const Route = createFileRoute("/mcp")({
  loader: () => getShellDataFn(),
  component: McpHubPage,
});

const MCP_TOOLS_DOC = [
  {
    name: "search_tools",
    args: "{ query?, category?, type?, pricing?, mcp?, openSource?, localFirst?, limit? }",
    descZh: "SQLite FTS5 + F32_BLOB 向量 RRF 混合检索目录",
    descEn: "SQLite FTS5 + F32_BLOB cosine vector RRF hybrid search",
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
    label: "search_tools (MCP)",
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
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(PLAYGROUND_PRESETS[1].payload, null, 2),
  );
  const [lastLatency, setLastLatency] = useState<number | null>(null);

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
      setLastLatency(Math.max(1, Math.round(performance.now() - started)));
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

  const machineEndpoints = [
    { path: "/llms.txt", label: "llms.txt", desc: "Agent-friendly summary index" },
    { path: "/llms-full.txt", label: "llms-full.txt", desc: "Complete Markdown catalog" },
    { path: "/api/v1/tools", label: "GET /api/v1/tools", desc: "Hybrid search & faceted JSON API" },
    {
      path: "/api/v1/categories",
      label: "GET /api/v1/categories",
      desc: "Taxonomy JSON with live counts",
    },
    { path: "/api/v1/trending", label: "GET /api/v1/trending", desc: "Live leaderboards JSON API" },
    { path: "/rss.xml", label: "rss.xml", desc: "RSS 2.0 subscription feed" },
    { path: "/sitemap.xml", label: "sitemap.xml", desc: "Dynamic XML sitemap" },
    { path: "/api/health", label: "GET /api/health", desc: "Service & database health probe" },
  ];

  return (
    <div className="container-app max-w-[1040px] py-8 space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">{t.mcp.title}</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">{t.mcp.subtitle}</p>
      </div>

      {/* Endpoint bar */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PlugsConnected className="h-4 w-4 text-brand-signal" weight="duotone" />
            <h2 className="text-sm font-semibold text-foreground">{t.mcp.endpointTitle}</h2>
          </div>
          <Badge tone="brand">Streamable HTTP · JSON-RPC 2.0</Badge>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <code className="flex-1 overflow-x-auto rounded-lg border border-border bg-shell px-3.5 py-2.5 font-mono text-xs text-foreground">
            {endpoint}
          </code>
          <Button variant="secondary" size="md" onClick={() => copy("endpoint", endpoint)}>
            {copiedKey === "endpoint" ? (
              <Check className="h-4 w-4 text-success" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copiedKey === "endpoint" ? t.tool.copied : t.tool.copyInstall}
          </Button>
        </div>
      </div>

      {/* Client config snippets */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">{t.mcp.clientsTitle}</h2>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-4">
          <TabsRoot defaultValue="claude-code">
            <TabsList>
              <TabTrigger value="claude-code">Claude Code</TabTrigger>
              <TabTrigger value="cursor">Cursor / Claude</TabTrigger>
              <TabTrigger value="codex">Codex CLI</TabTrigger>
            </TabsList>

            <TabsPanel value="claude-code" className="pt-4 space-y-2">
              <div className="flex justify-end">
                <Button variant="ghost" size="xs" onClick={() => copy("claude", claudeCodeSnippet)}>
                  {copiedKey === "claude" ? (
                    <Check className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === "claude" ? t.tool.copied : t.tool.copyInstall}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border bg-shell p-3.5 font-mono text-xs text-foreground">
                <code>{claudeCodeSnippet}</code>
              </pre>
            </TabsPanel>

            <TabsPanel value="cursor" className="pt-4 space-y-2">
              <div className="flex justify-end">
                <Button variant="ghost" size="xs" onClick={() => copy("cursor", cursorSnippet)}>
                  {copiedKey === "cursor" ? (
                    <Check className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === "cursor" ? t.tool.copied : t.tool.copyInstall}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border bg-shell p-3.5 font-mono text-xs text-foreground">
                <code>{cursorSnippet}</code>
              </pre>
            </TabsPanel>

            <TabsPanel value="codex" className="pt-4 space-y-2">
              <div className="flex justify-end">
                <Button variant="ghost" size="xs" onClick={() => copy("codex", codexSnippet)}>
                  {copiedKey === "codex" ? (
                    <Check className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === "codex" ? t.tool.copied : t.tool.copyInstall}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border bg-shell p-3.5 font-mono text-xs text-foreground">
                <code>{codexSnippet}</code>
              </pre>
            </TabsPanel>
          </TabsRoot>
        </div>
      </section>

      {/* Interactive MCP Playground */}
      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">{t.mcp.playgroundTitle}</h2>
          <p className="text-xs text-muted-foreground">{t.mcp.playgroundSubtitle}</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {PLAYGROUND_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPayloadText(JSON.stringify(preset.payload, null, 2))}
                  className="rounded-md border border-border bg-shell px-2.5 py-1 font-mono text-xs text-foreground-secondary hover:border-border-strong hover:text-foreground cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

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

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1.5">
              <div className="font-mono text-[11px] text-subtle-foreground">
                REQUEST (JSON-RPC 2.0)
              </div>
              <textarea
                rows={11}
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                spellCheck={false}
                className="w-full rounded-lg border border-border bg-field p-3 font-mono text-xs text-foreground focus:border-brand-signal focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-subtle-foreground">
                <span>RESPONSE</span>
                {lastLatency !== null && <span className="num">{lastLatency}ms</span>}
              </div>
              <pre className="h-[242px] overflow-auto rounded-lg border border-border bg-shell p-3 font-mono text-xs text-foreground-secondary">
                <code>
                  {playgroundMutation.data ??
                    '// Click "Send Request" to inspect the live MCP response'}
                </code>
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Tools Reference Table */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">{t.mcp.toolsTitle}</h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border bg-shell/80 text-[11.5px] text-subtle-foreground">
                <th className="px-4 py-2.5 font-medium">Tool</th>
                <th className="px-4 py-2.5 font-medium">Arguments</th>
                <th className="px-4 py-2.5 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {MCP_TOOLS_DOC.map((item) => (
                <tr key={item.name}>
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
        <h2 className="text-base font-semibold text-foreground">{t.mcp.machineEndpointsTitle}</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {machineEndpoints.map((ep) => (
            <a
              key={ep.path}
              href={ep.path}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3 shadow-xs hover:border-border-strong transition-colors"
            >
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-foreground group-hover:text-brand-signal transition-colors">
                  {ep.label}
                </div>
                <div className="text-xs text-muted-foreground">{ep.desc}</div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-subtle-foreground group-hover:text-foreground" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
