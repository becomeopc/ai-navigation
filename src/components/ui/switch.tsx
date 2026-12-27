import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { useId } from "react";
import { cn } from "~/lib/cn";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  className?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  "aria-label": ariaLabel,
  className,
}: SwitchProps) {
  return (
    <BaseSwitch.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-border transition-colors duration-200 cursor-pointer",
        "bg-muted data-[checked]:bg-brand data-[checked]:border-brand",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        className,
      )}
    >
      <BaseSwitch.Thumb
        className={cn(
          "block h-3.5 w-3.5 rounded-full bg-surface shadow-xs transition-transform duration-200",
          "translate-x-0.5 data-[checked]:translate-x-[18px] data-[checked]:bg-white",
        )}
      />
    </BaseSwitch.Root>
  );
}

/**
 * Accessible switch + label pairing using a generated DOM id so screen readers
 * and click targets stay reliably associated with Base UI's button-role switch.
 */
export function SwitchField({
  label,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("inline-flex items-center gap-2", className)}>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={label}
      />
      <label htmlFor={id} className="cursor-pointer select-none">
        {label}
      </label>
    </div>
  );
}
