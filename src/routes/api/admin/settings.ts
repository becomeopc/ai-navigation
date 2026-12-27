import { createFileRoute } from "@tanstack/react-router";
import { settingsUpdateSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { getFooterLinks, getSiteSettings, updateSiteSettings } from "~/server/catalog";

export const Route = createFileRoute("/api/admin/settings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;
        const [settings, footerLinks] = await Promise.all([getSiteSettings(), getFooterLinks()]);
        return Response.json({ ok: true, settings, footerLinks });
      },

      PUT: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = settingsUpdateSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Validation failed", details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        const settings = await updateSiteSettings(parsed.data);
        return Response.json({ ok: true, settings });
      },
    },
  },
});
