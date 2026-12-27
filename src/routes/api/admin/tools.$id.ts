import { createFileRoute } from "@tanstack/react-router";
import { adminToolUpdateSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { deleteTool, updateTool } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/tools/$id")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid tool ID" }, { status: 400 });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = adminToolUpdateSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Validation failed", details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        try {
          const updated = await updateTool(id, parsed.data);
          if (!updated) {
            return Response.json({ ok: false, error: "Tool not found" }, { status: 404 });
          }
          return Response.json({ ok: true, tool: updated });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Update failed" },
            { status: 400 },
          );
        }
      },

      DELETE: async ({ request, params }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid tool ID" }, { status: 400 });
        }

        const deleted = await deleteTool(id);
        if (!deleted) {
          return Response.json({ ok: false, error: "Tool not found" }, { status: 404 });
        }
        return Response.json({ ok: true, deletedId: id });
      },
    },
  },
});
