import { createFileRoute } from "@tanstack/react-router";
import type { ToolStatus } from "~/lib/types";
import { parseClampedInt, submitToolSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { createTool, getOverviewStats, searchTools } from "~/server/catalog";

const VALID_STATUS_FILTERS = new Set<ToolStatus | "all">([
  "all",
  "approved",
  "pending",
  "rejected",
]);

function parseStatusFilter(raw: string | null): ToolStatus | "all" {
  if (raw && VALID_STATUS_FILTERS.has(raw as ToolStatus | "all")) {
    return raw as ToolStatus | "all";
  }
  return "all";
}

export const Route = createFileRoute("/api/admin/tools")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const url = new URL(request.url);
        const status = parseStatusFilter(url.searchParams.get("status"));
        const q = url.searchParams.get("q") ?? undefined;
        const page = parseClampedInt(url.searchParams.get("page"), 1, 1, 200);
        const pageSize = parseClampedInt(url.searchParams.get("pageSize"), 30, 1, 60);

        const [result, stats] = await Promise.all([
          searchTools({ status, q, page, pageSize, sort: "newest" }),
          getOverviewStats(),
        ]);

        return Response.json(
          { ok: true, ...result, stats },
          { headers: { "cache-control": "no-store" } },
        );
      },

      POST: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = submitToolSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Validation failed", details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        try {
          const tool = await createTool(parsed.data, { status: "approved", sourceName: "admin" });
          return Response.json({ ok: true, tool }, { status: 201 });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Failed to create tool" },
            { status: 409 },
          );
        }
      },
    },
  },
});
