import { createFileRoute } from "@tanstack/react-router";
import { getAuthConfigSummary, getRequestSession } from "~/server/auth";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const [session, config] = await Promise.all([
          getRequestSession(request),
          Promise.resolve(getAuthConfigSummary()),
        ]);
        const authenticated = session?.role === "admin";
        return Response.json(
          {
            ok: true,
            authenticated,
            signedIn: Boolean(session),
            user: session,
            methods: {
              sso: config.ssoEnabled,
              password: config.passwordEnabled,
            },
          },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
