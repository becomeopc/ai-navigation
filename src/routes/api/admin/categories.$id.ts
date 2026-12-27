import { createFileRoute } from "@tanstack/react-router";
import { requireAdminResponse } from "~/server/auth";
import { deleteCategory } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/categories/$id")({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid category ID" }, { status: 400 });
        }

        try {
          const deleted = await deleteCategory(id);
          if (!deleted) {
            return Response.json({ ok: false, error: "Category not found" }, { status: 404 });
          }
          return Response.json({ ok: true, deletedId: id });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Cannot delete category" },
            { status: 409 },
          );
        }
      },
    },
  },
});
