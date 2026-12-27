import { createFileRoute } from "@tanstack/react-router";
import { getSiteSettings } from "~/server/catalog";
import { handleMcpRequest } from "~/server/effect/mcp";

async function dispatch(request: Request): Promise<Response> {
  if (request.method !== "OPTIONS") {
    const settings = await getSiteSettings();
    if (!settings.mcpEnabled) {
      return Response.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32000, message: "MCP endpoint is disabled by administrator" },
        },
        { status: 503 },
      );
    }
  }
  return handleMcpRequest(request);
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      GET: ({ request }) => dispatch(request),
      POST: ({ request }) => dispatch(request),
      DELETE: ({ request }) => dispatch(request),
      OPTIONS: ({ request }) => dispatch(request),
    },
  },
});
