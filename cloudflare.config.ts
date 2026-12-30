import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/server.ts" with { type: "cf-worker" };

function hostEnv(name: string): string {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] ?? "";
}

const OPTIONAL_SECRET_NAMES = [
  "BECOMEOPC_CLIENT_SECRET",
  "ADMIN_PASSWORD",
  "ADMIN_API_TOKEN",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "EMBEDDING_API_KEY",
  "GITHUB_TOKEN",
] as const;

function buildOptionalSecrets(): Record<string, ReturnType<typeof bindings.secret>> {
  const explicitList = new Set(
    hostEnv("CF_OPTIONAL_SECRETS")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const out: Record<string, ReturnType<typeof bindings.secret>> = {};
  for (const name of OPTIONAL_SECRET_NAMES) {
    if (hostEnv(name) || explicitList.has(name)) {
      out[name] = bindings.secret();
    }
  }
  return out;
}

export default defineConfig({
  worker: {
    name: hostEnv("CF_WORKER_NAME") || "ai-navigation",
    compatibilityDate: "2026-10-23",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    domains: [hostEnv("CF_CUSTOM_DOMAIN") || "ainav.becomeopc.com"],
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
      DB: bindings.d1({ name: hostEnv("CF_D1_DATABASE_NAME") || "ai-navigation-db" }),
      AI: bindings.ai(),
      CF_AI_MODEL: bindings.text(
        hostEnv("CF_AI_MODEL") || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      ),
      PUBLIC_ORIGIN: bindings.text(hostEnv("PUBLIC_ORIGIN") || "https://ainav.becomeopc.com"),
      BECOMEOPC_ISSUER: bindings.text(hostEnv("BECOMEOPC_ISSUER") || "https://becomeopc.com/auth"),
      BECOMEOPC_CLIENT_ID: bindings.text(hostEnv("BECOMEOPC_CLIENT_ID") || "ai-navigation"),
      ADMIN_ROLES: bindings.text(hostEnv("ADMIN_ROLES")),
      ADMIN_EMAILS: bindings.text(hostEnv("ADMIN_EMAILS")),
      JWT_SECRET: bindings.secret(),
      OPENAI_BASE_URL: bindings.text(hostEnv("OPENAI_BASE_URL")),
      OPENAI_MODEL: bindings.text(hostEnv("OPENAI_MODEL")),
      EMBEDDING_BASE_URL: bindings.text(hostEnv("EMBEDDING_BASE_URL")),
      EMBEDDING_MODEL: bindings.text(hostEnv("EMBEDDING_MODEL")),
      ...buildOptionalSecrets(),
    },
    triggers: [
      // Automated 6-source data & link health sync every 6 hours
      triggers.scheduled({ schedule: "0 */6 * * *" }),
    ],
  },
});
