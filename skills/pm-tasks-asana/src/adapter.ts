import { readFile } from "node:fs/promises";
import { createCoreRuntime, type Runtime } from "@llodev/pm-tasks-core/runtime";
import { createAsanaTransport, type AsanaConfig, type McpCaller } from "./transport-asana.js";

export interface CreateAdapterOptions {
  /** Absolute or cwd-relative path to .asana.json config file. */
  configPath: string;
  /**
   * Caller-supplied MCP dispatcher. Tool names arrive as `mcp__claude_ai_Asana__*`;
   * a server registered under another name needs the prefix replaced here.
   */
  mcp: McpCaller;
  /** Optional session id for audit-log correlation. Defaults to generateSession() when omitted. */
  session?: string;
  /** Optional locale hint (forwarded from .asana.json locale field for narration). */
  language?: string;
}

/** A missing or malformed file is left to createCoreRuntime, which reports it. */
async function readConfig(configPath: string): Promise<AsanaConfig | undefined> {
  try {
    return JSON.parse(await readFile(configPath, "utf8")) as AsanaConfig;
  } catch {
    return undefined;
  }
}

/**
 * Construct a ready-to-use Asana adapter Runtime. Loads config from configPath,
 * wires the Asana MCP transport from the caller-supplied McpCaller, and returns
 * the same Runtime shape as createCoreRuntime.
 */
export async function createAdapter(opts: CreateAdapterOptions): Promise<Runtime> {
  const transport = createAsanaTransport({
    mcp: opts.mcp,
    config: await readConfig(opts.configPath),
  });
  return createCoreRuntime({
    tool: "asana",
    configPath: opts.configPath,
    transport,
    session: opts.session,
    language: opts.language,
  });
}
