/**
 * Lint D1 SQL migrations for destructive statements.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
const DESTRUCTIVE_PATTERNS = [
    { pattern: /\bDROP\s+TABLE\b/i, label: "DROP TABLE" },
    { pattern: /\bDROP\s+COLUMN\b/i, label: "DROP COLUMN" },
    { pattern: /\bTRUNCATE\b/i, label: "TRUNCATE" },
    {
        pattern: /\bALTER\s+TABLE\b[\s\S]*?\bRENAME\b/i,
        label: "ALTER TABLE ... RENAME",
    },
];
/**
 * Strip SQL line (`--`) and block (`/* ... *\/`) comments, preserving newlines
 * so reported line numbers stay accurate. Record lines that contain
 * `-- allow-destructive`.
 */
function stripCommentsPreservingLines(sql) {
    const allowLines = new Set();
    const out = [];
    let i = 0;
    let line = 1;
    let inBlock = false;
    while (i < sql.length) {
        const ch = sql[i];
        const next = sql[i + 1];
        if (inBlock) {
            if (ch === "*" && next === "/") {
                inBlock = false;
                out.push("  ");
                i += 2;
                continue;
            }
            if (ch === "\n") {
                out.push("\n");
                line += 1;
            }
            else {
                out.push(" ");
            }
            i += 1;
            continue;
        }
        if (ch === "/" && next === "*") {
            inBlock = true;
            out.push("  ");
            i += 2;
            continue;
        }
        if (ch === "-" && next === "-") {
            let j = i + 2;
            let comment = "";
            while (j < sql.length && sql[j] !== "\n") {
                comment += sql[j];
                j += 1;
            }
            if (/\ballow-destructive\b/i.test(comment)) {
                allowLines.add(line);
            }
            out.push(" ".repeat(j - i));
            i = j;
            continue;
        }
        if (ch === "\n") {
            line += 1;
        }
        out.push(ch);
        i += 1;
    }
    return { cleaned: out.join(""), allowLines };
}
function splitStatements(cleaned) {
    const statements = [];
    let current = "";
    let startLine = 1;
    let line = 1;
    let started = false;
    for (let i = 0; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (ch === "\n")
            line += 1;
        if (!started) {
            if (/\s/.test(ch)) {
                continue;
            }
            started = true;
            startLine = line;
            current = ch;
            continue;
        }
        current += ch;
        if (ch === ";") {
            statements.push({ sql: current, startLine });
            current = "";
            started = false;
        }
    }
    if (started && current.trim().length > 0) {
        statements.push({ sql: current, startLine });
    }
    return statements;
}
function statementAllowed(startLine, allowLines, headerAllow) {
    if (headerAllow)
        return true;
    // Immediately preceding statement, or on the same line.
    if (allowLines.has(startLine) || allowLines.has(startLine - 1))
        return true;
    return false;
}
/**
 * Lint a single SQL migration string for destructive operations.
 *
 * Opt out with `-- allow-destructive` in a SQL comment:
 * - file-level: marker appears before the first statement
 * - statement-level: marker immediately precedes (or is on the same line as) the statement
 */
export function lintSqlMigration(sql, filename) {
    const { cleaned, allowLines } = stripCommentsPreservingLines(sql);
    const statements = splitStatements(cleaned);
    const firstStmtLine = statements.length > 0 ? statements[0].startLine : Number.POSITIVE_INFINITY;
    let headerAllow = false;
    for (const allowLine of allowLines) {
        if (allowLine < firstStmtLine) {
            headerAllow = true;
            break;
        }
    }
    const findings = [];
    for (const stmt of statements) {
        const trimmed = stmt.sql.trim();
        if (!trimmed || trimmed === ";")
            continue;
        if (statementAllowed(stmt.startLine, allowLines, headerAllow)) {
            continue;
        }
        for (const { pattern, label } of DESTRUCTIVE_PATTERNS) {
            if (pattern.test(stmt.sql)) {
                findings.push({
                    file: filename,
                    line: stmt.startLine,
                    message: `Destructive SQL detected: ${label}`,
                    statement: trimmed.slice(0, 200),
                });
                break;
            }
        }
    }
    return findings;
}
/**
 * Lint all `*.sql` files in a directory (sorted by name).
 */
export async function lintMigrationsDir(dirPath) {
    let entries;
    try {
        entries = await readdir(dirPath);
    }
    catch (err) {
        const code = err.code;
        if (code === "ENOENT") {
            throw Object.assign(new Error(`Migrations directory not found: ${dirPath}`), { code: "ENOENT" });
        }
        throw err;
    }
    const sqlFiles = entries
        .filter((name) => name.endsWith(".sql"))
        .sort((a, b) => a.localeCompare(b));
    const all = [];
    for (const name of sqlFiles) {
        const full = path.join(dirPath, name);
        const sql = await readFile(full, "utf8");
        all.push(...lintSqlMigration(sql, name));
    }
    return all;
}
//# sourceMappingURL=d1-guard.js.map