import { describe, it, expect } from "vitest";
import { createMcpStub } from "../src/index.js";

const KEYS = { get_task: ["task_id", "workspace_id"], update_task: ["task_id", "status"] };

describe("createMcpStub", () => {
  it("returns the configured response and records the call", async () => {
    const { mcp, calls } = createMcpStub(new Map([["get_task", { id: "t1" }]]), KEYS);
    await expect(mcp("get_task", { task_id: "t1" })).resolves.toEqual({ id: "t1" });
    expect(calls).toEqual([{ tool: "get_task", args: { task_id: "t1" } }]);
  });

  it("a tool outside the allow-list throws, even one named like an Object member", async () => {
    const { mcp, calls } = createMcpStub(new Map([["constructor", {}]]), KEYS);
    await expect(mcp("create_task", {})).rejects.toThrow("Unknown MCP tool: create_task");
    await expect(mcp("constructor", {})).rejects.toThrow("Unknown MCP tool: constructor");
    expect(calls).toHaveLength(2);
  });

  it("an argument key outside the tool's allow-list throws", async () => {
    const { mcp } = createMcpStub(new Map([["get_task", {}]]), KEYS);
    await expect(mcp("get_task", { task_id: "t1", taskId: "t1", extra: 1 })).rejects.toThrow(
      "get_task received unknown keys: taskId, extra",
    );
  });

  it("a known tool with no configured response throws", async () => {
    const { mcp } = createMcpStub(new Map(), KEYS);
    await expect(mcp("get_task", {})).rejects.toThrow("Unexpected MCP call: get_task");
  });

  it("a function response is evaluated with the args on every call", async () => {
    let n = 0;
    const { mcp } = createMcpStub(
      new Map([["get_task", (args: Record<string, unknown>) => ({ id: args.task_id, n: ++n })]]),
      KEYS,
    );
    await expect(mcp("get_task", { task_id: "a" })).resolves.toEqual({ id: "a", n: 1 });
    await expect(mcp("get_task", { task_id: "b" })).resolves.toEqual({ id: "b", n: 2 });
  });

  it("an Error response is thrown, also when a function returns it", async () => {
    const { mcp } = createMcpStub(
      new Map<string, unknown>([
        ["get_task", new Error("boom")],
        ["update_task", () => new Error("rejected")],
      ]),
      KEYS,
    );
    await expect(mcp("get_task", {})).rejects.toThrow("boom");
    await expect(mcp("update_task", {})).rejects.toThrow("rejected");
  });

  it("an error-shaped object and a stored undefined are returned as is", async () => {
    const { mcp } = createMcpStub(
      new Map<string, unknown>([
        ["get_task", { error: "not found" }],
        ["update_task", undefined],
      ]),
      { get_task: new Set(["task_id"]), update_task: [] },
    );
    await expect(mcp("get_task", {})).resolves.toEqual({ error: "not found" });
    await expect(mcp("update_task", {})).resolves.toBeUndefined();
  });
});
