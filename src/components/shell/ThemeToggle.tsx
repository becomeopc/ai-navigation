import { Desktop, Moon, Sun } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useI18n } from "~/i18n/context";
import {
  applyThemePreference,
  readThemePreference,
  THEME_EVENT,
  type ThemePreference,
} from "~/lib/theme";

const ORDER: readonly ThemePreference[] = ["system", "light", "dark"];

export function ThemeToggle() {
  const { t } = useI18n();
  const [pref, setPref] = useState<ThemePreference>("system");

  useEffect(() => {
    setPref(readThemePreference());
    const sync = () => setPref(readThemePreference());
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  const next = () => {
    const idx = ORDER.indexOf(pref);
    const target = ORDER[(idx + 1) % ORDER.length];
    setPref(target);
    applyThemePreference(target);
  };

  const label =
    pref === "light"
      ? t.common.themeLight
      : pref === "dark"
        ? t.common.themeDark
        : t.common.themeSystem;

  return (
    <button
      type="button"
      onClick={next}
      aria-label={label}
      title={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
    >
      {pref === "light" ? (
        <Sun className="h-4 w-4" />
      ) : pref === "dark" ? (
        <Moon className="h-4 w-4" />
      ) : (
        <Desktop className="h-4 w-4" />
      )}
    </button>
  );
}
