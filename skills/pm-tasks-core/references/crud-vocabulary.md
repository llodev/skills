# CRUD vocabulary (v1)

Ten verbs. Each adapter maps every verb to one or more MCP tool calls.

## task.create

Create a new task/card/issue from a generic-card spec.

- **Inputs:** `genericCard` (per `generic-card.md`), `targetList` (alias from config), `clientToken?` (opaque idempotency key).
- **Idempotency:** Before creating, search the target scope for any task with matching `clientToken`. If found, return existing ref. Token persistence per tool documented in adapter `operations.md`.
- **Returns:** envelope with `ref.{id,url}`.

## checklist.check

Mark a checklist item / subtask as complete.

- **Inputs:** `taskRef`, `item` (text or index), `checklistName?` (when task has multiple).
- **Idempotency:** natural (no-op if already checked).
- **Returns:** envelope.

## task.close

Close / move to done.

- **Inputs:** `taskRef`.
- **Adapter semantics:** Trello → move to `closeListAlias`. Asana → `completed: true`. Linear → state `completed`. Notion → status `Done`. Bitrix24 → status `5`. Todoist → `close`.
- **Idempotency:** natural.

## task.due-date.set

Set or change due date.

- **Inputs:** `taskRef`, `due` (ISO 8601 date or `null` to clear).
- **Idempotency:** no-op if value matches.

## task.assignee.add

Add an assignee/member to a task. v1 NEVER removes.

- **Inputs:** `taskRef`, `userAlias` (from config `members`).
- **Idempotency:** adapter checks current assignees before MCP call.

## task.comment.add

Post a comment / note / story.

- **Inputs:** `taskRef`, `body`, `clientToken?`.
- **Idempotency:** body is prefixed with `[ct:<clientToken>]` if provided. Adapter scans recent comments for matching token before posting.

## task.move

Reposition a task/card to a different list/section without changing its completion state.

- **Inputs:** `cardId` (native card/task ID), `targetList` (`"open"` | `"wip"` | `"done"` | raw list/section ID string).
- **Schema:** `{ cardId: string, targetList: "open" | "wip" | "done" | string }`. The enum values (`open`, `wip`, `done`) map to named workflow states resolved from adapter config. A raw list ID string bypasses config lookup and is passed through directly.
- **Idempotency:** no-op if the card is already in the target list. Adapter checks current list/section before MCP call.
- **Independent of `task.close`:** `task.close` moves the card AND sets the completion flag (e.g., `dueComplete`, `completed`). `task.move` only repositions — the completion flag is left unchanged. Use `task.move(cardId, "done")` before `task.close` when the visual transition and the closed-flag are separate adapter operations.
- **MCP mappings:**
  - Trello → `mcp__trello__move_card({ cardId, idList })`. Resolve `targetList` alias to `idList` via `lists.wip` / `lists.done` / `lists.open` in `.trello.json`. Raw list IDs pass through. If the named alias is not configured, skip silently and emit `WARN: task.move skipped — <alias> not in lists config` to the audit log.
  - Asana → `mcp__claude_ai_Asana__update_tasks` with `add_projects: [{ project_id, section_id }]`. Resolve `"wip"` / `"done"` / `"open"` via `defaults.wipSectionAlias` / `defaults.doneSectionAlias` / `defaults.openSectionAlias` in `.asana.json`. Raw section IDs pass through.

## task.parent.set

Establish the child→parent link in the adapter's task hierarchy. Adapter-optional.

- **Inputs:** `taskId` (native task/issue ID), `parentId` (native parent task/issue ID).
- **Schema:** `{ taskId: string, parentId: string }`.
- **Idempotency:** no-op when `parentId` is already set.
- **Adapter-optional:** Adapters that do not support hierarchical task relationships MUST omit this verb from their manifest.
- **Added:** v1.11.0.

## task.estimate.set

Records effort in the configured scale, normalized to the adapter-native field; the human-readable original is preserved by the adapter. Adapter-optional.

- **Inputs:** `taskId` (native task/issue ID), `input` (`EstimateInput` — the raw effort value in the user's notation), `config` (`EstimationConfig` — scale and adapter-field mapping).
- **Schema:** `{ taskId: string, input: EstimateInput, config: EstimationConfig }`.
- **Idempotency:** last write wins.
- **Adapter-optional:** Adapters that do not support native estimation fields MUST omit this verb from their manifest.
- **Added:** v1.11.0.

## task.sprint.set

Assign a task/issue to a sprint or cycle. Adapter-optional.

- **Inputs:** `taskId` (native task/issue ID), `sprintRef` (cycle name, number, or ID — opaque to core; the adapter resolves it to the native sprint/cycle).
- **Schema:** `{ taskId: string, sprintRef: string }`.
- **Idempotency:** last write wins (re-assigning to the same sprint is a no-op at the adapter's discretion).
- **Adapter-optional:** Adapters that do not support sprint/cycle assignment MUST omit this verb from their manifest. The runtime factory returns `UNSUPPORTED_VERB` when the transport does not implement `taskSprintSet`.
- **Team-gating:** Returns `NOT_APPLICABLE` when the sprint/cycle feature is disabled for the team, or when the referenced sprint/cycle does not exist.
- **First supporter:** Linear (via cycles). Jira remains `UNSUPPORTED_VERB` (sprint assignment requires the Agile API which is not exposed via MCP).
- **Added:** v1.13.0.

## Verbs forbidden in autonomous mode (v1, hard-coded)

`task.delete`, `task.archive`, `task.rename`, `task.description.replace`, `task.assignee.remove`, any `member.remove`, and any operation targeting a board/project outside the declared autonomous `scope`.

## `<task-ref>` resolution order

Adapters resolve `taskRef` in this order, stopping at first success:

1. Full task URL.
2. Native ID.
3. Alias in config `taskAliases`.
4. `clientToken` match in audit log (most recent).
5. Name partial match in audit log scoped to `autonomous.scope` (most recent).
6. Otherwise → `{ ok: false, code: "REF_NOT_RESOLVED", candidates: [...] }`.
