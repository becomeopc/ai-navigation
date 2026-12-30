export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "ai-nav-theme";
export const THEME_EVENT = "ai-nav:theme-change";
export const LOCALE_STORAGE_KEY = "ai-nav-locale";
export const LOCALE_COOKIE = "ai_nav_locale";
export const LOCALE_EVENT = "ai-nav:locale-change";

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f2f1ed",
  dark: "#08090c",
};

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function readThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === "light" || val === "dark" || val === "system") return val;
  } catch {
    // ignore storage errors
  }
  return "system";
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved = resolveTheme(pref);

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }

  // Smooth live color transition without View Transition backdrop-blur flattening
  root.setAttribute("data-theme-fade", "true");
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-preference", pref);
  root.style.colorScheme = resolved;

  const meta = document.head.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", THEME_COLORS[resolved]);
  }

  window.dispatchEvent(new Event(THEME_EVENT));
  window.setTimeout(() => {
    root.removeAttribute("data-theme-fade");
  }, 340);
}
