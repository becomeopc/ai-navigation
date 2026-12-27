import { createFileRoute } from "@tanstack/react-router";
import { getRelatedTools, getToolBySlug } from "~/server/catalog";
import { formatToolMarkdown } from "~/server/llms";

export const Route = createFileRoute("/api/v1/tools/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const tool = await getToolBySlug(params.slug);
        if (tool?.status !== "approved") {
          return Response.json({ ok: false, error: "Tool not found" }, { status: 404 });
        }

        const accept = request.headers.get("accept") ?? "";
        const format = new URL(request.url).searchParams.get("format");
        if (format === "md" || format === "markdown" || accept.includes("text/markdown")) {
          return new Response(formatToolMarkdown(tool), {
            headers: {
              "content-type": "text/markdown; charset=utf-8",
              "cache-control": "public, max-age=120",
            },
          });
        }

        const related = await getRelatedTools(tool, 4);
        return Response.json(
          { ok: true, tool, related },
          { headers: { "cache-control": "public, max-age=60" } },
        );
      },
    },
  },
});
