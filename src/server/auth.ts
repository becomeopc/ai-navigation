import { jwtVerify, SignJWT } from "jose";
import { checkRateLimit, extractClientIp } from "./rate-limit";
import { getRuntimeEnv } from "./runtime-env";

export const ADMIN_SESSION_COOKIE = "ai_nav_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecretBytes(): Uint8Array | null {
  const secret = getRuntimeEnv("JWT_SECRET") ?? getRuntimeEnv("ADMIN_PASSWORD");
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(digest);
}

/**
 * Constant-time string comparison using SHA-256 digests so timing never leaks
 * password length or prefix characters (pure Web Crypto — works in Bun & CF Workers).
 */
export async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) {
    diff |= ha[i] ^ hb[i];
  }
  return diff === 0;
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const configured = getRuntimeEnv("ADMIN_PASSWORD");
  if (!configured) return false;
  return timingSafeStringEqual(password, configured);
}

export async function issueAdminSessionToken(): Promise<string> {
  const secret = getJwtSecretBytes();
  if (!secret) {
    throw new Error("JWT_SECRET or ADMIN_PASSWORD must be configured to issue admin sessions");
  }
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setIssuer("ai-navigation")
    .sign(secret);
}

export async function verifyAdminSessionToken(token: string): Promise<boolean> {
  const secret = getJwtSecretBytes();
  if (!secret) return false;
  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: "ai-navigation",
    });
    return payload.role === "admin";
  } catch {
    return false;
  }
}

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const rawValue = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isSecureRequest(request: Request): boolean {
  if (new URL(request.url).protocol === "https:") return true;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (!forwardedProto) return false;
  return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
}

export function buildSessionCookieHeader(token: string, request: Request): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isSecureRequest(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(request: Request): string {
  const parts = [`${ADMIN_SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isSecureRequest(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

/**
 * Checks admin credentials via either:
 * 1. HttpOnly signed JWT session cookie (`ai_nav_admin`)
 * 2. `Authorization: Bearer <ADMIN_API_TOKEN>` for CLI / CI / Agent automation
 */
export async function isAdminRequest(request: Request): Promise<boolean> {
  const authHeader = request.headers.get("authorization");
  const apiToken = getRuntimeEnv("ADMIN_API_TOKEN");
  if (apiToken && authHeader?.toLowerCase().startsWith("bearer ")) {
    const provided = authHeader.slice(7).trim();
    if (await timingSafeStringEqual(provided, apiToken)) {
      return true;
    }
  }

  const cookieToken = parseCookie(request.headers.get("cookie"), ADMIN_SESSION_COOKIE);
  if (cookieToken && (await verifyAdminSessionToken(cookieToken))) {
    return true;
  }

  return false;
}

export async function requireAdminResponse(request: Request): Promise<Response | null> {
  const authed = await isAdminRequest(request);
  if (authed) return null;
  return Response.json(
    { ok: false, error: "Unauthorized: administrator session required" },
    { status: 401, headers: { "cache-control": "no-store" } },
  );
}

export function checkLoginRateLimit(request: Request) {
  const ip = extractClientIp(request);
  return checkRateLimit(`login:${ip}`, {
    limit: 8,
    windowMs: 15 * 60 * 1000,
  });
}
