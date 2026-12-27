import { existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { Effect } from "effect";
import { closeDatabase, getDbContext } from "./src/db/index.ts";
import { ensureSeeded } from "./src/db/seed.ts";
import { runAllEnabledSyncsEffect } from "./src/server/effect/sync.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const AUTO_SYNC_INTERVAL_MINUTES = Number(process.env.AUTO_SYNC_INTERVAL_MINUTES ?? 360);
const CLIENT_DIR = join(process.cwd(), "dist", "client");
const SERVER_ENTRY = join(process.cwd(), "dist", "server", "server.js");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function applySecurityHeaders(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  if (!headers.has("referrer-policy")) {
    headers.set("referrer-policy", "same-origin");
  }
  if (!headers.has("x-frame-options")) {
    headers.set("x-frame-options", "DENY");
  }
  if (
    (pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname.startsWith("/api/admin/") ||
      pathname.startsWith("/api/auth/")) &&
    !headers.has("cache-control")
  ) {
    headers.set("cache-control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function tryServeStatic(pathname: string): Response | null {
  if (pathname === "/" || pathname.includes("..")) return null;
  const relativePath = normalize(pathname).replace(/^[/\\]+/, "");
  const fullPath = join(CLIENT_DIR, relativePath);
  if (!fullPath.startsWith(CLIENT_DIR)) return null;
  if (!existsSync(fullPath)) return null;
  const stat = statSync(fullPath);
  if (!stat.isFile()) return null;

  const ext = extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  const isImmutable = pathname.startsWith("/assets/");

  return new Response(Bun.file(fullPath), {
    headers: {
      "content-type": contentType,
      "cache-control": isImmutable ? "public, max-age=31536000, immutable" : "public, max-age=3600",
    },
  });
}

async function main() {
  if (!existsSync(SERVER_ENTRY)) {
    console.error(
      "Production bundle not found at dist/server/server.js. Run `bun run build` first.",
    );
    process.exit(1);
  }

  const ctx = await getDbContext();
  await ensureSeeded(ctx);

  const mod = (await import(SERVER_ENTRY)) as {
    default: { fetch: (request: Request, env?: Record<string, unknown>) => Promise<Response> };
  };
  const handler = mod.default;

  const server = Bun.serve({
    port: PORT,
    hostname: HOST,
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === "GET" || request.method === "HEAD") {
        const staticResponse = tryServeStatic(url.pathname);
        if (staticResponse) {
          return applySecurityHeaders(staticResponse, url.pathname);
        }
      }
      const response = await handler.fetch(request, {});
      return applySecurityHeaders(response, url.pathname);
    },
  });

  console.log(`AI Nav listening on http://${server.hostname}:${server.port} (DB: ${ctx.url})`);

  // Built-in non-overlapping background auto-sync scheduler for Bun / Docker deployments
  let syncTimer: ReturnType<typeof setInterval> | null = null;
  let syncInFlight = false;
  if (Number.isFinite(AUTO_SYNC_INTERVAL_MINUTES) && AUTO_SYNC_INTERVAL_MINUTES > 0) {
    const intervalMs = Math.max(5, AUTO_SYNC_INTERVAL_MINUTES) * 60 * 1000;
    console.log(
      `[auto-sync] Enabled every ${Math.max(5, AUTO_SYNC_INTERVAL_MINUTES)} minutes (set AUTO_SYNC_INTERVAL_MINUTES=0 to disable)`,
    );
    syncTimer = setInterval(() => {
      if (syncInFlight) return;
      syncInFlight = true;
      void Effect.runPromise(runAllEnabledSyncsEffect(ctx))
        .then((runs) => {
          const added = runs.reduce((acc, r) => acc + r.addedCount, 0);
          const updated = runs.reduce((acc, r) => acc + r.updatedCount, 0);
          console.log(
            `[auto-sync] Completed ${runs.length} sources: +${added} added, ~${updated} updated`,
          );
        })
        .catch((err) => {
          console.error("[auto-sync] Failed:", err instanceof Error ? err.message : err);
        })
        .finally(() => {
          syncInFlight = false;
        });
    }, intervalMs);
  }

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    if (syncTimer) clearInterval(syncTimer);
    server.stop(true);
    closeDatabase();
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

await main();
