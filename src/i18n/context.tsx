import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { LOCALE_COOKIE, LOCALE_EVENT, LOCALE_STORAGE_KEY } from "~/lib/theme";
import type { Locale } from "~/lib/types";
import { getMessages, type MessageCatalog } from "./messages";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: MessageCatalog;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "zh",
  setLocale: () => {},
  toggleLocale: () => {},
  t: getMessages("zh"),
});

function readClientLocale(): Locale {
  if (typeof document === "undefined") return "zh";
  const attr = document.documentElement.getAttribute("data-locale");
  if (attr === "en" || attr === "zh") return attr;
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === "en" || stored === "zh") return stored;
  } catch {
    // ignore storage errors
  }
  return "zh";
}

export function I18nProvider({
  initialLocale = "zh",
  children,
}: {
  initialLocale?: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    setLocaleState(readClientLocale());
    const onSync = () => setLocaleState(readClientLocale());
    window.addEventListener(LOCALE_EVENT, onSync);
    return () => window.removeEventListener(LOCALE_EVENT, onSync);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-locale", next);
      document.documentElement.setAttribute("lang", next === "zh" ? "zh-Hans" : "en");
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      const sec = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${sec}`;
      window.dispatchEvent(new Event(LOCALE_EVENT));
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === "zh" ? "en" : "zh");
  }, [locale, setLocale]);

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t: getMessages(locale) }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
