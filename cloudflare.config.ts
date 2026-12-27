import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/server.ts" with { type: "cf-worker" };

function hostEnv(name: string): string {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] ?? "";
}

export default defineConfig({
  worker: {
    name: hostEnv("CF_WORKER_NAME") || "ai-navigation",
    compatibilityDate: "2026-10-23",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: [
        "/*",
        "!/@vite/*",
        "!/@id/*",
        "!/@fs/*",
        "!/@react-refresh",
        "!/node_modules/*",
        "!/src/*",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
      PUBLIC_ORIGIN: bindings.text(hostEnv("PUBLIC_ORIGIN") || "https://ainav.example.com"),
      DATABASE_URL: bindings.secret(),
      DATABASE_AUTH_TOKEN: bindings.secret(),
      ADMIN_PASSWORD: bindings.secret(),
      JWT_SECRET: bindings.secret(),
      ADMIN_API_TOKEN: bindings.secret(),
      ANTHROPIC_API_KEY: bindings.secret(),
      OPENAI_BASE_URL: bindings.text(hostEnv("OPENAI_BASE_URL")),
      OPENAI_API_KEY: bindings.secret(),
      OPENAI_MODEL: bindings.text(hostEnv("OPENAI_MODEL")),
      EMBEDDING_API_KEY: bindings.secret(),
      EMBEDDING_BASE_URL: bindings.text(hostEnv("EMBEDDING_BASE_URL")),
      EMBEDDING_MODEL: bindings.text(hostEnv("EMBEDDING_MODEL")),
      GITHUB_TOKEN: bindings.secret(),
    },
    triggers: [
      // Daily automated data-source & link health sync at 03:00 UTC
      triggers.scheduled({ schedule: "0 3 * * *" }),
    ],
  },
});
