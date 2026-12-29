import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createAdapter } from "../src/adapter.js";
import { makeMcp, mcpFixture } from "./helpers/mcp-stub.js";

let tmpDir: string;
let configPath: string;
let logDir: string;
let originalLogDir: string | undefined;

/** Minimal valid .linear.json config */
const TEST_CONFIG = {
  version: "1",
  team: { id: "00000000-0000-4000-8000-000000000001", key: "ENG", name: "Engineering" },
  states: [
    { id: "00000000-0000-4000-8000-000000000502", name: "Todo", type: "unstarted" },
    { id: "00000000-0000-4000-8000-000000000503", name: "In Progress", type: "started" },
    { id: "00000000-0000-4000-8000-000000000504", name: "Done", type: "completed" },
  ],
  labels: [{ id: "00000000-0000-4000-8000-000000000402", name: "bug" }],
  estimation: {
    strategy: "story_points",
    linearTarget: "points",
    enabled: true,
  },
  cycles: { enabled: true },
};

const LIVE = {
  CreateIssue: mcpFixture("create_issue"),
  UpdateIssue: mcpFixture("update_issue"),
  PostComment: mcpFixture("post_comment"),
  RetrieveEntities: mcpFixture("retrieve_issue"),
};
const ISSUE = "00000000-0000-4000-8000-000000000101";

beforeEach(async () => {
  tmpDir = await mkdtemp(path.join(os.tmpdir(), "pm-tasks-linear-adapter-"));
  configPath = path.join(tmpDir, ".linear.json");
  logDir = path.join(tmpDir, "logs");
  await writeFile(configPath, JSON.stringify(TEST_CONFIG), "utf8");
  originalLogDir = process.env.LLODEV_PM_TASKS_LOG_DIR;
  process.env.LLODEV_PM_TASKS_LOG_DIR = logDir;
});

afterEach(async () => {
  if (originalLogDir === undefined) delete process.env.LLODEV_PM_TASKS_LOG_DIR;
  else process.env.LLODEV_PM_TASKS_LOG_DIR = originalLogDir;
  await rm(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// 1. createAdapter wiring
// ---------------------------------------------------------------------------

describe("createAdapter (linear) — wiring", () => {
  it("returns a Runtime with all 7 base verb methods + F3/F7/F10", async () => {
    const runtime = await createAdapter({ configPath, mcp: async () => ({}) });
    expect(typeof runtime.taskCreate).toBe("function");
    expect(typeof runtime.taskMove).toBe("function");
    expect(typeof runtime.checklistCheck).toBe("function");
    expect(typeof runtime.taskClose).toBe("function");
    expect(typeof runtime.taskDueDateSet).toBe("function");
    expect(typeof runtime.taskAssigneeAdd).toBe("function");
    expect(typeof runtime.taskCommentAdd).toBe("function");
    expect(typeof runtime.taskParentSet).toBe("function");
    expect(typeof runtime.taskEstimateSet).toBe("function");
    expect(typeof runtime.taskSprintSet).toBe("function");
  });

  it("throws when configPath missing", async () => {
    const missing = path.join(tmpDir, "nonexistent.json");
    await expect(createAdapter({ configPath: missing, mcp: async () => ({}) })).rejects.toThrow(
      /ENOENT|no such file|not found/,
    );
  });

  it("throws when config is invalid JSON", async () => {
    await writeFile(configPath, "not valid json{", "utf8");
    await expect(createAdapter({ configPath, mcp: async () => ({}) })).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 2. Verb dispatch — core verbs → ok:true with omnibus stub transport
// ---------------------------------------------------------------------------

describe("createAdapter (linear) — verb dispatch", () => {
  it("wires the parsed config into the transport for every verb", async () => {
    const { mcp, calls } = makeMcp(LIVE);
    const runtime = await createAdapter({ configPath, mcp });
    const results = [
      await runtime.taskCreate({ boardOrProjectId: "-", listOrSectionId: "-", name: "Sample" }),
      await runtime.taskMove({ taskId: "ENG-5", targetListOrSectionId: "wip" }),
      await runtime.checklistCheck({
        taskId: ISSUE,
        checklistId: "-",
        itemId: "ENG-6",
        targetState: "complete",
      }),
      await runtime.taskDueDateSet({ taskId: ISSUE, dueAt: "2027-01-20T00:00:00Z" }),
      await runtime.taskAssigneeAdd({
        taskId: ISSUE,
        userId: "00000000-0000-4000-8000-000000000201",
      }),
      await runtime.taskCommentAdd({ taskId: ISSUE, text: "Hello" }),
      await runtime.taskParentSet({ taskId: ISSUE, parentId: "ENG-1" }),
      await runtime.taskSprintSet({ taskId: ISSUE, sprintRef: "current" }),
      await runtime.taskClose({ taskId: ISSUE }),
    ];
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(calls.find((c) => c.tool === "UpdateIssue")?.args).toEqual({
      issue: { id: ISSUE },
      state: { id: "00000000-0000-4000-8000-000000000503" },
    });
  });
});
