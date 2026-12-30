import { createFileRoute } from "@tanstack/react-router";
import { handleSsoCallback } from "~/server/sso";

export const Route = createFileRoute("/api/auth/sso/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => handleSsoCallback(request),
    },
  },
});
