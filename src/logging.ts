/**
 * Structured logging helpers for UX events and API errors.
 */

const MAX_EVENT_LEN = 128;
const MAX_PATH_LEN = 512;
const MAX_PROP_KEY_LEN = 64;
const MAX_PROP_VALUE_LEN = 256;
const MAX_PROPS = 32;
const MAX_MESSAGE_LEN = 512;
const MAX_CODE_LEN = 64;
const MAX_ROUTE_LEN = 256;
const MAX_METHOD_LEN = 16;

/** Keys that look like PII and must not appear in UX event props. */
const PII_KEY_PATTERN =
  /^(email|e-?mail|password|passwd|secret|token|ssn|phone|address|name|first_?name|last_?name|full_?name|dob|date_of_birth|ip|user_?id|authorization)$/i;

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

export type ParseUxEventResult =
  | { ok: true; value: ParsedUxEvent }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, max);
}

/**
 * Validate a raw UX event body.
 * Accepts `{ event, props?, path? }` with safe string lengths and no PII keys.
 */
export function parseUxEventBody(raw: unknown): ParseUxEventResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "body must be a plain object" };
  }

  if (typeof raw.event !== "string" || raw.event.trim().length === 0) {
    return { ok: false, error: "event must be a non-empty string" };
  }

  const event = raw.event.trim();
  if (event.length > MAX_EVENT_LEN) {
    return { ok: false, error: `event exceeds ${MAX_EVENT_LEN} characters` };
  }

  let path: string | null = null;
  if (raw.path !== undefined) {
    if (typeof raw.path !== "string") {
      return { ok: false, error: "path must be a string" };
    }
    if (raw.path.length > MAX_PATH_LEN) {
      return { ok: false, error: `path exceeds ${MAX_PATH_LEN} characters` };
    }
    path = raw.path;
  }

  const props: Record<string, string | number | boolean | null> = {};
  if (raw.props !== undefined) {
    if (!isPlainObject(raw.props)) {
      return { ok: false, error: "props must be a plain object" };
    }
    const keys = Object.keys(raw.props);
    if (keys.length > MAX_PROPS) {
      return { ok: false, error: `props exceeds ${MAX_PROPS} keys` };
    }
    for (const key of keys) {
      if (key.length === 0 || key.length > MAX_PROP_KEY_LEN) {
        return {
          ok: false,
          error: `props key length must be 1–${MAX_PROP_KEY_LEN}`,
        };
      }
      if (PII_KEY_PATTERN.test(key)) {
        return { ok: false, error: `props key "${key}" looks like PII` };
      }
      const value = raw.props[key];
      if (
        value !== null &&
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        return {
          ok: false,
          error: `props.${key}: must be string, number, boolean, or null`,
        };
      }
      if (typeof value === "string" && value.length > MAX_PROP_VALUE_LEN) {
        return {
          ok: false,
          error: `props.${key}: exceeds ${MAX_PROP_VALUE_LEN} characters`,
        };
      }
      if (typeof value === "number" && !Number.isFinite(value)) {
        return { ok: false, error: `props.${key}: must be a finite number` };
      }
      props[key] = value;
    }
  }

  return { ok: true, value: { event, props, path } };
}

export interface LogUxEventArgs {
  event: string;
  props?: Record<string, unknown>;
  path?: string;
  gitSha?: string;
}

/**
 * Log a structured UX event as a single JSON line.
 */
export function logUxEvent(args: LogUxEventArgs): void {
  const payload = {
    type: "ux_event" as const,
    event: truncate(String(args.event ?? ""), MAX_EVENT_LEN),
    props: args.props ?? {},
    path: args.path != null ? truncate(String(args.path), MAX_PATH_LEN) : null,
    gitSha: args.gitSha ?? null,
    ts: new Date().toISOString(),
  };
  console.log(JSON.stringify(payload));
}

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
export function logApiError(args: LogApiErrorArgs): void {
  const payload = {
    type: "api_error" as const,
    route: truncate(String(args.route ?? ""), MAX_ROUTE_LEN),
    method:
      args.method != null
        ? truncate(String(args.method), MAX_METHOD_LEN)
        : null,
    status: Number(args.status),
    code:
      args.code != null ? truncate(String(args.code), MAX_CODE_LEN) : null,
    message:
      args.message != null
        ? truncate(String(args.message), MAX_MESSAGE_LEN)
        : null,
    gitSha: args.gitSha ?? null,
    ts: new Date().toISOString(),
  };
  console.log(JSON.stringify(payload));
}
