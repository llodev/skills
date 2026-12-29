/** Verbs that `init` writes to `autonomous.allow`. Kept equal to `manifest.json` by a test. */
export const TRELLO_VERBS = [
  "task.create",
  "task.move",
  "task.close",
  "task.due-date.set",
  "task.assignee.add",
  "task.comment.add",
  "checklist.check",
  "trello.task.batch-create-with-checklists",
] as const;
