import serverEntry from "@tanstack/react-start/server-entry";
import { Effect } from "effect";
import { runAllEnabledSyncsEffect } from "./server/effect/sync";
import {
  type D1DatabaseBinding,
  type RuntimeEnvMap,
  runWithRuntimeEnv,
  type WorkersAiBinding,
} from "./server/runtime-env";

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerEnv {
  ASSETS?: AssetsBinding;
  DB?: D1DatabaseBinding;
  AI?: WorkersAiBinding;
  [key: string]: unknown;
}

function harden(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  if (!headers.has("referrer-policy")) {
    headers.set("referrer-policy", "same-origin");
  }
  if (!headers.has("x-frame-options")) {
    headers.set("x-frame-options", "DENY");
  }
  if (
    (pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname.startsWith("/api/admin/") ||
      pathname.startsWith("/api/auth/")) &&
    !headers.has("cache-control")
  ) {
    headers.set("cache-control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function toStringEnv(env?: WorkerEnv): RuntimeEnvMap {
  if (!env || typeof env !== "object") return {};
  const out: RuntimeEnvMap = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

/**
 * Cloudflare Workers entry point supporting HTTP SSR/API/MCP requests,
 * native D1 (`env.DB`), Workers AI (`env.AI`), and scheduled Cron Trigger sync runs.
 */
export default {
  async fetch(
    request: Request,
    env: WorkerEnv = {},
    _ctx?: WorkerExecutionContext,
  ): Promise<Response> {
    const parsedUrl = new URL(request.url);
    const pathname = parsedUrl.pathname;
    return runWithRuntimeEnv(
      toStringEnv(env),
      async () => {
        const response = await serverEntry.fetch(request, env as never);
        if (
          response.status === 404 &&
          env?.ASSETS &&
          (request.method === "GET" || request.method === "HEAD")
        ) {
          const asset = await env.ASSETS.fetch(request);
          if (asset.status !== 404) return harden(asset, pathname);
        }
        return harden(response, pathname);
      },
      { ai: env.AI, db: env.DB, requestOrigin: parsedUrl.origin },
    );
  },

  async scheduled(
    _controller: { cron: string },
    env: WorkerEnv,
    ctx: WorkerExecutionContext,
  ): Promise<void> {
    const task = runWithRuntimeEnv(
      toStringEnv(env),
      async () => {
        const runs = await Effect.runPromise(runAllEnabledSyncsEffect());
        console.log("[cron] Completed scheduled sync runs:", runs.length);
      },
      { ai: env.AI, db: env.DB },
    );
    ctx.waitUntil(task);
  },
};
