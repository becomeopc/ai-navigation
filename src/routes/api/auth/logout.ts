import { createFileRoute } from "@tanstack/react-router";
import { buildClearSessionCookieHeader } from "~/server/auth";
import { buildClearOidcTxCookieHeader } from "~/server/sso";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const headers = new Headers({
          "cache-control": "no-store",
        });
        headers.append("set-cookie", buildClearSessionCookieHeader(request));
        headers.append("set-cookie", buildClearOidcTxCookieHeader(request));
        return Response.json({ ok: true }, { headers });
      },
    },
  },
});
