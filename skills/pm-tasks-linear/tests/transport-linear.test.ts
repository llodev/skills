import { describe, it, expect } from "vitest";
import { createLinearTransport } from "../src/transport-linear.js";
import type { CreateLinearTransportOptions } from "../src/transport-linear.js";
import { makeMcp, mcpError, mcpFixture } from "./helpers/mcp-stub.js";

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TEAM = id(1);
const ISSUE = id(101);
const CHILD = id(102);
const USER = id(201);
const COMMENT = id(301);
const EST_3 = id(401);
const BUG = id(402);
const [TODO, WIP, DONE] = [id(502), id(503), id(504)];

type Config = CreateLinearTransportOptions["config"];

const CONFIG: Config = {
  team: { id: TEAM, key: "ENG", name: "Sample Team" },
  states: [
    { id: TODO, name: "Todo", type: "unstarted" },
    { id: WIP, name: "In Progress", type: "started" },
    { id: DONE, name: "Done", type: "completed" },
  ],
  members: [{ id: USER, name: "Sample User", email: "user@example.com", alias: "sam" }],
  estimation: { strategy: "story_points", linearTarget: "points", enabled: true },
  cycles: { enabled: true },
};

const LIVE = {
  CreateIssue: mcpFixture("create_issue"),
  UpdateIssue: mcpFixture("update_issue"),
  PostComment: mcpFixture("post_comment"),
  RetrieveEntities: mcpFixture("retrieve_issue"),
};

function setup(responses: Record<string, unknown> = {}, config: Partial<Config> = {}) {
  const { mcp, calls } = makeMcp({ ...LIVE, ...responses });
  const transport = createLinearTransport({ mcp, config: { ...CONFIG, ...config } });
  const update = () => calls.find((c) => c.tool === "UpdateIssue")?.args;
  return { transport, calls, update };
}

const createReq = { boardOrProjectId: "-", listOrSectionId: "-", name: "Sample issue" };

describe("task.create", () => {
  it("creates in the configured team and reads the URL back", async () => {
    const { transport, calls } = setup();
    const res = await transport.taskCreate({
      ...createReq,
      description: "**Goal**",
      dueDate: "2027-01-15T10:00:00Z",
    });
    expect(calls[0]).toEqual({
      tool: "CreateIssue",
      args: {
        team: { id: TEAM },
        title: "Sample issue",
        description: "**Goal**",
        dueDate: { date: "2027-01-15" },
      },
    });
    expect(res).toEqual({
      ok: true,
      data: { id: ISSUE, url: "https://linear.app/example/issue/ENG-5/sample-issue" },
    });
  });

  it("sends the default project as an object", async () => {
    const { transport, calls } = setup({}, { defaultProjectId: id(601) });
    await transport.taskCreate(createReq);
    expect(calls[0].args).toEqual({
      team: { id: TEAM },
      title: "Sample issue",
      project: { id: id(601) },
    });
  });

  it("still succeeds when only the URL read fails, because the issue exists", async () => {
    const { transport } = setup({ RetrieveEntities: new Error("429 rate limit") });
    expect(await transport.taskCreate(createReq)).toEqual({ ok: true, data: { id: ISSUE } });
  });

  it("passes on a warning, because the issue exists", async () => {
    const warnings = ["The requested project was not applied."];
    const { transport } = setup({ CreateIssue: { ...(LIVE.CreateIssue as object), warnings } });
    expect(await transport.taskCreate(createReq)).toMatchObject({
      ok: true,
      data: { id: ISSUE, warnings },
    });
  });

  it("reports an unknown team as NOT_FOUND", async () => {
    const { transport } = setup({ CreateIssue: mcpError("unknown_team") });
    expect(await transport.taskCreate(createReq)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("reports an answer without an issue", async () => {
    const { transport } = setup({ CreateIssue: { id: ISSUE } });
    expect(await transport.taskCreate(createReq)).toMatchObject({ ok: false, code: "MCP_ERROR" });
  });
});

describe("issue references", () => {
  it.each(["ENG-5", "https://linear.app/example/issue/ENG-5/sample-issue"])(
    "resolves %s to the UUID that UpdateIssue requires",
    async (ref) => {
      const { transport, calls } = setup();
      const res = await transport.taskClose({ taskId: ref });
      expect(res.ok).toBe(true);
      expect(calls).toEqual([
        {
          tool: "RetrieveEntities",
          args: {
            entities: [{ type: "Issue", id: ref }],
            selectByType: { Issue: { identifier: true } },
          },
        },
        { tool: "UpdateIssue", args: { issue: { id: ISSUE }, state: { id: DONE } } },
      ]);
    },
  );

  it("does not look a UUID up", async () => {
    const { transport, calls } = setup();
    await transport.taskClose({ taskId: ISSUE });
    expect(calls.map((c) => c.tool)).toEqual(["UpdateIssue"]);
  });

  it("answers NOT_FOUND for an unknown key and writes nothing", async () => {
    const { transport, calls } = setup({ RetrieveEntities: mcpFixture("retrieve_none") });
    expect(await transport.taskClose({ taskId: "ENG-9999" })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect(calls.map((c) => c.tool)).toEqual(["RetrieveEntities"]);
  });

  it("treats a deleted issue as not found and writes nothing", async () => {
    const { transport, calls } = setup({
      RetrieveEntities: { entities: [{ id: ISSUE, type: "Issue", trashed: true }] },
    });
    expect(await transport.taskCommentAdd({ taskId: "ENG-5", text: "x" })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect(calls.map((c) => c.tool)).toEqual(["RetrieveEntities"]);
  });

  it("passes on a warning that does not say the change was skipped", async () => {
    const warnings = ["Something to know."];
    const { transport } = setup({ UpdateIssue: { ...(LIVE.UpdateIssue as object), warnings } });
    expect(await transport.taskClose({ taskId: ISSUE })).toMatchObject({
      ok: true,
      data: { closed: true, warnings },
    });
  });

  it("answers NOT_FOUND for an unknown UUID, even when it contains an HTTP code", async () => {
    const { transport } = setup({ UpdateIssue: mcpError("unknown_issue") });
    expect(await transport.taskClose({ taskId: ISSUE })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
  });
});

describe("task.move", () => {
  const move = (target: string, config: Partial<Config> = {}) => {
    const s = setup({}, config);
    return s.transport
      .taskMove({ taskId: ISSUE, targetListOrSectionId: target })
      .then((res) => ({ res, state: s.update()?.state }));
  };

  it.each([
    ["open", TODO],
    ["wip", WIP],
    ["done", DONE],
    ["started", WIP],
    ["In Progress", WIP],
    [WIP, WIP],
  ])("resolves %s to the configured state", async (target, stateId) => {
    const { res, state } = await move(target);
    expect(state).toEqual({ id: stateId });
    expect(res).toEqual({
      ok: true,
      data: { previousListOrSectionId: null, newListOrSectionId: stateId },
    });
  });

  it.each([
    ["wip", { type: "started" }],
    ["In Review", { name: "In Review" }],
    [id(777), { id: id(777) }],
  ])("without configured states sends %s as %o", async (target, expected) => {
    expect((await move(target, { states: undefined })).state).toEqual(expected);
  });

  it("reports a state the team does not have", async () => {
    const { transport } = setup({ UpdateIssue: mcpError("unknown_state") });
    expect(
      await transport.taskMove({ taskId: ISSUE, targetListOrSectionId: "No Such State" }),
    ).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
  });
});

describe("checklist.check and task.close", () => {
  it.each([
    ["complete", DONE, "incomplete"],
    ["incomplete", TODO, "complete"],
  ] as const)("sets the sub-issue to %s", async (targetState, stateId, previousState) => {
    const { transport, update } = setup();
    const res = await transport.checklistCheck({
      taskId: ISSUE,
      checklistId: "-",
      itemId: CHILD,
      targetState,
    });
    expect(update()).toEqual({ issue: { id: CHILD }, state: { id: stateId } });
    expect(res).toEqual({ ok: true, data: { previousState, newState: targetState } });
  });

  it("closes with the completed state", async () => {
    const { transport, update } = setup();
    expect(await transport.taskClose({ taskId: ISSUE })).toEqual({
      ok: true,
      data: { closed: true, movedToListOrSectionId: DONE },
    });
    expect(update()).toEqual({ issue: { id: ISSUE }, state: { id: DONE } });
  });
});

describe("task.due-date.set", () => {
  it("sends the date part as an object", async () => {
    const { transport, update } = setup();
    expect(
      await transport.taskDueDateSet({ taskId: ISSUE, dueAt: "2027-01-20T00:00:00Z" }),
    ).toEqual({ ok: true, data: { previousDueAt: null, newDueAt: "2027-01-20" } });
    expect(update()).toEqual({ issue: { id: ISSUE }, dueDate: { date: "2027-01-20" } });
  });

  it("refuses a value that is not a date and calls nothing", async () => {
    const { transport, calls } = setup();
    expect(await transport.taskDueDateSet({ taskId: ISSUE, dueAt: "soon" })).toMatchObject({
      ok: false,
      code: "INVALID_REQUEST",
    });
    expect(calls).toEqual([]);
  });
});

describe("task.assignee.add", () => {
  it.each(["sam", "Sample User", "user@example.com", USER])(
    "resolves %s to the user UUID",
    async (userId) => {
      const { transport, update } = setup();
      expect(await transport.taskAssigneeAdd({ taskId: ISSUE, userId })).toEqual({
        ok: true,
        data: { added: true, currentAssigneeIds: [USER] },
      });
      expect(update()).toEqual({ issue: { id: ISSUE }, assignee: { id: USER } });
    },
  );

  it('resolves "me" through the MCP', async () => {
    const { transport, update } = setup({ GetCurrentUser: mcpFixture("current_user") });
    await transport.taskAssigneeAdd({ taskId: ISSUE, userId: "me" });
    expect(update()?.assignee).toEqual({ id: USER });
  });

  it.each(["nobody", "", undefined])("refuses %s and writes nothing", async (userId) => {
    // No alias or email, as `init` writes it: an empty reference must not match the member.
    const { transport, calls } = setup({}, { members: [{ id: USER, name: "Sample User" }] });
    expect(
      await transport.taskAssigneeAdd({ taskId: ISSUE, userId: userId as string }),
    ).toMatchObject({
      ok: false,
      code: "INVALID_REQUEST",
    });
    expect(calls).toEqual([]);
  });
});

describe("task.comment.add", () => {
  it("posts on the issue and returns the comment id", async () => {
    const { transport, calls } = setup();
    const res = await transport.taskCommentAdd({ taskId: "ENG-5", text: "Done" });
    expect(calls[1]).toEqual({
      tool: "PostComment",
      args: { body: "Done", target: { type: "Issue", id: ISSUE } },
    });
    expect(res).toMatchObject({ ok: true, data: { commentId: COMMENT } });
    if (res.ok) expect(Date.parse(res.data.postedAt)).not.toBeNaN();
  });

  it("reports an answer without a comment", async () => {
    const { transport } = setup({ PostComment: {} });
    expect(await transport.taskCommentAdd({ taskId: ISSUE, text: "x" })).toMatchObject({
      ok: false,
      code: "MCP_ERROR",
    });
  });
});

describe("task.parent.set", () => {
  it("resolves both references and sends the parent as an object", async () => {
    const { transport, update } = setup();
    const res = await transport.taskParentSet!({ taskId: CHILD, parentId: "ENG-5" });
    expect(update()).toEqual({ issue: { id: CHILD }, parent: { id: ISSUE } });
    expect(res).toEqual({ ok: true, data: { previousParentId: null, newParentId: "ENG-5" } });
  });

  it("detaches with null", async () => {
    const { transport, update } = setup();
    await transport.taskParentSet!({ taskId: CHILD, parentId: null as unknown as string });
    expect(update()).toEqual({ issue: { id: CHILD }, parent: null });
  });
});

describe("task.estimate.set", () => {
  const config = { strategy: "story_points", linearTarget: "points" } as const;
  const issueWith = (labels: unknown[]) => ({
    entities: [{ id: ISSUE, type: "Issue", labels, entityName: "Issue" }],
  });
  const est8 = { id: id(408), name: "est:8" };
  const run = (
    responses: Record<string, unknown>,
    over: Partial<Config> = {},
    linearTarget: "points" | "none" = "points",
  ) => {
    const s = setup({ ListIssueLabels: mcpFixture("list_labels.empty"), ...responses }, over);
    return s.transport.taskEstimateSet!({
      taskId: ISSUE,
      input: 3,
      config: { ...config, linearTarget },
    }).then((res) => ({ ...s, res }));
  };

  const created = { CreateIssueLabel: mcpFixture("create_label") };
  const updates = (calls: Array<{ tool: string; args: Record<string, unknown> }>) =>
    calls.filter((c) => c.tool === "UpdateIssue").map((c) => c.args);

  it("writes points, adds the label and removes only the stale est: label", async () => {
    const { res, calls } = await run({
      ...created,
      RetrieveEntities: issueWith([{ id: BUG, name: "Bug" }, est8]),
    });
    expect(updates(calls)).toEqual([
      { issue: { id: ISSUE }, estimate: { points: 3 } },
      {
        issue: { id: ISSUE },
        labels: [
          { type: "add", ids: [EST_3] },
          { type: "remove", ids: [est8.id] },
        ],
      },
    ]);
    expect(res).toEqual({
      ok: true,
      data: { normalized: expect.anything(), fieldWritten: "estimate" },
    });
  });

  it("looks the label up by name in the team, and creates it only when it is missing", async () => {
    const missing = await run({ ...created, RetrieveEntities: issueWith([]) });
    expect(missing.calls.find((c) => c.tool === "ListIssueLabels")?.args).toEqual({
      view: { type: "Team", team: { id: TEAM } },
      name: "est:3",
    });
    expect(missing.calls.find((c) => c.tool === "CreateIssueLabel")?.args).toEqual({
      name: "est:3",
      team: { id: TEAM },
    });

    const label = { id: EST_3, name: "est:3" };
    const add = { issue: { id: ISSUE }, labels: [{ type: "add", ids: [EST_3] }] };
    const found = await run({
      RetrieveEntities: issueWith([]),
      ListIssueLabels: { totalCount: 1, labels: [label] },
    });
    expect(updates(found.calls)[1]).toEqual(add);

    const known = await run({ RetrieveEntities: issueWith([]) }, { labels: [label] });
    expect(known.calls.map((c) => c.tool)).not.toContain("ListIssueLabels");
    expect(updates(known.calls)[1]).toEqual(add);

    const again = await run({ RetrieveEntities: issueWith([label]) });
    expect(updates(again.calls)).toEqual([{ issue: { id: ISSUE }, estimate: { points: 3 } }]);
  });

  it('writes only the label when linearTarget is "none"', async () => {
    const { res, update } = await run(
      { ...created, RetrieveEntities: issueWith([]) },
      { estimation: { strategy: "story_points", linearTarget: "none", enabled: true } },
      "none",
    );
    expect(update()).toEqual({ issue: { id: ISSUE }, labels: [{ type: "add", ids: [EST_3] }] });
    expect(res).toMatchObject({ ok: true, data: { fieldWritten: null } });
  });

  it("keeps the points and warns when the label cannot be created", async () => {
    const denied = {
      RetrieveEntities: issueWith([]),
      CreateIssueLabel: new Error("403 forbidden"),
    };
    expect((await run(denied)).res).toMatchObject({
      ok: true,
      data: { fieldWritten: "estimate", warnings: [expect.stringContaining("est:3")] },
    });
    const labelOnly = await run(
      denied,
      { estimation: { strategy: "story_points", linearTarget: "none", enabled: true } },
      "none",
    );
    expect(labelOnly.res).toMatchObject({ ok: false, code: "AUTH_ERROR" });
  });

  it("keeps the code when Linear does not apply a label-only estimate", async () => {
    const warnings = ["The requested labels were not applied."];
    const responses = {
      ...created,
      RetrieveEntities: issueWith([]),
      UpdateIssue: (args: Record<string, unknown>) =>
        args.labels ? { ...(LIVE.UpdateIssue as object), warnings } : LIVE.UpdateIssue,
    };
    const labelOnly = await run(
      responses,
      { estimation: { strategy: "story_points", linearTarget: "none", enabled: true } },
      "none",
    );
    expect(labelOnly.res).toMatchObject({ ok: false, code: "NOT_APPLICABLE" });
    expect((await run(responses)).res).toMatchObject({
      ok: true,
      data: { warnings: [`Label est:3 was not written: ${warnings[0]}`] },
    });
  });

  it("passes on a warning of the points write", async () => {
    const warnings = ["Something to know."];
    const { res } = await run({
      RetrieveEntities: issueWith([{ id: EST_3, name: "est:3" }]),
      UpdateIssue: { ...(LIVE.UpdateIssue as object), warnings },
    });
    if (!res.ok) throw new Error("expected ok");
    expect(res.data.warnings).toEqual(warnings);
  });

  it("creates no label in a team with estimates turned off", async () => {
    const { res, calls } = await run({
      ...created,
      RetrieveEntities: issueWith([]),
      UpdateIssue: mcpError("estimates_off"),
    });
    expect(res).toMatchObject({ ok: false, code: "NOT_APPLICABLE" });
    expect(calls.map((c) => c.tool)).toEqual(["RetrieveEntities", "UpdateIssue"]);
  });

  it("answers NOT_FOUND for an unknown issue", async () => {
    const { res } = await run({ RetrieveEntities: mcpFixture("retrieve_none") });
    expect(res).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("calls nothing when estimation is disabled", async () => {
    const { res, calls } = await run(
      {},
      { estimation: { strategy: "story_points", linearTarget: "points", enabled: false } },
    );
    expect(res).toMatchObject({ ok: false, code: "NOT_APPLICABLE" });
    expect(calls).toEqual([]);
  });

  it("refuses an input the strategy cannot normalize", async () => {
    const { transport, calls } = setup();
    expect(
      await transport.taskEstimateSet!({
        taskId: ISSUE,
        input: "HUGE",
        config: { strategy: "t_shirt", linearTarget: "points", sizeMap: { S: 1 } },
      }),
    ).toMatchObject({ ok: false });
    expect(calls.filter((c) => c.tool === "UpdateIssue")).toEqual([]);
  });
});

describe("task.sprint.set", () => {
  const CYCLE = id(701);
  const ListCycles = {
    totalCount: 1,
    page: { offset: 0, count: 1, hasMore: false },
    cycles: [{ id: CYCLE, name: "Cycle one", number: 12 }],
  };

  it.each(["Cycle one", "12", CYCLE])("resolves %s to the cycle UUID", async (sprintRef) => {
    const { transport, update } = setup({ ListCycles });
    expect(await transport.taskSprintSet!({ taskId: ISSUE, sprintRef })).toEqual({
      ok: true,
      data: { previousSprintRef: null, newSprintRef: CYCLE },
    });
    expect(update()).toEqual({ issue: { id: ISSUE }, cycle: { id: CYCLE } });
  });

  it("asks for the team's cycles with their number, and reads every page", async () => {
    const { transport, calls, update } = setup({
      ListCycles: (args: Record<string, unknown>) =>
        args.skip === 1
          ? ListCycles
          : { page: { hasMore: true }, cycles: [{ id: id(702), name: "Later", number: 13 }] },
    });
    await transport.taskSprintSet!({ taskId: ISSUE, sprintRef: "12" });
    expect(calls[0].args).toEqual({
      team: { id: TEAM },
      limit: 50,
      select: { id: true, name: true, number: true },
    });
    expect(update()?.cycle).toEqual({ id: CYCLE });
  });

  it.each(["current", "next"])("passes %s through", async (sprintRef) => {
    const { transport, update } = setup();
    await transport.taskSprintSet!({ taskId: ISSUE, sprintRef });
    expect(update()?.cycle).toEqual({ type: sprintRef });
  });

  it("answers NOT_FOUND for an unknown cycle and writes nothing", async () => {
    const { transport, update } = setup({ ListCycles: mcpFixture("list_cycles.empty") });
    expect(await transport.taskSprintSet!({ taskId: ISSUE, sprintRef: "99" })).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect(update()).toBeUndefined();
  });

  it("fails when Linear answers with the issue but did not apply the cycle", async () => {
    const { transport } = setup({ UpdateIssue: mcpFixture("update_issue.cycle_not_applied") });
    expect(await transport.taskSprintSet!({ taskId: ISSUE, sprintRef: "current" })).toMatchObject({
      ok: false,
      code: "NOT_APPLICABLE",
      details: { warnings: [expect.stringContaining("was not applied")] },
    });
  });

  it("calls nothing when cycles are disabled", async () => {
    const { transport, calls } = setup({}, { cycles: { enabled: false } });
    expect(await transport.taskSprintSet!({ taskId: ISSUE, sprintRef: "12" })).toMatchObject({
      ok: false,
      code: "NOT_APPLICABLE",
    });
    expect(calls).toEqual([]);
  });
});

describe("error classification", () => {
  it.each([
    ["401 unauthorized", "AUTH_ERROR"],
    ["403 forbidden", "AUTH_ERROR"],
    ["429 rate limit exceeded", "RATE_LIMITED"],
    ["Input validation error: Invalid arguments for tool UpdateIssue", "INVALID_REQUEST"],
    ["socket hang up", "MCP_ERROR"],
  ])("%s → %s", async (message, code) => {
    const { transport } = setup({ UpdateIssue: new Error(message) });
    expect(await transport.taskClose({ taskId: ISSUE })).toMatchObject({ ok: false, code });
  });

  it("reports a thrown value that is not an Error", async () => {
    const transport = createLinearTransport({ mcp: () => Promise.reject("boom"), config: CONFIG });
    expect(await transport.taskClose({ taskId: ISSUE })).toMatchObject({
      ok: false,
      code: "MCP_ERROR",
      details: { message: "boom" },
    });
  });

  it("reports an answer without an issue", async () => {
    const { transport } = setup({ UpdateIssue: { id: ISSUE } });
    expect(await transport.taskClose({ taskId: ISSUE })).toMatchObject({
      ok: false,
      code: "MCP_ERROR",
    });
  });
});
