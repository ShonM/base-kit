import { describe, expect, it } from "vitest";
import {
  validateMcpToolResult,
  validateMcpTools,
  type McpToolDef,
  type McpToolResult,
} from "../src/mcp.js";

const validTool: McpToolDef = {
  name: "list_items",
  description: "List items",
  inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: true, destructiveHint: false },
};

describe("validateMcpTools", () => {
  it("returns empty array for valid tools", () => {
    expect(validateMcpTools([validTool])).toEqual([]);
  });

  it("rejects non-array", () => {
    expect(validateMcpTools(null as unknown as McpToolDef[])).toContain(
      "tools must be an array",
    );
  });

  it("requires non-empty snake_case names", () => {
    const errors = validateMcpTools([
      { ...validTool, name: "" },
      { ...validTool, name: "ListItems" },
      { ...validTool, name: "list-items" },
    ]);
    expect(errors.some((e) => e.includes("non-empty"))).toBe(true);
    expect(errors.some((e) => e.includes("snake_case"))).toBe(true);
  });

  it("requires non-empty description and object inputSchema", () => {
    const errors = validateMcpTools([
      {
        name: "do_thing",
        description: "",
        inputSchema: { type: "string" },
      },
    ]);
    expect(errors.some((e) => e.includes("description"))).toBe(true);
    expect(errors.some((e) => e.includes('must be "object"'))).toBe(true);
  });

  it("detects duplicate tool names", () => {
    const errors = validateMcpTools([validTool, { ...validTool }]);
    expect(errors.some((e) => e.includes("duplicate"))).toBe(true);
  });

  it("validates annotation booleans", () => {
    const errors = validateMcpTools([
      {
        ...validTool,
        name: "bad_anno",
        annotations: { readOnlyHint: "yes" as unknown as boolean },
      },
    ]);
    expect(errors.some((e) => e.includes("readOnlyHint"))).toBe(true);
  });
});

describe("validateMcpToolResult", () => {
  it("accepts a valid text result", () => {
    const result: McpToolResult = {
      content: [{ type: "text", text: "ok" }],
      isError: false,
      structuredContent: { count: 1 },
    };
    expect(validateMcpToolResult(result)).toEqual([]);
  });

  it("validates content blocks", () => {
    expect(
      validateMcpToolResult({
        content: [{ type: "image", data: "abc", mimeType: "image/png" }],
      }),
    ).toEqual([]);

    expect(
      validateMcpToolResult({
        content: [{ type: "resource", uri: "file://x" }],
      }),
    ).toEqual([]);

    const errors = validateMcpToolResult({
      content: [{ type: "text" } as never],
    });
    expect(errors.some((e) => e.includes("text"))).toBe(true);

    const badType = validateMcpToolResult({
      content: [{ type: "audio" } as never],
    });
    expect(badType.some((e) => e.includes("unsupported"))).toBe(true);
  });

  it("rejects malformed results", () => {
    expect(validateMcpToolResult(null as unknown as McpToolResult).length).toBeGreaterThan(
      0,
    );
    expect(
      validateMcpToolResult({ content: "x" as unknown as McpToolResult["content"] })
        .length,
    ).toBeGreaterThan(0);
  });
});
