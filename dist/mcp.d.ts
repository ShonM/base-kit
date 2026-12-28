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
export type McpContentBlock = {
    type: "text";
    text: string;
} | {
    type: "image";
    data: string;
    mimeType: string;
} | {
    type: "resource";
    uri: string;
    mimeType?: string;
    text?: string;
};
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
    callTool(name: string, args: Record<string, unknown>, actor: McpActor): Promise<McpToolResult>;
}
/**
 * Validate an array of MCP tool definitions.
 * Returns an array of error strings; empty means valid.
 */
export declare function validateMcpTools(tools: McpToolDef[]): string[];
/**
 * Validate an MCP tool call result.
 * Returns an array of error strings; empty means valid.
 */
export declare function validateMcpToolResult(result: McpToolResult): string[];
//# sourceMappingURL=mcp.d.ts.map