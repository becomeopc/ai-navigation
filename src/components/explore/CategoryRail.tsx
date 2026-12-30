import {
  Check,
  Code,
  Compass,
  HardDrives,
  PlugsConnected,
  SidebarSimple,
  Translate,
  X,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { CategoryIcon } from "~/components/ui/category-icon";
import { DialogClose, DialogContent, DialogRoot, DialogTitle } from "~/components/ui/dialog";
import { Tooltip } from "~/components/ui/tooltip";
import { useI18n } from "~/i18n/context";
import { getCategoryAccent } from "~/lib/category-accent";
import { cn } from "~/lib/cn";
import type { CategoryDTO, PricingTier, ResourceType } from "~/lib/types";
import { PRICING_TIERS, RESOURCE_TYPES } from "~/lib/types";

export interface RailFilterState {
  category?: string;
  type?: ResourceType;
  pricing?: PricingTier;
  mcp?: boolean;
  openSource?: boolean;
  localFirst?: boolean;
  chineseFriendly?: boolean;
}

interface CategoryRailProps {
  categories: CategoryDTO[];
  totalApproved: number;
  filters: RailFilterState;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onPatchFilters: (patch: Partial<RailFilterState>) => void;
  onClearFilters: () => void;
}

const RAIL_SPRING = {
  type: "spring" as const,
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};

function CapabilityButton({
  active,
  collapsed,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  collapsed: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  const btn = (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer overflow-hidden",
        active
          ? "bg-brand-soft text-brand-signal"
          : "text-foreground-secondary hover:bg-hover hover:text-foreground",
      )}
    >
      <span className="flex h-8 w-10 shrink-0 items-center justify-center">{icon}</span>
      <span
        className={cn(
          "flex flex-1 items-center justify-between pr-2.5 whitespace-nowrap transition-opacity duration-150",
          collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
        )}
      >
        <span className="truncate">{label}</span>
        {active && <Check className="h-3.5 w-3.5 shrink-0" weight="bold" />}
      </span>
    </button>
  );

  return collapsed ? (
    <Tooltip content={label} side="right">
      {btn}
    </Tooltip>
  ) : (
    btn
  );
}

/**
 * Desktop left navigation rail with Apple-style continuous damped spring width
 * animation (icons stay fixed on a 40px rail track while labels smoothly fade).
 */
export function DesktopCategoryRail({
  categories,
  totalApproved,
  filters,
  collapsed,
  onToggleCollapse,
  onPatchFilters,
  onClearFilters,
}: CategoryRailProps) {
  const { locale, t } = useI18n();
  const hasFilters = Boolean(
    filters.category ||
      filters.type ||
      filters.pricing ||
      filters.mcp ||
      filters.openSource ||
      filters.localFirst ||
      filters.chineseFriendly,
  );

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 58 : 236 }}
      transition={RAIL_SPRING}
      className="hidden lg:flex shrink-0 flex-col border-r border-border-subtle bg-shell/60 sticky top-14 h-[calc(100vh-3.5rem)] overflow-hidden select-none"
    >
      <div className="rail-scroll flex-1 overflow-y-auto overflow-x-hidden py-3.5 px-2 space-y-5">
        {/* Categories */}
        <div className="space-y-0.5">
          {!collapsed && (
            <div className="flex items-center justify-between px-2 pb-1.5">
              <span className="text-[11px] font-medium text-subtle-foreground">
                {t.rankings.colCategory}
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="text-[11px] font-medium text-brand-signal hover:underline cursor-pointer"
                >
                  {t.explore.clearFilters}
                </button>
              )}
            </div>
          )}

          {/* All categories row */}
          {(() => {
            const active = !filters.category;
            const row = (
              <button
                type="button"
                onClick={() => onPatchFilters({ category: undefined })}
                className={cn(
                  "flex h-9 w-full items-center rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer overflow-hidden",
                  active
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-foreground-secondary hover:bg-hover hover:text-foreground",
                )}
              >
                <span className="flex h-9 w-10 shrink-0 items-center justify-center">
                  <Compass className="h-4 w-4" weight={active ? "duotone" : "regular"} />
                </span>
                <span
                  className={cn(
                    "flex flex-1 items-center justify-between pr-2.5 whitespace-nowrap transition-opacity duration-150",
                    collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
                  )}
                >
                  <span className="truncate">{t.explore.allCategories}</span>
                  <span className="font-mono text-[11px] text-subtle-foreground num">
                    {totalApproved}
                  </span>
                </span>
              </button>
            );
            return collapsed ? (
              <Tooltip content={t.explore.allCategories} side="right">
                {row}
              </Tooltip>
            ) : (
              row
            );
          })()}

          {categories.map((cat) => {
            const active = filters.category === cat.slug;
            const label = locale === "en" ? cat.nameEn : cat.name;
            const accent = getCategoryAccent(cat.slug);
            const row = (
              <button
                key={cat.slug}
                type="button"
                onClick={() => onPatchFilters({ category: active ? undefined : cat.slug })}
                className={cn(
                  "flex h-9 w-full items-center rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer overflow-hidden",
                  active
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-foreground-secondary hover:bg-hover hover:text-foreground",
                )}
              >
                <span className="flex h-9 w-10 shrink-0 items-center justify-center">
                  <CategoryIcon
                    name={cat.icon}
                    className={cn(
                      "h-4 w-4 transition-colors",
                      active ? accent.textClass : "text-subtle-foreground",
                    )}
                    weight={active ? "duotone" : "regular"}
                  />
                </span>
                <span
                  className={cn(
                    "flex flex-1 items-center justify-between gap-2 pr-2.5 whitespace-nowrap transition-opacity duration-150",
                    collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
                  )}
                >
                  <span className="truncate">{label}</span>
                  <span className="font-mono text-[11px] text-subtle-foreground num">
                    {cat.toolCount ?? 0}
                  </span>
                </span>
              </button>
            );

            return collapsed ? (
              <Tooltip key={cat.slug} content={`${label} (${cat.toolCount ?? 0})`} side="right">
                {row}
              </Tooltip>
            ) : (
              row
            );
          })}
        </div>

        {/* Capabilities */}
        <div className="space-y-0.5 border-t border-border-subtle pt-4">
          {!collapsed && (
            <div className="px-2 pb-1.5 text-[11px] font-medium text-subtle-foreground">
              {t.explore.capabilities}
            </div>
          )}
          <CapabilityButton
            active={Boolean(filters.mcp)}
            collapsed={collapsed}
            icon={<PlugsConnected className="h-4 w-4" />}
            label={t.explore.mcpOnly}
            onClick={() => onPatchFilters({ mcp: filters.mcp ? undefined : true })}
          />
          <CapabilityButton
            active={Boolean(filters.openSource)}
            collapsed={collapsed}
            icon={<Code className="h-4 w-4" />}
            label={t.explore.openSourceOnly}
            onClick={() => onPatchFilters({ openSource: filters.openSource ? undefined : true })}
          />
          <CapabilityButton
            active={Boolean(filters.localFirst)}
            collapsed={collapsed}
            icon={<HardDrives className="h-4 w-4" />}
            label={t.explore.localFirstOnly}
            onClick={() => onPatchFilters({ localFirst: filters.localFirst ? undefined : true })}
          />
          <CapabilityButton
            active={Boolean(filters.chineseFriendly)}
            collapsed={collapsed}
            icon={<Translate className="h-4 w-4" />}
            label={t.explore.chineseFriendlyOnly}
            onClick={() =>
              onPatchFilters({ chineseFriendly: filters.chineseFriendly ? undefined : true })
            }
          />
        </div>

        {/* Pricing & Type chips when expanded */}
        {!collapsed && (
          <div className="space-y-4 border-t border-border-subtle pt-4 px-2">
            <div>
              <div className="mb-2 text-[11px] font-medium text-subtle-foreground">
                {t.explore.pricing}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRICING_TIERS.map((tier) => {
                  const active = filters.pricing === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => onPatchFilters({ pricing: active ? undefined : tier })}
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer",
                        active
                          ? "border-brand-border bg-brand-soft text-brand-signal"
                          : "border-border bg-surface text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.pricing[tier]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 text-[11px] font-medium text-subtle-foreground">
                {t.explore.resourceType}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RESOURCE_TYPES.map((rt) => {
                  const active = filters.type === rt;
                  return (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => onPatchFilters({ type: active ? undefined : rt })}
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer",
                        active
                          ? "border-brand-border bg-brand-soft text-brand-signal"
                          : "border-border bg-surface text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.resourceTypes[rt]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom collapse toggle */}
      <div className="border-t border-border-subtle p-2">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? t.explore.expandSidebar : t.explore.collapseSidebar}
          className="flex h-8 w-full items-center rounded-lg text-[12.5px] font-medium text-muted-foreground hover:bg-hover hover:text-foreground transition-colors cursor-pointer overflow-hidden"
        >
          <span className="flex h-8 w-10 shrink-0 items-center justify-center">
            <SidebarSimple className="h-4 w-4" />
          </span>
          <span
            className={cn(
              "whitespace-nowrap transition-opacity duration-150",
              collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
            )}
          >
            {t.explore.collapseSidebar}
          </span>
        </button>
      </div>
    </motion.aside>
  );
}

/**
 * Mobile filter drawer powered by Base UI Dialog (left-sheet variant).
 */
export function MobileFilterDrawer({
  open,
  onOpenChange,
  categories,
  totalApproved,
  filters,
  onPatchFilters,
  onClearFilters,
}: Omit<CategoryRailProps, "collapsed" | "onToggleCollapse"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { locale, t } = useI18n();

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent align="left-sheet" className="flex flex-col">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <DialogTitle className="text-sm font-semibold">{t.explore.filters}</DialogTitle>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClearFilters();
                onOpenChange(false);
              }}
              className="text-xs font-medium text-brand-signal cursor-pointer"
            >
              {t.explore.clearFilters}
            </button>
            <DialogClose className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-hover cursor-pointer">
              <X className="h-4 w-4" />
            </DialogClose>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onPatchFilters({ category: undefined });
                onOpenChange(false);
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium cursor-pointer",
                filters.category ? "text-foreground-secondary" : "bg-muted text-foreground",
              )}
            >
              <span>{t.explore.allCategories}</span>
              <span className="font-mono text-xs text-subtle-foreground num">{totalApproved}</span>
            </button>
            {categories.map((cat) => {
              const active = filters.category === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    onPatchFilters({ category: active ? undefined : cat.slug });
                    onOpenChange(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium cursor-pointer",
                    active ? "bg-brand-soft text-brand-signal" : "text-foreground-secondary",
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <CategoryIcon name={cat.icon} className="h-4 w-4 shrink-0" />
                    <span className="truncate">{locale === "en" ? cat.nameEn : cat.name}</span>
                  </span>
                  <span className="font-mono text-xs text-subtle-foreground num">
                    {cat.toolCount ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="border-t border-border-subtle pt-4">
            <div className="mb-2 text-xs font-medium text-subtle-foreground">
              {t.explore.capabilities}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: "mcp", label: t.explore.mcpOnly, active: Boolean(filters.mcp) },
                {
                  key: "openSource",
                  label: t.explore.openSourceOnly,
                  active: Boolean(filters.openSource),
                },
                {
                  key: "localFirst",
                  label: t.explore.localFirstOnly,
                  active: Boolean(filters.localFirst),
                },
                {
                  key: "chineseFriendly",
                  label: t.explore.chineseFriendlyOnly,
                  active: Boolean(filters.chineseFriendly),
                },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onPatchFilters({ [item.key]: item.active ? undefined : true })}
                  className={cn(
                    "rounded-lg border px-2.5 py-2 text-xs font-medium text-left cursor-pointer",
                    item.active
                      ? "border-brand-border bg-brand-soft text-brand-signal"
                      : "border-border bg-surface text-foreground-secondary",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-border-subtle pt-4">
            <div className="mb-2 text-xs font-medium text-subtle-foreground">
              {t.explore.pricing}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRICING_TIERS.map((tier) => {
                const active = filters.pricing === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => onPatchFilters({ pricing: active ? undefined : tier })}
                    className={cn(
                      "rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer",
                      active
                        ? "border-brand-border bg-brand-soft text-brand-signal"
                        : "border-border bg-surface text-muted-foreground",
                    )}
                  >
                    {t.pricing[tier]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
