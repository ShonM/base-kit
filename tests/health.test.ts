import { describe, expect, it, vi } from "vitest";
import { buildHealthPayload, readD1SchemaVersion } from "../src/health.js";

describe("buildHealthPayload", () => {
  it("fills nulls for optional fields and includes timestamp", () => {
    const payload = buildHealthPayload({ service: "api" });
    expect(payload.ok).toBe(true);
    expect(payload.service).toBe("api");
    expect(payload.domain).toBeNull();
    expect(payload.gitSha).toBeNull();
    expect(payload.deployedAt).toBeNull();
    expect(payload.d1SchemaVersion).toBeNull();
    expect(typeof payload.timestamp).toBe("string");
    expect(() => new Date(payload.timestamp)).not.toThrow();
  });

  it("merges extra fields", () => {
    const payload = buildHealthPayload({
      service: "api",
      domain: "example.com",
      gitSha: "abc123",
      deployedAt: "2026-01-01T00:00:00.000Z",
      d1SchemaVersion: "0001_init.sql",
      extra: { region: "wnam" },
    });
    expect(payload.domain).toBe("example.com");
    expect(payload.gitSha).toBe("abc123");
    expect(payload.region).toBe("wnam");
  });
});

describe("readD1SchemaVersion", () => {
  it("returns null when db is unbound", async () => {
    expect(await readD1SchemaVersion()).toBeNull();
    expect(await readD1SchemaVersion(undefined)).toBeNull();
  });

  it("returns the latest migration name", async () => {
    const db = {
      prepare: vi.fn(() => ({
        first: vi.fn(async () => ({ name: "0002_add_users.sql" })),
      })),
    };
    expect(await readD1SchemaVersion(db)).toBe("0002_add_users.sql");
    expect(db.prepare).toHaveBeenCalledWith(
      "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1",
    );
  });

  it("returns null when the table is missing or query fails", async () => {
    const db = {
      prepare: () => ({
        first: async () => {
          throw new Error("no such table: d1_migrations");
        },
      }),
    };
    expect(await readD1SchemaVersion(db)).toBeNull();
  });

  it("returns null when row is empty", async () => {
    const db = {
      prepare: () => ({
        first: async () => null,
      }),
    };
    expect(await readD1SchemaVersion(db)).toBeNull();
  });
});
