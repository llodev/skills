---
"@llodev/pm-tasks-trello": patch
---

`init` writes every verb to `autonomous.allow`

It used to write four, without `task.move`, `task.due-date.set`, `task.assignee.add` and the batch create. From `@llodev/pm-tasks-core` 1.18.0 the runtime refuses a verb outside the list when `LLODEV_PM_TASKS_AUTONOMOUS=1`, so with the old list a multi-task loop would comment on a card and close it without moving it.

The block is still written with `enabled: false`: remove the verbs you do not want before you turn it on.

**If you already have a `.trello.json`,** nothing changes in it. Add the missing verbs by hand or run `npx @llodev/pm-tasks-trello init` again.
