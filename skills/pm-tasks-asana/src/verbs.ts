/** Verbs that `init` writes to `autonomous.allow`. Kept equal to `manifest.json` by a test. */
export const ASANA_VERBS = [
  "task.create",
  "task.move",
  "task.close",
  "task.due-date.set",
  "task.assignee.add",
  "task.comment.add",
  "checklist.check",
] as const;
