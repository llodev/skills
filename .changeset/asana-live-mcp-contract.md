---
"@llodev/pm-tasks-asana": patch
---

Send the arguments the live Asana MCP takes, and read what it answers

The first live run of the adapter against Asana's hosted MCP server showed that none of the seven verbs of the typed transport worked:

- `task.create` sent `memberships`, which the server drops without a warning, and read the result from `tasks`. The task was created **in no project** and reported as a failure. It now sends `project_id` and `section_id` and reads `data`.
- `task.move`, `checklist.check`, `task.close`, `task.due-date.set` and `task.assignee.add` sent `updates`; the server requires `tasks`. `task.move` now uses `add_projects`, with the section's project taken from `.asana.json`, or from the task when it is in exactly one project.
- `task.comment.add` sent `task` instead of `task_id`, and did not unwrap `data`.
- A rejected task does not raise an error: it comes back in `failed[]`. The transport now returns `ok: false` for it, and also when the server updated nothing.

`SKILL.md` and `references/operations.md` named the same wrong arguments and are corrected. They also said to put `**Section**` labels in a plain-text field, where the asterisks show; MCP publish now uses `html_notes`. The config schema accepts the `openSectionAlias`, `wipSectionAlias` and `doneSectionAlias` defaults that `task.move` documents; it used to reject them. The setup instructions no longer point at `claude-ai-asana-mcp`, an npm package that does not exist; they use Asana's hosted server, `https://mcp.asana.com/v2/mcp`.

The transport tests now run on responses captured from the live server.

`SKILL.md` is reorganized: each mode lists the files it must read and the ones to skip, client setup moved to `references/mcp-setup.md`, and there is a table of what to do when a write fails. It no longer cites a `PARTIAL_CREATE` code that the core contract does not have, and it says that `get_task_stories` returns the activity feed. The skill no longer activates on the bare word "publish".

`init` writes every verb to `autonomous.allow`. It left out `task.move`, `task.assignee.add` and `task.due-date.set`, which the autonomous loop needs. `enabled` is still `false`, and existing configs do not change.
