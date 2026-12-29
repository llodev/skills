---
"@llodev/pm-tasks-linear": minor
---

Works with the current Linear MCP. Linear replaced the tools of its server (`save_issue`, `save_comment`, `get_issue`, `list_*`), so every verb and the MCP path of `init` failed with an unknown tool.

- All ten verbs use `CreateIssue`, `UpdateIssue`, `PostComment` and `RetrieveEntities`, tested against answers captured from the live server. `ENG-42` and issue URLs still work as references; they are resolved to the UUID that Linear now requires.
- A field that Linear skips in a successful answer ("The requested cycle was not applied …") is reported as `NOT_APPLICABLE` instead of a success. So is an estimate in a team with estimates turned off.
- Any other warning, and every warning of `task.create`, reaches the caller in `data.warnings`. An issue in the trash is `NOT_FOUND` when it is given by key or URL.
- `task.estimate.set` writes the points first and then only the `est:` label, so other labels are never rewritten and a team that refuses estimates gets no stray label.
- `task.assignee.add` resolves `"me"` and the alias, name or email of a configured member, and refuses an unknown person before any write.
- `task.sprint.set` also accepts `"current"` and `"next"`, and an unknown cycle is `NOT_FOUND` before any write.
- `runInit` is exported, so code can run `init` through the MCP (`runInit({ mcp, locale, pick, yesNo })`). The `npx` command always needed `LINEAR_API_KEY`, and the READMEs now say so. Through the MCP it reads every page of each list. The MCP does not say whether a team uses cycles, so they are enabled when the team already has one.
- `init` no longer writes `autonomous.auditLog`. Nothing read it: the audit log goes to the default location of `@llodev/pm-tasks-core`. The key is still accepted in existing configs.
- The skill is reorganized around modes and failures, the setup no longer names an npm package that does not exist, and a new `references/mcp-setup.md` covers the connection.

The config schema accepts the `attribution` block that the docs describe; it used to require a string.

The npm package now includes `references/`, `anti-patterns/` and `docs/`. `SKILL.md` tells the agent to read those files, and the package was published without them.

`McpCaller` keeps its signature, but it now receives the new tool names. The `id` that `task.create` returns is still the UUID.
