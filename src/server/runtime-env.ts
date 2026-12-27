import { AsyncLocalStorage } from "node:async_hooks";

export type RuntimeEnvMap = Record<string, string | undefined>;

const runtimeEnvStorage = new AsyncLocalStorage<RuntimeEnvMap>();

/**
 * Wraps a request (e.g., Cloudflare Worker fetch/scheduled handler) so server code
 * reads Worker bindings transparently via `getRuntimeEnv()`, while falling back
 * to `process.env` in Bun/Docker/CLI/test environments.
 */
export function runWithRuntimeEnv<T>(env: RuntimeEnvMap, fn: () => Promise<T>): Promise<T> {
  return runtimeEnvStorage.run(env, fn);
}

export function getRuntimeEnv(key: string): string | undefined {
  const scoped = runtimeEnvStorage.getStore();
  if (scoped && scoped[key] !== undefined && scoped[key] !== "") {
    return scoped[key];
  }
  const proc = (globalThis as { process?: { env?: RuntimeEnvMap } }).process;
  const val = proc?.env?.[key];
  return val && val.length > 0 ? val : undefined;
}

export function getPublicOrigin(): string {
  return (getRuntimeEnv("PUBLIC_ORIGIN") ?? "http://localhost:3000").replace(/\/+$/, "");
}
