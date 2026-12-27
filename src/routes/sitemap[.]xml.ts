import { createFileRoute } from "@tanstack/react-router";
import { getAllApprovedTools } from "~/server/catalog";
import { buildSitemapXml } from "~/server/llms";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const tools = await getAllApprovedTools();
        return new Response(buildSitemapXml(tools), {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=1800",
          },
        });
      },
    },
  },
});
