# Linear autonomous mode overlay (v1)

Linear-specific overlay on the core autonomous-mode contract. Authoritative base contract: [`../../pm-tasks-core/references/autonomous-mode.md`](../../pm-tasks-core/references/autonomous-mode.md).

## Scope

The `autonomous.scope` block in `.linear.json` defines what the agent is allowed to touch without per-action confirmation:

```jsonc
{
  "autonomous": {
    "enabled": false, // must be explicitly true to activate
    "allow": [
      // verb allowlist (all 10 supported)
      "task.create",
      "task.move",
      "checklist.check",
      "task.close",
      "task.due-date.set",
      "task.assignee.add",
      "task.comment.add",
      "task.parent.set",
      "task.estimate.set",
      "task.sprint.set",
    ],
    "scope": {
      "teams": ["<teamId>"], // restrict writes to these team ids
      "projects": [], // optional project id filter
    },
    "rateLimit": {
      "writesPerMinute": 30,
      "commentsPerMinute": 10,
    },
  },
}
```

## Activation

Three signals activate autonomous mode:

1. `[autonomous]` anywhere in the user message.
2. `--auto` on the invocation.
3. `LLODEV_PM_TASKS_AUTONOMOUS=1` in the environment.

All three also need `autonomous.enabled: true` in the config; without it the answer is `INVALID_CONFIG`. The config alone does not activate the mode.

## Checks before a write

- A verb outside `autonomous.allow[]` is `ALLOWLIST_VIOLATION`. Verbs banned by core, such as `task.delete`, are `FORBIDDEN_VERB` even when they are listed.
- `autonomous.scope.teams` must contain the `team.id` of `.linear.json`. Anything else is `OUT_OF_SCOPE`.
- `autonomous.scope.projects` is optional. When it is not empty, the project of the issue must be in it, else `OUT_OF_SCOPE`.
- The target state must exist in `config.states[]`, else `INVALID_REQUEST`.

The calling agent makes these checks before the first MCP call, and handles a refusal: it does not retry with another verb.

## Audit log

Every autonomous write adds one entry, in the format of core [`audit-log-format.md`](../../pm-tasks-core/references/audit-log-format.md). The runtime writes it to core's default location, `~/.local/share/llodev/pm-tasks/linear/audit.log`. An agent that writes the entries itself uses the same file. An `autonomous.auditLog` key from an older `init` is accepted and has no effect.

## Write-through flow

In autonomous mode:

1. Skip Phase 5 preview & approval.
2. Run allowlist + scope + rate-limit checks (synchronous, before any MCP call).
3. Call Linear MCP write tool.
4. Emit structured audit log entry.
5. Return core result envelope (JSON, not human-formatted) to the calling agent.

Attribution (if enabled) uses `autonomousCommentPrefix` instead of `commentPrefix` — see [`../../pm-tasks-core/references/attribution.md`](../../pm-tasks-core/references/attribution.md).
