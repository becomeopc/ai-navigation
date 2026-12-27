import { createFileRoute } from "@tanstack/react-router";
import { recordToolVisit } from "~/server/catalog";
import { checkRateLimit, extractClientIp } from "~/server/rate-limit";

export const Route = createFileRoute("/api/tools/$id/visit")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid tool ID" }, { status: 400 });
        }
        const ip = extractClientIp(request);
        const rl = checkRateLimit(`visit:${ip}:${id}`, { limit: 5, windowMs: 60 * 1000 });
        if (!rl.allowed) {
          return Response.json({ ok: true, throttled: true });
        }
        const visits = await recordToolVisit(id);
        if (visits === null) {
          return Response.json({ ok: false, error: "Tool not found" }, { status: 404 });
        }
        return Response.json({ ok: true, visits });
      },
    },
  },
});
