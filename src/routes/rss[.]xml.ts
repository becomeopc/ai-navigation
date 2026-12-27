import { createFileRoute } from "@tanstack/react-router";
import { getAllApprovedTools } from "~/server/catalog";
import { buildRssXml } from "~/server/llms";

export const Route = createFileRoute("/rss.xml")({
  server: {
    handlers: {
      GET: async () => {
        const tools = await getAllApprovedTools();
        return new Response(buildRssXml(tools), {
          headers: {
            "content-type": "application/rss+xml; charset=utf-8",
            "cache-control": "public, max-age=1800",
          },
        });
      },
    },
  },
});
