import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { cn } from "~/lib/cn";

export const DialogRoot = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;
export const DialogTitle = BaseDialog.Title;
export const DialogDescription = BaseDialog.Description;

export function DialogContent({
  children,
  className,
  align = "center",
}: {
  children: ReactNode;
  className?: string;
  align?: "center" | "top" | "left-sheet";
}) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] transition-opacity duration-200 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
      <BaseDialog.Popup
        className={cn(
          "fixed z-50 bg-surface text-foreground border border-border-strong shadow-lg outline-none transition-all duration-200",
          align === "center" &&
            "left-1/2 top-1/2 w-[min(560px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-xl data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0",
          align === "top" &&
            "left-1/2 top-[min(14vh,120px)] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 rounded-xl data-[starting-style]:-translate-y-2 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-2 data-[ending-style]:opacity-0",
          align === "left-sheet" &&
            "left-0 top-0 bottom-0 w-[min(300px,84vw)] border-r border-l-0 border-y-0 rounded-none data-[starting-style]:-translate-x-full data-[ending-style]:-translate-x-full",
          className,
        )}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}
