import { createLocalJWKSet, type JSONWebKeySet, jwtVerify, SignJWT } from "jose";
import {
  buildCookieHeader,
  buildSessionCookieHeader,
  DEFAULT_BECOMEOPC_CLIENT_ID,
  DEFAULT_BECOMEOPC_ISSUER,
  getJwtSecretBytes,
  issueSessionToken,
  parseAdminEmails,
  parseAdminRoles,
  parseCookie,
  timingSafeStringEqual,
} from "./auth";
import { getPublicOrigin, getRuntimeEnv } from "./runtime-env";

export const OIDC_TX_COOKIE = "ai_nav_oidc_tx";
const OIDC_TX_TTL_SECONDS = 10 * 60; // 10 minutes

export interface BecomeOpcSsoConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  adminRoles: ReadonlySet<string>;
  adminEmails: ReadonlySet<string>;
}

interface OidcTransactionPayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
}

export type SsoErrorCode =
  | "sso_unconfigured"
  | "provider_denied"
  | "invalid_state"
  | "issuer_mismatch"
  | "token_exchange_failed"
  | "invalid_id_token";

export function getBecomeOpcSsoConfig(): BecomeOpcSsoConfig | null {
  const clientSecret = getRuntimeEnv("BECOMEOPC_CLIENT_SECRET");
  if (!clientSecret) return null;
  const issuer = (getRuntimeEnv("BECOMEOPC_ISSUER") ?? DEFAULT_BECOMEOPC_ISSUER).replace(
    /\/+$/,
    "",
  );
  const clientId = getRuntimeEnv("BECOMEOPC_CLIENT_ID") ?? DEFAULT_BECOMEOPC_CLIENT_ID;
  if (!issuer || !clientId) return null;
  return {
    issuer,
    clientId,
    clientSecret,
    adminRoles: parseAdminRoles(getRuntimeEnv("ADMIN_ROLES")),
    adminEmails: parseAdminEmails(getRuntimeEnv("ADMIN_EMAILS")),
  };
}

export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw) return "/admin";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/admin";
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return "/admin";
  }
  return trimmed;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function computePkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

function resolveCallbackUrl(request: Request): string {
  const configuredOrigin = getRuntimeEnv("PUBLIC_ORIGIN")?.replace(/\/+$/, "");
  if (configuredOrigin) {
    return `${configuredOrigin}/api/auth/sso/callback`;
  }
  const fallbackOrigin = getPublicOrigin().replace(/\/+$/, "");
  if (fallbackOrigin) {
    return `${fallbackOrigin}/api/auth/sso/callback`;
  }
  return `${new URL(request.url).origin}/api/auth/sso/callback`;
}

function buildErrorRedirect(
  request: Request,
  code: SsoErrorCode,
  clearTxCookie: boolean,
): Response {
  const target = new URL("/admin", new URL(request.url).origin);
  target.searchParams.set("auth_error", code);
  const headers = new Headers({
    location: `${target.pathname}${target.search}`,
    "cache-control": "no-store",
  });
  if (clearTxCookie) {
    headers.append("set-cookie", buildCookieHeader(OIDC_TX_COOKIE, "", request, 0));
  }
  return new Response(null, { status: 302, headers });
}

export function buildClearOidcTxCookieHeader(request: Request): string {
  return buildCookieHeader(OIDC_TX_COOKIE, "", request, 0);
}

export async function createSsoLoginResponse(request: Request): Promise<Response> {
  const config = getBecomeOpcSsoConfig();
  const secret = getJwtSecretBytes();
  if (!config || !secret) {
    return buildErrorRedirect(request, "sso_unconfigured", false);
  }

  const requestUrl = new URL(request.url);
  const returnTo = sanitizeReturnTo(requestUrl.searchParams.get("return_to"));
  const state = randomBase64Url(24);
  const nonce = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await computePkceChallenge(codeVerifier);

  const txJwt = await new SignJWT({
    state,
    nonce,
    codeVerifier,
    returnTo,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${OIDC_TX_TTL_SECONDS}s`)
    .setIssuer("ai-navigation-oidc-tx")
    .sign(secret);

  const authorizeUrl = new URL(`${config.issuer}/authorize`);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("client_id", config.clientId);
  authorizeUrl.searchParams.set("redirect_uri", resolveCallbackUrl(request));
  authorizeUrl.searchParams.set("scope", "openid profile email roles");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("nonce", nonce);
  authorizeUrl.searchParams.set("code_challenge", codeChallenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");

  const headers = new Headers({
    location: authorizeUrl.toString(),
    "cache-control": "no-store",
  });
  headers.append(
    "set-cookie",
    buildCookieHeader(OIDC_TX_COOKIE, txJwt, request, OIDC_TX_TTL_SECONDS),
  );
  return new Response(null, { status: 302, headers });
}

async function readOidcTransaction(
  request: Request,
  secret: Uint8Array,
): Promise<OidcTransactionPayload | null> {
  const raw = parseCookie(request.headers.get("cookie"), OIDC_TX_COOKIE);
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, secret, {
      issuer: "ai-navigation-oidc-tx",
    });
    if (
      typeof payload.state !== "string" ||
      typeof payload.nonce !== "string" ||
      typeof payload.codeVerifier !== "string" ||
      typeof payload.returnTo !== "string"
    ) {
      return null;
    }
    return {
      state: payload.state,
      nonce: payload.nonce,
      codeVerifier: payload.codeVerifier,
      returnTo: sanitizeReturnTo(payload.returnTo),
    };
  } catch {
    return null;
  }
}

export function resolveOidcAdminAccess(
  claims: {
    email?: string;
    emailVerified?: boolean;
    roles?: string[];
  },
  adminRoles: ReadonlySet<string>,
  adminEmails: ReadonlySet<string>,
): { isAdmin: boolean; roles: string[] } {
  const roles = claims.roles ? [...claims.roles] : [];
  const hasAllowedRole = roles.some((role) => adminRoles.has(role.trim().toLowerCase()));
  if (hasAllowedRole) {
    return { isAdmin: true, roles };
  }
  if (
    claims.emailVerified === true &&
    claims.email &&
    adminEmails.has(claims.email.trim().toLowerCase())
  ) {
    if (!roles.includes("admin")) roles.push("admin");
    return { isAdmin: true, roles };
  }
  return { isAdmin: false, roles };
}

function encodeBasicAuth(clientId: string, clientSecret: string): string {
  const encodedId = encodeURIComponent(clientId);
  const encodedSecret = encodeURIComponent(clientSecret);
  const credentials = `${encodedId}:${encodedSecret}`;
  return `Basic ${btoa(credentials)}`;
}

function extractStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.length > 0);
}

export interface HandleSsoCallbackOptions {
  fetchImpl?: typeof fetch;
}

export async function handleSsoCallback(
  request: Request,
  options: HandleSsoCallbackOptions = {},
): Promise<Response> {
  const config = getBecomeOpcSsoConfig();
  const secret = getJwtSecretBytes();
  if (!config || !secret) {
    return buildErrorRedirect(request, "sso_unconfigured", true);
  }

  const query = new URL(request.url).searchParams;
  if (query.get("error")) {
    return buildErrorRedirect(request, "provider_denied", true);
  }

  const tx = await readOidcTransaction(request, secret);
  const returnedState = query.get("state") ?? "";
  const code = query.get("code") ?? "";
  if (!tx || !returnedState || !code) {
    return buildErrorRedirect(request, "invalid_state", true);
  }

  const stateMatches = await timingSafeStringEqual(returnedState, tx.state);
  if (!stateMatches) {
    return buildErrorRedirect(request, "invalid_state", true);
  }

  const returnedIssuer = query.get("iss");
  if (returnedIssuer && returnedIssuer.replace(/\/+$/, "") !== config.issuer) {
    return buildErrorRedirect(request, "issuer_mismatch", true);
  }

  const fetcher = options.fetchImpl ?? fetch;
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: resolveCallbackUrl(request),
    code_verifier: tx.codeVerifier,
  });

  let tokenJson: { id_token?: string; access_token?: string } | null = null;
  try {
    const tokenRes = await fetcher(`${config.issuer}/token`, {
      method: "POST",
      headers: {
        authorization: encodeBasicAuth(config.clientId, config.clientSecret),
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: form.toString(),
    });
    if (!tokenRes.ok) {
      return buildErrorRedirect(request, "token_exchange_failed", true);
    }
    tokenJson = (await tokenRes.json()) as { id_token?: string; access_token?: string };
  } catch {
    return buildErrorRedirect(request, "token_exchange_failed", true);
  }

  const idToken = tokenJson?.id_token;
  if (!idToken || typeof idToken !== "string") {
    return buildErrorRedirect(request, "invalid_id_token", true);
  }

  let verifiedPayload: Record<string, unknown>;
  try {
    const jwksRes = await fetcher(`${config.issuer}/jwks.json`, {
      headers: { accept: "application/json" },
    });
    if (!jwksRes.ok) {
      return buildErrorRedirect(request, "invalid_id_token", true);
    }
    const jwksJson = (await jwksRes.json()) as JSONWebKeySet;
    const jwks = createLocalJWKSet(jwksJson);
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: config.issuer,
      audience: config.clientId,
      algorithms: ["RS256"],
    });
    verifiedPayload = payload as Record<string, unknown>;
  } catch {
    return buildErrorRedirect(request, "invalid_id_token", true);
  }

  const tokenNonce = typeof verifiedPayload.nonce === "string" ? verifiedPayload.nonce : "";
  if (!tokenNonce || !(await timingSafeStringEqual(tokenNonce, tx.nonce))) {
    return buildErrorRedirect(request, "invalid_id_token", true);
  }

  const sub = typeof verifiedPayload.sub === "string" ? verifiedPayload.sub : "";
  if (!sub) {
    return buildErrorRedirect(request, "invalid_id_token", true);
  }

  const email = typeof verifiedPayload.email === "string" ? verifiedPayload.email : undefined;
  const emailVerified = verifiedPayload.email_verified === true;
  const name = typeof verifiedPayload.name === "string" ? verifiedPayload.name : undefined;
  const picture = typeof verifiedPayload.picture === "string" ? verifiedPayload.picture : undefined;
  const rolesClaim = extractStringArray(verifiedPayload.roles);

  const access = resolveOidcAdminAccess(
    { email, emailVerified, roles: rolesClaim },
    config.adminRoles,
    config.adminEmails,
  );

  const sessionToken = await issueSessionToken({
    sub,
    email,
    name,
    picture,
    provider: "becomeopc",
    role: access.isAdmin ? "admin" : "viewer",
    roles: access.roles,
  });

  const headers = new Headers({
    location: tx.returnTo,
    "cache-control": "no-store",
  });
  headers.append("set-cookie", buildSessionCookieHeader(sessionToken, request));
  headers.append("set-cookie", buildClearOidcTxCookieHeader(request));
  return new Response(null, { status: 302, headers });
}
