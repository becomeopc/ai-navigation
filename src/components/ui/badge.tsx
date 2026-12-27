import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "~/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap border",
  {
    variants: {
      tone: {
        neutral: "bg-muted text-foreground-secondary border-transparent",
        outline: "bg-transparent text-muted-foreground border-border",
        brand: "bg-brand-soft text-brand-signal border-brand-border",
        success: "bg-success-soft text-success border-success-border",
        warning: "bg-warning-soft text-warning border-warning-border",
        destructive: "bg-destructive-soft text-destructive border-destructive-border",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
