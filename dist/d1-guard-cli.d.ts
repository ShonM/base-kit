#!/usr/bin/env node
/**
 * CLI: shonm-d1-guard [dir] [--allow-missing] [--help]
 */
export declare function printHelp(out?: {
    log: (...args: unknown[]) => void;
}): void;
export declare function runD1GuardCli(argv: string[], io?: {
    log?: (...args: unknown[]) => void;
    error?: (...args: unknown[]) => void;
}): Promise<number>;
//# sourceMappingURL=d1-guard-cli.d.ts.map