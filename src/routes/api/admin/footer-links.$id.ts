import { createFileRoute } from "@tanstack/react-router";
import { requireAdminResponse } from "~/server/auth";
import { deleteFooterLink } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/footer-links/$id")({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid link ID" }, { status: 400 });
        }

        const deleted = await deleteFooterLink(id);
        if (!deleted) {
          return Response.json({ ok: false, error: "Footer link not found" }, { status: 404 });
        }
        return Response.json({ ok: true, deletedId: id });
      },
    },
  },
});
