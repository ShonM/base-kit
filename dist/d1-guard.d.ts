/**
 * Lint D1 SQL migrations for destructive statements.
 */
export interface LintFinding {
    file: string;
    line: number;
    message: string;
    statement: string;
}
/**
 * Lint a single SQL migration string for destructive operations.
 *
 * Opt out with `-- allow-destructive` in a SQL comment:
 * - file-level: marker appears before the first statement
 * - statement-level: marker immediately precedes (or is on the same line as) the statement
 */
export declare function lintSqlMigration(sql: string, filename: string): LintFinding[];
/**
 * Lint all `*.sql` files in a directory (sorted by name).
 */
export declare function lintMigrationsDir(dirPath: string): Promise<LintFinding[]>;
//# sourceMappingURL=d1-guard.d.ts.map