import { z } from "zod";
import {
  DATA_SOURCE_KINDS,
  PRICING_TIERS,
  RESOURCE_TYPES,
  SORT_OPTIONS,
  TOOL_STATUSES,
} from "./types";

const booleanParam = z
  .union([z.boolean(), z.string()])
  .transform((val): boolean | undefined => {
    if (val === true || val === "true" || val === "1") return true;
    return undefined;
  })
  .optional()
  .catch(undefined);

export const exploreSearchSchema = z.object({
  q: z.string().trim().max(160).optional().catch(undefined),
  category: z.string().trim().max(64).optional().catch(undefined),
  type: z.enum(RESOURCE_TYPES).optional().catch(undefined),
  pricing: z.enum(PRICING_TIERS).optional().catch(undefined),
  mcp: booleanParam.optional(),
  openSource: booleanParam.optional(),
  localFirst: booleanParam.optional(),
  chineseFriendly: booleanParam.optional(),
  sort: z.enum(SORT_OPTIONS).optional().catch("featured"),
  page: z.coerce.number().int().min(1).max(200).optional().catch(1),
  view: z.enum(["cards", "compact"]).optional().catch(undefined),
});

export type ExploreSearchParams = z.infer<typeof exploreSearchSchema>;

export const submitToolSchema = z.object({
  name: z.string().trim().min(2).max(80),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
      message: "URL must use http or https protocol",
    }),
  tagline: z.string().trim().min(4).max(160),
  taglineEn: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().min(10).max(1200),
  descriptionEn: z.string().trim().max(1200).optional().default(""),
  categorySlug: z.string().trim().min(1).max(64),
  resourceType: z.enum(RESOURCE_TYPES).default("app"),
  pricing: z.enum(PRICING_TIERS).default("freemium"),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
  platforms: z.array(z.string().trim().min(1).max(24)).max(10).default(["web"]),
  openSource: z.boolean().default(false),
  mcpSupport: z.boolean().default(false),
  apiAvailable: z.boolean().default(false),
  localFirst: z.boolean().default(false),
  chineseFriendly: z.boolean().default(false),
  githubRepo: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  installCommand: z
    .string()
    .trim()
    .max(240)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  docsUrl: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  iconUrl: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type SubmitToolInput = z.infer<typeof submitToolSchema>;

export const adminToolUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  url: z.string().trim().url().optional(),
  tagline: z.string().trim().min(2).max(160).optional(),
  taglineEn: z.string().trim().max(160).optional(),
  description: z.string().trim().min(4).max(1200).optional(),
  descriptionEn: z.string().trim().max(1200).optional(),
  categorySlug: z.string().trim().min(1).max(64).optional(),
  resourceType: z.enum(RESOURCE_TYPES).optional(),
  pricing: z.enum(PRICING_TIERS).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  platforms: z.array(z.string().trim().min(1).max(24)).max(10).optional(),
  openSource: z.boolean().optional(),
  mcpSupport: z.boolean().optional(),
  apiAvailable: z.boolean().optional(),
  localFirst: z.boolean().optional(),
  chineseFriendly: z.boolean().optional(),
  status: z.enum(TOOL_STATUSES).optional(),
  featured: z.boolean().optional(),
  editorialNote: z.string().trim().max(500).nullable().optional(),
  githubRepo: z.string().trim().max(120).nullable().optional(),
  installCommand: z.string().trim().max(240).nullable().optional(),
  docsUrl: z.string().trim().max(300).nullable().optional(),
});

export const categoryCreateSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
  name: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).default(""),
  descriptionEn: z.string().trim().max(200).default(""),
  icon: z.string().trim().max(40).default("Sparkle"),
  sortOrder: z.coerce.number().int().min(0).max(999).default(50),
});

export const enrichRequestSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
      message: "URL must use http or https protocol",
    }),
});

export const recommendRequestSchema = z.object({
  query: z.string().trim().min(2).max(500),
  locale: z.enum(["zh", "en"]).default("zh"),
  preferOpenSource: z.boolean().optional().default(false),
  needMcp: z.boolean().optional().default(false),
  needLocal: z.boolean().optional().default(false),
  limit: z.coerce.number().int().min(2).max(8).optional().default(5),
});

export const syncTriggerSchema = z.object({
  sourceSlug: z.string().trim().min(1).max(64).optional(),
  kind: z.enum(DATA_SOURCE_KINDS).optional(),
});

export const dataSourceUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  autoApprove: z.boolean().optional(),
});

export const settingsUpdateSchema = z.object({
  siteTitle: z.string().trim().min(1).max(80).optional(),
  siteTitleEn: z.string().trim().min(1).max(80).optional(),
  siteDescription: z.string().trim().max(300).optional(),
  siteDescriptionEn: z.string().trim().max(300).optional(),
  copyright: z.string().trim().max(120).optional(),
  icpBeian: z.string().trim().max(80).optional(),
  allowSubmissions: z.boolean().optional(),
  mcpEnabled: z.boolean().optional(),
});

export const footerLinkCreateSchema = z.object({
  title: z.string().trim().min(1).max(60),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("http://") || u.startsWith("https://")),
  isExternal: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(10),
});

export function parseClampedInt(
  raw: string | null | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export const loginSchema = z.object({
  password: z.string().min(1).max(200),
});
