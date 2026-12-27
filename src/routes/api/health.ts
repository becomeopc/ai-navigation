import { createFileRoute } from "@tanstack/react-router";
import { getDbContext } from "~/db";
import { getOverviewStats } from "~/server/catalog";

const startedAt = Date.now();

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const ctx = await getDbContext();
          const stats = await getOverviewStats(ctx);
          return Response.json(
            {
              ok: true,
              status: "healthy",
              version: "2.0.0",
              uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
              database: ctx.url.startsWith("libsql://") ? "turso-remote" : "libsql-local",
              stats,
            },
            { headers: { "cache-control": "no-store" } },
          );
        } catch (error) {
          return Response.json(
            {
              ok: false,
              status: "unhealthy",
              error: error instanceof Error ? error.message : "Database ping failed",
            },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }
      },
    },
  },
});
