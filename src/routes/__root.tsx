import "../styles/app.css";

import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppFooter } from "~/components/shell/AppFooter";
import { AppHeader } from "~/components/shell/AppHeader";
import { Button } from "~/components/ui/button";
import { TooltipProvider } from "~/components/ui/tooltip";
import { I18nProvider, useI18n } from "~/i18n/context";
import { PAINT_STATE_SCRIPT } from "~/lib/paint-state";
import type { Locale } from "~/lib/types";
import type { RouterContext } from "~/router";
import { getShellDataFn } from "~/server/functions";

function buildHeadCopy(
  loaderData:
    | {
        locale: Locale;
        settings: {
          siteTitle: string;
          siteTitleEn: string;
          siteDescription: string;
          siteDescriptionEn: string;
        };
      }
    | undefined,
): { title: string; description: string } {
  if (!loaderData) {
    return {
      title: "AI Nav — AI-Native Tool Index",
      description: "AI-Native Tool Index & Agent Discovery Workbench",
    };
  }
  const { locale, settings } = loaderData;
  if (locale === "en") {
    const brand = settings.siteTitleEn || settings.siteTitle;
    return {
      title: `${brand} — AI-Native Tool Index`,
      description: settings.siteDescriptionEn || settings.siteDescription,
    };
  }
  return {
    title: `${settings.siteTitle} — AI-Native 工具索引`,
    description: settings.siteDescription,
  };
}

export const Route = createRootRouteWithContext<RouterContext>()({
  loader: () => getShellDataFn(),
  head: ({ loaderData }) => {
    const { title, description } = buildHeadCopy(loaderData);

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "color-scheme", content: "light dark" },
        { title },
        { name: "description", content: description },
      ],
      links: [
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "alternate", type: "application/rss+xml", title: "AI Nav RSS", href: "/rss.xml" },
      ],
      scripts: [{ children: PAINT_STATE_SCRIPT }],
    };
  },
  component: RootLayout,
  notFoundComponent: NotFoundView,
});

function RootLayout() {
  const { queryClient } = Route.useRouteContext();
  const shell = Route.useLoaderData();

  return (
    <RootDocument locale={shell.locale}>
      <QueryClientProvider client={queryClient}>
        <I18nProvider initialLocale={shell.locale}>
          <TooltipProvider>
            <div className="flex min-h-screen flex-col bg-background text-foreground">
              <AppHeader siteTitle={shell.settings.siteTitle} />
              <main className="flex-1">
                <Outlet />
              </main>
              <AppFooter settings={shell.settings} footerLinks={shell.footerLinks} />
            </div>
          </TooltipProvider>
        </I18nProvider>
      </QueryClientProvider>
    </RootDocument>
  );
}

function RootDocument({ children, locale }: { children: ReactNode; locale: Locale }) {
  return (
    <html lang={locale === "en" ? "en" : "zh-Hans"} data-locale={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function NotFoundView() {
  const { t } = useI18n();
  return (
    <div className="container-app py-24 text-center space-y-4">
      <p className="font-mono text-xs text-subtle-foreground">404</p>
      <h1 className="text-2xl font-semibold text-foreground">{t.common.notFoundTitle}</h1>
      <p className="text-sm text-muted-foreground">{t.common.notFoundDesc}</p>
      <div className="pt-2">
        <Link to="/">
          <Button variant="primary">{t.common.backHome}</Button>
        </Link>
      </div>
    </div>
  );
}
