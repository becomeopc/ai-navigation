import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { recommendRequestSchema } from "~/lib/validation";
import { recommendStackEffect } from "~/server/effect/recommend";
import { checkRateLimit, extractClientIp } from "~/server/rate-limit";

export const Route = createFileRoute("/api/recommend")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = extractClientIp(request);
        const rl = checkRateLimit(`recommend:${ip}`, { limit: 25, windowMs: 10 * 60 * 1000 });
        if (!rl.allowed) {
          return Response.json(
            { ok: false, error: "Too many recommendation requests; please wait a moment." },
            { status: 429, headers: { "retry-after": String(rl.retryAfterSeconds) } },
          );
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = recommendRequestSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Please provide a task description (at least 2 characters)." },
            { status: 400 },
          );
        }

        const outcome = await Effect.runPromise(Effect.either(recommendStackEffect(parsed.data)));
        if (outcome._tag === "Left") {
          return Response.json({ ok: false, error: outcome.left.message }, { status: 500 });
        }

        return Response.json({ ok: true, result: outcome.right });
      },
    },
  },
});
