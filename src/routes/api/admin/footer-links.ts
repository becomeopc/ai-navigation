import { createFileRoute } from "@tanstack/react-router";
import { footerLinkCreateSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { createFooterLink, getFooterLinks } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/footer-links")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;
        const links = await getFooterLinks();
        return Response.json({ ok: true, links });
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

        const parsed = footerLinkCreateSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Validation failed", details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        try {
          const link = await createFooterLink(parsed.data);
          return Response.json({ ok: true, link }, { status: 201 });
        } catch (err) {
          return Response.json(
            {
              ok: false,
              error: err instanceof Error ? err.message : "Failed to create footer link",
            },
            { status: 409 },
          );
        }
      },
    },
  },
});
