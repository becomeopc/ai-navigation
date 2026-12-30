import { jwtVerify, SignJWT } from "jose";
import { checkRateLimit, extractClientIp } from "./rate-limit";
import { getRuntimeEnv } from "./runtime-env";

export const ADMIN_SESSION_COOKIE = "ai_nav_admin";
export const DEFAULT_BECOMEOPC_ISSUER = "https://becomeopc.com/auth";
export const DEFAULT_BECOMEOPC_CLIENT_ID = "ai-navigation";
export const DEFAULT_ADMIN_ROLES = ["super_admin", "ops"] as const;
export const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

export type AuthProvider = "becomeopc" | "password" | "token";
export type SessionRole = "admin" | "viewer";

export interface SessionUser {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  provider: AuthProvider;
  role: SessionRole;
  roles: string[];
}

export interface AuthConfigSummary {
  ssoEnabled: boolean;
  ssoIssuer: string | null;
  passwordEnabled: boolean;
}

export function getJwtSecretBytes(): Uint8Array | null {
  const secret = getRuntimeEnv("JWT_SECRET") ?? getRuntimeEnv("ADMIN_PASSWORD");
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

export function parseAdminEmails(raw: string | undefined): ReadonlySet<string> {
  if (!raw) return new Set();
  const entries = raw
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes("@"));
  return new Set(entries);
}

export function parseAdminRoles(raw: string | undefined): ReadonlySet<string> {
  const entries = (raw ?? "")
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (entries.length === 0) {
    return new Set(DEFAULT_ADMIN_ROLES);
  }
  return new Set(entries);
}

export function getAuthConfigSummary(): AuthConfigSummary {
  const clientSecret = getRuntimeEnv("BECOMEOPC_CLIENT_SECRET");
  const clientId = getRuntimeEnv("BECOMEOPC_CLIENT_ID") ?? DEFAULT_BECOMEOPC_CLIENT_ID;
  const issuer = (getRuntimeEnv("BECOMEOPC_ISSUER") ?? DEFAULT_BECOMEOPC_ISSUER).replace(
    /\/+$/,
    "",
  );
  const ssoEnabled = Boolean(clientSecret && clientId && issuer && getJwtSecretBytes());
  const passwordEnabled = Boolean(getRuntimeEnv("ADMIN_PASSWORD"));
  return {
    ssoEnabled,
    ssoIssuer: ssoEnabled ? issuer : null,
    passwordEnabled,
  };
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

export async function issueSessionToken(user: {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  provider: "becomeopc" | "password";
  role: SessionRole;
  roles?: string[];
}): Promise<string> {
  const secret = getJwtSecretBytes();
  if (!secret) {
    throw new Error("JWT_SECRET or ADMIN_PASSWORD must be configured to issue sessions");
  }
  const claims: Record<string, unknown> = {
    role: user.role,
    provider: user.provider,
    roles: user.roles ?? (user.role === "admin" ? ["admin"] : []),
  };
  if (user.email) claims.email = user.email;
  if (user.name) claims.name = user.name;
  if (user.picture) claims.picture = user.picture;

  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setIssuer("ai-navigation")
    .sign(secret);
}

export async function issueAdminSessionToken(): Promise<string> {
  return issueSessionToken({
    sub: "local-admin",
    provider: "password",
    role: "admin",
    roles: ["admin"],
  });
}

function normalizeRoles(raw: unknown, fallbackRole: SessionRole): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string" && item.length > 0);
  }
  return fallbackRole === "admin" ? ["admin"] : [];
}

function normalizeProvider(raw: unknown): AuthProvider {
  if (raw === "becomeopc" || raw === "password" || raw === "token") {
    return raw;
  }
  return "password";
}

function normalizeRole(raw: unknown): SessionRole | null {
  if (raw === "admin" || raw === "viewer") {
    return raw;
  }
  return null;
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  const secret = getJwtSecretBytes();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: "ai-navigation",
    });
    const role = normalizeRole(payload.role);
    if (!role) return null;

    return {
      sub: typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : "local-admin",
      email: typeof payload.email === "string" ? payload.email : undefined,
      name: typeof payload.name === "string" ? payload.name : undefined,
      picture: typeof payload.picture === "string" ? payload.picture : undefined,
      provider: normalizeProvider(payload.provider),
      role,
      roles: normalizeRoles(payload.roles, role),
    };
  } catch {
    return null;
  }
}

export async function verifyAdminSessionToken(token: string): Promise<boolean> {
  const session = await verifySessionToken(token);
  return session?.role === "admin";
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

export function isSecureRequest(request: Request): boolean {
  if (new URL(request.url).protocol === "https:") return true;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (!forwardedProto) return false;
  return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
}

export function buildCookieHeader(
  name: string,
  value: string,
  request: Request,
  maxAgeSeconds: number,
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildSessionCookieHeader(token: string, request: Request): string {
  return buildCookieHeader(ADMIN_SESSION_COOKIE, token, request, SESSION_TTL_SECONDS);
}

export function buildClearSessionCookieHeader(request: Request): string {
  return buildCookieHeader(ADMIN_SESSION_COOKIE, "", request, 0);
}

/**
 * Resolves the current authenticated principal via either:
 * 1. `Authorization: Bearer <ADMIN_API_TOKEN>` for CLI / CI / Agent automation
 * 2. HttpOnly signed JWT session cookie (`ai_nav_admin`) from BecomeOPC SSO or local password
 */
export async function getRequestSession(request: Request): Promise<SessionUser | null> {
  const authHeader = request.headers.get("authorization");
  const apiToken = getRuntimeEnv("ADMIN_API_TOKEN");
  if (apiToken && authHeader?.toLowerCase().startsWith("bearer ")) {
    const provided = authHeader.slice(7).trim();
    if (await timingSafeStringEqual(provided, apiToken)) {
      return {
        sub: "api-token",
        provider: "token",
        role: "admin",
        roles: ["admin"],
      };
    }
  }

  const cookieToken = parseCookie(request.headers.get("cookie"), ADMIN_SESSION_COOKIE);
  if (cookieToken) {
    return verifySessionToken(cookieToken);
  }

  return null;
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  const session = await getRequestSession(request);
  return session?.role === "admin";
}

export async function requireAdminResponse(request: Request): Promise<Response | null> {
  const session = await getRequestSession(request);
  if (!session) {
    return Response.json(
      { ok: false, error: "Unauthorized: administrator session required" },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  if (session.role !== "admin") {
    return Response.json(
      { ok: false, error: "Forbidden: administrator role required" },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }
  return null;
}

export function checkLoginRateLimit(request: Request) {
  const ip = extractClientIp(request);
  return checkRateLimit(`login:${ip}`, {
    limit: 8,
    windowMs: 15 * 60 * 1000,
  });
}
