import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { enrichRequestSchema } from "~/lib/validation";
import { enrichUrlEffect } from "~/server/effect/enrich";
import { checkRateLimit, extractClientIp } from "~/server/rate-limit";

export const Route = createFileRoute("/api/enrich")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = extractClientIp(request);
        const rl = checkRateLimit(`enrich:${ip}`, { limit: 15, windowMs: 10 * 60 * 1000 });
        if (!rl.allowed) {
          return Response.json(
            { ok: false, error: "Rate limit exceeded for URL enrichment" },
            { status: 429, headers: { "retry-after": String(rl.retryAfterSeconds) } },
          );
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = enrichRequestSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Please provide a valid http(s) URL" },
            { status: 400 },
          );
        }

        const outcome = await Effect.runPromise(Effect.either(enrichUrlEffect(parsed.data.url)));
        if (outcome._tag === "Left") {
          const err = outcome.left;
          if (err._tag === "SsrfBlockedError") {
            return Response.json({ ok: false, error: err.reason }, { status: 400 });
          }
          if (err._tag === "UpstreamRateLimitError") {
            return Response.json(
              { ok: false, error: "Target site rate-limited request" },
              { status: 429 },
            );
          }
          return Response.json({ ok: false, error: err.message }, { status: 502 });
        }

        return Response.json({ ok: true, metadata: outcome.right });
      },
    },
  },
});
