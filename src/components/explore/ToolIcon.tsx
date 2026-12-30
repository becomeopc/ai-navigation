import { useEffect, useRef, useState } from "react";
import { getCategoryAccent } from "~/lib/category-accent";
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
  sm: { box: "h-8 w-8 rounded-[7px] text-[11px]", img: "h-5 w-5", px: 20 },
  md: { box: "h-9 w-9 rounded-[8px] text-xs", img: "h-5 w-5", px: 20 },
  lg: { box: "h-11 w-11 rounded-[10px] text-[13px]", img: "h-6 w-6", px: 24 },
  xl: { box: "h-14 w-14 rounded-xl text-base", img: "h-9 w-9", px: 36 },
};

export function ToolIcon({
  name,
  url,
  iconUrl,
  categorySlug,
  size = "md",
  className,
}: {
  name: string;
  url: string;
  iconUrl?: string | null;
  categorySlug?: string;
  size?: ToolIconSize;
  className?: string;
}) {
  const domain = extractDomain(url);
  const fallbackFavicon = domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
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
  const accent = getCategoryAccent(categorySlug);
  const showImage = loaded && !failed;

  return (
    <div
      className={cn(
        "squircle-well relative shrink-0 flex items-center justify-center overflow-hidden font-mono font-semibold tracking-tight select-none",
        sizeStyle.box,
        showImage ? "text-foreground-secondary" : accent.textClass,
        className,
      )}
    >
      <span
        aria-hidden={showImage}
        className={cn(
          "relative z-10 transition-opacity duration-150",
          showImage ? "opacity-0" : "opacity-100",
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
          width={sizeStyle.px}
          height={sizeStyle.px}
          className={cn(
            "absolute inset-0 m-auto rounded-[6px] object-contain transition-opacity duration-150",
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
