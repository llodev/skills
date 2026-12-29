# Linear ingestion anti-patterns

Apply when Phase 4 / Phase 5 / Phase 5b target Linear. Authoritative formatting + publish detail lives in [`../SKILL.md`](../SKILL.md).

## Paste health and fallbacks

- Generic card title maps to Linear `title` — if absent, synthesize from the first non-empty heading.
- Description sections map to Markdown headings with **literal newlines** — never use `\n` escape sequences in strings passed to Linear MCP tools (the MCP server instructions explicitly require literal newlines).
- If no `.linear.json` is found, produce a paste-ready Markdown issue body and print install instructions. Do not silently skip config loading.

## Linear

**NEVER ignore `warnings` in an answer.**
`UpdateIssue` can return the issue and still skip a field: "The requested cycle was not applied because the team doesn't use cycles." On an update, "was not applied" is a failed write. Any other warning, and every warning on a create, goes in the report to the user, because the write itself landed.

**NEVER fake checklists with `- [ ]` in description.**
It is text with no state. Checklist items are **sub-issues** (`CreateIssue` with `parent: { id }`), and `checklist.check` moves the sub-issue to a completed state.

**NEVER assume cycles exist on a team.**
Check `config.cycles.enabled` before offering a sprint. When it is `false`, answer `NOT_APPLICABLE`. When it is `true` and no cycle matches, answer `NOT_FOUND`; do not pick another cycle.

**NEVER resolve state by name.**
Linear state names are locale-dependent, customizable by each team, and can change at any time. Always resolve states by **type** string (`unstarted`, `started`, `completed`, `canceled`, `backlog`, `duplicate`). Read from `config.states[]` which maps type → id. A name is only for something the user typed. Hard-coding names like `"In Progress"` or `"Done"` will break when teams rename them.

**NEVER send a key or a URL to a write.**
`UpdateIssue` and `PostComment` take a UUID only, and `ENG-42` fails with `Invalid UUID`. Resolve it with `RetrieveEntities`. When that returns `entities: []`, stop: creating a new issue in its place makes a duplicate or a typo permanent.

**NEVER send plain strings for related entities.**
It is `state: { id }`, `assignee: { id }`, `dueDate: { date }`, `estimate: { points }`. `assignee` takes no name, no email and no "me".

**NEVER delete an issue to undo a mistake.**
The MCP has `DeleteIssue`, but `task.delete` is banned by core in autonomous mode, and it takes the comments and history with it. Close the issue as canceled, or ask the user.

**NEVER treat `task.assignee.add` as multi-assignee.**
Linear supports only one assignee per issue. `UpdateIssue { assignee }` is a **set** operation, not an add. Passing a second assignee replaces the first. If the calling convention (e.g. Asana) expects multi-assignee, adapt by picking the primary assignee and discarding the rest (document this in the task comment if relevant).

**NEVER pass `linearTarget: "points"` with a non-point strategy.**
`ideal_days` and `ideal_hours` give no points. With `linearTarget: "points"` the transport returns `INVALID_REQUEST`. This is a config coherence error — fix by re-running `pm-tasks-linear init` and aligning the strategy with the target.

**NEVER** overwrite `dueDate` when closing a Linear issue. **Why:** Linear records the real dates in `startedAt` and `completedAt`. The Trello rule is the opposite, because Trello has no such dates: do not carry it over.

## Cross-tool

**NEVER** apply Linear's rules (UUID-only writes, label operations, states by type, one assignee, cycles per team) to another adapter after switching targets mid-chat. Re-load that adapter's SKILL.md and apply only its rules.

## Auditing

`RetrieveEntities` returns current values. To see who changed what and when, use `QueryIssueActivity`, or the activity feed of the issue in Linear.
