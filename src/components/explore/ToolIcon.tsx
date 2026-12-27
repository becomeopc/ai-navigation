import { useEffect, useRef, useState } from "react";
import { cn } from "~/lib/cn";

function extractDomain(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return null;
  }
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "AI";
  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function ToolIcon({
  name,
  url,
  iconUrl,
  size = "md",
  className,
}: {
  name: string;
  url: string;
  iconUrl?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const domain = extractDomain(url);
  const src =
    iconUrl ||
    (domain
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
      : null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // SSR-hydrated or browser-cached images may already be complete before onLoad attaches
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, []);

  const dims =
    size === "sm"
      ? "h-8 w-8 rounded-lg text-[11px]"
      : size === "lg"
        ? "h-12 w-12 rounded-xl text-sm"
        : "h-9 w-9 rounded-lg text-xs";

  return (
    <div
      className={cn(
        "relative shrink-0 flex items-center justify-center overflow-hidden border border-border bg-muted text-foreground-secondary font-semibold tracking-tight select-none",
        dims,
        className,
      )}
    >
      <span
        aria-hidden={loaded && !failed}
        className={cn(
          "transition-opacity duration-150",
          loaded && !failed ? "opacity-0" : "opacity-100",
        )}
      >
        {getInitials(name)}
      </span>

      {src && !failed && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          width={size === "lg" ? 32 : 22}
          height={size === "lg" ? 32 : 22}
          className={cn(
            "absolute inset-0 m-auto object-contain transition-opacity duration-150",
            size === "lg" ? "h-7 w-7" : "h-5 w-5",
            loaded ? "opacity-100" : "opacity-0",
          )}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
