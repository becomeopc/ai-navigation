import { useI18n } from "~/i18n/context";

export function LanguageToggle() {
  const { locale, toggleLocale } = useI18n();
  const isZh = locale === "zh";
  const label = isZh ? "Switch to English" : "切换为中文";
  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label={label}
      title={label}
      className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 font-mono text-[11.5px] font-medium text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors cursor-pointer"
    >
      {isZh ? "EN" : "中文"}
    </button>
  );
}
