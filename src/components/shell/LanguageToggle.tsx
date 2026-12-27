import { useI18n } from "~/i18n/context";

export function LanguageToggle() {
  const { locale, toggleLocale } = useI18n();
  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label={locale === "zh" ? "Switch to English" : "切换为中文"}
      title={locale === "zh" ? "Switch to English" : "切换为中文"}
      className="inline-flex h-8 items-center justify-center rounded-lg border border-border-subtle bg-surface px-2 font-mono text-[11px] font-medium text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors cursor-pointer"
    >
      {locale === "zh" ? "EN" : "中文"}
    </button>
  );
}
