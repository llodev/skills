---
name: pm-tasks-asana
description: >-
  Asana adapter for the @llodev/pm-tasks-* family: turns a plan into Asana tasks
  and subtasks, and updates tasks that already exist. Use when the user mentions
  Asana, asks to "create Asana task", "publish to Asana", "post to Asana",
  "format as Asana task", "add comment in Asana", or uses --publish-asana; OR
  for CRUD on existing Asana tasks (move section, check subtask, close task,
  change due date, assign person, comment); OR when another agent invokes it for
  Asana with the [autonomous] / --auto sentinel or for plan-execution sync.
  Asana model: workspace > project > section > parent task > subtasks (one
  level), custom fields by GID, one assignee plus followers. Modes: paste-ready
  (no MCP needed), MCP publish (Asana MCP), autonomous (write-through with
  allowlist), plan-execution. Implements 7 verbs (task.create, task.move,
  checklist.check, task.close, task.due-date.set, task.assignee.add,
  task.comment.add). Requires @llodev/pm-tasks-core installed.
license: MIT
metadata:
  version: 1.12.1
  tags:
    - agent-skill
    - asana
    - plan-to-tasks
    - pm-tools
  family: pm-tasks
  role: adapter
  tool: asana
compatibility:
  agents:
    - claude-code
    - cursor
    - codex
    - windsurf
    - cline
    - roo-code
---

# pm-tasks-asana

Turns the generic card built by `pm-tasks-core` into Asana tasks, as paste-ready text or through the Asana MCP, and updates tasks that already exist.

## Routing

Pick one mode and read its files completely before the first write.

| Mode           | Trigger                                                                                                   | Path                               | MANDATORY read                                                                                                                                  | Do NOT load                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Paste-only     | "format as Asana task", no publish intent                                                                 | Phases 1–3 (core) → 4, then output | core [`contract.md`](../pm-tasks-core/references/contract.md) (Phases 1–3) and [`generic-card.md`](../pm-tasks-core/references/generic-card.md) | `operations.md`, `mcp-setup.md`                                          |
| MCP publish    | "publish to Asana", "create on Asana", `--publish-asana`                                                  | Phases 1–3 (core) → 4 → 5          | the paste-only files and [`anti-patterns/asana.md`](anti-patterns/asana.md)                                                                     | core `plan-execution.md`                                                 |
| CRUD           | "check subtask N", "close task Y", "assign Alice to Z", "move X to done", "comment on X"                  | Phase 6                            | [`operations.md`](references/operations.md)                                                                                                     | core `generic-card.md`, or core `contract.md` beyond its result envelope |
| Plan-execution | plan path (`docs/plans/*.md`) for work in progress, `--plan-exec`, or a plan reference plus `.asana.json` | Phase 7                            | core [`plan-execution.md`](../pm-tasks-core/references/plan-execution.md) and [`operations.md`](references/operations.md)                       | core `generic-card.md`, until a task is missing                          |

**Autonomous is a modifier, not a fifth mode.** With `[autonomous]` or `--auto` in the prompt, or `LLODEV_PM_TASKS_AUTONOMOUS=1`, keep the mode above, apply Phase 5b, and also read [`operations.md`](references/operations.md), core [`autonomous-mode.md`](../pm-tasks-core/references/autonomous-mode.md), and core [`audit-log-format.md`](../pm-tasks-core/references/audit-log-format.md). Without one of those signals every write needs a yes from the user, CRUD included. Never infer it.

Two conditional files: [`mcp-setup.md`](references/mcp-setup.md) only when no Asana MCP tool is available, and core [`attribution.md`](../pm-tasks-core/references/attribution.md) only when `config.attribution.enabled` is `true`.

## Asana model

Where Asana differs from what the card, or another tracker, suggests:

- **Subtasks inherit nothing.** No project, section, assignee, date or custom field comes from the parent. `subtaskDefaults.inheritParentFields` is a floor (always copy these), not a whitelist: each subtask still gets its own domain fields and due date.
- **One assignee.** Everyone else is a follower. `task.assignee.add` replaces the current assignee.
- **A section belongs to a project,** and a task can be in several projects. "Move" means "add to this project, in this section".
- **Complete and "in the Done section" are independent.** `task.close` does not move the task, and a move does not complete it.
- **Custom fields are GIDs,** for the field and for the option. The same display name can exist twice.

## Before you write, ask

- **Parent or leaf?** It decides where effort, dates and domain fields go. A field with `rollsUpFromSubtasks: true` belongs on leaves only; on a parent that has subtasks, Asana already shows the sum, and a value of its own counts twice.
- **What does this subtask touch?** Fill its fields from its own work, not from the parent's. A blank domain field hides it from every filtered view.
- **Is this date a plan or a fact?** `due_on` is the plan. Asana records the fact in `completed_at`. Overwriting `due_on` at close erases the comparison.
- **Would running this twice create it twice?** Asana does not deduplicate. When the caller gives a `clientToken`, search the project for `[ct:<token>]` in the description before `task.create`, and start the new description with it.
- **Could someone act on the task without the plan?** If not, the description is missing the goal or the done criteria.

## Phase 4 — Asana formatting

| Generic card                       | Asana                                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Title                              | `name`, 80 characters or fewer so a board column does not cut it                                                           |
| Description sections               | bold labels, never `##`: `**Goal**` in paste output, `<strong>Goal</strong>` in `html_notes`                               |
| Out of scope, Next step            | paste output only; leave them out of a published task                                                                      |
| Implementation + Verification list | one subtask per item, nested bullets flattened                                                                             |
| Labels                             | custom field options, resolved through `.asana.json` `customFields[]`                                                      |
| Effort                             | number field, converted to its `unit`: 12 h into a `minutes` field is `720`. Leaves only when `rollsUpFromSubtasks` is set |
| Due date                           | `due_on`, `YYYY-MM-DD`                                                                                                     |
| Timeline estimate                  | a table in the description. It is prose, so it may show the parent's total                                                 |
| Assignee                           | GID from `.asana.json` `members[]`, or `me`                                                                                |

### `html_notes` is strict XML

One bad character rejects the whole task with `XML is invalid`. `notes` never fails, but it is plain text and shows `**` as typed.

- Escape `&`, `<` and `>` in all plan text first: `Promise<T>` becomes `Promise&lt;T&gt;`.
- Use one `<body>` root and only `strong em u s code pre ol ul li a blockquote h1 h2 hr img table tr td`. `<p>`, `<br>`, `<th>` and `<thead>` are rejected. Only `<a>` takes attributes.
- Separate paragraphs with a newline. Write a table header as `<td><strong>…</strong></td>`.

```xml
<body><strong>Goal</strong>
R&amp;D parses <code>Promise&lt;T&gt;</code>

<strong>Done when</strong>
<ul><li>All parser tests pass</li></ul></body>
```

## Phase 5 — MCP publish

Tool names use the prefix `mcp__claude_ai_Asana__`. A server registered under another name has its own prefix (`mcp__asana__`); tools and arguments are the same.

1. **Read `.asana.json`** in full. Every GID comes from it, or from `get_project` when it is stale.
2. **Resolve** the assignee, the section, the custom fields, and one field map per subtask.
3. **Preview** the parent and every subtask with their fields, and wait for a yes. Nothing is written before it.
4. **Create the parent.** Leave out every `rollsUpFromSubtasks` field when it will have subtasks.

   ```json
   {
     "tasks": [
       {
         "name": "Parse generics",
         "html_notes": "<body><strong>Goal</strong>\n…</body>",
         "project_id": "<projectGid>",
         "section_id": "<sectionGid>",
         "assignee": "<userGid>",
         "due_on": "2027-01-15",
         "custom_fields": "{\"<fieldGid>\":\"<optionGid>\"}"
       }
     ]
   }
   ```

   `custom_fields` is a JSON **string** in `create_tasks` and an **object** in `update_tasks`.

5. **Create the subtasks** in one `create_tasks` call, up to 50, each with `parent: <parentGid>`, its own `name`, `assignee`, `due_on` and `custom_fields`.
6. **Check, then report.** Read `failed[]` in both responses, then list parent and subtasks with permalinks.

Attribution, when enabled: append `descriptionFooter` inside `<body>`, escaped. Comments get `commentPrefix`, or `autonomousCommentPrefix` in autonomous mode.

### When a write does not work

The batch tools do not raise an error for a rejected task, so a call that "worked" may have written nothing.

| You see                                     | Cause                                              | Do                                                                                              |
| ------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `failed[]` with `XML is invalid`            | unescaped character or a tag outside the list      | fix `html_notes`, resend that task only                                                         |
| `data: []` and `failed: []` on an update    | unknown item key, dropped without a warning        | compare the keys with [`operations.md`](references/operations.md); do not report success        |
| Task created, but in no project             | `memberships` was sent                             | `update_tasks` with `add_projects`; do not create it again                                      |
| Some subtasks in `failed[]`, parent created | those items are invalid                            | keep the parent, resend only the failed items with the same `parent`, and say which ones failed |
| `forbidden` on a task GID                   | wrong GID, or the MCP is signed in as someone else | check the permalink, then `get_me`; a retry gives the same answer                               |
| Timeout on a create                         | the task may exist                                 | search the project for the name before sending it again                                         |
| Rate limit                                  | too many calls                                     | wait, then resend only what is not in `data[]`                                                  |
| No Asana tool available                     | MCP not connected                                  | offer the paste output now, and [`mcp-setup.md`](references/mcp-setup.md) for later             |

## Phase 5b — Autonomous

Skip step 3 (the preview). Before the first write, check the config; on a failed check, write nothing and return the code:

| Check                                                                              | Code when it fails    |
| ---------------------------------------------------------------------------------- | --------------------- |
| `autonomous` exists and `autonomous.enabled` is `true`                             | `INVALID_CONFIG`      |
| the verb is not banned by core, such as `task.delete` or `task.rename`             | `FORBIDDEN_VERB`      |
| the verb is in `autonomous.allow`                                                  | `ALLOWLIST_VIOLATION` |
| the target GIDs are in `autonomous.scope.projects` and `autonomous.scope.sections` | `OUT_OF_SCOPE`        |

`init` writes every verb to `allow` but leaves `enabled: false`; only the user turns it on. Configs from older versions can lack `task.move`, `task.assignee.add` and `task.due-date.set`, which blocks the moves and the escalation below: name the missing verbs, and never edit `autonomous` yourself. `task.create` covers the fields set at creation; later custom-field edits are out of scope.

In a multi-task loop, mirror each transition **when it happens**, never in a batch at the end:

| Transition    | Calls, in this order                                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task start    | `task.move(_, "wip")`, then `get_task` for the current `due_on`, then `update_tasks` with `start_on: <today>` **and** that `due_on` (Asana refuses `start_on` alone) |
| Step complete | `checklist.check` on the subtask                                                                                                                                     |
| Task complete | `task.move(_, "done")` → `task.comment.add` with the commit SHA and branch → `task.close`. Leave `due_on` as it is                                                   |
| Task failed   | `task.comment.add` with the failure mode, then `update_tasks` with `add_followers: ["<escalateToAlias GID>"]`. Do NOT call `task.move(_, "done")` or `task.close`    |

`"wip"`, `"done"` and `"open"` resolve through `defaults.wipSectionAlias`, `doneSectionAlias` and `openSectionAlias`. `init` does not write these three: if one is missing, ask for the section (autonomous: skip the move, and say so in the comment) instead of guessing by name.

To audit what an agent did, read `get_task_stories`; `get_task` returns comments only.

## Phase 6 — CRUD on existing tasks

State the task, by name and link, and the change in one line, and wait for a yes (autonomous: Phase 5b instead). Skip the write when the task is already in the requested state.

Resolve `<task-ref>` from a permalink (the last number in `…/project/<project>/task/<task>` or in the older `…/0/<project>/<task>`), a bare GID, or a `taskAliases` entry. A name that matches several tasks is `REF_NOT_RESOLVED`: list the candidates and ask.

| Verb                | Call           | Fields of the item, or arguments             |
| ------------------- | -------------- | -------------------------------------------- |
| `task.create`       | `create_tasks` | Phase 5                                      |
| `task.move`         | `update_tasks` | `add_projects: [{ project_id, section_id }]` |
| `checklist.check`   | `update_tasks` | `completed: true`, on the subtask GID        |
| `task.close`        | `update_tasks` | `completed: true`, on the parent GID         |
| `task.due-date.set` | `update_tasks` | `due_on`, or `null` to clear                 |
| `task.assignee.add` | `update_tasks` | `assignee` replaces; `add_followers` adds    |
| `task.comment.add`  | `add_comment`  | `task_id`, `text`                            |

`update_tasks` takes `tasks: [{ "task": "<gid>", … }]`. Every verb returns the core [result envelope](../pm-tasks-core/references/contract.md); the `details` per verb are in [`operations.md`](references/operations.md).

## Phase 7 — Plan-execution

Match the plan's H3 headings against the open tasks in scope (`get_tasks`), by exact and case-sensitive name, and return `{ found, missing, ambiguous }`. Code can use `requireConfig` and `discoverPlanTasks` from `@llodev/pm-tasks-core/plan-execution`; without code, apply the same rule by reading. The **calling agent** decides what to do with each bucket and owns the task loop; this skill only runs the verbs it asks for.

## NEVER

The ones that cost the most. The full list is in [`anti-patterns/asana.md`](anti-patterns/asana.md).

- **NEVER** report success from `summary` or from the absence of an error. **Why:** rejected tasks arrive in `failed[]` of a normal response.
- **NEVER** send display names in `custom_fields`, or a GID you did not read. **Why:** names change in the UI, and an invented GID can belong to another project.
- **NEVER** move a task to another project with `add_projects` alone. **Why:** it stays in the old one too; send `remove_projects` in the same item.
- **NEVER** set `due_on` to the completion day. **Why:** it destroys the planned date, and `completed_at` already has the real one.
- **NEVER** rerun a whole publish after a partial failure. **Why:** every task that worked is created a second time.

## Standalone fallback

Without `@llodev/pm-tasks-core`: ask for a title and subtask names, and produce the paste-ready body from this file alone. Scope, audience and fidelity are not inferred. Print: _"Install `@llodev/pm-tasks-core` for the full flow."_

## Config and init

Lookup: `<git-root>/.asana.json` → `~/.config/llodev/pm-tasks/asana.json` → stop with init instructions. Schema: [`schemas/config.json`](schemas/config.json).

```sh
npx @llodev/pm-tasks-asana init            # reads workspaces, projects, sections and fields
npx @llodev/pm-tasks-asana init --doctor   # health checks first
```

`init` reads a Personal Access Token from `LLODEV_PM_TASKS_ASANA_PAT`. Never write it to the JSON.

> **Narration language.** When `.asana.json` sets `locale`, comments and other text the agent writes MUST use it. Task title, description and subtasks keep the plan's language.
