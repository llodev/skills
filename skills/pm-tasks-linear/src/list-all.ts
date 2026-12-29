import type { McpCaller } from "./transport-linear.js";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Read every page of a Linear list tool, whose answer is `{ page, [key]: [...] }`. */
export async function listAll(
  mcp: McpCaller,
  tool: string,
  key: string,
  args: Record<string, unknown> = {},
): Promise<Array<Record<string, unknown>>> {
  const items: Array<Record<string, unknown>> = [];
  for (;;) {
    const skip = items.length > 0 ? { skip: items.length } : {};
    const res = await mcp(tool, { ...args, limit: 50, ...skip });
    if (!isRecord(res) || !Array.isArray(res[key])) {
      throw new Error(`Linear MCP returned unexpected response shape for ${tool}`);
    }
    const batch = (res[key] as unknown[]).filter(isRecord);
    items.push(...batch);
    // ListProjects leaves `hasMore` out of `page`; ListUsers has no `totalCount`.
    const page = isRecord(res["page"]) ? res["page"] : {};
    const more = page["hasMore"] === true || Number(res["totalCount"] ?? 0) > items.length;
    if (batch.length === 0 || !more) return items;
  }
}
