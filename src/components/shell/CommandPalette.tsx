import {
  ArrowRight,
  Compass,
  MagnifyingGlass,
  PlugsConnected,
  Plus,
  Sparkle,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ToolIcon } from "~/components/explore/ToolIcon";
import { Badge } from "~/components/ui/badge";
import { DialogClose, DialogContent, DialogRoot, DialogTitle } from "~/components/ui/dialog";
import { useI18n } from "~/i18n/context";
import { formatMessage } from "~/i18n/messages";
import type { PaginatedToolsResult } from "~/lib/types";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [debouncedQuery] = useDebouncedValue(input.trim(), { wait: 160 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) setInput("");
  }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ["command-search", debouncedQuery],
    enabled: open && debouncedQuery.length > 0,
    queryFn: async () => {
      const res = await fetch(`/api/v1/tools?q=${encodeURIComponent(debouncedQuery)}&pageSize=6`);
      if (!res.ok) throw new Error("Search failed");
      return (await res.json()) as PaginatedToolsResult;
    },
  });

  const go = (to: string, search?: Record<string, unknown>) => {
    onOpenChange(false);
    void navigate({ to, search: search as never });
  };

  const quickLinks = [
    { to: "/", label: t.nav.explore, icon: Compass },
    { to: "/discover", label: t.nav.discover, icon: Sparkle },
    { to: "/rankings", label: t.nav.rankings, icon: Trophy },
    { to: "/mcp", label: t.nav.mcp, icon: PlugsConnected },
    { to: "/submit", label: t.nav.submit, icon: Plus },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    if (data?.items[0]) {
      onOpenChange(false);
      void navigate({ to: "/tool/$slug", params: { slug: data.items[0].slug } });
      return;
    }
    go("/discover", { q });
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent align="top" className="overflow-hidden">
        <DialogTitle className="sr-only">{t.nav.searchPlaceholder}</DialogTitle>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2.5 border-b border-border px-4 py-3"
        >
          <MagnifyingGlass className="h-4 w-4 shrink-0 text-subtle-foreground" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.command.placeholder}
            autoFocus
            className="w-full bg-transparent text-sm text-foreground placeholder:text-subtle-foreground outline-none focus-visible:shadow-none"
          />
          {input && (
            <button
              type="button"
              onClick={() => setInput("")}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-subtle-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <DialogClose className="hidden sm:inline-flex items-center rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-subtle-foreground hover:text-foreground cursor-pointer">
            ESC
          </DialogClose>
        </form>

        <div className="max-h-[min(62vh,440px)] overflow-y-auto p-2">
          {debouncedQuery.length === 0 ? (
            <div className="space-y-1">
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-subtle-foreground">
                {t.command.quickNav}
              </div>
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => go(item.to)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-subtle-foreground" />
                      {item.label}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-subtle-foreground" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-subtle-foreground">
                <span>{t.command.matchingTools}</span>
                {data && (
                  <span className="font-mono text-[10px] num">
                    {data.tookMs}ms · {data.searchMode}
                  </span>
                )}
              </div>

              {isFetching && !data && (
                <div className="px-2.5 py-4 text-xs text-subtle-foreground">{t.common.loading}</div>
              )}

              {data?.items.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    void navigate({ to: "/tool/$slug", params: { slug: tool.slug } });
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover transition-colors cursor-pointer"
                >
                  <ToolIcon name={tool.name} url={tool.url} iconUrl={tool.iconUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-foreground">
                        {tool.name}
                      </span>
                      {tool.mcpSupport && <Badge tone="brand">MCP</Badge>}
                      {tool.openSource && <Badge tone="success">{t.common.openSource}</Badge>}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {locale === "en" ? tool.taglineEn || tool.tagline : tool.tagline}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-subtle-foreground" />
                </button>
              ))}

              {data && data.items.length === 0 && (
                <div className="px-2.5 py-3 text-xs text-muted-foreground">
                  {t.command.noResults}
                </div>
              )}

              <div className="border-t border-border-subtle pt-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => go("/discover", { q: debouncedQuery })}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-brand-signal hover:bg-brand-soft transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Sparkle className="h-4 w-4 shrink-0" weight="duotone" />
                    <span className="truncate">
                      {formatMessage(t.command.askAiAction, { query: debouncedQuery })}
                    </span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
