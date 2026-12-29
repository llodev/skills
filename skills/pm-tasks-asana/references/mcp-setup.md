# Connecting the Asana MCP

Read this only when no Asana MCP tool is available. The MCP handles OAuth; the adapter never sees a token.

Two options:

- **Hosted connector.** In Claude, connect `claude.ai Asana`. Tools get the prefix `mcp__claude_ai_Asana__`.
- **Asana's own server,** `https://mcp.asana.com/v2/mcp`. It needs an app of type "MCP app" in the Asana developer console. Tools get the prefix of the name you register, such as `mcp__asana__`.

## Asana's own server, per client

| Client                                    | How to register                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code`                             | `claude mcp add --transport http --client-id <app client id> --client-secret --callback-port 8080 asana https://mcp.asana.com/v2/mcp` |
| `cursor`, `windsurf`, `cline`, `roo-code` | an HTTP entry for the URL in the client's MCP settings JSON, with your app's credentials                                              |
| `codex`                                   | a TOML entry under `[mcp_servers.asana]` in `~/.codex/config.toml`                                                                    |
| Others                                    | see the client's MCP docs; the URL is the same                                                                                        |

## Redirect URL

Each client has its own OAuth redirect URL, and the Asana app must list it exactly. For the `claude-code` command above it is `http://localhost:8080/callback`. Asana lists the others in [Connecting MCP clients to Asana's V2 server](https://developers.asana.com/docs/connecting-mcp-clients-to-asanas-v2-server).

## When sign-in fails

`invalid_request` on the Asana page usually means that the client id or the redirect URL does not match the app. In `claude-code`, an old registration can keep an old client id: run `claude mcp logout asana` and `claude mcp remove asana`, then add it again.
