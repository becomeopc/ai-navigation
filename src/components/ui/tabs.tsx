import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";
import { cn } from "~/lib/cn";

export const TabsRoot = BaseTabs.Root;
export const TabsPanel = BaseTabs.Panel;

export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <BaseTabs.List
      className={cn(
        "relative inline-flex items-center gap-0.5 rounded-lg bg-muted p-1 border border-border-subtle",
        className,
      )}
    >
      {children}
      <BaseTabs.Indicator
        className="absolute top-1 bottom-1 left-0 rounded-md bg-surface shadow-xs border border-border-subtle transition-all duration-200"
        style={{
          width: "var(--active-tab-width)",
          transform: "translateX(var(--active-tab-left))",
        }}
      />
    </BaseTabs.List>
  );
}

export function TabTrigger({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <BaseTabs.Tab
      value={value}
      className={cn(
        "relative z-10 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150",
        "text-muted-foreground hover:text-foreground data-[selected]:text-foreground",
        className,
      )}
    >
      {children}
    </BaseTabs.Tab>
  );
}
