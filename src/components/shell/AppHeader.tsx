import {
  Compass,
  List,
  MagnifyingGlass,
  PlugsConnected,
  Plus,
  SlidersHorizontal,
  Stack,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useState } from "react";
import { DialogClose, DialogContent, DialogRoot, DialogTitle } from "~/components/ui/dialog";
import { useI18n } from "~/i18n/context";
import { cn } from "~/lib/cn";
import { CommandPalette } from "./CommandPalette";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

const NAV_LINE_SPRING = {
  type: "spring" as const,
  stiffness: 460,
  damping: 38,
};

interface HeaderSessionResponse {
  authenticated?: boolean;
  signedIn?: boolean;
  user?: {
    name?: string;
    email?: string;
    picture?: string;
    role?: "admin" | "viewer";
  } | null;
}

function getHeaderInitial(name?: string, email?: string): string {
  const source = name?.trim() || email?.trim() || "A";
  return source.charAt(0).toUpperCase();
}

function HeaderAdminAvatar({
  user,
  fallbackLabel,
}: {
  user: NonNullable<HeaderSessionResponse["user"]> | null | undefined;
  fallbackLabel: string;
}) {
  if (!user) {
    return <SlidersHorizontal className="h-3.5 w-3.5" />;
  }
  if (user.picture) {
    return (
      <img
        src={user.picture}
        alt={user.name || user.email || fallbackLabel}
        referrerPolicy="no-referrer"
        className="h-5 w-5 rounded-full border border-border object-cover"
      />
    );
  }
  return (
    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
      {getHeaderInitial(user.name, user.email)}
    </span>
  );
}

export function AppHeader({ siteTitle }: { siteTitle?: string }) {
  const { locale, t } = useI18n();
  const location = useLocation();
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const shortSearchLabel = locale === "en" ? "Search..." : "搜索...";
  const isExploreHome = location.pathname === "/";
  const isAdminRoute = location.pathname.startsWith("/admin");

  const sessionQuery = useQuery({
    queryKey: ["admin-auth"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return { authenticated: false, signedIn: false, user: null };
      return (await res.json()) as HeaderSessionResponse;
    },
    staleTime: 60_000,
    retry: false,
  });

  const signedInUser = sessionQuery.data?.signedIn ? sessionQuery.data.user : null;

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
      icon: Stack,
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
        <div className="container-app flex h-full items-center justify-between gap-4">
          {/* Left: Clean Brand Identity + Open Typographic Navigation */}
          <div className="flex h-full items-center gap-7 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
              <span className="brand-mark flex h-[26px] w-[26px] items-center justify-center rounded-[7px] transition-opacity duration-150 group-hover:opacity-90">
                <Compass className="h-3.5 w-3.5" weight="bold" />
              </span>
              <span className="text-[14.5px] font-semibold tracking-[-0.025em] text-foreground">
                {siteTitle || t.brand}
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden md:flex h-full items-center gap-1">
              {navItems.map((item) => {
                const active = item.match(location.pathname);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "relative flex h-full items-center px-2.5 text-[13px] transition-colors duration-150 select-none",
                      active
                        ? "font-medium text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <motion.span
                        layoutId="header-nav-underline"
                        transition={NAV_LINE_SPRING}
                        className="absolute inset-x-2.5 bottom-0 h-[1.5px] bg-foreground"
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Contextual Search (subpages only) + Utility Controls */}
          <div className="flex items-center gap-1.5">
            {!isExploreHome && (
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label={t.nav.searchPlaceholder}
                className="inline-flex h-8 w-8 md:w-44 items-center justify-center md:justify-between gap-2 rounded-md md:border md:border-border md:bg-surface px-0 md:px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-hover md:hover:bg-surface md:hover:border-border-strong hover:text-foreground cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <MagnifyingGlass className="h-4 w-4 md:h-3.5 md:w-3.5 shrink-0 text-subtle-foreground" />
                  <span className="hidden md:inline truncate">{shortSearchLabel}</span>
                </span>
                <kbd className="hidden md:inline-flex items-center rounded border border-border-subtle bg-shell px-1.5 py-0.5 font-mono text-[10px] font-medium text-subtle-foreground">
                  {t.nav.commandHint}
                </kbd>
              </button>
            )}

            <Link
              to="/admin"
              aria-label={t.nav.admin}
              title={signedInUser?.email || t.nav.admin}
              className={cn(
                "hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-medium transition-colors",
                isAdminRoute
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground",
              )}
            >
              <HeaderAdminAvatar user={signedInUser} fallbackLabel={t.nav.admin} />
              <span className="hidden lg:inline">{t.nav.admin}</span>
            </Link>

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-3.5 w-px bg-border mx-0.5"
            />

            <LanguageToggle />
            <ThemeToggle />

            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="inline-flex md:hidden h-8 w-8 items-center justify-center rounded-md text-foreground-secondary hover:bg-hover hover:text-foreground transition-colors cursor-pointer"
            >
              <List className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />

      <DialogRoot open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent align="left-sheet" className="flex flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
              <span className="brand-mark flex h-6 w-6 items-center justify-center rounded-md">
                <Compass className="h-3.5 w-3.5" weight="bold" />
              </span>
              {siteTitle || t.brand}
            </DialogTitle>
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
                      ? "bg-muted text-foreground"
                      : "text-foreground-secondary hover:bg-hover hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" weight={active ? "fill" : "regular"} />
                  {item.label}
                </Link>
              );
            })}
            <div className="border-t border-border-subtle pt-2 mt-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setCommandOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground-secondary hover:bg-hover hover:text-foreground cursor-pointer"
              >
                <MagnifyingGlass className="h-4 w-4" />
                {shortSearchLabel}
              </button>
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
