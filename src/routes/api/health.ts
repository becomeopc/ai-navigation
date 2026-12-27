import { createFileRoute } from "@tanstack/react-router";
import { getDbContext, resolveDatabaseLabel } from "~/db";
import { ensureSeeded } from "~/db/seed";
import { getOverviewStats } from "~/server/catalog";

let startedAt: number | null = null;

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        try {
          if (startedAt === null) {
            startedAt = Date.now();
          }
          const ctx = await getDbContext();
          await ensureSeeded(ctx);
          const stats = await getOverviewStats(ctx);
          return Response.json(
            {
              ok: true,
              status: "healthy",
              version: "2.0.0",
              uptimeSeconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
              database: resolveDatabaseLabel(ctx),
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
