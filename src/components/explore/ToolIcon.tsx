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

type ToolIconSize = "sm" | "md" | "lg" | "xl";

const ICON_SIZE_STYLES: Record<ToolIconSize, { box: string; img: string; px: number }> = {
  sm: { box: "h-8 w-8 rounded-[9px] text-[11px]", img: "h-[18px] w-[18px]", px: 18 },
  md: { box: "h-10 w-10 rounded-[11px] text-xs", img: "h-[22px] w-[22px]", px: 22 },
  lg: { box: "h-11 w-11 rounded-[12px] text-[13px]", img: "h-[26px] w-[26px]", px: 26 },
  xl: { box: "h-14 w-14 rounded-[15px] text-base", img: "h-8 w-8", px: 32 },
};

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
  size?: ToolIconSize;
  className?: string;
}) {
  const domain = extractDomain(url);
  const fallbackFavicon = domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
    : null;
  const src = iconUrl || fallbackFavicon;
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

  const sizeStyle = ICON_SIZE_STYLES[size];
  const showImage = loaded && !failed;

  return (
    <div
      className={cn(
        "squircle-well relative shrink-0 flex items-center justify-center overflow-hidden text-foreground-secondary font-semibold tracking-tight select-none",
        sizeStyle.box,
        className,
      )}
    >
      <span
        aria-hidden={showImage}
        className={cn("transition-opacity duration-150", showImage ? "opacity-0" : "opacity-100")}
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
          width={sizeStyle.px}
          height={sizeStyle.px}
          className={cn(
            "absolute inset-0 m-auto rounded-[4px] object-contain transition-opacity duration-150",
            sizeStyle.img,
            loaded ? "opacity-100" : "opacity-0",
          )}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
