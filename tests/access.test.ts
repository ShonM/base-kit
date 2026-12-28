import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authenticateAccessRequest,
  resetJwksCacheForTests,
  resolveServiceTokenEmail,
  verifyCloudflareAccessJwt,
  type AccessEnv,
} from "../src/access.js";

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  let bytes: Uint8Array;
  if (typeof data === "string") {
    bytes = new TextEncoder().encode(data);
  } else if (data instanceof Uint8Array) {
    bytes = data;
  } else {
    bytes = new Uint8Array(data);
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function generateRsaKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
}

async function publicJwk(key: CryptoKey, kid: string) {
  const jwk = await crypto.subtle.exportKey("jwk", key);
  return { ...jwk, kid, alg: "RS256", use: "sig" };
}

async function signJwt(
  privateKey: CryptoKey,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${h}.${p}`);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, data);
  return `${h}.${p}.${b64url(sig)}`;
}

const TEAM = "example.cloudflareaccess.com";
const AUD = "test-audience-uuid";

describe("resolveServiceTokenEmail", () => {
  it("returns null when allowlist env is missing (fail-closed)", () => {
    expect(resolveServiceTokenEmail("client-id", {})).toBeNull();
    expect(
      resolveServiceTokenEmail("client-id", {
        CF_ACCESS_SERVICE_TOKEN_IDS: "client-id",
      }),
    ).toBeNull();
    expect(
      resolveServiceTokenEmail("client-id", {
        CF_ACCESS_SERVICE_TOKEN_EMAIL: "svc@example.com",
      }),
    ).toBeNull();
  });

  it("maps an allowlisted common_name to the configured email", () => {
    const env: AccessEnv = {
      CF_ACCESS_SERVICE_TOKEN_IDS: "abc, def",
      CF_ACCESS_SERVICE_TOKEN_EMAIL: "svc@example.com",
    };
    expect(resolveServiceTokenEmail("def", env)).toBe("svc@example.com");
    expect(resolveServiceTokenEmail("nope", env)).toBeNull();
    expect(resolveServiceTokenEmail(undefined, env)).toBeNull();
  });
});

describe("authenticateAccessRequest / verifyCloudflareAccessJwt", () => {
  let keyPair: CryptoKeyPair;
  let kid: string;

  beforeEach(async () => {
    resetJwksCacheForTests();
    keyPair = await generateRsaKeyPair();
    kid = "test-kid-1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const key = await publicJwk(keyPair.publicKey, kid);
        return new Response(JSON.stringify({ keys: [key] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => {
    resetJwksCacheForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("allows local dev bypass when DEV_ACCESS_EMAIL is set and Access is unset", async () => {
    const req = new Request("https://example.com/");
    const result = await authenticateAccessRequest(req, {
      DEV_ACCESS_EMAIL: "dev@example.com",
    });
    expect(result).toEqual({
      ok: true,
      identity: { email: "dev@example.com", kind: "dev" },
    });
  });

  it("rejects when Access is unset and DEV_ACCESS_EMAIL is missing", async () => {
    const req = new Request("https://example.com/");
    const result = await authenticateAccessRequest(req, {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("does not allow DEV_ACCESS_EMAIL when Access is configured", async () => {
    const req = new Request("https://example.com/");
    const result = await authenticateAccessRequest(req, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
      DEV_ACCESS_EMAIL: "dev@example.com",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Missing Access JWT/i);
  });

  it("verifies a valid Access JWT", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid, typ: "JWT" },
      {
        aud: AUD,
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now + 3600,
        nbf: now - 10,
      },
    );

    const result = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
    });

    expect(result).toEqual({
      ok: true,
      identity: { email: "user@example.com", kind: "jwt" },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("deduplicates in-flight JWKS fetches", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    let fetchCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        fetchCount += 1;
        return fetchPromise;
      }),
    );

    const now = Math.floor(Date.now() / 1000);
    const makeToken = () =>
      signJwt(
        keyPair.privateKey,
        { alg: "RS256", kid, typ: "JWT" },
        {
          aud: AUD,
          iss: `https://${TEAM}`,
          email: "user@example.com",
          exp: now + 3600,
        },
      );

    const t1 = await makeToken();
    const t2 = await makeToken();
    const env = { CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: AUD };

    const p1 = verifyCloudflareAccessJwt(t1, env);
    const p2 = verifyCloudflareAccessJwt(t2, env);

    const key = await publicJwk(keyPair.publicKey, kid);
    resolveFetch(
      new Response(JSON.stringify({ keys: [key] }), { status: 200 }),
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(fetchCount).toBe(1);
  });

  it("rejects expired tokens", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: AUD,
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now - 10,
      },
    );
    const result = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/expired/i);
  });

  it("rejects wrong audience and issuer", async () => {
    const now = Math.floor(Date.now() / 1000);
    const badAud = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: "other",
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now + 60,
      },
    );
    const badIss = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: AUD,
        iss: "https://evil.example.com",
        email: "user@example.com",
        exp: now + 60,
      },
    );
    const env = { CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: AUD };
    expect((await verifyCloudflareAccessJwt(badAud, env)).ok).toBe(false);
    expect((await verifyCloudflareAccessJwt(badIss, env)).ok).toBe(false);
  });

  it("rejects nbf in the future", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: AUD,
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now + 3600,
        nbf: now + 600,
      },
    );
    const result = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
    });
    expect(result.ok).toBe(false);
  });

  it("maps service token JWT via common_name allowlist", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: AUD,
        iss: `https://${TEAM}`,
        common_name: "st-client-id",
        exp: now + 3600,
      },
    );
    const ok = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
      CF_ACCESS_SERVICE_TOKEN_IDS: "st-client-id",
      CF_ACCESS_SERVICE_TOKEN_EMAIL: "bot@example.com",
    });
    expect(ok).toEqual({
      ok: true,
      identity: {
        email: "bot@example.com",
        kind: "service_token",
        commonName: "st-client-id",
      },
    });

    const denied = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.status).toBe(403);
  });

  it("reads JWT from Cf-Access-Jwt-Assertion header", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      keyPair.privateKey,
      { alg: "RS256", kid },
      {
        aud: [AUD, "other"],
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now + 3600,
      },
    );
    const req = new Request("https://example.com/api", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });
    const result = await authenticateAccessRequest(req, {
      CF_ACCESS_TEAM_DOMAIN: `https://${TEAM}/`,
      CF_ACCESS_AUD: AUD,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects invalid signatures", async () => {
    const other = await generateRsaKeyPair();
    const now = Math.floor(Date.now() / 1000);
    const token = await signJwt(
      other.privateKey,
      { alg: "RS256", kid },
      {
        aud: AUD,
        iss: `https://${TEAM}`,
        email: "user@example.com",
        exp: now + 3600,
      },
    );
    const result = await verifyCloudflareAccessJwt(token, {
      CF_ACCESS_TEAM_DOMAIN: TEAM,
      CF_ACCESS_AUD: AUD,
    });
    expect(result.ok).toBe(false);
  });
});
