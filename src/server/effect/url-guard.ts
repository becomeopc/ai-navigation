import { Duration, Effect, Schedule } from "effect";
import { NetworkFetchError, SsrfBlockedError, UpstreamRateLimitError } from "./errors";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "0.0.0.0",
  "127.0.0.1",
  "::1",
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
  "instance-data",
]);

const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "fbclid",
  "gclid",
];

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, "").toLowerCase();

  // IPv4 checks
  const ipv4Match = cleaned.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  // IPv6 checks (loopback, ULA fc00::/7, link-local fe80::/10, IPv4-mapped)
  if (cleaned === "::1" || cleaned === "::") return true;
  if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true;
  if (
    cleaned.startsWith("fe8") ||
    cleaned.startsWith("fe9") ||
    cleaned.startsWith("fea") ||
    cleaned.startsWith("feb")
  ) {
    return true;
  }
  if (cleaned.startsWith("::ffff:")) {
    const mapped = cleaned.slice("::ffff:".length);
    // WHATWG URL normalizes ::ffff:169.254.169.254 to ::ffff:a9fe:a9fe
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(dotted);
    }
    return isPrivateOrReservedIp(mapped);
  }

  return false;
}

export function normalizePublicUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = "";
  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }
  let formatted = parsed.toString();
  if (parsed.pathname === "/" && !parsed.search) {
    formatted = formatted.replace(/\/$/, "");
  }
  return formatted;
}

/**
 * Effect Pipeline #1a: Validates that a URL points strictly to a public internet
 * HTTP(S) host, rejecting private networks, loopback, metadata services, and
 * DNS rebinding targets (when node:dns is available).
 */
export function assertSafePublicUrlEffect(rawUrl: string): Effect.Effect<URL, SsrfBlockedError> {
  return Effect.gen(function* () {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return yield* new SsrfBlockedError({ url: rawUrl, reason: "Malformed URL" });
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return yield* new SsrfBlockedError({
        url: rawUrl,
        reason: `Disallowed protocol: ${parsed.protocol}`,
      });
    }

    if (parsed.username || parsed.password) {
      return yield* new SsrfBlockedError({
        url: rawUrl,
        reason: "Credentials in URL are not allowed",
      });
    }

    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost") ||
      isPrivateOrReservedIp(host)
    ) {
      return yield* new SsrfBlockedError({
        url: rawUrl,
        reason: `Blocked private or internal host: ${host}`,
      });
    }

    // DNS rebinding protection on Bun/Node runtimes; Cloudflare Workers enforces this natively
    const dnsResult = yield* Effect.tryPromise({
      try: async () => {
        const dns = await import("node:dns/promises");
        return dns.lookup(host, { all: true });
      },
      catch: () => null,
    }).pipe(Effect.catchAll(() => Effect.succeed(null)));

    if (Array.isArray(dnsResult)) {
      for (const record of dnsResult) {
        if (record.address && isPrivateOrReservedIp(record.address)) {
          return yield* new SsrfBlockedError({
            url: rawUrl,
            reason: `Hostname ${host} resolved to private IP ${record.address}`,
          });
        }
      }
    }

    return parsed;
  });
}

export interface SafeFetchOptions {
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  retries?: number;
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  ok: boolean;
  contentType: string;
  bodyText: string;
  latencyMs: number;
}

async function readBodyCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (remaining <= 0) break;
      chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
      total += Math.min(value.byteLength, remaining);
      if (total >= maxBytes) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

/**
 * SSRF-safe Effect HTTP fetcher with redirect hop validation, bounded body reading,
 * strict timeout, and exponential backoff retry on transient network/5xx errors.
 */
export function safeFetchEffect(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Effect.Effect<SafeFetchResult, SsrfBlockedError | NetworkFetchError | UpstreamRateLimitError> {
  const {
    method = "GET",
    headers = {},
    timeoutMs = 7000,
    maxBytes = 256 * 1024,
    retries = 1,
  } = options;

  const attempt = Effect.gen(function* () {
    let currentUrl = (yield* assertSafePublicUrlEffect(rawUrl)).toString();
    const started = performance.now();

    for (let hop = 0; hop < 4; hop += 1) {
      const response = yield* Effect.tryPromise({
        try: async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);
          try {
            return await fetch(currentUrl, {
              method,
              redirect: "manual",
              headers: {
                "user-agent": "AI-Nav-Bot/2.0 (+https://github.com/becomeopc/ai-navigation)",
                accept: "text/html,application/json,text/plain,*/*;q=0.8",
                ...headers,
              },
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }
        },
        catch: (err) =>
          new NetworkFetchError({
            url: currentUrl,
            message: err instanceof Error ? err.message : "Network request failed",
          }),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location) {
          const next = new URL(location, currentUrl).toString();
          currentUrl = (yield* assertSafePublicUrlEffect(next)).toString();
          continue;
        }
      }

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after") ?? "0") || undefined;
        return yield* new UpstreamRateLimitError({
          url: currentUrl,
          retryAfterSeconds: retryAfter,
        });
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const contentType = response.headers.get("content-type") ?? "";
      const bodyText =
        method === "HEAD"
          ? ""
          : yield* Effect.tryPromise({
              try: () => readBodyCapped(response, maxBytes),
              catch: (err) =>
                new NetworkFetchError({
                  url: currentUrl,
                  status: response.status,
                  message: err instanceof Error ? err.message : "Failed reading response body",
                }),
            });

      if (response.status >= 500) {
        return yield* new NetworkFetchError({
          url: currentUrl,
          status: response.status,
          message: `Upstream returned HTTP ${response.status}`,
        });
      }

      return {
        finalUrl: currentUrl,
        status: response.status,
        ok: response.ok,
        contentType,
        bodyText,
        latencyMs,
      };
    }

    return yield* new NetworkFetchError({
      url: currentUrl,
      message: "Too many redirect hops",
    });
  });

  if (retries <= 0) return attempt;

  return attempt.pipe(
    Effect.retry({
      times: retries,
      schedule: Schedule.exponential(Duration.millis(250)),
      while: (err) => err._tag === "NetworkFetchError",
    }),
  );
}
