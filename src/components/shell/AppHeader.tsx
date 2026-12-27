import {
  Compass,
  List,
  MagnifyingGlass,
  PlugsConnected,
  Plus,
  SlidersHorizontal,
  Sparkle,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { DialogClose, DialogContent, DialogRoot, DialogTitle } from "~/components/ui/dialog";
import { useI18n } from "~/i18n/context";
import { cn } from "~/lib/cn";
import { CommandPalette } from "./CommandPalette";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

export function AppHeader({ siteTitle }: { siteTitle?: string }) {
  const { t } = useI18n();
  const location = useLocation();
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems = [
    {
      to: "/",
      label: t.nav.explore,
      icon: Compass,
      match: (p: string) => p === "/" || p.startsWith("/tool/"),
    },
    {
      to: "/discover",
      label: t.nav.discover,
      icon: Sparkle,
      match: (p: string) => p.startsWith("/discover"),
    },
    {
      to: "/rankings",
      label: t.nav.rankings,
      icon: Trophy,
      match: (p: string) => p.startsWith("/rankings"),
    },
    {
      to: "/mcp",
      label: t.nav.mcp,
      icon: PlugsConnected,
      match: (p: string) => p.startsWith("/mcp"),
    },
    {
      to: "/submit",
      label: t.nav.submit,
      icon: Plus,
      match: (p: string) => p.startsWith("/submit"),
    },
  ];

  return (
    <>
      <header className="app-header sticky top-0 z-40 h-14 w-full">
        <div className="container-app flex h-full items-center justify-between gap-3">
          {/* Left: Brand + Primary Nav */}
          <div className="flex items-center gap-6 min-w-0">
            <Link to="/" className="flex items-center gap-2 shrink-0 group">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <Compass className="h-4 w-4" weight="bold" />
              </span>
              <span className="text-[15px] font-semibold tracking-tight text-foreground">
                {siteTitle || t.brand}
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const active = item.match(location.pathname);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150",
                      active
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:bg-hover hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Command trigger + Console + Lang + Theme + Mobile menu */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label={t.nav.searchPlaceholder}
              className="flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-[12.5px] text-muted-foreground shadow-xs hover:border-border-strong hover:text-foreground transition-colors cursor-pointer sm:w-52 lg:w-64 justify-between"
            >
              <span className="flex items-center gap-2 truncate">
                <MagnifyingGlass className="h-3.5 w-3.5 shrink-0 text-subtle-foreground" />
                <span className="hidden sm:inline truncate">{t.nav.searchPlaceholder}</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-border-subtle bg-muted px-1.5 py-0.5 font-mono text-[10px] text-subtle-foreground">
                {t.nav.commandHint}
              </kbd>
            </button>

            <Link
              to="/admin"
              aria-label={t.nav.admin}
              title={t.nav.admin}
              className={cn(
                "hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-foreground-secondary hover:border-border-strong hover:text-foreground transition-colors",
                location.pathname.startsWith("/admin") &&
                  "border-brand-border bg-brand-soft text-brand-signal",
              )}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </Link>

            <LanguageToggle />
            <ThemeToggle />

            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="inline-flex md:hidden h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-foreground-secondary hover:text-foreground cursor-pointer"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />

      <DialogRoot open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent align="left-sheet" className="flex flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <DialogTitle className="text-sm font-semibold">{siteTitle || t.brand}</DialogTitle>
            <DialogClose className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover cursor-pointer">
              <X className="h-4 w-4" />
            </DialogClose>
          </div>
          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.match(location.pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-brand-soft text-brand-signal"
                      : "text-foreground-secondary hover:bg-hover hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <div className="border-t border-border-subtle pt-2 mt-2">
              <Link
                to="/admin"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground-secondary hover:bg-hover hover:text-foreground"
              >
                <SlidersHorizontal className="h-4 w-4" />
                {t.nav.admin}
              </Link>
            </div>
          </nav>
        </DialogContent>
      </DialogRoot>
    </>
  );
}
