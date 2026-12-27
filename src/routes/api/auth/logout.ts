import { createFileRoute } from "@tanstack/react-router";
import { buildClearSessionCookieHeader } from "~/server/auth";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        Response.json(
          { ok: true },
          {
            headers: {
              "set-cookie": buildClearSessionCookieHeader(request),
              "cache-control": "no-store",
            },
          },
        ),
    },
  },
});
