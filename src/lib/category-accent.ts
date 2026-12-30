export interface CategoryAccent {
  /** Flat indicator dot color */
  dotClass: string;
  /** Accent icon/text color (AA-verified across light & dark) */
  textClass: string;
}

const DEFAULT_ACCENT: CategoryAccent = {
  dotClass: "bg-brand-signal",
  textClass: "text-brand-signal",
};

const CATEGORY_ACCENT_MAP: Record<string, CategoryAccent> = {
  "models-chat": {
    dotClass: "bg-blue-600 dark:bg-blue-400",
    textClass: "text-blue-700 dark:text-blue-400",
  },
  "coding-agents": {
    dotClass: "bg-indigo-600 dark:bg-indigo-400",
    textClass: "text-indigo-700 dark:text-indigo-400",
  },
  "mcp-ecosystem": {
    dotClass: "bg-cyan-700 dark:bg-cyan-400",
    textClass: "text-cyan-800 dark:text-cyan-400",
  },
  "agent-frameworks": {
    dotClass: "bg-violet-600 dark:bg-violet-400",
    textClass: "text-violet-700 dark:text-violet-400",
  },
  "local-infra": {
    dotClass: "bg-emerald-700 dark:bg-emerald-400",
    textClass: "text-emerald-800 dark:text-emerald-400",
  },
  "image-design": {
    dotClass: "bg-rose-600 dark:bg-rose-400",
    textClass: "text-rose-700 dark:text-rose-400",
  },
  "video-motion": {
    dotClass: "bg-amber-700 dark:bg-amber-400",
    textClass: "text-amber-800 dark:text-amber-300",
  },
  "audio-voice": {
    dotClass: "bg-fuchsia-700 dark:bg-fuchsia-400",
    textClass: "text-fuchsia-800 dark:text-fuchsia-400",
  },
  "research-knowledge": {
    dotClass: "bg-sky-700 dark:bg-sky-400",
    textClass: "text-sky-800 dark:text-sky-400",
  },
  "writing-productivity": {
    dotClass: "bg-orange-700 dark:bg-orange-400",
    textClass: "text-orange-800 dark:text-orange-300",
  },
};

export function getCategoryAccent(categorySlug: string | undefined): CategoryAccent {
  if (!categorySlug) return DEFAULT_ACCENT;
  return CATEGORY_ACCENT_MAP[categorySlug] ?? DEFAULT_ACCENT;
}
