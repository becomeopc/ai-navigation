import {
  ChatsCircle,
  Cpu,
  FilmSlate,
  FlowArrow,
  Lightning,
  MagnifyingGlass,
  Palette,
  PlugsConnected,
  Sparkle,
  TerminalWindow,
  Waveform,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";

interface IconProps {
  className?: string;
  weight?: "regular" | "duotone" | "bold" | "fill";
}

const ICON_MAP: Record<string, ComponentType<IconProps>> = {
  ChatsCircle,
  TerminalWindow,
  PlugsConnected,
  FlowArrow,
  Cpu,
  Palette,
  FilmSlate,
  Waveform,
  MagnifyingGlass,
  Lightning,
  Sparkle,
};

export function CategoryIcon({
  name,
  className = "h-4 w-4",
  weight = "regular",
}: {
  name: string;
  className?: string;
  weight?: "regular" | "duotone" | "bold" | "fill";
}) {
  const Icon = ICON_MAP[name] ?? Sparkle;
  return <Icon className={className} weight={weight} aria-hidden="true" />;
}
