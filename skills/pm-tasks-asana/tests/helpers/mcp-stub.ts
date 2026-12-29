import { createFixtureLoader, createMcpStub } from "@llodev/pm-tasks-testkit";
import type { McpCallRecord } from "@llodev/pm-tasks-testkit";
import type { McpCaller } from "../../src/transport-asana.js";

const PREFIX = "mcp__claude_ai_Asana__";

/** Read a sanitized MCP capture from `tests/fixtures/mcp/<name>.json`. */
export const mcpFixture = createFixtureLoader(new URL("../fixtures/mcp/", import.meta.url));

const TOOL_KEYS = mcpFixture("_tool-keys") as Record<string, string[]>;
const ITEM_KEYS = mcpFixture("_item-keys") as Record<string, string[]>;

/**
 * The testkit's strict stub, plus a guard on the keys inside `tasks[]`. The live
 * server silently drops an unknown item key (it answers "Updated 0 of 1 tasks."
 * with no failure), so the stub throws on one instead.
 *
 * `responses` is keyed by tool name without the server prefix.
 */
export function makeMcp(responses: Record<string, unknown>): {
  mcp: McpCaller;
  calls: McpCallRecord[];
} {
  const stub = createMcpStub(new Map(Object.entries(responses)), TOOL_KEYS);
  const mcp: McpCaller = async (tool, args) => {
    if (!tool.startsWith(PREFIX)) throw new Error(`Missing server prefix: ${tool}`);
    const name = tool.slice(PREFIX.length);
    const allowed = ITEM_KEYS[name];
    if (allowed && Array.isArray(args.tasks)) {
      for (const item of args.tasks as Array<Record<string, unknown>>) {
        const unknown = Object.keys(item).filter((k) => !allowed.includes(k));
        if (unknown.length > 0) {
          throw new Error(`${name} item received unknown keys: ${unknown.join(", ")}`);
        }
      }
    }
    return stub.mcp(name, args);
  };
  return { mcp, calls: stub.calls };
}
