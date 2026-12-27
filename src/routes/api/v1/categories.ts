import { createFileRoute } from "@tanstack/react-router";
import { getCategoriesWithCounts } from "~/server/catalog";

export const Route = createFileRoute("/api/v1/categories")({
  server: {
    handlers: {
      GET: async () => {
        const categories = await getCategoriesWithCounts();
        return Response.json(
          { ok: true, categories },
          { headers: { "cache-control": "public, max-age=120" } },
        );
      },
    },
  },
});
