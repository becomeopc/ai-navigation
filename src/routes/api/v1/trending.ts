import { createFileRoute } from "@tanstack/react-router";
import { parseClampedInt } from "~/lib/validation";
import { getRankings } from "~/server/catalog";

const VALID_BOARDS = new Set(["popular", "stars", "mcp", "newest"]);

export const Route = createFileRoute("/api/v1/trending")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const rawBoard = url.searchParams.get("board") ?? "popular";
        const board = (VALID_BOARDS.has(rawBoard) ? rawBoard : "popular") as
          | "popular"
          | "stars"
          | "mcp"
          | "newest";
        const limit = parseClampedInt(url.searchParams.get("limit"), 25, 1, 50);
        const items = await getRankings(board, limit);
        return Response.json(
          { ok: true, board, items },
          { headers: { "cache-control": "public, max-age=60" } },
        );
      },
    },
  },
});
