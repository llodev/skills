# @llodev/pm-tasks-testkit

In-memory fakes for the 7 canonical `pm-tasks` CRUD verbs. Drop this into your test suite to exercise skills or adapters that call `task.create`, `task.move`, `task.close`, `task.due-date.set`, `task.assignee.add`, `task.comment.add`, and `checklist.check` — without touching any real MCP server (Trello, Asana, Jira, etc.).

It also ships the pieces for testing an adapter transport against **captured MCP responses**: a strict recording MCP stub, a fixture loader and a fixture sanitizer. See [Testing against captured MCP responses](#testing-against-captured-mcp-responses).

## Install

```sh
pnpm add -D @llodev/pm-tasks-testkit @llodev/pm-tasks-core
```

## Usage

```ts
import { createFakeAdapter } from "@llodev/pm-tasks-testkit";

// Create an adapter with deterministic id + clock for snapshot tests
const adapter = createFakeAdapter({
  idGenerator: (() => {
    let n = 0;
    return () => `task-${++n}`;
  })(),
  clock: () => "2026-01-01T00:00:00.000Z",
});

// Destructure verbs for cleaner call sites
const create = adapter["task.create"];
const move = adapter["task.move"];
const close = adapter["task.close"];
const addComment = adapter["task.comment.add"];
const setDue = adapter["task.due-date.set"];
const addAssignee = adapter["task.assignee.add"];

// Exercise verbs
const { ref } = await create({ title: "Implement login", list: "backlog" });
await addAssignee({ cardId: ref.id, assignee: "alice" });
await move({ cardId: ref.id, targetList: "in-progress" });
await addComment({ cardId: ref.id, text: "Starting now" });
await setDue({ cardId: ref.id, dueAt: "2026-02-01T00:00:00.000Z" });
await close({ cardId: ref.id });

// Inspect state
const task = adapter.getTask(ref.id);
console.log(task?.assignees); // ["alice"]
console.log(task?.closed); // true

// Clean up between tests
adapter.reset();
```

### With a hypothetical `pm-tasks-jira` adapter

```ts
// pm-tasks-jira/src/adapter.ts
import type { FakeAdapter } from "@llodev/pm-tasks-testkit";

// Your adapter accepts any object with the verb signatures
export function runWorkflow(adapter: FakeAdapter | JiraAdapter) {
  const create = adapter["task.create"];
  return create({ title: "Story" });
}

// pm-tasks-jira/tests/adapter.test.ts
import { createFakeAdapter } from "@llodev/pm-tasks-testkit";
import { runWorkflow } from "../src/adapter.js";

it("creates a task", async () => {
  const fake = createFakeAdapter();
  const result = await runWorkflow(fake);
  expect(result.ok).toBe(true);
});
```

## API

### `createFakeAdapter(opts?): FakeAdapter`

| Option        | Type           | Default                    | Description                                     |
| ------------- | -------------- | -------------------------- | ----------------------------------------------- |
| `idGenerator` | `() => string` | incrementing `fake-N`      | Custom id factory — use for deterministic tests |
| `clock`       | `() => string` | `new Date().toISOString()` | Custom ISO timestamp — use for snapshot tests   |

### Verb signatures

| Verb                | Input                                     | Returns                               |
| ------------------- | ----------------------------------------- | ------------------------------------- |
| `task.create`       | `{ title, description?, list?, ...meta }` | `{ ok, ref: { id, alias }, details }` |
| `task.move`         | `{ cardId, targetList }`                  | `{ ok, verb, cardId, targetList }`    |
| `task.close`        | `{ cardId }`                              | `{ ok }`                              |
| `task.comment.add`  | `{ cardId, text }`                        | `{ ok, commentId }`                   |
| `task.due-date.set` | `{ cardId, dueAt }`                       | `{ ok }`                              |
| `task.assignee.add` | `{ cardId, assignee }`                    | `{ ok }` (idempotent)                 |
| `checklist.check`   | `{ cardId, itemId, state }`               | `{ ok }`                              |

### Introspection methods

| Method          | Description                              |
| --------------- | ---------------------------------------- |
| `getTask(id)`   | Returns the stored `Task` or `undefined` |
| `getAllTasks()` | Returns all stored tasks as an array     |
| `reset()`       | Clears all stored tasks                  |

### `Task` shape

```ts
interface Task {
  id: string;
  title?: string;
  description?: string;
  list: string; // current list/state
  closed: boolean;
  assignees: string[];
  comments: Array<{ id: string; text: string; ts: string }>;
  checklist: Array<{ id: string; text: string; checked: boolean }>;
  dueAt: string | null;
  meta: Record<string, unknown>;
}
```

## Testing against captured MCP responses

A hand-written stub returns whatever its author assumed the server returns, so it can agree with a wrong transport: both read a flat `resp.id` while the live server wraps the result in an envelope, and every test stays green. Capture the real responses once, writes first, keep them as sanitized JSON fixtures and serve them through a stub that is as strict as the server.

Fixtures are frozen snapshots. They catch wrong assumptions and regressions in your own code, not a server that changed later: that needs a live check.

```ts
import { createFixtureLoader, createMcpStub, scanFixtures } from "@llodev/pm-tasks-testkit";

// tests/fixtures/mcp/<name>.json: one sanitized capture per file
const fixture = createFixtureLoader(new URL("./fixtures/mcp/", import.meta.url));

// Allowed argument keys per tool, copied from the live tool schemas
const TOOL_KEYS = {
  get_task: ["task_id", "workspace_id"],
  update_task: ["task_id", "status", "workspace_id"],
};

const { mcp, calls } = createMcpStub(
  new Map([
    ["get_task", fixture("get_task.open")],
    ["update_task", fixture("update_task")],
  ]),
  TOOL_KEYS,
);

const transport = createMyTransport({ mcp });
await transport.taskClose({ taskId: "t1" });
expect(calls.map((c) => c.tool)).toEqual(["get_task", "update_task"]);

// Gate: no capture keeps personal data or a credential
expect(
  await scanFixtures(new URL("./fixtures/", import.meta.url), {
    allowedEmails: ["user@example.com"],
    forbiddenPatterns: [{ pattern: /pk_\d+_/i, label: "personal API token prefix" }],
    forbiddenHosts: ["attachments.example.com"],
    secretEnvVars: ["MY_TOOL_API_TOKEN"],
  }),
).toEqual([]);
```

### `createMcpStub(responses, allowedKeys): { mcp, calls }`

`mcp(toolName, args)` resolves with the entry of `responses` for that tool, and `calls` records every call in order, including the ones that threw.

| Situation                                                    | Result                                        |
| ------------------------------------------------------------ | --------------------------------------------- |
| Tool missing from `allowedKeys`                              | throws `Unknown MCP tool: <tool>`             |
| Argument key outside the tool's allow-list                   | throws `<tool> received unknown keys: <keys>` |
| Tool allowed but missing from `responses`                    | throws `Unexpected MCP call: <tool>`          |
| Response is a function                                       | called with `args` on every call              |
| Response is an `Error`, or a function returns one            | thrown                                        |
| Any other value, including a plain `{ error: "..." }` object | returned as is                                |

### `createFixtureLoader(dir): (name) => unknown`

`dir` is a path or a `file:` URL of a directory (end the URL with `/`). The loader parses `<dir>/<name>.json` and throws when the file is missing or is not valid JSON.

### `findFixtureLeaks(text, rules?)` and `scanFixtures(dir, rules?)`

`findFixtureLeaks` returns the leaks found in one fixture's raw text. `scanFixtures` runs it over every `*.json` under `dir`, recursively, and returns `"<relative path>: <leak>"` entries. A missing directory throws, so a wrong path cannot pass as a clean scan.

| Rule                | Flags                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `allowedEmails`     | every email address **not** in this list (with no list, every email)                                      |
| `forbiddenPatterns` | each `{ pattern, label }` whose pattern matches; the finding is the `label`                               |
| `forbiddenHosts`    | a URL whose parsed hostname equals one of these; a host inside another URL's path or query does not count |
| `secretEnvVars`     | the current value of each environment variable, read at call time; the finding never contains the value   |

## Notes

- `task.move` and `task.close` are **independent** — moving a task does not close it, and closing does not move it.
- `task.assignee.add` is **idempotent** — adding the same assignee twice does not duplicate it.
- `checklist` items must be seeded directly into the task (via `getTask(id)!.checklist.push(...)`) — there is no `checklist.add` verb in the canonical set.
