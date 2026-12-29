import { createFixtureLoader, createMcpStub } from "@llodev/pm-tasks-testkit";
import type { McpCallRecord } from "@llodev/pm-tasks-testkit";
import type { McpCaller } from "../../src/transport-linear.js";

/** Read a sanitized MCP capture from `tests/fixtures/mcp/<name>.json`. */
export const mcpFixture = createFixtureLoader(new URL("../fixtures/mcp/", import.meta.url));

const TOOL_KEYS = mcpFixture("_tool-keys") as Record<string, string[]>;
const ERRORS = mcpFixture("_errors") as Record<string, string>;

/** An error with the message the live server answered. */
export const mcpError = (name: string): Error => new Error(ERRORS[name]);

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function badId(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(badId);
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(value).some(([key, v]) =>
    key === "id" && typeof v === "string"
      ? !UUID.test(v)
      : key === "ids"
        ? (v as string[]).some((id) => !UUID.test(id))
        : badId(v),
  );
}

/**
 * The testkit's strict stub, plus the UUID check of the live server: every tool but
 * `RetrieveEntities` refuses an id such as `ENG-5`.
 */
export function makeMcp(responses: Record<string, unknown>): {
  mcp: McpCaller;
  calls: McpCallRecord[];
} {
  const stub = createMcpStub(new Map(Object.entries(responses)), TOOL_KEYS);
  const mcp: McpCaller = async (tool, args) => {
    if (tool !== "RetrieveEntities" && badId(args)) throw mcpError("invalid_uuid");
    return stub.mcp(tool, args);
  };
  return { mcp, calls: stub.calls };
}
