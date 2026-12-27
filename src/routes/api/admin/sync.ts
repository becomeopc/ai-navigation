import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { syncTriggerSchema } from "~/lib/validation";
import { requireAdminResponse } from "~/server/auth";
import { getDataSources, getRecentSyncRuns } from "~/server/catalog";
import { runAllEnabledSyncsEffect, runDataSourceSyncEffect } from "~/server/effect/sync";

export const Route = createFileRoute("/api/admin/sync")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        const [sources, runs] = await Promise.all([getDataSources(), getRecentSyncRuns(25)]);
        return Response.json(
          { ok: true, sources, runs },
          { headers: { "cache-control": "no-store" } },
        );
      },

      POST: async ({ request }) => {
        const denied = await requireAdminResponse(request);
        if (denied) return denied;

        let body: unknown = {};
        try {
          const text = await request.text();
          if (text.trim()) body = JSON.parse(text);
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = syncTriggerSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ ok: false, error: "Invalid sync trigger input" }, { status: 400 });
        }

        const target = parsed.data.sourceSlug ?? parsed.data.kind;
        const effect = target
          ? runDataSourceSyncEffect(target).pipe(Effect.map((r) => [r]))
          : runAllEnabledSyncsEffect();

        const outcome = await Effect.runPromise(Effect.either(effect));
        if (outcome._tag === "Left") {
          return Response.json({ ok: false, error: outcome.left.message }, { status: 500 });
        }

        return Response.json(
          { ok: true, runs: outcome.right },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
