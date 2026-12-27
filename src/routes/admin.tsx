import {
  ArrowLeft,
  ArrowRight,
  ArrowsClockwise,
  ArrowsDownUp,
  Check,
  Lock,
  PencilSimple,
  Plus,
  SignOut,
  Star,
  Trash,
  X,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { DialogClose, DialogContent, DialogRoot, DialogTitle } from "~/components/ui/dialog";
import { Select } from "~/components/ui/select";
import { SwitchField } from "~/components/ui/switch";
import { TabsList, TabsPanel, TabsRoot, TabTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n/context";
import { formatMessage } from "~/i18n/messages";
import {
  type CategoryDTO,
  type DataSourceDTO,
  type FooterLinkDTO,
  type OverviewStatsDTO,
  PRICING_TIERS,
  type PricingTier,
  RESOURCE_TYPES,
  type ResourceType,
  type SiteSettingsDTO,
  type SyncRunDTO,
  type ToolDTO,
  type ToolStatus,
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
      if (!res.ok || !json.ok) throw new Error(json.error || t.common.error);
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

interface ToolEditorDraft {
  id?: number;
  name: string;
  url: string;
  categorySlug: string;
  resourceType: ResourceType;
  pricing: PricingTier;
  tagline: string;
  taglineEn: string;
  description: string;
  editorialNote: string;
  tagsText: string;
  githubRepo: string;
  installCommand: string;
  mcpSupport: boolean;
  openSource: boolean;
  localFirst: boolean;
  apiAvailable: boolean;
  chineseFriendly: boolean;
}

function AdminToolEditorDialog({
  open,
  onOpenChange,
  initialTool,
  categories,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTool: ToolDTO | null;
  categories: CategoryDTO[];
  onSaved: () => void;
}) {
  const { locale, t } = useI18n();
  const isEdit = Boolean(initialTool);

  const [draft, setDraft] = useState<ToolEditorDraft>(() =>
    initialTool
      ? {
          id: initialTool.id,
          name: initialTool.name,
          url: initialTool.url,
          categorySlug: initialTool.categorySlug,
          resourceType: initialTool.resourceType,
          pricing: initialTool.pricing,
          tagline: initialTool.tagline,
          taglineEn: initialTool.taglineEn,
          description: initialTool.description,
          editorialNote: initialTool.editorialNote ?? "",
          tagsText: initialTool.tags.join(", "),
          githubRepo: initialTool.githubRepo ?? "",
          installCommand: initialTool.installCommand ?? "",
          mcpSupport: initialTool.mcpSupport,
          openSource: initialTool.openSource,
          localFirst: initialTool.localFirst,
          apiAvailable: initialTool.apiAvailable,
          chineseFriendly: initialTool.chineseFriendly,
        }
      : {
          name: "",
          url: "",
          categorySlug: categories[0]?.slug ?? "models-chat",
          resourceType: "app",
          pricing: "freemium",
          tagline: "",
          taglineEn: "",
          description: "",
          editorialNote: "",
          tagsText: "",
          githubRepo: "",
          installCommand: "",
          mcpSupport: false,
          openSource: false,
          localFirst: false,
          apiAvailable: false,
          chineseFriendly: false,
        },
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const tags = draft.tagsText
        .split(/[,，]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const payload = {
        name: draft.name,
        url: draft.url,
        categorySlug: draft.categorySlug,
        resourceType: draft.resourceType,
        pricing: draft.pricing,
        tagline: draft.tagline,
        taglineEn: draft.taglineEn || draft.tagline,
        description: draft.description,
        descriptionEn: draft.description,
        editorialNote: draft.editorialNote.trim() || null,
        tags,
        platforms: ["web"],
        githubRepo: draft.githubRepo.trim() || null,
        installCommand: draft.installCommand.trim() || null,
        mcpSupport: draft.mcpSupport,
        openSource: draft.openSource,
        localFirst: draft.localFirst,
        apiAvailable: draft.apiAvailable,
        chineseFriendly: draft.chineseFriendly,
      };

      const res = await fetch(isEdit ? `/api/admin/tools/${draft.id}` : "/api/admin/tools", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || t.common.error);
    },
    onSuccess: () => {
      onSaved();
      onOpenChange(false);
    },
  });

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-border-subtle pb-3 mb-4">
          <DialogTitle className="text-base font-semibold text-foreground">
            {isEdit ? t.admin.editToolTitle : t.admin.addToolTitle}
          </DialogTitle>
          <DialogClose className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover cursor-pointer">
            <X className="h-4 w-4" />
          </DialogClose>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="ed-name"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.nameLabel}
              </label>
              <input
                id="ed-name"
                type="text"
                required
                minLength={2}
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="ed-url"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.urlLabel}
              </label>
              <input
                id="ed-url"
                type="url"
                required
                value={draft.url}
                onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="ed-cat"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.categoryLabel}
              </label>
              <Select
                id="ed-cat"
                value={draft.categorySlug}
                onValueChange={(v) => setDraft((d) => ({ ...d, categorySlug: v }))}
                options={categories.map((c) => ({
                  value: c.slug,
                  label: locale === "en" ? c.nameEn : c.name,
                }))}
                className="w-full bg-field text-xs"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="ed-type"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.typeLabel}
              </label>
              <Select<ResourceType>
                id="ed-type"
                value={draft.resourceType}
                onValueChange={(v) => setDraft((d) => ({ ...d, resourceType: v }))}
                options={RESOURCE_TYPES.map((rt) => ({ value: rt, label: t.resourceTypes[rt] }))}
                className="w-full bg-field text-xs"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="ed-pricing"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.pricingLabel}
              </label>
              <Select<PricingTier>
                id="ed-pricing"
                value={draft.pricing}
                onValueChange={(v) => setDraft((d) => ({ ...d, pricing: v }))}
                options={PRICING_TIERS.map((p) => ({ value: p, label: t.pricing[p] }))}
                className="w-full bg-field text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ed-tagline"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.taglineLabel}
            </label>
            <input
              id="ed-tagline"
              type="text"
              required
              minLength={4}
              value={draft.tagline}
              onChange={(e) => setDraft((d) => ({ ...d, tagline: e.target.value }))}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ed-desc"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.descriptionLabel}
            </label>
            <textarea
              id="ed-desc"
              rows={2}
              required
              minLength={10}
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              className="w-full rounded-lg border border-border bg-field p-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="ed-tags"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.tagsLabel}
              </label>
              <input
                id="ed-tags"
                type="text"
                value={draft.tagsText}
                onChange={(e) => setDraft((d) => ({ ...d, tagsText: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="ed-note"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.admin.editorialNoteLabel}
              </label>
              <input
                id="ed-note"
                type="text"
                value={draft.editorialNote}
                onChange={(e) => setDraft((d) => ({ ...d, editorialNote: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-foreground-secondary">
            <SwitchField
              label={t.explore.mcpOnly}
              checked={draft.mcpSupport}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, mcpSupport: v }))}
            />
            <SwitchField
              label={t.explore.openSourceOnly}
              checked={draft.openSource}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, openSource: v }))}
            />
            <SwitchField
              label={t.explore.localFirstOnly}
              checked={draft.localFirst}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, localFirst: v }))}
            />
            <SwitchField
              label={t.common.api}
              checked={draft.apiAvailable}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, apiAvailable: v }))}
            />
            <SwitchField
              label={t.explore.chineseFriendlyOnly}
              checked={draft.chineseFriendly}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, chineseFriendly: v }))}
            />
          </div>

          {saveMutation.isError && (
            <p className="text-xs text-destructive">{saveMutation.error.message}</p>
          )}

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
            <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              {t.admin.cancel}
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saveMutation.isPending}>
              {t.admin.saveTool}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}

function AdminToolsPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ToolStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolDTO | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-tools", statusFilter, search, page],
    queryFn: async () => {
      const qs = new URLSearchParams({
        status: statusFilter,
        page: String(page),
        pageSize: "30",
      });
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`/api/admin/tools?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed loading tools");
      return (await res.json()) as {
        items: ToolDTO[];
        total: number;
        page: number;
        totalPages: number;
        stats: OverviewStatsDTO;
      };
    },
  });

  const categoriesQuery = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async () => {
      const res = await fetch("/api/admin/categories");
      return (await res.json()) as { categories: CategoryDTO[] };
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

  const columns = useMemo<ColumnDef<ToolDTO>[]>(
    () => [
      {
        accessorKey: "name",
        header: t.admin.colTool,
        cell: ({ row }) => {
          const tool = row.original;
          return (
            <div className="min-w-[200px]">
              <div className="font-semibold text-foreground">{tool.name}</div>
              <a
                href={tool.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[11px] text-muted-foreground hover:text-brand-signal"
              >
                {tool.url}
              </a>
            </div>
          );
        },
      },
      {
        accessorKey: "sourceName",
        header: t.admin.colSource,
        cell: ({ row }) => <Badge tone="outline">{row.original.sourceName}</Badge>,
      },
      {
        accessorKey: "status",
        header: t.admin.colStatus,
        cell: ({ row }) => {
          const st = row.original.status;
          const statusMeta: Record<
            ToolStatus,
            { label: string; tone: "success" | "warning" | "destructive" }
          > = {
            approved: { label: t.admin.statusApproved, tone: "success" },
            pending: { label: t.admin.statusPending, tone: "warning" },
            rejected: { label: t.admin.statusRejected, tone: "destructive" },
          };
          const meta = statusMeta[st];
          return <Badge tone={meta.tone}>{meta.label}</Badge>;
        },
      },
      {
        accessorKey: "visits",
        header: t.admin.colMetrics,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground num whitespace-nowrap">
            ★{row.original.githubStars.toLocaleString()} · {row.original.visits.toLocaleString()}
          </span>
        ),
      },
      {
        id: "actions",
        header: t.admin.colActions,
        enableSorting: false,
        cell: ({ row }) => {
          const tool = row.original;
          return (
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
                variant="secondary"
                onClick={() => {
                  setEditingTool(tool);
                  setEditorOpen(true);
                }}
              >
                <PencilSimple className="h-3.5 w-3.5" />
                {t.admin.edit}
              </Button>
              <Button
                size="xs"
                variant={tool.featured ? "brand" : "ghost"}
                onClick={() =>
                  patchMutation.mutate({ id: tool.id, patch: { featured: !tool.featured } })
                }
              >
                <Star className="h-3.5 w-3.5" weight={tool.featured ? "fill" : "regular"} />
                {tool.featured ? t.admin.unfeature : t.admin.feature}
              </Button>
              <Button
                size="xs"
                variant="destructive"
                aria-label={`${t.admin.delete} ${tool.name}`}
                onClick={() => deleteMutation.mutate(tool.id)}
              >
                <Trash className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    [t, patchMutation, deleteMutation],
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const statuses: Array<{ value: ToolStatus | "all"; label: string }> = [
    { value: "all", label: t.admin.statusAll },
    { value: "pending", label: `${t.admin.statusPending} (${data?.stats.totalPending ?? 0})` },
    { value: "approved", label: `${t.admin.statusApproved} (${data?.stats.totalApproved ?? 0})` },
    { value: "rejected", label: t.admin.statusRejected },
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
              onClick={() => {
                setStatusFilter(s.value);
                setPage(1);
              }}
            >
              {s.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.rankings.filterPlaceholder}
            className="h-8 flex-1 sm:w-56 rounded-lg border border-border bg-field px-3 text-xs text-foreground focus:border-brand-signal focus:outline-none"
          />
          <Button
            size="sm"
            variant="brand"
            onClick={() => {
              setEditingTool(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" weight="bold" />
            {t.admin.addTool}
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr
                key={hg.id}
                className="border-b border-border bg-shell/80 text-[11.5px] text-subtle-foreground"
              >
                {hg.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  return (
                    <th
                      key={header.id}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                      className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${
                        canSort ? "cursor-pointer select-none hover:text-foreground" : ""
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {canSort && <ArrowsDownUp className="h-3 w-3 opacity-60" />}
                      </span>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {t.common.loading}
                </td>
              </tr>
            )}
            {!isLoading && table.getRowModel().rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                  {t.explore.emptyTitle}
                </td>
              </tr>
            )}
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="hover:bg-hover transition-colors">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3.5 py-3 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between pt-1">
          <Button
            variant="secondary"
            size="xs"
            disabled={data.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.explore.prevPage}
          </Button>
          <span className="font-mono text-xs text-muted-foreground num">
            {formatMessage(t.explore.pageInfo, {
              page: data.page,
              totalPages: data.totalPages,
            })}{" "}
            · {formatMessage(t.explore.resultsCount, { count: data.total })}
          </span>
          <Button
            variant="secondary"
            size="xs"
            disabled={data.page >= data.totalPages}
            onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
          >
            {t.explore.nextPage}
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {editorOpen && (
        <AdminToolEditorDialog
          key={editingTool?.id ?? "new"}
          open={editorOpen}
          onOpenChange={setEditorOpen}
          initialTool={editingTool}
          categories={categoriesQuery.data?.categories ?? []}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ["admin-tools"] });
          }}
        />
      )}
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

  const policyMutation = useMutation({
    mutationFn: async ({
      slug,
      patch,
    }: {
      slug: string;
      patch: { enabled?: boolean; autoApprove?: boolean };
    }) => {
      const res = await fetch(`/api/admin/sources/${slug}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed updating source policy");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-sync"] });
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
            className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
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
                    {t.admin.lastSyncPrefix}: {new Date(src.lastSyncedAt).toLocaleString()} ·{" "}
                    {src.itemsSynced} {t.admin.itemsUnit}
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

            <div className="flex flex-wrap items-center gap-5 border-t border-border-subtle pt-2.5 text-xs text-foreground-secondary">
              <SwitchField
                label={t.admin.enabledLabel}
                checked={src.enabled}
                onCheckedChange={(v) =>
                  policyMutation.mutate({ slug: src.slug, patch: { enabled: v } })
                }
              />
              {src.kind !== "health-check" && (
                <SwitchField
                  label={t.admin.autoApproveLabel}
                  checked={src.autoApprove}
                  onCheckedChange={(v) =>
                    policyMutation.mutate({ slug: src.slug, patch: { autoApprove: v } })
                  }
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">{t.admin.syncRunsTitle}</h3>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-shell/80 text-subtle-foreground">
                <th className="px-3.5 py-2 font-medium">{t.admin.colRunSource}</th>
                <th className="px-3.5 py-2 font-medium">{t.admin.colStatus}</th>
                <th className="px-3.5 py-2 font-medium">{t.admin.colRunCounts}</th>
                <th className="px-3.5 py-2 font-medium">{t.admin.colRunDuration}</th>
                <th className="px-3.5 py-2 font-medium">{t.admin.colRunMsg}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data?.runs.map((run) => {
                const runToneByStatus: Record<
                  SyncRunDTO["status"],
                  "success" | "warning" | "destructive"
                > = {
                  success: "success",
                  running: "warning",
                  error: "destructive",
                };
                return (
                  <tr key={run.id}>
                    <td className="px-3.5 py-2.5 font-mono font-medium">{run.sourceSlug}</td>
                    <td className="px-3.5 py-2.5">
                      <Badge tone={runToneByStatus[run.status]}>{run.status}</Badge>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono num">
                      {run.fetchedCount} / +{run.addedCount} / ~{run.updatedCount}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono num">{run.durationMs}ms</td>
                    <td className="px-3.5 py-2.5 text-muted-foreground">{run.message ?? "—"}</td>
                  </tr>
                );
              })}
              {(data?.runs.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    {t.admin.noSyncRuns}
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
      if (!res.ok || !json.ok) throw new Error(json.error || t.common.error);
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
      if (!res.ok || !json.ok) throw new Error(json.error || t.common.error);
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
                {cat.slug} · {cat.toolCount ?? 0} {t.admin.itemsUnit}
              </div>
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={(cat.toolCount ?? 0) > 0}
              onClick={() => deleteMutation.mutate(cat.id)}
              title={t.admin.deleteCategoryHint}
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
  const router = useRouter();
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
      void router.invalidate();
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
      void router.invalidate();
    },
  });

  const deleteLinkMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/admin/footer-links/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void router.invalidate();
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="setting-site-title"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.admin.siteTitleLabel}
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
              htmlFor="setting-site-title-en"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.admin.siteTitleEnLabel}
            </label>
            <input
              id="setting-site-title-en"
              type="text"
              value={current.siteTitleEn}
              onChange={(e) => setDraft((d) => ({ ...d, siteTitleEn: e.target.value }))}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="setting-site-desc"
            className="block text-xs font-medium text-foreground-secondary"
          >
            {t.admin.siteDescLabel}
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
              {t.admin.copyrightLabel}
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
              {t.admin.icpLabel}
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
            label={t.admin.allowSubLabel}
            checked={current.allowSubmissions}
            onCheckedChange={(v) => setDraft((d) => ({ ...d, allowSubmissions: v }))}
          />
          <SwitchField
            label={t.admin.enableMcpLabel}
            checked={current.mcpEnabled}
            onCheckedChange={(v) => setDraft((d) => ({ ...d, mcpEnabled: v }))}
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" variant="primary" size="md" disabled={saveMutation.isPending}>
            {t.admin.saveSettings}
          </Button>
          {savedNotice && <span className="text-xs text-success">{t.admin.saved}</span>}
        </div>
      </form>

      {/* Footer links CRUD using real DB IDs */}
      <div className="rounded-xl border border-border bg-surface p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-semibold text-foreground">{t.admin.footerLinksTitle}</h3>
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
            placeholder={t.admin.footerTitlePlaceholder}
            className="h-9 w-full sm:flex-1 rounded-lg border border-border bg-field px-3 text-sm"
          />
          <input
            type="url"
            required
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://..."
            className="h-9 w-full sm:flex-1 rounded-lg border border-border bg-field px-3 text-sm"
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
