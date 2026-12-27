import { createFileRoute } from "@tanstack/react-router";
import { exploreSearchSchema, parseClampedInt, submitToolSchema } from "~/lib/validation";
import { isAdminRequest } from "~/server/auth";
import { createTool, getSiteSettings, searchTools } from "~/server/catalog";
import { checkRateLimit, extractClientIp } from "~/server/rate-limit";

export const Route = createFileRoute("/api/v1/tools")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const raw = Object.fromEntries(url.searchParams.entries());
        const parsed = exploreSearchSchema.parse(raw);
        const pageSize = parseClampedInt(url.searchParams.get("pageSize"), 18, 1, 50);
        const result = await searchTools({
          q: parsed.q,
          category: parsed.category,
          type: parsed.type,
          pricing: parsed.pricing,
          mcp: parsed.mcp,
          openSource: parsed.openSource,
          localFirst: parsed.localFirst,
          chineseFriendly: parsed.chineseFriendly,
          sort: parsed.sort,
          page: parsed.page,
          pageSize,
          status: "approved",
        });

        return Response.json(
          { ok: true, ...result },
          { headers: { "cache-control": "public, max-age=30" } },
        );
      },

      POST: async ({ request }) => {
        const isAdmin = await isAdminRequest(request);
        if (!isAdmin) {
          const settings = await getSiteSettings();
          if (!settings.allowSubmissions) {
            return Response.json(
              { ok: false, error: "Submissions are currently closed" },
              { status: 403 },
            );
          }

          const ip = extractClientIp(request);
          const rl = checkRateLimit(`submit:${ip}`, { limit: 10, windowMs: 60 * 60 * 1000 });
          if (!rl.allowed) {
            return Response.json(
              { ok: false, error: "Too many submissions, please try again later" },
              { status: 429, headers: { "retry-after": String(rl.retryAfterSeconds) } },
            );
          }
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const parsed = submitToolSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "Validation failed", details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        try {
          const created = await createTool(parsed.data, {
            // Never trust client-supplied status; only verified admins bypass moderation
            status: isAdmin ? "approved" : "pending",
            sourceName: isAdmin ? "admin" : "community",
          });
          return Response.json({ ok: true, tool: created }, { status: 201 });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Failed to submit tool" },
            { status: 409 },
          );
        }
      },
    },
  },
});
