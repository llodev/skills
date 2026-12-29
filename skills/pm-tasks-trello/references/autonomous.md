# Autonomous mode — Trello overlay

Supplements [`skills/pm-tasks-core/references/autonomous-mode.md`](../../pm-tasks-core/references/autonomous-mode.md) with Trello-specific guidance.

## Scope semantics

`autonomous.scope.boards` → values are Trello board IDs (24-char hex). Operations targeting any card outside these boards fail `OUT_OF_SCOPE`.

`autonomous.scope.lists` → values are list IDs. For `task.create`, the target list MUST be in this set. For `task.move` and `task.close`, the destination list MUST be in this set.

## Allowlist defaults (suggested by `init`)

```json
"autonomous": {
  "enabled": false,
  "allow": [
    "task.create", "task.move", "task.close", "task.due-date.set", "task.assignee.add",
    "task.comment.add", "checklist.check", "trello.task.batch-create-with-checklists"
  ],
  "scope": { "boards": ["<board-id>"], "lists": ["<list-id>"] },
  "rateLimit": { "writesPerMinute": 30, "commentsPerMinute": 10 },
  "auditLog": "~/.local/share/llodev/pm-tasks/trello/audit.log"
}
```

`init` lists every verb and fills `scope` with the boards and lists you picked. It writes `enabled: false`: review the block, remove what you do not want, then turn it on.

The multi-task loop needs `task.move`, `task.comment.add`, `task.close` and `checklist.check`. Without one of them each card is left half updated. The batch create also needs `task.create`, because it creates every card through that verb.

## Audit log entries — verb-specific shape

```jsonl
{"ts":"...","verb":"task.create","tool":"trello","ok":true,"id":"<cardId>","url":"https://trello.com/c/<shortLink>","name":"...","clientToken":"...","scope":{"board":"<boardId>","list":"<listId>"},"session":"..."}
{"ts":"...","verb":"task.move","tool":"trello","ok":true,"id":"<cardId>","previousListId":"<oldListId>","newListId":"<wipListId>","targetList":"wip","session":"..."}
{"ts":"...","verb":"checklist.check","tool":"trello","ok":true,"id":"<cardId>","item":"<checkItem name>","session":"..."}
{"ts":"...","verb":"task.close","tool":"trello","ok":true,"id":"<cardId>","session":"..."}
{"ts":"...","verb":"task.due-date.set","tool":"trello","ok":true,"id":"<cardId>","due":"2026-07-01T00:00:00Z","session":"..."}
{"ts":"...","verb":"task.assignee.add","tool":"trello","ok":true,"id":"<cardId>","userAlias":"me","session":"..."}
{"ts":"...","verb":"task.comment.add","tool":"trello","ok":true,"id":"<cardId>","commentId":"<actionId>","clientToken":"...","session":"..."}
```

## Rate-limit handling

`atlassian-trello-mcp` returns HTTP 429 with `Retry-After` header. Adapter inspects the error, returns `{ ok: false, code: "RATE_LIMITED", details: { retryAfterSeconds: <n> } }`. Skill does NOT auto-retry — caller decides.

## Failure recovery for partial `task.create`

If `create_card` succeeds but `trello_create_checklist` or `trello_create_check_item` fails:

- Return `{ ok: false, code: "MCP_ERROR" }` with `details: { partialCard: { id, url }, completedSteps: [...], failedStep: "..." }`.
- Caller can retry with same `clientToken` — idempotency check finds the partial card, only retries the failed steps.

## Card lifecycle pattern (continuous loop)

Implements the contract in [`../../pm-tasks-core/references/autonomous-mode.md`](../../pm-tasks-core/references/autonomous-mode.md) § **Continuous operation across multi-task loops** for Trello specifically. The controlling agent MUST mirror each task transition on the corresponding card in real time — not batched at end-of-loop.

Concrete MCP calls per transition:

| Transition           | Canonical verb + MCP call(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task start           | `task.move(cardId, "wip")` → `mcp__trello__move_card { cardId, idList: <wipListId> }`. If `lists.wip` not in config, skip silently and emit `WARN: task.move skipped — "wip" not in lists config` to audit log. **then** stamp start: `mcp__trello__update_card { id: <cardId>, start: <today> }`. See [`operations.md`](operations.md) § Temporal handling.                                                                                                                                                                                                                                                                                              |
| Step complete        | `checklist.check` → `mcp__trello__trello_update_check_item { cardId, checkItemId, state: "complete" }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Task complete (full) | `task.move(cardId, "done")` → `mcp__trello__move_card { cardId, idList: <doneListId> }` then `task.comment.add` → `mcp__trello__trello_add_comment { cardId, text: "🤖 [agent] Task complete. Commit: <SHA>. <branch>." }` then `task.close` → `mcp__trello__update_card { id: <cardId>, due: <actual>, dueComplete: true }` (overwrite due with the actual completion date and set `dueComplete: true` in one call) and set/replace the single plan footer in `desc` (`— Planned: due <plannedDue> · est <estimate> —`, localized; replace-not-duplicate; never touch the attribution footer). See [`operations.md`](operations.md) § Temporal handling. |
| Task failed          | `task.comment.add` → `mcp__trello__trello_add_comment` with failure mode + `mcp__trello__trello_add_member_to_card { cardId, memberId: <escalateToAliasId> }`. Do NOT call `task.move(_, "done")` or `task.close`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Resolve `<wipListId>` / `<doneListId>` from `.trello.json` via `lists.wip` / `lists.done`. The IDs MUST already be in `autonomous.scope.lists` — otherwise the verb returns `OUT_OF_SCOPE`.

### Pacing

Per-task overhead: ~3 MCP calls + 1 per step. A typical 8-step task runs in ~11 calls per lifecycle. Even a 50-task sweep stays well below Trello's 300-req/10s limit.

### Anti-pattern (Trello-specific)

NEVER:

- Leave 16+ cards in `Backlog` and `move_card` all of them to `Done` in a final sweep. The activity feed shows 16 simultaneous transitions with no "in progress" history — useless for the human reading the board.
- Use `trello_add_comment` with the commit SHA only on the last card of a sweep, summarizing all tasks. Each task gets its own commit, so each card gets its own SHA comment.
- Skip `dueComplete: true` when closing — see [`operations.md`](./operations.md) § `task.close`.
