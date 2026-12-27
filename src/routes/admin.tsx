import { ArrowsClockwise, Check, Lock, SignOut, Star, Trash, X } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { SwitchField } from "~/components/ui/switch";
import { TabsList, TabsPanel, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
import type {
  CategoryDTO,
  DataSourceDTO,
  FooterLinkDTO,
  OverviewStatsDTO,
  SiteSettingsDTO,
  SyncRunDTO,
  ToolDTO,
  ToolStatus,
} from "~/lib/types";

export const Route = createFileRoute("/admin")({
  component: AdminConsolePage,
});

function AdminConsolePage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  const authQuery = useQuery({
    queryKey: ["admin-auth"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      return (await res.json()) as { authenticated: boolean };
    },
  });

  const loginMutation = useMutation({
    mutationFn: async (pwd: string) => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: pwd }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "Sign in failed");
      return true;
    },
    onSuccess: () => {
      setPassword("");
      setLoginError(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-auth"] });
    },
    onError: (err: Error) => {
      setLoginError(err.message);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-auth"] });
    },
  });

  if (authQuery.isLoading) {
    return (
      <div className="container-app py-16 text-center text-sm text-muted-foreground">
        {t.common.loading}
      </div>
    );
  }

  if (!authQuery.data?.authenticated) {
    return (
      <div className="container-app max-w-[420px] py-20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loginMutation.mutate(password);
          }}
          className="rounded-xl border border-border bg-surface p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground">
              <Lock className="h-4 w-4" weight="duotone" />
            </span>
            <div>
              <h1 className="text-base font-semibold text-foreground">{t.admin.loginTitle}</h1>
              <p className="text-xs text-muted-foreground">{t.admin.loginDesc}</p>
            </div>
          </div>

          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.admin.passwordPlaceholder}
            autoFocus
            className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
          />

          {loginError && <p className="text-xs text-destructive">{loginError}</p>}

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={loginMutation.isPending}
            className="w-full"
          >
            {t.admin.loginButton}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="container-app max-w-[1160px] py-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border-subtle pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-foreground">{t.admin.title}</h1>
          <p className="text-sm text-muted-foreground">{t.admin.subtitle}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => logoutMutation.mutate()}>
          <SignOut className="h-4 w-4" />
          {t.admin.logoutButton}
        </Button>
      </div>

      <TabsRoot defaultValue="tools" className="space-y-5">
        <TabsList className="overflow-x-auto max-w-full">
          <TabTrigger value="tools">{t.admin.tabTools}</TabTrigger>
          <TabTrigger value="sources">{t.admin.tabSources}</TabTrigger>
          <TabTrigger value="categories">{t.admin.tabCategories}</TabTrigger>
          <TabTrigger value="settings">{t.admin.tabSettings}</TabTrigger>
        </TabsList>

        <TabsPanel value="tools">
          <AdminToolsPanel />
        </TabsPanel>

        <TabsPanel value="sources">
          <AdminSourcesPanel />
        </TabsPanel>

        <TabsPanel value="categories">
          <AdminCategoriesPanel />
        </TabsPanel>

        <TabsPanel value="settings">
          <AdminSettingsPanel />
        </TabsPanel>
      </TabsRoot>
    </div>
  );
}

function AdminToolsPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ToolStatus | "all">("pending");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-tools", statusFilter, search],
    queryFn: async () => {
      const qs = new URLSearchParams({ status: statusFilter, pageSize: "100" });
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`/api/admin/tools?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed loading tools");
      return (await res.json()) as { items: ToolDTO[]; stats: OverviewStatsDTO };
    },
  });

  const patchMutation = useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: Record<string, unknown> }) => {
      const res = await fetch(`/api/admin/tools/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Update failed");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-tools"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/admin/tools/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-tools"] });
    },
  });

  const statuses: Array<{ value: ToolStatus | "all"; label: string }> = [
    { value: "pending", label: `${t.admin.statusPending} (${data?.stats.totalPending ?? 0})` },
    { value: "approved", label: `${t.admin.statusApproved} (${data?.stats.totalApproved ?? 0})` },
    { value: "rejected", label: t.admin.statusRejected },
    { value: "all", label: t.admin.statusAll },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((s) => (
            <Button
              key={s.value}
              size="xs"
              variant={statusFilter === s.value ? "primary" : "secondary"}
              onClick={() => setStatusFilter(s.value)}
            >
              {s.label}
            </Button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.rankings.filterPlaceholder}
          className="h-8 w-full sm:w-64 rounded-lg border border-border bg-field px-3 text-xs text-foreground focus:border-brand-signal focus:outline-none"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border bg-shell/80 text-[11.5px] text-subtle-foreground">
              <th className="px-3.5 py-2.5 font-medium">Tool</th>
              <th className="px-3.5 py-2.5 font-medium">Source</th>
              <th className="px-3.5 py-2.5 font-medium">Status</th>
              <th className="px-3.5 py-2.5 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {isLoading && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {t.common.loading}
                </td>
              </tr>
            )}
            {!isLoading && (data?.items.length ?? 0) === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {t.explore.emptyTitle}
                </td>
              </tr>
            )}
            {data?.items.map((tool) => (
              <tr key={tool.id} className="hover:bg-hover transition-colors">
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-foreground">{tool.name}</div>
                  <a
                    href={tool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[11px] text-muted-foreground hover:text-brand-signal"
                  >
                    {tool.url}
                  </a>
                </td>
                <td className="px-3.5 py-3">
                  <Badge tone="outline">{tool.sourceName}</Badge>
                </td>
                <td className="px-3.5 py-3">
                  <Badge
                    tone={
                      tool.status === "approved"
                        ? "success"
                        : tool.status === "pending"
                          ? "warning"
                          : "destructive"
                    }
                  >
                    {tool.status}
                  </Badge>
                </td>
                <td className="px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tool.status !== "approved" && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          patchMutation.mutate({ id: tool.id, patch: { status: "approved" } })
                        }
                      >
                        <Check className="h-3.5 w-3.5 text-success" />
                        {t.admin.approve}
                      </Button>
                    )}
                    {tool.status !== "rejected" && (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          patchMutation.mutate({ id: tool.id, patch: { status: "rejected" } })
                        }
                      >
                        <X className="h-3.5 w-3.5 text-destructive" />
                        {t.admin.reject}
                      </Button>
                    )}
                    <Button
                      size="xs"
                      variant={tool.featured ? "brand" : "ghost"}
                      onClick={() =>
                        patchMutation.mutate({
                          id: tool.id,
                          patch: { featured: !tool.featured },
                        })
                      }
                    >
                      <Star className="h-3.5 w-3.5" weight={tool.featured ? "fill" : "regular"} />
                      {tool.featured ? t.admin.unfeature : t.admin.feature}
                    </Button>
                    <Button
                      size="xs"
                      variant="destructive"
                      onClick={() => deleteMutation.mutate(tool.id)}
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminSourcesPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ["admin-sync"],
    queryFn: async () => {
      const res = await fetch("/api/admin/sync");
      if (!res.ok) throw new Error("Failed loading sync status");
      return (await res.json()) as { sources: DataSourceDTO[]; runs: SyncRunDTO[] };
    },
  });

  const syncMutation = useMutation({
    mutationFn: async (sourceSlug?: string) => {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sourceSlug ? { sourceSlug } : {}),
      });
      if (!res.ok) throw new Error("Sync trigger failed");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-sync"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-tools"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button
          variant="brand"
          size="sm"
          disabled={syncMutation.isPending}
          onClick={() => syncMutation.mutate(undefined)}
        >
          <ArrowsClockwise className={`h-4 w-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
          {syncMutation.isPending ? t.admin.syncRunning : t.admin.syncAll}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {data?.sources.map((src) => (
          <div
            key={src.slug}
            className="rounded-xl border border-border bg-surface p-4 shadow-xs flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">{src.name}</h3>
                {src.lastStatus && (
                  <Badge tone={src.lastStatus === "success" ? "success" : "destructive"}>
                    {src.lastStatus}
                  </Badge>
                )}
              </div>
              <p className="font-mono text-[11px] text-subtle-foreground truncate">
                {src.endpoint}
              </p>
              {src.lastSyncedAt && (
                <p className="font-mono text-[11px] text-muted-foreground">
                  Last sync: {new Date(src.lastSyncedAt).toLocaleString()} · {src.itemsSynced} items
                </p>
              )}
              {src.lastError && <p className="text-xs text-destructive">{src.lastError}</p>}
            </div>

            <Button
              size="xs"
              variant="secondary"
              disabled={syncMutation.isPending}
              onClick={() => syncMutation.mutate(src.slug)}
            >
              <ArrowsClockwise className="h-3.5 w-3.5" />
              {t.admin.syncNow}
            </Button>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">{t.admin.syncRunsTitle}</h3>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-shell/80 text-subtle-foreground">
                <th className="px-3.5 py-2 font-medium">Source</th>
                <th className="px-3.5 py-2 font-medium">Status</th>
                <th className="px-3.5 py-2 font-medium">Fetched / Added / Updated</th>
                <th className="px-3.5 py-2 font-medium">Duration</th>
                <th className="px-3.5 py-2 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data?.runs.map((run) => (
                <tr key={run.id}>
                  <td className="px-3.5 py-2.5 font-mono font-medium">{run.sourceSlug}</td>
                  <td className="px-3.5 py-2.5">
                    <Badge
                      tone={
                        run.status === "success"
                          ? "success"
                          : run.status === "running"
                            ? "warning"
                            : "destructive"
                      }
                    >
                      {run.status}
                    </Badge>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono num">
                    {run.fetchedCount} / +{run.addedCount} / ~{run.updatedCount}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono num">{run.durationMs}ms</td>
                  <td className="px-3.5 py-2.5 text-muted-foreground">{run.message ?? "—"}</td>
                </tr>
              ))}
              {(data?.runs.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    No sync runs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminCategoriesPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      const res = await fetch("/api/admin/categories");
      return (await res.json()) as { categories: CategoryDTO[] };
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, name, nameEn }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
    },
    onSuccess: () => {
      setSlug("");
      setName("");
      setNameEn("");
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/admin/categories/${id}`, { method: "DELETE" });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed");
    },
    onSuccess: () => {
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="rounded-xl border border-border bg-surface p-4 shadow-xs grid grid-cols-1 gap-3 sm:grid-cols-4"
      >
        <input
          type="text"
          required
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder="slug (e.g. robotics)"
          className="h-9 rounded-lg border border-border bg-field px-3 font-mono text-xs"
        />
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="中文名称"
          className="h-9 rounded-lg border border-border bg-field px-3 text-sm"
        />
        <input
          type="text"
          required
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
          placeholder="English Name"
          className="h-9 rounded-lg border border-border bg-field px-3 text-sm"
        />
        <Button type="submit" variant="primary" size="md">
          {t.admin.addCategory}
        </Button>
      </form>

      {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {data?.categories.map((cat) => (
          <div
            key={cat.id}
            className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3 shadow-xs"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground truncate">
                {cat.name} / {cat.nameEn}
              </div>
              <div className="font-mono text-[11px] text-subtle-foreground num">
                {cat.slug} · {cat.toolCount ?? 0} tools
              </div>
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={(cat.toolCount ?? 0) > 0}
              onClick={() => deleteMutation.mutate(cat.id)}
              title="Delete empty category"
            >
              <Trash className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminSettingsPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const { data } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: async () => {
      const res = await fetch("/api/admin/settings");
      return (await res.json()) as { settings: SiteSettingsDTO; footerLinks: FooterLinkDTO[] };
    },
  });

  const [draft, setDraft] = useState<Partial<SiteSettingsDTO>>({});
  const current: SiteSettingsDTO | null = data?.settings ? { ...data.settings, ...draft } : null;

  const saveMutation = useMutation({
    mutationFn: async (patch: Partial<SiteSettingsDTO>) => {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Save failed");
    },
    onSuccess: () => {
      setDraft({});
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
  });

  const addLinkMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/footer-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: linkTitle, url: linkUrl }),
      });
      if (!res.ok) throw new Error("Failed adding link");
    },
    onSuccess: () => {
      setLinkTitle("");
      setLinkUrl("");
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
  });

  const deleteLinkMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/admin/footer-links/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
  });

  if (!current) return <div className="text-sm text-muted-foreground">{t.common.loading}</div>;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate(current);
        }}
        className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="setting-site-title"
            className="block text-xs font-medium text-foreground-secondary"
          >
            Site Title
          </label>
          <input
            id="setting-site-title"
            type="text"
            value={current.siteTitle}
            onChange={(e) => setDraft((d) => ({ ...d, siteTitle: e.target.value }))}
            className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="setting-site-desc"
            className="block text-xs font-medium text-foreground-secondary"
          >
            Site Description
          </label>
          <textarea
            id="setting-site-desc"
            rows={2}
            value={current.siteDescription}
            onChange={(e) => setDraft((d) => ({ ...d, siteDescription: e.target.value }))}
            className="w-full rounded-lg border border-border bg-field p-3 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="setting-copyright"
              className="block text-xs font-medium text-foreground-secondary"
            >
              Copyright
            </label>
            <input
              id="setting-copyright"
              type="text"
              value={current.copyright}
              onChange={(e) => setDraft((d) => ({ ...d, copyright: e.target.value }))}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="setting-icp"
              className="block text-xs font-medium text-foreground-secondary"
            >
              ICP / Beian
            </label>
            <input
              id="setting-icp"
              type="text"
              value={current.icpBeian}
              onChange={(e) => setDraft((d) => ({ ...d, icpBeian: e.target.value }))}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-[13px]">
          <SwitchField
            label="Allow Public Submissions"
            checked={current.allowSubmissions}
            onCheckedChange={(v) => setDraft((d) => ({ ...d, allowSubmissions: v }))}
          />
          <SwitchField
            label="Enable /api/mcp"
            checked={current.mcpEnabled}
            onCheckedChange={(v) => setDraft((d) => ({ ...d, mcpEnabled: v }))}
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" variant="primary" size="md" disabled={saveMutation.isPending}>
            {t.admin.saveSettings}
          </Button>
          {savedNotice && <span className="text-xs text-success">Saved</span>}
        </div>
      </form>

      {/* Footer links CRUD using real DB IDs */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Footer Links</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addLinkMutation.mutate();
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            required
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder="Title"
            className="h-9 flex-1 rounded-lg border border-border bg-field px-3 text-sm"
          />
          <input
            type="url"
            required
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://..."
            className="h-9 flex-1 rounded-lg border border-border bg-field px-3 text-sm"
          />
          <Button type="submit" variant="secondary" size="md">
            {t.admin.addFooterLink}
          </Button>
        </form>

        <ul className="divide-y divide-border-subtle">
          {data?.footerLinks.map((link) => (
            <li key={link.id} className="flex items-center justify-between py-2.5 text-sm">
              <div className="min-w-0">
                <span className="font-medium text-foreground">{link.title}</span>
                <span className="ml-2 font-mono text-xs text-subtle-foreground">{link.url}</span>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => deleteLinkMutation.mutate(link.id)}
              >
                <Trash className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
