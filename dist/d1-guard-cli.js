#!/usr/bin/env node
/**
 * CLI: shonm-d1-guard [dir] [--allow-missing] [--help]
 */
import { lintMigrationsDir } from "./d1-guard.js";
export function printHelp(out = console) {
    out.log(`Usage: shonm-d1-guard [dir] [--allow-missing] [--help]

Lint D1 SQL migration files for destructive statements
(DROP TABLE, DROP COLUMN, TRUNCATE, ALTER TABLE ... RENAME).

Arguments:
  dir               Migrations directory (default: migrations)

Options:
  --allow-missing   Exit 0 if the directory does not exist
  --help            Show this help message

Opt out of a check with \`-- allow-destructive\` in a SQL comment
(file header or immediately preceding a statement).
`);
}
export async function runD1GuardCli(argv, io = {}) {
    const log = io.log ?? console.log.bind(console);
    const error = io.error ?? console.error.bind(console);
    const args = argv.slice(2);
    let dir = "migrations";
    let allowMissing = false;
    for (const arg of args) {
        if (arg === "--help" || arg === "-h") {
            printHelp({ log });
            return 0;
        }
        if (arg === "--allow-missing") {
            allowMissing = true;
            continue;
        }
        if (arg.startsWith("-")) {
            error(`Unknown option: ${arg}`);
            printHelp({ log });
            return 2;
        }
        dir = arg;
    }
    let findings;
    try {
        findings = await lintMigrationsDir(dir);
    }
    catch (err) {
        const code = err.code;
        if (code === "ENOENT") {
            if (allowMissing) {
                log(`Migrations directory missing (allowed): ${dir}`);
                return 0;
            }
            error(`Migrations directory not found: ${dir}`);
            return 1;
        }
        error(err instanceof Error ? err.message : String(err));
        return 1;
    }
    if (findings.length === 0) {
        log(`OK: no destructive SQL in ${dir}`);
        return 0;
    }
    for (const f of findings) {
        error(`${f.file}:${f.line}: ${f.message}`);
        error(`  ${f.statement}`);
    }
    error(`Found ${findings.length} destructive statement(s).`);
    return 1;
}
const isDirect = process.argv[1] &&
    (process.argv[1].endsWith("d1-guard-cli.js") ||
        process.argv[1].endsWith("d1-guard-cli.ts") ||
        process.argv[1].includes("shonm-d1-guard"));
if (isDirect) {
    const exitCode = await runD1GuardCli(process.argv);
    process.exit(exitCode);
}
//# sourceMappingURL=d1-guard-cli.js.map