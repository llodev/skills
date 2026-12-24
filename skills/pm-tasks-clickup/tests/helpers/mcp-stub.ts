import { expect } from "vitest";
import { createFixtureLoader, createMcpStub } from "@llodev/pm-tasks-testkit";
import type { McpCallRecord, McpResponseFn } from "@llodev/pm-tasks-testkit";
import type { McpCaller } from "../../src/transport-clickup.js";

export type CallRecord = McpCallRecord;
export type ResponseFn = McpResponseFn;

/** Read a sanitized MCP capture from `tests/fixtures/mcp/<name>.json`. */
export const mcpFixture = createFixtureLoader(new URL("../fixtures/mcp/", import.meta.url));

/**
 * Allowed parameter keys per tool, copied from the live tool schemas
 * (`additionalProperties: false`), keyed by tool name without the server prefix.
 */
export const TOOL_KEYS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(mcpFixture("_tool-keys") as Record<string, string[]>).map(([tool, keys]) => [
    tool,
    new Set(keys),
  ]),
);

/** The testkit's strict recording stub, with the ClickUp tool keys by default. */
export function makeMcp(
  responses: Map<string, unknown>,
  allowedKeys: Record<string, Set<string>> = TOOL_KEYS,
): { mcp: McpCaller; calls: CallRecord[] } {
  return createMcpStub(responses, allowedKeys);
}

/** Every recorded call carries the configured workspace id (the transport's `call` helper). */
export function expectWorkspaceOnEveryCall(calls: CallRecord[], workspaceId: string): void {
  for (const c of calls) expect(c.args.workspace_id, c.tool).toBe(workspaceId);
}
