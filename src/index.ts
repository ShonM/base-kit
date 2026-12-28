/**
 * @shonm/base-kit — Cloudflare Workers platform utilities.
 */

export {
  authenticateAccessRequest,
  verifyCloudflareAccessJwt,
  resolveServiceTokenEmail,
  resetJwksCacheForTests,
  type AccessEnv,
  type AccessIdentity,
  type AccessResult,
} from "./access.js";

export {
  validateMcpTools,
  validateMcpToolResult,
  type McpActor,
  type McpToolAnnotations,
  type McpToolDef,
  type McpContentBlock,
  type McpToolResult,
  type AppMcpProviderRpc,
} from "./mcp.js";

export {
  buildHealthPayload,
  readD1SchemaVersion,
  type HealthPayloadInput,
  type HealthPayload,
} from "./health.js";

export {
  parseUxEventBody,
  logUxEvent,
  logApiError,
  type UxEventInput,
  type ParsedUxEvent,
  type ParseUxEventResult,
  type LogUxEventArgs,
  type LogApiErrorArgs,
} from "./logging.js";

export {
  lintSqlMigration,
  lintMigrationsDir,
  type LintFinding,
} from "./d1-guard.js";
