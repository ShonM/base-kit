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
export type AccessResult = {
    ok: true;
    identity: AccessIdentity;
} | {
    ok: false;
    status: number;
    error: string;
};
/** Reset JWKS cache between unit tests. */
export declare function resetJwksCacheForTests(): void;
/**
 * Map a Service Token `common_name` (client id) to an allowlisted email.
 * Fail-closed: both env vars must be set and the id must match exactly.
 */
export declare function resolveServiceTokenEmail(commonName: string | undefined, env: AccessEnv): string | null;
/**
 * Verify a Cloudflare Access JWT (RS256) against the team's JWKS.
 */
export declare function verifyCloudflareAccessJwt(token: string, env: AccessEnv): Promise<AccessResult>;
/**
 * Authenticate an incoming request via Cloudflare Access JWT header,
 * with an optional local-dev bypass when Access is not configured.
 */
export declare function authenticateAccessRequest(request: Request, env: AccessEnv): Promise<AccessResult>;
//# sourceMappingURL=access.d.ts.map