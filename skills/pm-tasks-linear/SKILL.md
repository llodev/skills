---
name: pm-tasks-linear
description: >-
  Linear adapter for the @llodev/pm-tasks-* family. Turns a plan, bug or feature
  into Linear issues with sub-issues, and updates existing ones. Use when the user
  mentions Linear, asks to "create Linear issue", "publish to Linear", "log to
  Linear", or uses --publish-linear; for CRUD on existing issues (move, close,
  check sub-issue, due date, assign, comment, estimate, parent, "set cycle",
  "set sprint"); or when invoked autonomously with [autonomous] / --auto. Modes:
  paste-ready (no MCP needed), MCP publish (official Linear MCP), autonomous
  (write-through with allowlist), plan-execution. Implements 10 verbs:
  task.create, task.move, checklist.check, task.close, task.due-date.set,
  task.assignee.add, task.comment.add, task.parent.set, task.estimate.set,
  task.sprint.set. Requires @llodev/pm-tasks-core.
license: MIT
metadata:
  version: 1.4.0
  tags:
    - agent-skill
    - linear
    - plan-to-tasks
    - pm-tools
    - linear-mcp
  family: pm-tasks
  role: adapter
  tool: linear
compatibility:
  agents:
    - claude-code
    - cursor
    - codex
    - windsurf
    - cline
    - roo-code
---

# pm-tasks-linear

Turns the generic card built by `pm-tasks-core` into Linear issues, as paste-ready text or through the Linear MCP, and updates issues that already exist.

## Routing

Pick one mode and read its files completely before the first write.

| Mode           | Trigger                                                                                                    | Path                               | MANDATORY read                                                                                                                                  | Do NOT load                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Paste-only     | "format as Linear issue", no publish intent                                                                | Phases 1–3 (core) → 4, then output | core [`contract.md`](../pm-tasks-core/references/contract.md) (Phases 1–3) and [`generic-card.md`](../pm-tasks-core/references/generic-card.md) | `operations.md`, `mcp-setup.md`                                          |
| MCP publish    | "publish to Linear", "create Linear issue", `--publish-linear`                                             | Phases 1–3 (core) → 4 → 5          | the paste-only files and [`anti-patterns/linear.md`](anti-patterns/linear.md)                                                                   | core `plan-execution.md`                                                 |
| CRUD           | a verb on an existing issue: "move ENG-42 to done", "assign cycle 3 to ENG-42"                             | Phase 6                            | [`operations.md`](references/operations.md)                                                                                                     | core `generic-card.md`, or core `contract.md` beyond its result envelope |
| Plan-execution | plan path (`docs/plans/*.md`) for work in progress, `--plan-exec`, or a plan reference plus `.linear.json` | Phase 7                            | core [`plan-execution.md`](../pm-tasks-core/references/plan-execution.md) and [`operations.md`](references/operations.md)                       | core `generic-card.md`, until an issue is missing                        |

**Autonomous is a modifier, not a fifth mode.** With `[autonomous]` or `--auto` in the prompt, or `LLODEV_PM_TASKS_AUTONOMOUS=1`, keep the mode above, apply Phase 5b, and also read [`operations.md`](references/operations.md), [`autonomous.md`](references/autonomous.md), and core [`autonomous-mode.md`](../pm-tasks-core/references/autonomous-mode.md) and [`audit-log-format.md`](../pm-tasks-core/references/audit-log-format.md). Without one of those signals every write needs a yes from the user, CRUD included. Never infer it.

Three conditional files: [`estimation.md`](references/estimation.md) only for an estimate, [`mcp-setup.md`](references/mcp-setup.md) only when no Linear MCP tool is available, and core [`attribution.md`](../pm-tasks-core/references/attribution.md) only when `config.attribution.enabled` is `true`.

## Linear model

Where Linear differs from what the card, or another tracker, suggests:

- **A checklist item is a sub-issue.** Linear has no checklist. `- [ ]` in a description is only text, with no state that a verb can change.
- **The key is not the id.** `ENG-42` and URLs work for reading. Writes take the UUID only.
- **A state belongs to a team, and its type is what is stable.** Names are renamed and translated. `started` is not.
- **One assignee.** `task.assignee.add` replaces the current one.
- **A cycle is a sprint, and a team can have cycles turned off.** So can estimates.
- **Linear records the facts.** `startedAt` and `completedAt` are set by the state change. `dueDate` is the plan.

## Before you write, ask

- **Is each item worth an issue of its own?** Every sub-issue shows up on the board, in cycle counts and in notifications. Steps that nobody will track alone stay as a list in the description.
- **Parent or leaf?** With sub-issues, put the estimate on the leaves only. A parent estimate on top counts the same work twice in the cycle.
- **Does this team use the field?** Check `cycles.enabled` and `estimation.enabled` before promising a sprint or points.
- **Is this date a plan or a fact?** Overwriting `dueDate` at close erases the comparison with `completedAt`.
- **Would running this twice create it twice?** Linear does not deduplicate. When the caller gives a `clientToken`, end the description with `[ct:<token>]`, and before `task.create` look for an issue that already has it.

## Phase 4 — Linear formatting

| Generic card           | Linear                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| Title                  | `title`, up to about 80 characters so that the board shows it whole                         |
| Sections               | Markdown headings in `description`, with real line breaks, not `\n` typed as text           |
| Checklist items        | sub-issues, one per item                                                                    |
| Verification checklist | a list in the parent description. Its commands are not work to track                        |
| Timeline estimate      | a table in the parent description                                                           |
| Labels                 | `labels`, resolved through `.linear.json` `labels[]`. Do not invent one: drop it and say so |
| Due date               | `dueDate`, date only                                                                        |
| Assignee               | UUID from `.linear.json` `members[]`                                                        |
| Effort                 | `estimate` in points, when `estimation.enabled` and `linearTarget` is `"points"`            |

Core's `scope` decides the split: `one-card-per-phase` gives one parent issue per phase, `parent+children` one parent for the whole plan with the phases as sub-issues, and `single-card` one issue with the phases as headings and no sub-issues.

**Paste output:** Linear turns pasted Markdown into a description, not into sub-issues. Give the title, then the description, then the sub-issue titles as a separate plain list, one per line, so that the user can paste them as sub-issues:

```markdown
**Title:** Parse generics

**Description:**

## Goal

…

**Sub-issues (paste as separate issues):**

Read type parameters
Resolve nested types
```

## Phase 5 — MCP publish

Tool names use the prefix of the server's registered name, normally `mcp__linear__`. Related entities are always objects, never plain strings.

1. **Read `.linear.json`** in full. Every id comes from it, or from a read when it is stale.
2. **Resolve** the state, the labels, the assignee and the project.
3. **Preview** the parent and every sub-issue with their fields, and wait for a yes. Nothing is written before it.
4. **Create the parent** with `CreateIssue`:

   ```json
   {
     "team": { "id": "<teamId>" },
     "title": "Parse generics",
     "description": "## Goal\n…",
     "project": { "id": "<defaultProjectId>" },
     "assignee": { "id": "<userId>" },
     "labels": [{ "id": "<labelId>" }],
     "dueDate": { "date": "2027-01-15" }
   }
   ```

   The answer is `{ "issue": { "id", "title", "identifier" } }`. Keep `id`: every later write needs it.

5. **Create the sub-issues,** one call each, with `"parent": { "id": "<parent id>" }` and their own fields.
6. **Check, then report.** Read `warnings` in each answer, get the URLs with `RetrieveEntities` (at most 10 entities per call, `selectByType: { "Issue": { "url": true } }`), and list parent and sub-issues as links.

Attribution, when enabled: append `descriptionFooter` to the description. Comments get `commentPrefix`, or `autonomousCommentPrefix` in autonomous mode.

### When a write does not work

| You see                                              | Cause                                            | Do                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| an `issue` **and** `warnings` with "was not applied" | the team does not use that field, such as cycles | the write failed: say which field was dropped                                       |
| `issue.id: Invalid UUID`                             | a key or URL sent to a write                     | read the issue with `RetrieveEntities`, then send its `id`                          |
| `Could not find or access the referenced …`          | wrong id, or signed in to another workspace      | check the link, then `ListTeams`; a retry gives the same answer                     |
| `RetrieveEntities` answers `entities: []`            | no such issue                                    | `NOT_FOUND`; do not create it instead                                               |
| `has no active "…" status`                           | state name from another team or language         | use a `states[]` id, or `{ "type": "started" }`                                     |
| `has estimates turned off`                           | team setting                                     | create or update without `estimate`, and say so                                     |
| one sub-issue fails, the parent exists               | calls are independent                            | keep what was created, resend only that one, and name it                            |
| timeout on a create                                  | the issue may exist                              | search for the title before sending it again                                        |
| no Linear tool available                             | MCP not connected                                | offer the paste output now, and [`mcp-setup.md`](references/mcp-setup.md) for later |

## Phase 5b — Autonomous

Skip step 3 (the preview). Before the first write, check the config; on a failed check, write nothing and return the code:

| Check                                                                                   | Code when it fails    |
| --------------------------------------------------------------------------------------- | --------------------- |
| `autonomous` exists and `autonomous.enabled` is `true`                                  | `INVALID_CONFIG`      |
| the verb is not banned by core, such as `task.delete` or `task.rename`                  | `FORBIDDEN_VERB`      |
| the verb is in `autonomous.allow`                                                       | `ALLOWLIST_VIOLATION` |
| the team, and the project when `scope.projects` is not empty, are in `autonomous.scope` | `OUT_OF_SCOPE`        |

Stay under `autonomous.rateLimit`, else stop with `RATE_LIMITED`. After each write, append one entry to the audit log and return the result envelope as JSON.

`init` writes every verb to `allow` but leaves `enabled: false`; only the user turns it on. Never edit `autonomous` yourself.

In a multi-task loop, mirror each transition **when it happens**, never in a batch at the end:

| Transition    | Calls, in this order                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Task start    | `task.move(_, "wip")`. Linear sets `startedAt`                                                                                                                                       |
| Step complete | `checklist.check` on the sub-issue                                                                                                                                                   |
| Task complete | `task.comment.add` with the commit SHA and branch → `task.close`, which in Linear is also the move to `"done"`. Leave `dueDate` as it is                                             |
| Task failed   | `task.comment.add` with the failure mode. Assign someone only when the caller names the person: it replaces the current assignee. Do NOT call `task.move(_, "done")` or `task.close` |

To audit what an agent did, read `QueryIssueActivity`; `RetrieveEntities` shows only the current values.

## Phase 6 — CRUD on existing issues

State the issue, by title and link, and the change in one line, and wait for a yes (autonomous: Phase 5b instead). Skip the write when the issue is already in the requested state.

Resolve `<task-ref>` from a URL, a key (`ENG-42`) or a UUID. For the first two, `RetrieveEntities` gives the UUID. A title that matches several issues is `REF_NOT_RESOLVED`: list the candidates and ask.

| Verb                | Call          | Fields beside `issue: { id }`, or arguments                                                    |
| ------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `task.create`       | `CreateIssue` | Phase 5                                                                                        |
| `task.move`         | `UpdateIssue` | `state: { id }`: `open` → `unstarted`, `wip` → `started`, `done` → `completed`                 |
| `checklist.check`   | `UpdateIssue` | `state: { id }`, on the **sub-issue** UUID                                                     |
| `task.close`        | `UpdateIssue` | `state: { id }` of type `completed`                                                            |
| `task.due-date.set` | `UpdateIssue` | `dueDate: { date }`, or `null` to clear (MCP only; the typed runtime does not clear)           |
| `task.assignee.add` | `UpdateIssue` | `assignee: { id }`, a UUID. For "me", `GetCurrentUser` first                                   |
| `task.comment.add`  | `PostComment` | `body`, `target: { type: "Issue", id }`                                                        |
| `task.parent.set`   | `UpdateIssue` | `parent: { id }`, or `null` to detach                                                          |
| `task.estimate.set` | `UpdateIssue` | `estimate: { points }`, then the `est:` label, see [`estimation.md`](references/estimation.md) |
| `task.sprint.set`   | `UpdateIssue` | `cycle: { id }`, `{ type: "current" }` or `{ type: "next" }`                                   |

`labels` in `UpdateIssue` is a list of operations, `[{ "type": "add", "ids": ["<labelId>"] }]`; labels you do not name stay. Every verb returns the core [result envelope](../pm-tasks-core/references/contract.md); the `details` per verb are in [`operations.md`](references/operations.md).

## Phase 7 — Plan-execution

Match the plan's H3 headings against the open issues in scope, by exact and case-sensitive title, and return `{ found, missing, ambiguous }`. Code can use `requireConfig` and `discoverPlanTasks` from `@llodev/pm-tasks-core/plan-execution`; without code, apply the same rule by reading. List them with `ListIssues`, `view: { type: "Team", teamId, facet: "all" }`, `limit: 50`, and repeat with `skip` while `page.hasMore` is `true`. Drop the issues whose state type is `completed`, `canceled` or `duplicate`. The default is 25, and an issue left on a later page looks `missing` and gets created twice.

The **calling agent** decides what to do with each bucket and owns the task loop; this skill only runs the verbs it asks for.

## NEVER

The ones that cost the most. The full list is in [`anti-patterns/linear.md`](anti-patterns/linear.md).

- **NEVER** report success because an `issue` came back. **Why:** a skipped field arrives as a `warnings` entry in a normal answer.
- **NEVER** send a state by its display name. **Why:** teams rename and translate states; the type and the id survive.
- **NEVER** write checklist items as `- [ ]` in the description. **Why:** `checklist.check` has nothing to change there.
- **NEVER** set `dueDate` to the completion day. **Why:** it destroys the planned date, and `completedAt` already has the real one.
- **NEVER** create a label because a card mentions it. **Why:** labels are shared by the whole team. Only the `est:` label is created on demand.

## Config

Lookup: `<git-root>/.linear.json`, then `~/.config/llodev/pm-tasks/linear.json`, else ask the user to run `init` and offer the paste output meanwhile. Schema: [`schemas/config.json`](schemas/config.json).

```bash
npx @llodev/pm-tasks-linear init            # discover the team and write the config
npx @llodev/pm-tasks-linear init --doctor   # check an existing config
```

The command needs `LINEAR_API_KEY` in the environment, and uses it only to read the team. **Never** put the key in `.linear.json`. Without a key, an agent with the MCP can read the same data (`ListTeams`, the team's `issueStates`, `ListIssueLabels`, `ListUsers`) and write the file by the schema, after showing it to the user.

When `locale` is set, comments and commit or PR text use it. Title, description and sub-issues keep the plan's language.

## Standalone fallback

Without `@llodev/pm-tasks-core`: ask for a title and the sub-issue names, produce the paste-ready issue from them, and print _"Install `@llodev/pm-tasks-core` for the full flow."_
