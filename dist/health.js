/**
 * Health-check payload helpers for Workers services.
 */
export function buildHealthPayload(input) {
    const { service, domain, gitSha, deployedAt, d1SchemaVersion, extra } = input;
    return {
        ok: true,
        service,
        domain: domain ?? null,
        gitSha: gitSha ?? null,
        deployedAt: deployedAt ?? null,
        d1SchemaVersion: d1SchemaVersion ?? null,
        timestamp: new Date().toISOString(),
        ...(extra ?? {}),
    };
}
/**
 * Read the latest applied D1 migration name.
 * Returns null if the binding is missing or the migrations table is absent.
 */
export async function readD1SchemaVersion(db) {
    if (!db)
        return null;
    try {
        const row = await db
            .prepare("SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1")
            .first();
        if (!row || typeof row.name !== "string")
            return null;
        return row.name;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=health.js.map