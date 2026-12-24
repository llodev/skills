/**
 * MCP-call dispatcher as the pm-tasks adapters take it. `toolName` has no
 * server prefix (`"clickup_get_task"`, not `"mcp__clickup__clickup_get_task"`).
 */
export type McpStubCaller = (toolName: string, args: Record<string, unknown>) => Promise<unknown>;

export interface McpCallRecord {
  tool: string;
  args: Record<string, unknown>;
}

/** A per-call response: evaluated with the call's args on every call to that tool. */
export type McpResponseFn = (args: Record<string, unknown>) => unknown;

/** Allowed argument keys per tool, as the live tool schemas declare them. */
export type McpAllowedKeys = Record<string, Iterable<string>>;

export interface McpStub {
  mcp: McpStubCaller;
  /** Every call in order, including the ones that threw. */
  calls: McpCallRecord[];
}

/**
 * Build a recording MCP caller that is as strict as the real server.
 *
 * - A tool missing from `allowedKeys` or from `responses` throws (unexpected call).
 * - An argument key outside the tool's allow-list throws, like a schema with
 *   `additionalProperties: false`.
 * - A function response is called with the args on every call (successive calls can differ).
 * - An `Error` response (or one returned by a function) is thrown.
 * - Any other value, including a plain `{error: "..."}` object, is returned as is.
 */
export function createMcpStub(
  responses: ReadonlyMap<string, unknown>,
  allowedKeys: McpAllowedKeys,
): McpStub {
  const allowed = new Map(
    Object.entries(allowedKeys).map(([tool, keys]) => [tool, new Set(keys)] as const),
  );
  const calls: McpCallRecord[] = [];
  const mcp: McpStubCaller = async (tool, args) => {
    calls.push({ tool, args });
    const keys = allowed.get(tool);
    if (!keys) throw new Error(`Unknown MCP tool: ${tool}`);
    const unknownKeys = Object.keys(args).filter((k) => !keys.has(k));
    if (unknownKeys.length > 0) {
      throw new Error(`${tool} received unknown keys: ${unknownKeys.join(", ")}`);
    }
    if (!responses.has(tool)) throw new Error(`Unexpected MCP call: ${tool}`);
    const entry = responses.get(tool);
    const resp = typeof entry === "function" ? (entry as McpResponseFn)(args) : entry;
    if (resp instanceof Error) throw resp;
    return resp;
  };
  return { mcp, calls };
}
