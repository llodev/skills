# Connecting the Linear MCP

Read this only when no Linear MCP tool is available. The server is `https://mcp.linear.app/mcp`. It handles OAuth; the adapter never sees a token.

| Client                                    | How to register                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `claude-code`                             | `claude mcp add --transport http linear https://mcp.linear.app/mcp`, then `/mcp` to sign in |
| `cursor`, `windsurf`, `cline`, `roo-code` | an HTTP entry for the URL in the client's MCP settings JSON                                 |
| `codex`                                   | a TOML entry under `[mcp_servers.linear]` in `~/.codex/config.toml`                         |
| Clients without remote servers            | `npx -y mcp-remote https://mcp.linear.app/mcp` as a local command                           |

Linear lists other clients in its [MCP documentation](https://linear.app/docs/mcp).

## Check the workspace

A sign-in is for one workspace. Run `ListTeams` and compare the team with `team` in `.linear.json`. When it is missing, the MCP is signed in to another workspace: sign out in the client and sign in again.

## Tools with other names

This adapter uses `CreateIssue`, `UpdateIssue`, `PostComment` and `RetrieveEntities`. A server that offers `save_issue` or `create_issue` instead is an older or unofficial one; connect the URL above.
