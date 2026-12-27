import { createFileRoute } from "@tanstack/react-router";
import { loginSchema } from "~/lib/validation";
import {
  buildSessionCookieHeader,
  checkLoginRateLimit,
  issueAdminSessionToken,
  verifyAdminPassword,
} from "~/server/auth";
import { getRuntimeEnv } from "~/server/runtime-env";

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!getRuntimeEnv("ADMIN_PASSWORD")) {
          return Response.json(
            { ok: false, error: "ADMIN_PASSWORD is not configured on the server" },
            { status: 503 },
          );
        }

        const rl = checkLoginRateLimit(request);
        if (!rl.allowed) {
          return Response.json(
            { ok: false, error: "Too many login attempts; please try again later" },
            { status: 429, headers: { "retry-after": String(rl.retryAfterSeconds) } },
          );
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = loginSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ ok: false, error: "Password is required" }, { status: 400 });
        }

        const valid = await verifyAdminPassword(parsed.data.password);
        if (!valid) {
          return Response.json({ ok: false, error: "Invalid credentials" }, { status: 401 });
        }

        const token = await issueAdminSessionToken();
        return Response.json(
          { ok: true, authenticated: true },
          {
            status: 200,
            headers: {
              "set-cookie": buildSessionCookieHeader(token, request),
              "cache-control": "no-store",
            },
          },
        );
      },
    },
  },
});
