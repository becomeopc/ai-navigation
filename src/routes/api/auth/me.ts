import { createFileRoute } from "@tanstack/react-router";
import { isAdminRequest } from "~/server/auth";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authenticated = await isAdminRequest(request);
        return Response.json(
          { ok: true, authenticated },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
