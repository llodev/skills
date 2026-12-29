---
"@llodev/pm-tasks-core": minor
---

The runtime enforces `autonomous.enabled` and `autonomous.allow` in autonomous mode

`init` writes the allowlist and the docs promise that a verb outside it is refused, but no code read it: a script that ran unattended could call any verb.

With `LLODEV_PM_TASKS_AUTONOMOUS=1`, or `createCoreRuntime({ autonomous: true })`, the runtime now refuses a write before it reaches the MCP server: `INVALID_CONFIG` without `autonomous.enabled: true`, `ALLOWLIST_VIOLATION` for a verb outside `allow`. The refusal goes to the audit log. Every adapter gets this through the variable, with no change of its own.

**Check before you upgrade** if you already set the variable: scripts that worked with `enabled: false` or an incomplete `allow` will be refused. Configs written by the `init` of Trello, or by Asana before 1.12.1, list only four verbs; add the ones you use.

- **Plan execution** needs `task.move`, `task.comment.add` and `task.close`, plus `checklist.check` when it marks steps. With `task.move` missing, `onTaskComplete` still comments and closes, returns `ok: false`, and comments again on a retry.
- **The Trello batch create** is governed by `task.create`. Its own verb, `trello.task.batch-create-with-checklists`, is not checked by the runtime.

Without the variable nothing changes. `scope` and `rateLimit` are still checked by the agent only, and the docs now say so.

`TransportErrorCode` has two new members, `INVALID_CONFIG` and `ALLOWLIST_VIOLATION`. The references also name probes that exist in the current Asana and Linear servers, list every stable error code, and no longer point at a `references/format.md` that most adapters do not have.
