/**
 * Structured logging helpers for UX events and API errors.
 */
export interface UxEventInput {
    event: string;
    props?: Record<string, unknown>;
    path?: string;
}
export interface ParsedUxEvent {
    event: string;
    props: Record<string, string | number | boolean | null>;
    path: string | null;
}
export type ParseUxEventResult = {
    ok: true;
    value: ParsedUxEvent;
} | {
    ok: false;
    error: string;
};
/**
 * Validate a raw UX event body.
 * Accepts `{ event, props?, path? }` with safe string lengths and no PII keys.
 */
export declare function parseUxEventBody(raw: unknown): ParseUxEventResult;
export interface LogUxEventArgs {
    event: string;
    props?: Record<string, unknown>;
    path?: string;
    gitSha?: string;
}
/**
 * Log a structured UX event as a single JSON line.
 */
export declare function logUxEvent(args: LogUxEventArgs): void;
export interface LogApiErrorArgs {
    route: string;
    method?: string;
    status: number;
    code?: string;
    message?: string;
    gitSha?: string;
}
/**
 * Log a structured API error as a single JSON line (safely truncated).
 */
export declare function logApiError(args: LogApiErrorArgs): void;
//# sourceMappingURL=logging.d.ts.map