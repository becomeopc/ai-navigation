import { createFileRoute } from "@tanstack/react-router";
import { getAllApprovedTools, getCategoriesWithCounts } from "~/server/catalog";
import { buildLlmsFullTxt } from "~/server/llms";

export const Route = createFileRoute("/llms-full.txt")({
  server: {
    handlers: {
      GET: async () => {
        const [categories, tools] = await Promise.all([
          getCategoriesWithCounts(),
          getAllApprovedTools(),
        ]);
        return new Response(buildLlmsFullTxt(categories, tools), {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "public, max-age=600",
          },
        });
      },
    },
  },
});
