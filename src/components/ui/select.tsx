import { Select as BaseSelect } from "@base-ui/react/select";
import { CaretDown, Check } from "@phosphor-icons/react";
import { cn } from "~/lib/cn";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SelectProps<T extends string = string> {
  id?: string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  "aria-label"?: string;
  className?: string;
  placeholder?: string;
}

/**
 * Shared Base UI Select primitive replacing native browser `<select>` so the
 * trigger padding, CaretDown alignment, and popup surface stay pixel-consistent
 * across light/dark modes and every platform.
 */
export function Select<T extends string = string>({
  id,
  value,
  onValueChange,
  options,
  "aria-label": ariaLabel,
  className,
  placeholder,
}: SelectProps<T>) {
  const activeOption = options.find((opt) => opt.value === value);

  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") {
          onValueChange(next as T);
        }
      }}
    >
      <BaseSelect.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "inline-flex h-9 items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground shadow-xs",
          "hover:border-border-strong transition-colors cursor-pointer select-none whitespace-nowrap",
          "data-[popup-open]:border-brand-signal",
          className,
        )}
      >
        <span className="truncate">{activeOption?.label ?? placeholder ?? value}</span>
        <BaseSelect.Icon className="flex shrink-0 items-center text-subtle-foreground">
          <CaretDown className="h-3.5 w-3.5" weight="bold" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={false}
          sideOffset={6}
          align="start"
          className="z-50"
        >
          <BaseSelect.Popup
            className={cn(
              "min-w-[var(--anchor-width)] max-h-72 overflow-y-auto rounded-lg border border-border-strong bg-surface p-1 text-foreground shadow-lg outline-none",
              "transition-all duration-150 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0",
            )}
          >
            <BaseSelect.List className="space-y-0.5">
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-[13px] cursor-pointer outline-none select-none transition-colors",
                    "text-foreground-secondary data-[highlighted]:bg-hover data-[highlighted]:text-foreground",
                    "data-[selected]:font-medium data-[selected]:text-foreground",
                  )}
                >
                  <BaseSelect.ItemText>{opt.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator className="flex shrink-0 items-center text-brand-signal">
                    <Check className="h-3.5 w-3.5" weight="bold" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
