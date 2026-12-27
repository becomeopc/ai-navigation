import { createFileRoute } from "@tanstack/react-router";
import { recordToolLike } from "~/server/catalog";
import { checkRateLimit, extractClientIp } from "~/server/rate-limit";

export const Route = createFileRoute("/api/tools/$id/like")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const id = Number.parseInt(params.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
          return Response.json({ ok: false, error: "Invalid tool ID" }, { status: 400 });
        }
        const ip = extractClientIp(request);
        const rl = checkRateLimit(`like:${ip}:${id}`, { limit: 1, windowMs: 24 * 60 * 60 * 1000 });
        if (!rl.allowed) {
          return Response.json(
            { ok: false, error: "Already liked within the last 24 hours", alreadyLiked: true },
            { status: 429 },
          );
        }
        const likes = await recordToolLike(id);
        if (likes === null) {
          return Response.json({ ok: false, error: "Tool not found" }, { status: 404 });
        }
        return Response.json({ ok: true, likes });
      },
    },
  },
});
