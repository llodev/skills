---
"@llodev/pm-tasks-jira": patch
---

Ship the files the skill points at, and connect the right Atlassian server

- The npm package left out `references/`, `anti-patterns/` and `docs/`, which `SKILL.md` tells the agent to read. They are included now.
- The setup instructions named `@anthropic-ai/mcp-server-atlassian`, a package that does not exist. They now give Atlassian's own commands for `https://mcp.atlassian.com/v2/mcp`.
- New `references/mcp-setup.md` with the tools that Atlassian renamed in v2, so the agent finds the new name instead of reporting an operation as unsupported.
- The config schema accepts the `attribution` block that the skill reads. Until now a config with it was invalid.
- The autonomous scope is documented under its real name, `autonomous.scope.projects`.

- `init` no longer says that it can run through the MCP. It uses the Jira REST API and needs the three `ATLASSIAN_*` variables.

**Known limitation:** the typed adapter (`@llodev/pm-tasks-jira/adapter`) still calls the v1 tools, and its arguments were never confirmed against a live server. On v2, `task.create`, `task.move`, `checklist.check`, `task.close` and `task.comment.add` fail, and other writes may fail too. Use the skill from your agent there.
