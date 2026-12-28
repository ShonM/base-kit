/**
 * Health-check payload helpers for Workers services.
 */
export interface HealthPayloadInput {
    service: string;
    domain?: string;
    gitSha?: string;
    deployedAt?: string;
    d1SchemaVersion?: string;
    extra?: Record<string, unknown>;
}
export interface HealthPayload {
    ok: true;
    service: string;
    domain: string | null;
    gitSha: string | null;
    deployedAt: string | null;
    d1SchemaVersion: string | null;
    timestamp: string;
    [key: string]: unknown;
}
export declare function buildHealthPayload(input: HealthPayloadInput): HealthPayload;
interface D1Like {
    prepare(sql: string): {
        first<T = Record<string, unknown>>(): Promise<T | null>;
    };
}
/**
 * Read the latest applied D1 migration name.
 * Returns null if the binding is missing or the migrations table is absent.
 */
export declare function readD1SchemaVersion(db?: D1Like): Promise<string | null>;
export {};
//# sourceMappingURL=health.d.ts.map