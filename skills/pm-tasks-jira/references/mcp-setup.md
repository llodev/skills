# Connecting the Atlassian MCP

Read this when no Atlassian MCP tool is available, or when a tool named in this skill does not exist on the server.

Atlassian recommends `https://mcp.atlassian.com/v2/mcp`. It handles OAuth; the adapter never sees a token.

| Client                                    | How to register                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `claude-code`                             | `claude mcp add --transport http atlassian https://mcp.atlassian.com/v2/mcp`, then `/mcp` to sign in |
| `codex`                                   | `codex mcp add atlassian --url https://mcp.atlassian.com/v2/mcp`                                     |
| `cursor`, `windsurf`, `cline`, `roo-code` | an HTTP entry for the URL in the client's MCP settings                                               |

Atlassian lists other clients in its [repository](https://github.com/atlassian/atlassian-mcp-server). The older `https://mcp.atlassian.com/v1/mcp` still answers, but Atlassian says that existing v1 connections also start to offer the v2 tools. The `/v1/sse` endpoint lost support after 2026-06-30.

## Tool names: v1 and v2

This skill names the v1 tools. Look at the tools the server offers and, when it has the v2 name, use that one:

| v1, used in this skill                                        | v2                                             |
| ------------------------------------------------------------- | ---------------------------------------------- |
| `getVisibleJiraProjects`                                      | `listJiraProjects`                             |
| `getJiraProjectIssueTypesMetadata`                            | `listJiraProjectIssueTypesMetadata`            |
| `getTransitionsForJiraIssue`                                  | `listJiraIssueTransitions`                     |
| `addCommentToJiraIssue`                                       | `addOrEditJiraIssueComment`                    |
| `createJiraIssue` with `issueTypeName`, `assignee_account_id` | `createJiraIssue` with `issueType`, `assignee` |

`getJiraIssue`, `editJiraIssue`, `transitionJiraIssue`, `lookupJiraAccountId`, `getJiraIssueTypeMetaWithFields` and `getAccessibleAtlassianResources` keep their names. Other arguments may differ too: **on v2, read the tool's input schema before the call and do not copy the arguments from this skill.** Some clients show only the main tools and a `discover` tool; find the others through it, or connect `https://mcp.atlassian.com/v2/mcp?tools=all`.

## The typed adapter needs the v1 tools

`createAdapter` from `@llodev/pm-tasks-jira/adapter` calls the v1 names and arguments. On a server that offers only v2, `task.create`, `task.move`, `checklist.check`, `task.close` and `task.comment.add` fail. Use the agent modes there, with the table above.
