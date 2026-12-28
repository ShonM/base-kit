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

export function buildHealthPayload(input: HealthPayloadInput): HealthPayload {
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

interface D1Like {
  prepare(sql: string): {
    first<T = Record<string, unknown>>(): Promise<T | null>;
  };
}

/**
 * Read the latest applied D1 migration name.
 * Returns null if the binding is missing or the migrations table is absent.
 */
export async function readD1SchemaVersion(
  db?: D1Like,
): Promise<string | null> {
  if (!db) return null;
  try {
    const row = await db
      .prepare(
        "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1",
      )
      .first<{ name: string }>();
    if (!row || typeof row.name !== "string") return null;
    return row.name;
  } catch {
    return null;
  }
}
