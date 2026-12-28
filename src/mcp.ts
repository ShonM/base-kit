/**
 * Shared MCP (Model Context Protocol) contract types and validators.
 */

export interface McpActor {
  email: string;
  kind?: string;
}

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    [key: string]: unknown;
  };
  annotations?: McpToolAnnotations;
}

export type McpContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource"; uri: string; mimeType?: string; text?: string };

export interface McpToolResult {
  content: McpContentBlock[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

/**
 * RPC surface expected from an app-level MCP provider Durable Object / stub.
 */
export interface AppMcpProviderRpc {
  listTools(): Promise<McpToolDef[]>;
  callTool(
    name: string,
    args: Record<string, unknown>,
    actor: McpActor,
  ): Promise<McpToolResult>;
}

const SNAKE_CASE_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

const ANNOTATION_KEYS = [
  "readOnlyHint",
  "destructiveHint",
  "idempotentHint",
  "openWorldHint",
] as const;

/**
 * Validate an array of MCP tool definitions.
 * Returns an array of error strings; empty means valid.
 */
export function validateMcpTools(tools: McpToolDef[]): string[] {
  const errors: string[] = [];

  if (!Array.isArray(tools)) {
    return ["tools must be an array"];
  }

  const seen = new Set<string>();

  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    const prefix = `tools[${i}]`;

    if (!tool || typeof tool !== "object") {
      errors.push(`${prefix}: must be an object`);
      continue;
    }

    if (typeof tool.name !== "string" || tool.name.length === 0) {
      errors.push(`${prefix}.name: must be a non-empty string`);
    } else if (!SNAKE_CASE_NAME.test(tool.name)) {
      errors.push(
        `${prefix}.name: must be non-empty snake_case (got "${tool.name}")`,
      );
    } else if (seen.has(tool.name)) {
      errors.push(`${prefix}.name: duplicate tool name "${tool.name}"`);
    } else {
      seen.add(tool.name);
    }

    if (typeof tool.description !== "string" || tool.description.length === 0) {
      errors.push(`${prefix}.description: must be a non-empty string`);
    }

    if (
      !tool.inputSchema ||
      typeof tool.inputSchema !== "object" ||
      tool.inputSchema.type !== "object"
    ) {
      errors.push(`${prefix}.inputSchema.type: must be "object"`);
    }

    if (tool.annotations !== undefined) {
      if (
        tool.annotations === null ||
        typeof tool.annotations !== "object" ||
        Array.isArray(tool.annotations)
      ) {
        errors.push(`${prefix}.annotations: must be a plain object`);
      } else {
        for (const key of ANNOTATION_KEYS) {
          const value = tool.annotations[key];
          if (value !== undefined && typeof value !== "boolean") {
            errors.push(`${prefix}.annotations.${key}: must be a boolean`);
          }
        }
      }
    }
  }

  return errors;
}

/**
 * Validate an MCP tool call result.
 * Returns an array of error strings; empty means valid.
 */
export function validateMcpToolResult(result: McpToolResult): string[] {
  const errors: string[] = [];

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return ["result must be an object"];
  }

  if (!Array.isArray(result.content)) {
    errors.push("content must be an array");
  } else {
    for (let i = 0; i < result.content.length; i++) {
      const block = result.content[i];
      const prefix = `content[${i}]`;
      if (!block || typeof block !== "object") {
        errors.push(`${prefix}: must be an object`);
        continue;
      }
      if (typeof (block as { type?: unknown }).type !== "string") {
        errors.push(`${prefix}.type: must be a string`);
        continue;
      }
      const type = (block as { type: string }).type;
      if (type === "text") {
        if (typeof (block as { text?: unknown }).text !== "string") {
          errors.push(`${prefix}.text: must be a string`);
        }
      } else if (type === "image") {
        if (typeof (block as { data?: unknown }).data !== "string") {
          errors.push(`${prefix}.data: must be a string`);
        }
        if (typeof (block as { mimeType?: unknown }).mimeType !== "string") {
          errors.push(`${prefix}.mimeType: must be a string`);
        }
      } else if (type === "resource") {
        if (typeof (block as { uri?: unknown }).uri !== "string") {
          errors.push(`${prefix}.uri: must be a string`);
        }
      } else {
        errors.push(`${prefix}.type: unsupported content type "${type}"`);
      }
    }
  }

  if (result.isError !== undefined && typeof result.isError !== "boolean") {
    errors.push("isError must be a boolean");
  }

  if (
    result.structuredContent !== undefined &&
    (result.structuredContent === null ||
      typeof result.structuredContent !== "object" ||
      Array.isArray(result.structuredContent))
  ) {
    errors.push("structuredContent must be a plain object");
  }

  return errors;
}
