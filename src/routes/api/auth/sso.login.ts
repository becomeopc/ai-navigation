import { createFileRoute } from "@tanstack/react-router";
import { createSsoLoginResponse } from "~/server/sso";

export const Route = createFileRoute("/api/auth/sso/login")({
  server: {
    handlers: {
      GET: async ({ request }) => createSsoLoginResponse(request),
    },
  },
});
