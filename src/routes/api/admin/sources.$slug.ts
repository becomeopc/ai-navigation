import { createFileRoute } from "@tanstack/react-router";
import { dataSourceUpdateSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { updateDataSourcePolicy } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/sources/$slug")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = dataSourceUpdateSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Invalid source update payload" },
            { status: 400 },
          );
        }

        const updated = await updateDataSourcePolicy(params.slug, parsed.data);
        if (!updated) {
          return Response.json({ ok: false, error: "Data source not found" }, { status: 404 });
        }
        return Response.json({ ok: true, source: updated });
      },
    },
  },
});
