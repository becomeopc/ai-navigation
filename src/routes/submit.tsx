import { CheckCircle, MagicWand } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ToolCard } from "~/components/explore/ToolCard";
import { Button } from "~/components/ui/button";
import { Select } from "~/components/ui/select";
import { SwitchField } from "~/components/ui/switch";
import { useI18n } from "~/i18n/context";
import {
  type EnrichedUrlMetadata,
  PRICING_TIERS,
  type PricingTier,
  RESOURCE_TYPES,
  type ResourceType,
  type ToolDTO,
} from "~/lib/types";
import { getCategoriesFn } from "~/server/functions";

export const Route = createFileRoute("/submit")({
  loader: () => getCategoriesFn(),
  component: SubmitPage,
});

function SubmitPage() {
  const { locale, t } = useI18n();
  const categories = Route.useLoaderData();

  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [taglineEn, setTaglineEn] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionEn, setDescriptionEn] = useState("");
  const [categorySlug, setCategorySlug] = useState(categories[0]?.slug ?? "models-chat");
  const [resourceType, setResourceType] = useState<ResourceType>("app");
  const [pricing, setPricing] = useState<PricingTier>("freemium");
  const [tagsText, setTagsText] = useState("");
  const [platformsText, setPlatformsText] = useState("web");
  const [githubRepo, setGithubRepo] = useState("");
  const [installCommand, setInstallCommand] = useState("");
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [openSource, setOpenSource] = useState(false);
  const [mcpSupport, setMcpSupport] = useState(false);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [localFirst, setLocalFirst] = useState(false);
  const [chineseFriendly, setChineseFriendly] = useState(false);
  const [submittedSlug, setSubmittedSlug] = useState<string | null>(null);

  const enrichMutation = useMutation({
    mutationFn: async (targetUrl: string) => {
      const res = await fetch("/api/enrich", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        metadata?: EnrichedUrlMetadata;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.metadata) {
        throw new Error(json.error || t.common.error);
      }
      return json.metadata;
    },
    onSuccess: (meta) => {
      setUrl(meta.normalizedUrl);
      setName(meta.name);
      setTagline(meta.tagline);
      setTaglineEn(meta.taglineEn);
      setDescription(meta.description);
      setDescriptionEn(meta.descriptionEn);
      if (categories.some((c) => c.slug === meta.suggestedCategorySlug)) {
        setCategorySlug(meta.suggestedCategorySlug);
      }
      setResourceType(meta.resourceType);
      setPricing(meta.pricing);
      setTagsText(meta.tags.join(", "));
      setPlatformsText(meta.platforms.join(", "));
      setGithubRepo(meta.githubRepo ?? "");
      setIconUrl(meta.iconUrl);
      setOpenSource(meta.openSource);
      setMcpSupport(meta.mcpSupport);
      setApiAvailable(meta.apiAvailable);
      setLocalFirst(meta.localFirst);
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const tags = tagsText
        .split(/[,，]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const platforms = platformsText
        .split(/[,，]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const res = await fetch("/api/v1/tools", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          url,
          tagline,
          taglineEn,
          description,
          descriptionEn,
          categorySlug,
          resourceType,
          pricing,
          tags,
          platforms: platforms.length > 0 ? platforms : ["web"],
          openSource,
          mcpSupport,
          apiAvailable,
          localFirst,
          chineseFriendly,
          githubRepo: githubRepo || null,
          installCommand: installCommand || null,
          iconUrl,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; tool?: ToolDTO; error?: string };
      if (!res.ok || !json.ok || !json.tool) {
        throw new Error(json.error || t.common.error);
      }
      return json.tool;
    },
    onSuccess: (tool) => {
      setSubmittedSlug(tool.slug);
    },
  });

  const activeCategory = categories.find((c) => c.slug === categorySlug);
  const previewTool: ToolDTO = {
    id: 0,
    slug: "preview",
    name: name || "Your AI Tool",
    tagline: tagline || t.submit.taglineLabel,
    taglineEn: taglineEn || tagline || "Concise one-line positioning",
    description: description || "",
    descriptionEn: descriptionEn || "",
    url: url.startsWith("http") ? url : "https://example.com",
    iconUrl,
    categoryId: activeCategory?.id ?? 1,
    categorySlug,
    categoryName: activeCategory?.name ?? categorySlug,
    categoryNameEn: activeCategory?.nameEn ?? categorySlug,
    resourceType,
    pricing,
    tags: tagsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean),
    platforms: ["web"],
    capabilities: [],
    openSource,
    mcpSupport,
    apiAvailable,
    localFirst,
    chineseFriendly,
    githubRepo: githubRepo || null,
    githubStars: 0,
    license: null,
    installCommand: installCommand || null,
    docsUrl: null,
    llmsTxtUrl: null,
    status: "pending",
    featured: false,
    editorialNote: null,
    sourceName: "community",
    healthStatus: "healthy",
    httpStatus: 200,
    latencyMs: null,
    lastCheckedAt: null,
    visits: 0,
    likes: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (submittedSlug) {
    return (
      <div className="container-app max-w-[640px] py-16">
        <div className="rounded-xl border border-success-border bg-surface p-8 text-center shadow-xs space-y-4">
          <CheckCircle className="mx-auto h-10 w-10 text-success" weight="duotone" />
          <h1 className="text-xl font-semibold text-foreground">{name}</h1>
          <p className="text-sm text-foreground-secondary">{t.submit.successMsg}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <Link to="/">
              <Button variant="primary">{t.common.backHome}</Button>
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                setSubmittedSlug(null);
                setUrl("");
                setName("");
                setTagline("");
                setTaglineEn("");
                setDescription("");
                setDescriptionEn("");
              }}
            >
              {t.nav.submit}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-app max-w-[1040px] py-8 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">{t.submit.title}</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">{t.submit.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMutation.mutate();
          }}
          className="lg:col-span-2 rounded-xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5"
        >
          {/* URL + Effect-TS Smart Enricher */}
          <div className="space-y-2">
            <label
              htmlFor="submit-url"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.urlLabel}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="submit-url"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t.submit.urlPlaceholder}
                className="h-9 flex-1 rounded-lg border border-border bg-field px-3 text-sm text-foreground placeholder:text-subtle-foreground focus:border-brand-signal focus:outline-none"
              />
              <Button
                type="button"
                variant="brand"
                size="md"
                disabled={!url.startsWith("http") || enrichMutation.isPending}
                onClick={() => enrichMutation.mutate(url)}
              >
                <MagicWand className="h-4 w-4" />
                {enrichMutation.isPending ? t.submit.enrichingButton : t.submit.enrichButton}
              </Button>
            </div>
            {enrichMutation.isError && (
              <p className="text-xs text-destructive">{enrichMutation.error.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="submit-name"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.nameLabel}
              </label>
              <input
                id="submit-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submit-category"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.categoryLabel}
              </label>
              <Select
                id="submit-category"
                value={categorySlug}
                onValueChange={setCategorySlug}
                options={categories.map((cat) => ({
                  value: cat.slug,
                  label: locale === "en" ? cat.nameEn : cat.name,
                }))}
                className="w-full bg-field text-sm font-normal"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submit-type"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.typeLabel}
              </label>
              <Select<ResourceType>
                id="submit-type"
                value={resourceType}
                onValueChange={setResourceType}
                options={RESOURCE_TYPES.map((rt) => ({
                  value: rt,
                  label: t.resourceTypes[rt],
                }))}
                className="w-full bg-field text-sm font-normal"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submit-pricing"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.pricingLabel}
              </label>
              <Select<PricingTier>
                id="submit-pricing"
                value={pricing}
                onValueChange={setPricing}
                options={PRICING_TIERS.map((tier) => ({
                  value: tier,
                  label: t.pricing[tier],
                }))}
                className="w-full bg-field text-sm font-normal"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="submit-tagline"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.taglineLabel}
            </label>
            <input
              id="submit-tagline"
              type="text"
              required
              minLength={4}
              maxLength={160}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="submit-tagline-en"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.taglineEnLabel}
            </label>
            <input
              id="submit-tagline-en"
              type="text"
              maxLength={160}
              value={taglineEn}
              onChange={(e) => setTaglineEn(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="submit-desc"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.descriptionLabel}
            </label>
            <textarea
              id="submit-desc"
              rows={3}
              required
              minLength={10}
              maxLength={1200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-border bg-field p-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="submit-tags"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.tagsLabel}
              </label>
              <input
                id="submit-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="mcp, coding, open-source"
                className="h-9 w-full rounded-lg border border-border bg-field px-3 text-sm text-foreground focus:border-brand-signal focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="submit-github"
                className="block text-xs font-medium text-foreground-secondary"
              >
                {t.submit.githubLabel}
              </label>
              <input
                id="submit-github"
                type="text"
                value={githubRepo}
                onChange={(e) => setGithubRepo(e.target.value)}
                placeholder="owner/repo"
                className="h-9 w-full rounded-lg border border-border bg-field px-3 font-mono text-xs text-foreground focus:border-brand-signal focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="submit-install"
              className="block text-xs font-medium text-foreground-secondary"
            >
              {t.submit.installLabel}
            </label>
            <input
              id="submit-install"
              type="text"
              value={installCommand}
              onChange={(e) => setInstallCommand(e.target.value)}
              placeholder="npx -y @example/mcp-server"
              className="h-9 w-full rounded-lg border border-border bg-field px-3 font-mono text-xs text-foreground focus:border-brand-signal focus:outline-none"
            />
          </div>

          {/* Capability switches */}
          <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-border-subtle pt-4 text-[13px] text-foreground-secondary">
            <SwitchField
              label={t.explore.mcpOnly}
              checked={mcpSupport}
              onCheckedChange={setMcpSupport}
            />
            <SwitchField
              label={t.explore.openSourceOnly}
              checked={openSource}
              onCheckedChange={setOpenSource}
            />
            <SwitchField
              label={t.explore.localFirstOnly}
              checked={localFirst}
              onCheckedChange={setLocalFirst}
            />
            <SwitchField
              label={t.common.api}
              checked={apiAvailable}
              onCheckedChange={setApiAvailable}
            />
            <SwitchField
              label={t.explore.chineseFriendlyOnly}
              checked={chineseFriendly}
              onCheckedChange={setChineseFriendly}
            />
          </div>

          {submitMutation.isError && (
            <div className="rounded-lg border border-destructive-border bg-destructive-soft px-3.5 py-2.5 text-xs text-destructive">
              {submitMutation.error.message}
            </div>
          )}

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={submitMutation.isPending}
              className="w-full sm:w-auto"
            >
              {submitMutation.isPending ? t.submit.submittingButton : t.submit.submitButton}
            </Button>
          </div>
        </form>

        {/* Live Card Preview */}
        <div className="space-y-3">
          <h2 className="text-xs font-medium text-subtle-foreground">{t.submit.previewTitle}</h2>
          <div className="pointer-events-none">
            <ToolCard tool={previewTool} />
          </div>
        </div>
      </div>
    </div>
  );
}
