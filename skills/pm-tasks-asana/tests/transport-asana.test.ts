import { describe, it, expect } from "vitest";
import {
  createAsanaTransport,
  type AsanaConfig,
  type CreateAsanaTransportOptions,
} from "../src/transport-asana.js";
import { makeMcp, mcpFixture } from "./helpers/mcp-stub.js";

const PROJECT = "1200000000000001";
const OTHER_PROJECT = "1200000000000002";
const SECTION = "1200000000000011";
const TASK = "1200000000000101";
const USER = "1200000000000201";
const STORY = "1200000000000301";

const CREATED = mcpFixture("create_tasks.created");
const UPDATED = mcpFixture("update_tasks.updated");
const MOVED = mcpFixture("update_tasks.moved");
const NO_CHANGE = mcpFixture("update_tasks.no_change");
const FORBIDDEN = mcpFixture("update_tasks.failed_forbidden");
const COMMENTED = mcpFixture("add_comment.created");
const MEMBERSHIPS = mcpFixture("get_task.memberships");

const CONFIG: AsanaConfig = {
  projects: [
    { id: OTHER_PROJECT, alias: "other" },
    { id: PROJECT, alias: "main" },
  ],
  sections: [{ id: SECTION, projectAlias: "main" }],
};

function setup(responses: Record<string, unknown>, config?: AsanaConfig) {
  const { mcp, calls } = makeMcp(responses);
  const opts: CreateAsanaTransportOptions = config ? { mcp, config } : { mcp };
  return { transport: createAsanaTransport(opts), calls };
}

describe("createAsanaTransport — taskCreate", () => {
  const req = { boardOrProjectId: PROJECT, listOrSectionId: SECTION, name: "Hello" };

  it("sends project_id + section_id and reads the task from data[]", async () => {
    const { transport, calls } = setup({ create_tasks: CREATED });
    const result = await transport.taskCreate({ ...req, description: "world" });
    expect(calls).toEqual([
      {
        tool: "create_tasks",
        args: {
          tasks: [{ name: "Hello", project_id: PROJECT, section_id: SECTION, notes: "world" }],
        },
      },
    ]);
    expect(result).toEqual({
      ok: true,
      data: {
        id: TASK,
        url: `https://app.asana.com/1/1200000000000000/project/${PROJECT}/task/${TASK}`,
      },
    });
  });

  it("reports a rejected task instead of success", async () => {
    const { transport } = setup({ create_tasks: mcpFixture("create_tasks.failed_section") });
    const result = await transport.taskCreate({ ...req, listOrSectionId: "1" });
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_REQUEST",
      details: { message: "memberships: [0]: section: Unknown object: 1", verb: "task.create" },
    });
  });

  it("omits url when the server sends none", async () => {
    const { transport } = setup({
      create_tasks: { data: [{ gid: TASK }], failed: [], summary: "" },
    });
    expect(await transport.taskCreate(req)).toEqual({ ok: true, data: { id: TASK } });
  });

  it.each([
    ["description and token", { description: "body", clientToken: "abc" }, "[ct:abc] body"],
    ["token only", { clientToken: "abc" }, "[ct:abc]"],
    ["neither", {}, undefined],
  ])("notes: %s", async (_label, extra, notes) => {
    const { transport, calls } = setup({ create_tasks: CREATED });
    await transport.taskCreate({ ...req, ...extra });
    const [task] = calls[0].args.tasks as Array<Record<string, unknown>>;
    expect(task.notes).toBe(notes);
    expect("notes" in task).toBe(notes !== undefined);
  });

  it("maps dueDate to due_on and omits it when absent", async () => {
    const { transport, calls } = setup({ create_tasks: CREATED });
    await transport.taskCreate({ ...req, dueDate: "2027-01-15" });
    await transport.taskCreate(req);
    const items = calls.map((c) => (c.args.tasks as Array<Record<string, unknown>>)[0]);
    expect(items[0].due_on).toBe("2027-01-15");
    expect("due_on" in items[1]).toBe(false);
  });

  it("rejects a malformed dueDate without calling the MCP", async () => {
    const { transport, calls } = setup({ create_tasks: CREATED });
    const result = await transport.taskCreate({ ...req, dueDate: "15/01/2027" });
    expect(result).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
    expect(calls).toHaveLength(0);
  });
});

describe("createAsanaTransport — taskMove", () => {
  const req = { taskId: TASK, targetListOrSectionId: SECTION };
  const moveCall = {
    tool: "update_tasks",
    args: {
      tasks: [{ task: TASK, add_projects: [{ project_id: PROJECT, section_id: SECTION }] }],
    },
  };
  const moved = {
    ok: true,
    data: { previousListOrSectionId: null, newListOrSectionId: SECTION },
  };

  it("takes the project from the configured section, in one call", async () => {
    const { transport, calls } = setup({ update_tasks: MOVED }, CONFIG);
    expect(await transport.taskMove(req)).toEqual(moved);
    expect(calls).toEqual([moveCall]);
  });

  it.each([
    ["no config", undefined],
    ["section not in config", { ...CONFIG, sections: [] }],
    ["section with an unknown project alias", { ...CONFIG, projects: [] }],
  ])("reads the task's project when there is %s", async (_label, config) => {
    const { transport, calls } = setup({ get_task: MEMBERSHIPS, update_tasks: MOVED }, config);
    expect(await transport.taskMove(req)).toEqual(moved);
    expect(calls).toEqual([
      {
        tool: "get_task",
        args: {
          task_id: TASK,
          include_comments: false,
          include_subtasks: false,
          opt_fields: "memberships.project.gid",
        },
      },
      moveCall,
    ]);
  });

  it.each([
    ["no project", []],
    ["several projects", [{ project: { gid: PROJECT } }, { project: { gid: OTHER_PROJECT } }]],
  ])("does not guess when the task is in %s", async (_label, memberships) => {
    const { transport, calls } = setup({
      get_task: { data: { gid: TASK, memberships } },
      update_tasks: MOVED,
    });
    expect(await transport.taskMove(req)).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
    expect(calls.map((c) => c.tool)).toEqual(["get_task"]);
  });

  it("reports a get_task error and writes nothing", async () => {
    const { transport, calls } = setup({ get_task: new Error("429 rate limit") });
    expect(await transport.taskMove(req)).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect(calls.map((c) => c.tool)).toEqual(["get_task"]);
  });

  it("reports an unexpected get_task shape and writes nothing", async () => {
    const { transport, calls } = setup({ get_task: {}, update_tasks: MOVED });
    expect(await transport.taskMove(req)).toMatchObject({ ok: false, code: "MCP_ERROR" });
    expect(calls.map((c) => c.tool)).toEqual(["get_task"]);
  });
});

describe("createAsanaTransport — other update_tasks verbs", () => {
  it.each(["complete", "incomplete"] as const)("checklistCheck → %s", async (targetState) => {
    const { transport, calls } = setup({ update_tasks: UPDATED });
    const result = await transport.checklistCheck({
      taskId: "parent",
      checklistId: "parent",
      itemId: TASK,
      targetState,
    });
    const complete = targetState === "complete";
    expect(calls[0].args).toEqual({ tasks: [{ task: TASK, completed: complete }] });
    expect(result).toEqual({
      ok: true,
      data: { previousState: complete ? "incomplete" : "complete", newState: targetState },
    });
  });

  it("taskClose completes in one call and ignores closeListOrSectionId", async () => {
    const { transport, calls } = setup({ update_tasks: UPDATED });
    const result = await transport.taskClose({ taskId: TASK, closeListOrSectionId: SECTION });
    expect(calls).toEqual([
      { tool: "update_tasks", args: { tasks: [{ task: TASK, completed: true }] } },
    ]);
    expect(result).toEqual({ ok: true, data: { closed: true } });
  });

  it("taskDueDateSet sends YYYY-MM-DD and echoes the original ISO", async () => {
    const { transport, calls } = setup({ update_tasks: UPDATED });
    const dueAt = "2027-01-20T15:30:00.000Z";
    const result = await transport.taskDueDateSet({ taskId: TASK, dueAt });
    expect(calls[0].args).toEqual({ tasks: [{ task: TASK, due_on: "2027-01-20" }] });
    expect(result).toEqual({ ok: true, data: { previousDueAt: null, newDueAt: dueAt } });
  });

  it.each(["", "soon", "2027/01/20T00:00:00Z"])(
    "taskDueDateSet rejects %j without calling the MCP",
    async (dueAt) => {
      const { transport, calls } = setup({ update_tasks: UPDATED });
      const result = await transport.taskDueDateSet({ taskId: TASK, dueAt });
      expect(result).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
      expect(calls).toHaveLength(0);
    },
  );

  it("taskAssigneeAdd sets the primary assignee", async () => {
    const { transport, calls } = setup({ update_tasks: UPDATED });
    const result = await transport.taskAssigneeAdd({ taskId: TASK, userId: USER });
    expect(calls[0].args).toEqual({ tasks: [{ task: TASK, assignee: USER }] });
    expect(result).toEqual({ ok: true, data: { added: true, currentAssigneeIds: [USER] } });
  });
});

describe("createAsanaTransport — taskCommentAdd", () => {
  it("sends task_id and reads the story from data", async () => {
    const { transport, calls } = setup({ add_comment: COMMENTED });
    const result = await transport.taskCommentAdd({ taskId: TASK, text: "hi", clientToken: "abc" });
    expect(calls).toEqual([{ tool: "add_comment", args: { task_id: TASK, text: "[ct:abc] hi" } }]);
    expect(result).toEqual({
      ok: true,
      data: { commentId: STORY, postedAt: "2026-12-29T18:28:54.512Z" },
    });
  });

  it("sends the text unchanged without a clientToken", async () => {
    const { transport, calls } = setup({ add_comment: COMMENTED });
    await transport.taskCommentAdd({ taskId: TASK, text: "hi" });
    expect(calls[0].args.text).toBe("hi");
  });

  it("accepts a story the caller already unwrapped, and falls back to now for postedAt", async () => {
    const { transport } = setup({ add_comment: { gid: STORY } });
    const result = await transport.taskCommentAdd({ taskId: TASK, text: "hi" });
    expect(result).toMatchObject({ ok: true, data: { commentId: STORY } });
    if (result.ok) expect(Number.isNaN(Date.parse(result.data.postedAt))).toBe(false);
  });

  it("reports an unexpected shape", async () => {
    const { transport } = setup({ add_comment: { data: {} } });
    expect(await transport.taskCommentAdd({ taskId: TASK, text: "hi" })).toMatchObject({
      ok: false,
      code: "MCP_ERROR",
      details: { verb: "task.comment.add" },
    });
  });
});

// Every verb, driven the same way: a write the server did not perform must never
// come back as ok, whether it throws or answers with a failure.
const VERBS: Array<
  [string, string, (t: ReturnType<typeof createAsanaTransport>) => Promise<{ ok: boolean }>]
> = [
  [
    "taskCreate",
    "create_tasks",
    (t) => t.taskCreate({ boardOrProjectId: PROJECT, listOrSectionId: SECTION, name: "n" }),
  ],
  ["taskMove", "update_tasks", (t) => t.taskMove({ taskId: TASK, targetListOrSectionId: SECTION })],
  [
    "checklistCheck",
    "update_tasks",
    (t) =>
      t.checklistCheck({
        taskId: "p",
        checklistId: "p",
        itemId: TASK,
        targetState: "complete",
      }),
  ],
  ["taskClose", "update_tasks", (t) => t.taskClose({ taskId: TASK })],
  [
    "taskDueDateSet",
    "update_tasks",
    (t) => t.taskDueDateSet({ taskId: TASK, dueAt: "2027-01-20" }),
  ],
  ["taskAssigneeAdd", "update_tasks", (t) => t.taskAssigneeAdd({ taskId: TASK, userId: USER })],
  ["taskCommentAdd", "add_comment", (t) => t.taskCommentAdd({ taskId: TASK, text: "hi" })],
];

describe.each(VERBS)("createAsanaTransport — %s failures", (_verb, tool, run) => {
  it.each([
    ["boom", "MCP_ERROR"],
    ["Asana returned 404 not found", "NOT_FOUND"],
    ["401 unauthorized", "AUTH_ERROR"],
    ["429 rate limit", "RATE_LIMITED"],
  ])("thrown %j → %s", async (message, code) => {
    const { transport } = setup({ [tool]: new Error(message) }, CONFIG);
    expect(await run(transport)).toEqual({ ok: false, code, details: { message } });
  });

  it("empty response → MCP_ERROR", async () => {
    const { transport } = setup({ [tool]: {} }, CONFIG);
    expect(await run(transport)).toMatchObject({ ok: false, code: "MCP_ERROR" });
  });
});

describe.each(VERBS.filter(([, tool]) => tool === "update_tasks"))(
  "createAsanaTransport — %s answers that are not a success",
  (_verb, _tool, run) => {
    it("failed[] → the server's error", async () => {
      const { transport } = setup({ update_tasks: FORBIDDEN }, CONFIG);
      expect(await run(transport)).toMatchObject({
        ok: false,
        code: "AUTH_ERROR",
        details: { message: "You do not have access to this task." },
      });
    });

    it("failed[] wins over data[] when only part of the update applied", async () => {
      const partial = { ...(FORBIDDEN as object), data: [{ gid: TASK }] };
      const { transport } = setup({ update_tasks: partial }, CONFIG);
      expect(await run(transport)).toMatchObject({ ok: false, code: "AUTH_ERROR" });
    });

    it("nothing updated and nothing failed → MCP_ERROR", async () => {
      const { transport } = setup({ update_tasks: NO_CHANGE }, CONFIG);
      expect(await run(transport)).toMatchObject({ ok: false, code: "MCP_ERROR" });
    });
  },
);
