import { afterEach, describe, expect, it, vi } from "vitest";
import { logApiError, logUxEvent, parseUxEventBody } from "../src/logging.js";

describe("parseUxEventBody", () => {
  it("accepts a minimal valid body", () => {
    const result = parseUxEventBody({ event: "page_view" });
    expect(result).toEqual({
      ok: true,
      value: { event: "page_view", props: {}, path: null },
    });
  });

  it("accepts props and path with safe values", () => {
    const result = parseUxEventBody({
      event: "click",
      path: "/home",
      props: { button: "cta", count: 1, enabled: true, note: null },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.path).toBe("/home");
      expect(result.value.props.button).toBe("cta");
    }
  });

  it("rejects PII-looking prop keys", () => {
    const result = parseUxEventBody({
      event: "signup",
      props: { email: "user@example.com" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/PII/i);
  });

  it("rejects oversized fields and non-plain objects", () => {
    expect(parseUxEventBody(null).ok).toBe(false);
    expect(parseUxEventBody({ event: "" }).ok).toBe(false);
    expect(
      parseUxEventBody({ event: "x", path: "p".repeat(600) }).ok,
    ).toBe(false);
    expect(
      parseUxEventBody({ event: "x", props: [] as unknown as object }).ok,
    ).toBe(false);
    expect(
      parseUxEventBody({
        event: "x",
        props: { nested: { a: 1 } },
      }).ok,
    ).toBe(false);
  });
});

describe("logUxEvent / logApiError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs structured ux_event JSON", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logUxEvent({
      event: "page_view",
      path: "/docs",
      props: { section: "install" },
      gitSha: "deadbeef",
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line.type).toBe("ux_event");
    expect(line.event).toBe("page_view");
    expect(line.path).toBe("/docs");
    expect(line.props).toEqual({ section: "install" });
    expect(line.gitSha).toBe("deadbeef");
    expect(typeof line.ts).toBe("string");
  });

  it("logs structured api_error JSON with truncation", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logApiError({
      route: "/api/" + "x".repeat(500),
      method: "POST",
      status: 500,
      code: "internal",
      message: "boom ".repeat(200),
      gitSha: "abc",
    });
    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line.type).toBe("api_error");
    expect(line.status).toBe(500);
    expect(line.method).toBe("POST");
    expect(line.route.length).toBeLessThanOrEqual(256);
    expect(line.message.length).toBeLessThanOrEqual(512);
    expect(line.gitSha).toBe("abc");
  });
});
