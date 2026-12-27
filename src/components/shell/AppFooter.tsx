import { Link } from "@tanstack/react-router";
import type { FooterLinkDTO, SiteSettingsDTO } from "~/lib/types";

export function AppFooter({
  settings,
  footerLinks,
}: {
  settings: SiteSettingsDTO;
  footerLinks: FooterLinkDTO[];
}) {
  return (
    <footer className="mt-8 border-t border-border-subtle bg-shell/50">
      <div className="container-app py-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="font-medium text-foreground-secondary">{settings.copyright}</span>
          {settings.icpBeian && (
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              {settings.icpBeian}
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <a
            href="/llms.txt"
            className="font-mono text-[11px] text-subtle-foreground hover:text-foreground transition-colors"
          >
            llms.txt
          </a>
          <Link
            to="/mcp"
            className="font-mono text-[11px] text-subtle-foreground hover:text-foreground transition-colors"
          >
            /api/mcp
          </Link>
          <a
            href="/rss.xml"
            className="font-mono text-[11px] text-subtle-foreground hover:text-foreground transition-colors"
          >
            rss.xml
          </a>
          {footerLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target={link.isExternal ? "_blank" : undefined}
              rel={link.isExternal ? "noopener noreferrer" : undefined}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {link.title}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
