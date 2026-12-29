# Asana CRUD operations (v1)

Verb → MCP tool mapping for `@llodev/pm-tasks-asana`. All verbs return the core result envelope; see [`../../pm-tasks-core/references/contract.md`](../../pm-tasks-core/references/contract.md) § Result envelope.

## Verb → MCP tool

| Core verb           | Asana MCP tool (`mcp__claude_ai_Asana__*`) | Notes                                                                                                                                                                                                               |
| ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `task.create`       | `create_tasks`                             | parent + subtasks; `project_id` + `section_id` place the card in the correct section at creation time.                                                                                                              |
| `task.move`         | `update_tasks`                             | `add_projects: [{ project_id: <projectGid>, section_id: <resolvedGid> }]`; it moves a task already in the project. See § `task.move` below for resolution rules. Idempotency: check current section before calling. |
| `checklist.check`   | `update_tasks`                             | `{ task: <subtaskGid>, completed: true }`. Subtask model emulates checklist items.                                                                                                                                  |
| `task.close`        | `update_tasks`                             | `{ task: <parentGid>, completed: true }`. Visual section move is handled separately by `task.move(cardId, "done")` before calling `task.close`.                                                                     |
| `task.due-date.set` | `update_tasks`                             | `{ task: <gid>, due_on: "YYYY-MM-DD" }`. Pass `null` to clear.                                                                                                                                                      |
| `task.assignee.add` | `update_tasks`                             | Primary assignee via `assignee` field; additional users become followers via `add_followers: [<gid>]`.                                                                                                              |
| `task.comment.add`  | `add_comment`                              | Creates a comment story on the task. Apply attribution prefix per `config.locale` if `config.attribution` is enabled.                                                                                               |

## Batch calls: arguments and failures

`create_tasks` and `update_tasks` take one argument, `tasks: [{ ... }]`, up to 50 items. The table above shows the fields of one item. Both answer `{ data: [...], failed: [...], summary }`:

- **A rejected task does not raise an error.** It is in `failed[].errors[]`, as `{ error, message, suggestion }`. Read `failed` before reporting success.
- **An unknown item key is dropped without a warning.** An update whose only field is unknown answers `Updated 0 of 1 tasks.` with `failed: []`: treat an empty `data` as a failure. A create still creates the task: with `memberships` instead of `project_id` and `section_id`, the task lands in no project.
- **A move answers `data: [{}]`**, with no gid.

- **An unknown task GID answers `forbidden`,** not a not-found error, so the typed transport returns `AUTH_ERROR` for it.

`add_comment` and `get_task` take `task_id` and answer `{ data: {...} }`.

## `task.move` — resolution rules

Schema: `{ cardId: string, targetList: "open" | "wip" | "done" | string }`

Resolution order for `targetList`:

1. If `targetList` is `"wip"` → look up `defaults.wipSectionAlias` in `.asana.json`, find the matching entry in `sections[]` by alias, use its `id` as the section GID.
2. If `targetList` is `"done"` → look up `defaults.doneSectionAlias` in `.asana.json`.
3. If `targetList` is `"open"` → look up `defaults.openSectionAlias` in `.asana.json`.
4. Otherwise → treat `targetList` as a raw Asana section GID and pass through directly.

`add_projects` also needs the section's project: take it from the section's `projectAlias` in `.asana.json`. For a raw GID that is not in the config, the typed transport uses the task's only project and returns `INVALID_REQUEST` when the task is in none or in several.

`add_projects` adds: a section of a project the task is **not** in puts the task in that project too, and it stays in the old one. To move a task between projects, send `remove_projects: [<oldProjectGid>]` in the same item.

The resolved section GID MUST be in `autonomous.scope.sections` — otherwise the verb returns `{ ok: false, code: "OUT_OF_SCOPE" }`.

Idempotency: fetch current task memberships before calling `update_tasks`. If the task is already in the target section, return `{ ok: true }` without an MCP write.

## Temporal handling (lifecycle fidelity)

Implements the cross-adapter principle in [`../../pm-tasks-core/references/lifecycle-fidelity.md`](../../pm-tasks-core/references/lifecycle-fidelity.md) for Asana. **Create** is typed; **start** and **close** are interpretive guidance the agent applies in the Phase 5 / 5b flow.

**Create (typed).** The core `TaskCreateRequest.dueDate` (ISO 8601) maps to `due_on` (`YYYY-MM-DD`) on `create_tasks` — wired in the typed transport (`src/transport-asana.ts` `taskCreate`). The remaining create-time fields are config-dependent and stay on the SKILL-orchestrated Phase 4/5 path (they need `.asana.json` custom-field resolution the typed transport does not do):

| Core create field | Asana mapping                                                                                                                                                              | Where                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `dueDate`         | `due_on` (`YYYY-MM-DD`)                                                                                                                                                    | typed transport `taskCreate`                    |
| `estimate`        | number custom field, converted to its native `unit` (e.g. 12 h → 720 for a `minutes` field); **skipped when the field is `rollsUpFromSubtasks` and the task has subtasks** | SKILL Phase 4/5 (`custom_fields`, config-aware) |
| `labels`          | enum / multi_enum custom-field option GIDs                                                                                                                                 | SKILL Phase 4/5 (`custom_fields`, config-aware) |
| `priority`        | a custom field if one is configured; otherwise NOT_APPLICABLE (Asana has no native priority)                                                                               | SKILL Phase 4/5, if configured                  |

**Start (move → WIP).** When moving a task to the WIP section, also stamp the start date: `update_tasks { tasks: [{ task: <gid>, start_on: <today YYYY-MM-DD>, due_on: <current due_on> }] }`. The Asana MCP **requires `due_on` to be present in the same `update_tasks` call when setting `start_on`** — so read the task's current `due_on` first (`get_task`) and re-send it unchanged. Never send `start_on` alone: it is not a valid update. This is guidance, not a typed verb: the transport `taskMove` only changes the section (`add_projects`); the `start_on` stamp is a second, agent-issued `update_tasks` call in the Phase 5b WIP transition.

**Close (native de-para).** Set `completed: true` (via `task.close`). Asana stamps `completed_at` server-side automatically — that is the **actual** completion. Leave `due_on` untouched: it stays = the **plan**. This gives a planned-vs-actual comparison for free; **never overwrite `due_on` at close** on Asana (unlike Trello, which has no auto timestamp). `completed_at` is read-only from the adapter's perspective — the adapter never writes it.

## `<task-ref>` resolution for Asana

Accept, in order:

1. Full Asana permalink: `https://app.asana.com/1/<workspace>/project/<project>/task/<task>`, or the older `https://app.asana.com/0/<project>/<task>`. The task GID is the last number in the path.
2. Bare GID (numeric string).
3. Alias from `.asana.json` `taskAliases[]`.
4. `clientToken` match in audit log (most recent).
5. Name partial match in audit log scoped to `autonomous.scope`.
6. Otherwise → `{ ok: false, code: "REF_NOT_RESOLVED", candidates: [...] }`.

## Idempotency

| Verb          | Idempotency rule                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `task.create` | The description starts with `[ct:<clientToken>]`. Before creating, search the project for it. If found, return the existing ref. |
| `task.move`   | Check current section before `update_tasks`. No-op if already in target.                                                         |
| `task.close`  | Natural — `completed: true` is a no-op if already completed.                                                                     |
| others        | Natural or `clientToken`-based; see [`crud-vocabulary.md`](../../pm-tasks-core/references/crud-vocabulary.md).                   |

## Result envelope — Asana-specific `details`

| Verb                | `details` fields                                                         |
| ------------------- | ------------------------------------------------------------------------ |
| `task.create`       | `{ parentGid, subtaskGids[], projectGid, sectionGid?, customFields[]? }` |
| `task.move`         | `{ taskGid, sectionGid, targetList }`                                    |
| `checklist.check`   | `{ subtaskGid, completed: true }`                                        |
| `task.close`        | `{ parentGid, completed: true }`                                         |
| `task.due-date.set` | `{ taskGid, due_on }`                                                    |
| `task.assignee.add` | `{ taskGid, assignee, followers[]? }`                                    |
| `task.comment.add`  | `{ taskGid, storyGid }`                                                  |
