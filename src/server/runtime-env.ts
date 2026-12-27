import { AsyncLocalStorage } from "node:async_hooks";

export type RuntimeEnvMap = Record<string, string | undefined>;

/**
 * Minimal runtime contract for Cloudflare Workers AI (`env.AI`).
 * Kept intentionally narrow so Node/Bun/tests stay decoupled from workerd globals.
 */
export interface WorkersAiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface D1QueryResultLike<T = Record<string, unknown>> {
  results?: T[];
  success?: boolean;
  error?: string;
  meta?: {
    changes?: number;
    last_row_id?: number;
  };
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<D1QueryResultLike<T>>;
}

/**
 * Minimal runtime contract for Cloudflare D1 (`env.DB`).
 */
export interface D1DatabaseBinding {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<D1QueryResultLike<T>[]>;
}

export interface RuntimeBindings {
  ai?: WorkersAiBinding;
  db?: D1DatabaseBinding;
  requestOrigin?: string;
}

interface RuntimeScope {
  env: RuntimeEnvMap;
  ai?: WorkersAiBinding;
  db?: D1DatabaseBinding;
  requestOrigin?: string;
}

const runtimeStorage = new AsyncLocalStorage<RuntimeScope>();

/**
 * Wraps a request (e.g., Cloudflare Worker fetch/scheduled handler) so server code
 * reads Worker string env & native bindings (D1 `env.DB`, Workers AI `env.AI`) transparently,
 * while falling back to `process.env` / local SQLite in Bun/Docker/CLI/test environments.
 */
export function runWithRuntimeEnv<T>(
  env: RuntimeEnvMap,
  fn: () => Promise<T>,
  bindings?: RuntimeBindings,
): Promise<T> {
  return runtimeStorage.run(
    { env, ai: bindings?.ai, db: bindings?.db, requestOrigin: bindings?.requestOrigin },
    fn,
  );
}

export function getRuntimeEnv(key: string): string | undefined {
  const scoped = runtimeStorage.getStore()?.env;
  if (scoped && scoped[key] !== undefined && scoped[key] !== "") {
    return scoped[key];
  }
  const proc = (globalThis as { process?: { env?: RuntimeEnvMap } }).process;
  const val = proc?.env?.[key];
  return val && val.length > 0 ? val : undefined;
}

export function getWorkersAi(): WorkersAiBinding | undefined {
  const ai = runtimeStorage.getStore()?.ai;
  return ai && typeof ai.run === "function" ? ai : undefined;
}

export function getD1Database(): D1DatabaseBinding | undefined {
  const db = runtimeStorage.getStore()?.db;
  return db && typeof db.prepare === "function" && typeof db.batch === "function" ? db : undefined;
}

export function getPublicOrigin(): string {
  const configured = getRuntimeEnv("PUBLIC_ORIGIN");
  if (configured) return configured.replace(/\/+$/, "");
  const requestOrigin = runtimeStorage.getStore()?.requestOrigin;
  if (requestOrigin) return requestOrigin.replace(/\/+$/, "");
  return "http://localhost:3000";
}
