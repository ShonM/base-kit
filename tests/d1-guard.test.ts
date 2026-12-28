import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lintMigrationsDir, lintSqlMigration } from "../src/d1-guard.js";
import { runD1GuardCli } from "../src/d1-guard-cli.js";

describe("lintSqlMigration", () => {
  it("allows safe migrations", () => {
    const sql = `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL
      );
      CREATE INDEX idx_users_email ON users(email);
    `;
    expect(lintSqlMigration(sql, "0001_init.sql")).toEqual([]);
  });

  it("flags DROP TABLE, DROP COLUMN, TRUNCATE, and RENAME", () => {
    expect(
      lintSqlMigration("DROP TABLE users;", "a.sql").map((f) => f.message),
    ).toEqual(["Destructive SQL detected: DROP TABLE"]);

    expect(
      lintSqlMigration(
        "ALTER TABLE users DROP COLUMN email;",
        "b.sql",
      ).some((f) => f.message.includes("DROP COLUMN")),
    ).toBe(true);

    expect(
      lintSqlMigration("TRUNCATE users;", "c.sql").some((f) =>
        f.message.includes("TRUNCATE"),
      ),
    ).toBe(true);

    expect(
      lintSqlMigration(
        "ALTER TABLE users RENAME TO people;",
        "d.sql",
      ).some((f) => f.message.includes("RENAME")),
    ).toBe(true);
  });

  it("ignores destructive keywords inside comments", () => {
    const sql = `
      -- historically we used DROP TABLE here
      /* ALTER TABLE users RENAME TO x */
      CREATE TABLE users (id INTEGER PRIMARY KEY);
    `;
    expect(lintSqlMigration(sql, "safe.sql")).toEqual([]);
  });

  it("honors file-level -- allow-destructive", () => {
    const sql = `
      -- allow-destructive
      DROP TABLE legacy;
    `;
    expect(lintSqlMigration(sql, "legacy.sql")).toEqual([]);
  });

  it("honors statement-level -- allow-destructive", () => {
    const sql = `
      CREATE TABLE keep (id INTEGER);
      -- allow-destructive
      DROP TABLE legacy;
      DROP TABLE still_bad;
    `;
    const findings = lintSqlMigration(sql, "mixed.sql");
    expect(findings).toHaveLength(1);
    expect(findings[0]?.statement).toMatch(/still_bad/i);
  });
});

describe("lintMigrationsDir", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    for (const d of dirs.splice(0)) {
      await rm(d, { recursive: true, force: true });
    }
  });

  it("scans *.sql files in sorted order", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "d1-guard-"));
    dirs.push(dir);
    await writeFile(path.join(dir, "0002_drop.sql"), "DROP TABLE x;\n");
    await writeFile(
      path.join(dir, "0001_init.sql"),
      "CREATE TABLE x (id INTEGER);\n",
    );
    const findings = await lintMigrationsDir(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.file).toBe("0002_drop.sql");
  });

  it("throws ENOENT for missing directories", async () => {
    await expect(
      lintMigrationsDir(path.join(tmpdir(), "missing-migrations-xyz")),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("shonm-d1-guard CLI", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    for (const d of dirs.splice(0)) {
      await rm(d, { recursive: true, force: true });
    }
  });

  it("prints help and exits 0", async () => {
    const logs: string[] = [];
    const code = await runD1GuardCli(["node", "shonm-d1-guard", "--help"], {
      log: (...args) => logs.push(args.map(String).join(" ")),
    });
    expect(code).toBe(0);
    expect(logs.join("\n")).toMatch(/Usage: shonm-d1-guard/);
  });

  it("exits 0 for clean migrations", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "d1-cli-"));
    dirs.push(dir);
    await writeFile(
      path.join(dir, "0001_init.sql"),
      "CREATE TABLE t (id INTEGER PRIMARY KEY);\n",
    );
    const logs: string[] = [];
    const code = await runD1GuardCli(["node", "shonm-d1-guard", dir], {
      log: (...args) => logs.push(args.map(String).join(" ")),
    });
    expect(code).toBe(0);
    expect(logs.join("\n")).toMatch(/OK/);
  });

  it("exits 1 for destructive migrations", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "d1-cli-"));
    dirs.push(dir);
    await writeFile(path.join(dir, "0001_drop.sql"), "DROP TABLE t;\n");
    const errors: string[] = [];
    const code = await runD1GuardCli(["node", "shonm-d1-guard", dir], {
      error: (...args) => errors.push(args.map(String).join(" ")),
    });
    expect(code).toBe(1);
    expect(errors.join("\n")).toMatch(/DROP TABLE/);
  });

  it("supports --allow-missing", async () => {
    const missing = path.join(tmpdir(), `no-migrations-${Date.now()}`);
    const denied = await runD1GuardCli(["node", "shonm-d1-guard", missing], {
      error: vi.fn(),
    });
    expect(denied).toBe(1);

    const logs: string[] = [];
    const allowed = await runD1GuardCli(
      ["node", "shonm-d1-guard", missing, "--allow-missing"],
      { log: (...args) => logs.push(args.map(String).join(" ")) },
    );
    expect(allowed).toBe(0);
    expect(logs.join("\n")).toMatch(/missing \(allowed\)/);
  });

  it("smoke-runs the built bin when dist exists", () => {
    const root = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
    );
    const cliJs = path.join(root, "dist", "d1-guard-cli.js");
    if (!existsSync(cliJs)) {
      return; // build step commits dist; optional when testing source only
    }
    const result = spawnSync(process.execPath, [cliJs, "--help"], {
      encoding: "utf8",
      cwd: root,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Usage: shonm-d1-guard/);
  });
});
