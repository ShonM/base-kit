/**
 * Cloudflare Access JWT + Service Token verification for Workers.
 *
 * Zero runtime dependencies — uses Web Crypto for RS256 JWKS verification.
 */

export interface AccessEnv {
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  CF_ACCESS_SERVICE_TOKEN_IDS?: string;
  CF_ACCESS_SERVICE_TOKEN_EMAIL?: string;
  DEV_ACCESS_EMAIL?: string;
}

export interface AccessIdentity {
  email: string;
  kind: "jwt" | "service_token" | "dev";
  commonName?: string;
}

export type AccessResult =
  | { ok: true; identity: AccessIdentity }
  | { ok: false; status: number; error: string };

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface JwtPayload {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
  email?: string;
  common_name?: string;
  sub?: string;
}

interface JwkRsa {
  kty: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

interface JwksDocument {
  keys: JwkRsa[];
}

const JWKS_TTL_MS = 60 * 60 * 1000; // 1 hour

let jwksCache: {
  teamDomain: string;
  keys: JwkRsa[];
  fetchedAt: number;
} | null = null;

let jwksInflight: Promise<JwkRsa[]> | null = null;
let jwksInflightTeam: string | null = null;

/** Reset JWKS cache between unit tests. */
export function resetJwksCacheForTests(): void {
  jwksCache = null;
  jwksInflight = null;
  jwksInflightTeam = null;
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  const base64 = padded + "=".repeat(padLength);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart<T>(part: string): T {
  const json = new TextDecoder().decode(base64UrlToUint8Array(part));
  return JSON.parse(json) as T;
}

function normalizeTeamDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

function expectedIssuer(teamDomain: string): string {
  return `https://${normalizeTeamDomain(teamDomain)}`;
}

function jwksUrl(teamDomain: string): string {
  return `https://${normalizeTeamDomain(teamDomain)}/cdn-cgi/access/certs`;
}

async function fetchJwks(teamDomain: string): Promise<JwkRsa[]> {
  const now = Date.now();
  if (
    jwksCache &&
    jwksCache.teamDomain === teamDomain &&
    now - jwksCache.fetchedAt < JWKS_TTL_MS
  ) {
    return jwksCache.keys;
  }

  if (jwksInflight && jwksInflightTeam === teamDomain) {
    return jwksInflight;
  }

  jwksInflightTeam = teamDomain;
  jwksInflight = (async () => {
    const res = await fetch(jwksUrl(teamDomain));
    if (!res.ok) {
      throw new Error(`JWKS fetch failed with status ${res.status}`);
    }
    const doc = (await res.json()) as JwksDocument;
    if (!doc || !Array.isArray(doc.keys)) {
      throw new Error("JWKS response missing keys array");
    }
    jwksCache = { teamDomain, keys: doc.keys, fetchedAt: Date.now() };
    return doc.keys;
  })();

  try {
    return await jwksInflight;
  } finally {
    jwksInflight = null;
    jwksInflightTeam = null;
  }
}

function audMatches(aud: string | string[] | undefined, expected: string): boolean {
  if (aud === undefined) return false;
  if (typeof aud === "string") return aud === expected;
  return aud.includes(expected);
}

function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) {
    let diff = aBytes.length ^ bBytes.length;
    for (let i = 0; i < aBytes.length; i++) {
      diff |= aBytes[i]! ^ (bBytes[i % Math.max(bBytes.length, 1)] ?? 0);
    }
    void diff;
    return false;
  }
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i]! ^ bBytes[i]!;
  }
  return diff === 0;
}

/**
 * Map a Service Token `common_name` (client id) to an allowlisted email.
 * Fail-closed: both env vars must be set and the id must match exactly.
 */
export function resolveServiceTokenEmail(
  commonName: string | undefined,
  env: AccessEnv,
): string | null {
  if (!commonName) return null;
  const idsRaw = env.CF_ACCESS_SERVICE_TOKEN_IDS?.trim();
  const email = env.CF_ACCESS_SERVICE_TOKEN_EMAIL?.trim();
  if (!idsRaw || !email) return null;

  const allowedIds = idsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const id of allowedIds) {
    if (timingSafeEqualString(id, commonName)) {
      return email;
    }
  }
  return null;
}

async function importRsaKey(jwk: JwkRsa): Promise<CryptoKey> {
  if (jwk.kty !== "RSA" || !jwk.n || !jwk.e) {
    throw new Error("Unsupported JWK for RS256");
  }
  return crypto.subtle.importKey(
    "jwk",
    {
      kty: "RSA",
      n: jwk.n,
      e: jwk.e,
      alg: "RS256",
      ext: true,
      key_ops: ["verify"],
    },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

/**
 * Verify a Cloudflare Access JWT (RS256) against the team's JWKS.
 */
export async function verifyCloudflareAccessJwt(
  token: string,
  env: AccessEnv,
): Promise<AccessResult> {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  const aud = env.CF_ACCESS_AUD?.trim();
  if (!teamDomain || !aud) {
    return { ok: false, status: 401, error: "Access configuration missing" };
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: "Malformed JWT" };
  }

  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  let header: JwtHeader;
  let payload: JwtPayload;
  try {
    header = decodeJwtPart<JwtHeader>(headerB64);
    payload = decodeJwtPart<JwtPayload>(payloadB64);
  } catch {
    return { ok: false, status: 401, error: "Invalid JWT encoding" };
  }

  if (header.alg !== "RS256") {
    return { ok: false, status: 401, error: "Unsupported JWT algorithm" };
  }

  const iss = expectedIssuer(teamDomain);
  if (payload.iss !== iss) {
    return { ok: false, status: 401, error: "Invalid JWT issuer" };
  }

  if (!audMatches(payload.aud, aud)) {
    return { ok: false, status: 401, error: "Invalid JWT audience" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < nowSec) {
    return { ok: false, status: 401, error: "JWT expired" };
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec) {
    return { ok: false, status: 401, error: "JWT not yet valid" };
  }

  let keys: JwkRsa[];
  try {
    keys = await fetchJwks(teamDomain);
  } catch {
    return { ok: false, status: 401, error: "Unable to fetch JWKS" };
  }

  const candidates = header.kid
    ? keys.filter((k) => k.kid === header.kid)
    : keys;

  if (candidates.length === 0) {
    return { ok: false, status: 401, error: "No matching JWKS key" };
  }

  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlToUint8Array(signatureB64);

  let verified = false;
  for (const jwk of candidates) {
    try {
      const key = await importRsaKey(jwk);
      const ok = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        key,
        signature,
        data,
      );
      if (ok) {
        verified = true;
        break;
      }
    } catch {
      // try next key
    }
  }

  if (!verified) {
    return { ok: false, status: 401, error: "JWT signature invalid" };
  }

  // Service token JWTs carry common_name instead of (or in addition to) email.
  if (payload.common_name) {
    const mapped = resolveServiceTokenEmail(payload.common_name, env);
    if (!mapped) {
      return {
        ok: false,
        status: 403,
        error: "Service token not allowlisted",
      };
    }
    return {
      ok: true,
      identity: {
        email: mapped,
        kind: "service_token",
        commonName: payload.common_name,
      },
    };
  }

  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  if (!email) {
    return { ok: false, status: 401, error: "JWT missing email claim" };
  }

  return {
    ok: true,
    identity: { email, kind: "jwt" },
  };
}

/**
 * Authenticate an incoming request via Cloudflare Access JWT header,
 * with an optional local-dev bypass when Access is not configured.
 */
export async function authenticateAccessRequest(
  request: Request,
  env: AccessEnv,
): Promise<AccessResult> {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  const aud = env.CF_ACCESS_AUD?.trim();
  const devEmail = env.DEV_ACCESS_EMAIL?.trim();

  // Local dev bypass: only when Access is unset and a dev email is provided.
  if (!teamDomain && !aud) {
    if (devEmail) {
      return {
        ok: true,
        identity: { email: devEmail, kind: "dev" },
      };
    }
    return {
      ok: false,
      status: 401,
      error: "Access not configured and DEV_ACCESS_EMAIL unset",
    };
  }

  if (!teamDomain || !aud) {
    return {
      ok: false,
      status: 401,
      error: "Incomplete Access configuration",
    };
  }

  const token =
    request.headers.get("Cf-Access-Jwt-Assertion") ??
    request.headers.get("cf-access-jwt-assertion");

  if (!token) {
    return { ok: false, status: 401, error: "Missing Access JWT" };
  }

  return verifyCloudflareAccessJwt(token, env);
}
