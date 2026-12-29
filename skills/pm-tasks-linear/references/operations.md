# Linear CRUD operations (v1)

Verb → MCP tool mapping for `@llodev/pm-tasks-linear`. All verbs return the core result envelope; see [`../../pm-tasks-core/references/contract.md`](../../pm-tasks-core/references/contract.md) § Result envelope.

## Verb → MCP tool

| Core verb           | Linear MCP tool                                                       | Arguments                                                                         | Notes                                                                                                                              |
| ------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `task.create`       | `CreateIssue`, then `RetrieveEntities`                                | `team: { id }`, `title`, `description?`, `dueDate?: { date }`, `project?: { id }` | The answer has no URL, so it is read afterwards. If only that read fails, the issue still exists: the result is `ok` without `url` |
| `task.move`         | `UpdateIssue`                                                         | `state`                                                                           | See § State resolution                                                                                                             |
| `checklist.check`   | `UpdateIssue`                                                         | `state`, on the issue in `req.itemId`                                             | `complete` → type `completed`, `incomplete` → type `unstarted`                                                                     |
| `task.close`        | `UpdateIssue`                                                         | `state` of type `completed`                                                       |                                                                                                                                    |
| `task.due-date.set` | `UpdateIssue`                                                         | `dueDate: { date: "YYYY-MM-DD" }`                                                 |                                                                                                                                    |
| `task.assignee.add` | `UpdateIssue`                                                         | `assignee: { id }`                                                                | Replaces. `req.userId` is a UUID, `"me"`, or an alias, name or email from `members[]`                                              |
| `task.comment.add`  | `PostComment`                                                         | `body`, `target: { type: "Issue", id }`                                           | Markdown. The answer has no timestamp; `postedAt` is the local time of the call                                                    |
| `task.parent.set`   | `UpdateIssue`                                                         | `parent: { id }` or `null`                                                        | Any depth                                                                                                                          |
| `task.estimate.set` | `RetrieveEntities` → `UpdateIssue` (estimate) → `UpdateIssue` (label) | `estimate: { points }`, `labels`                                                  | See [`estimation.md`](estimation.md)                                                                                               |
| `task.sprint.set`   | `UpdateIssue`                                                         | `cycle`                                                                           | See § Cycles                                                                                                                       |

Every `UpdateIssue` also takes `issue: { id }`.

## Issue references

`UpdateIssue` and `PostComment` accept a UUID only. `RetrieveEntities` accepts a UUID, a key or a URL, so it resolves the other two:

```json
{
  "entities": [{ "type": "Issue", "id": "ENG-42" }],
  "selectByType": { "Issue": { "identifier": true, "url": true, "status": true, "labels": true } }
}
```

The answer is `{ "entities": [{ "id": "<uuid>", … }] }`. An unknown issue gives `{ "entities": [] }`, not an error, and a deleted one comes back with `trashed: true`. Both are `NOT_FOUND`. One call takes at most 10 entities.

Without a reference, look in the audit log for the `clientToken`, or search for the title. Several matches are `REF_NOT_RESOLVED`, with the candidates.

## Answers and warnings

`CreateIssue` and `UpdateIssue` answer `{ "issue": { "id", "title", "identifier" } }`. A field the team does not support can be skipped in that same successful answer:

```json
{
  "issue": { "id": "…", "title": "…", "identifier": "ENG-42" },
  "warnings": ["The requested cycle was not applied because the team doesn't use cycles."]
}
```

"was not applied" is a failed write: `NOT_APPLICABLE`. Two exceptions come back as `ok: true` with `details.warnings`, and must be reported: any warning on `CreateIssue`, because the issue exists, and any other text on `UpdateIssue`.

## State resolution

| Core target        | State type  |
| ------------------ | ----------- |
| `"open"`           | `unstarted` |
| `"wip"`            | `started`   |
| `"done"`           | `completed` |
| a type, id or name | itself      |

The first entry of `config.states[]` with that type, id or name gives `state: { id }`. A team can have several states of one type, so order `states[]` with the one you want first. When the config has none, the type goes as `{ type }` and Linear picks the state; any other text goes as `{ name }` and is refused when the team does not have it. Names are for something the user typed; an agent chooses by type. In autonomous mode there is no such fallback: a state that is not in `config.states[]` is `INVALID_REQUEST`.

## Labels

- In `CreateIssue`: `labels: [{ id }]`.
- In `UpdateIssue`: operations, `[{ "type": "add", "ids": ["…"] }, { "type": "remove", "ids": ["…"] }]`. Both can go in one call, and labels that are not named stay.

## Cycles

`req.sprintRef` is `"current"`, `"next"`, a cycle UUID, or a cycle name or number. A name or number needs `ListCycles` with `select: { id, name, number }`, because `number` is not in the default answer. No match is `NOT_FOUND`, and nothing is written. With `cycles.enabled: false` the verb answers `NOT_APPLICABLE` without a call.

## Temporal handling

Linear version of the principle in core [`lifecycle-fidelity.md`](../../pm-tasks-core/references/lifecycle-fidelity.md).

| Moment | What to do                             | What Linear does                                         |
| ------ | -------------------------------------- | -------------------------------------------------------- |
| Create | send `dueDate`, the plan               |                                                          |
| Start  | `task.move(_, "wip")`                  | sets `startedAt` when the issue enters a `started` state |
| Close  | `task.close`; leave `dueDate` as it is | sets `completedAt`                                       |

Labels, assignee, estimate and priority at creation are chosen in Phases 4 and 5. The typed `taskCreate` sends only title, description, date and project.

## Idempotency

| Verb                                         | Rule                                                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `task.create`                                | Linear does not deduplicate. Search for the title with `SearchEntities`, and check the description of the candidates for `[ct:<token>]`. The search is by meaning, so the token alone may not be found |
| `task.move`, `task.close`, `checklist.check` | repeating the same state changes nothing                                                                                                                                                               |
| `task.estimate.set`                          | the last estimate wins; its `est:` label replaces the older one                                                                                                                                        |
| `task.comment.add`                           | repeating posts a second comment. With a `clientToken`, start the comment with `[ct:<token>]` and look for it first with `QueryIssueActivity`; the typed runtime does not do this                      |

## Error codes

| Code              | When                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOT_FOUND`       | "Could not find or access …", `entities: []`, or no cycle with that name or number                                                                        |
| `INVALID_REQUEST` | invalid arguments, a state the team does not have, an unknown person, a missing `dueAt`, or `linearTarget: "points"` with a strategy that gives no points |
| `NOT_APPLICABLE`  | cycles or estimation disabled in the config, estimates turned off in the team, or a field "not applied"                                                   |
| `AUTH_ERROR`      | the MCP session has no access                                                                                                                             |
| `RATE_LIMITED`    | too many calls: wait, then resend only what did not land                                                                                                  |
| `MCP_ERROR`       | anything else; `details.message` has the original text                                                                                                    |

"Could not find or access" also covers an issue that exists in a workspace the session cannot see.

## Result envelope — Linear-specific `details`

| Verb                | `details` fields                                                                      |
| ------------------- | ------------------------------------------------------------------------------------- |
| `task.create`       | `{ id: "<uuid>", url?: string }`                                                      |
| `task.move`         | `{ previousListOrSectionId: null, newListOrSectionId: "<stateId>" }`                  |
| `checklist.check`   | `{ previousState: "incomplete" or "complete", newState: "complete" or "incomplete" }` |
| `task.close`        | `{ closed: true, movedToListOrSectionId: "<stateId>" }`                               |
| `task.due-date.set` | `{ previousDueAt: null, newDueAt: "YYYY-MM-DD" }`                                     |
| `task.assignee.add` | `{ added: true, currentAssigneeIds: ["<userId>"] }`                                   |
| `task.comment.add`  | `{ commentId: "<id>", postedAt: "<ISO8601>" }`                                        |
| `task.parent.set`   | `{ previousParentId: null, newParentId: "<issueId or null>" }`                        |
| `task.estimate.set` | `{ normalized: NormalizedEstimate, fieldWritten: "estimate" or null }`                |
| `task.sprint.set`   | `{ previousSprintRef: null, newSprintRef: "<cycleId>", "current" or "next" }`         |

Any verb can add `warnings: string[]` to these, see § Answers and warnings.
