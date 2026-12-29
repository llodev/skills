# Connecting the Atlassian MCP

Read this when no Atlassian MCP tool is available, or when the tools or schemas of the server differ from this skill.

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

These keep their names: `getJiraIssue`, `editJiraIssue`, `transitionJiraIssue`, `searchJiraIssuesUsingJql`, `lookupJiraAccountId`, `getJiraIssueTypeMetaWithFields`, `getAccessibleAtlassianResources` and `atlassianUserInfo`.

**Read the input schema before the call, on both versions.** Arguments differ from this skill: Atlassian's own examples use `issueIdOrKey` and `commentBody`, for example.

## A tool that is not in the list

By default v2 shows only the main tools. `listJiraIssueTransitions`, which every move and close needs, and `lookupJiraAccountId` are not among them. Do one of these:

- Call `discover` with a verb and an object, such as "list issue transitions". Then run the operation it returns through `executeRead` for a read, `executeWrite` for a write or `executeDestructive` for a deletion, with `cloudId` as a top-level argument. Do not call the discovered name directly.
- Or connect `https://mcp.atlassian.com/v2/mcp?tools=all`, which shows every tool.

## The typed adapter

`createAdapter` from `@llodev/pm-tasks-jira/adapter` calls the v1 tool names, and its arguments were never confirmed against a live server. On v2, creating, moving, closing and commenting fail, and other writes may fail too. Test it on a sample project before you rely on it, or use the agent modes.
