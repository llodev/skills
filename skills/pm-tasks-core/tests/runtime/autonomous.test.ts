import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDataDir } from "../../src/audit.js";
import { createCoreRuntime } from "../../src/runtime/index.js";
import type { CreateRuntimeOptions, Runtime, Transport } from "../../src/runtime/index.js";

// Runtime method → canonical verb, spelled out so that a wrong name in the factory fails.
const VERBS: Record<keyof Runtime, string> = {
  taskCreate: "task.create",
  taskMove: "task.move",
  checklistCheck: "checklist.check",
  taskClose: "task.close",
  taskDueDateSet: "task.due-date.set",
  taskAssigneeAdd: "task.assignee.add",
  taskCommentAdd: "task.comment.add",
  taskParentSet: "task.parent.set",
  taskEstimateSet: "task.estimate.set",
  taskSprintSet: "task.sprint.set",
};
const METHODS = Object.keys(VERBS) as Array<keyof Runtime>;

let dir: string;
let reached: string[];

/** Every verb answers with empty data and records that it was reached. */
const transport = Object.fromEntries(
  METHODS.map((m) => [
    m,
    async () => {
      reached.push(m);
      return { ok: true, data: {} };
    },
  ]),
) as unknown as Transport;

async function runtime(config: unknown, opts: Partial<CreateRuntimeOptions> = {}) {
  const configPath = path.join(dir, ".tool.json");
  await writeFile(configPath, JSON.stringify(config), "utf8");
  return createCoreRuntime({ tool: "sample", configPath, transport, session: "s1", ...opts });
}

const call = (rt: Runtime, method: keyof Runtime) =>
  (rt[method] as (req: unknown) => Promise<{ ok: boolean; code?: string }>)({ taskId: "t1" });

const auditLog = async (): Promise<Array<Record<string, unknown>>> =>
  (await readFile(path.join(resolveDataDir("sample"), "audit.log"), "utf8"))
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pm-tasks-autonomous-"));
  reached = [];
  vi.stubEnv("LLODEV_PM_TASKS_LOG_DIR", dir);
  vi.stubEnv("LLODEV_PM_TASKS_AUTONOMOUS", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("autonomous mode", () => {
  it.each(METHODS)("%s runs only when its own verb is allowed", async (method) => {
    const others = Object.values(VERBS).filter((v) => v !== VERBS[method]);
    const refused = await runtime(
      { autonomous: { enabled: true, allow: others } },
      { autonomous: true },
    );
    expect(await call(refused, method)).toMatchObject({
      ok: false,
      code: "ALLOWLIST_VIOLATION",
      details: { verb: VERBS[method] },
    });
    expect(reached).toEqual([]);

    const allowed = await runtime(
      { autonomous: { enabled: true, allow: [VERBS[method]] } },
      { autonomous: true },
    );
    expect((await call(allowed, method)).ok).toBe(true);
    expect(reached).toEqual([method]);
  });

  it.each([
    ["no autonomous block", {}],
    ["enabled: false", { autonomous: { enabled: false, allow: ["task.close"] } }],
    ["enabled missing", { autonomous: { allow: ["task.close"] } }],
    ["enabled as text", { autonomous: { enabled: "true", allow: ["task.close"] } }],
    ["a config that is not an object", null],
  ])("refuses with INVALID_CONFIG: %s", async (_name, config) => {
    const rt = await runtime(config, { autonomous: true });
    expect(await call(rt, "taskClose")).toMatchObject({ ok: false, code: "INVALID_CONFIG" });
    expect(reached).toEqual([]);
  });

  it.each([undefined, [], "task.close"])("allows nothing when allow is %j", async (allow) => {
    const rt = await runtime({ autonomous: { enabled: true, allow } }, { autonomous: true });
    expect(await call(rt, "taskClose")).toMatchObject({ ok: false, code: "ALLOWLIST_VIOLATION" });
    expect(reached).toEqual([]);
  });

  it("writes the refusal to the audit log", async () => {
    const rt = await runtime(
      { autonomous: { enabled: true, allow: ["task.close"] } },
      { autonomous: true },
    );
    await call(rt, "taskMove");
    expect(await auditLog()).toEqual([
      {
        ts: expect.any(String),
        verb: "task.move",
        tool: "sample",
        ok: false,
        session: "s1",
        code: "ALLOWLIST_VIOLATION",
      },
    ]);
  });

  it("keeps UNSUPPORTED_VERB for a verb the adapter does not have", async () => {
    const rt = await runtime(
      { autonomous: { enabled: true, allow: [] } },
      { autonomous: true, transport: { ...transport, taskSprintSet: undefined } },
    );
    expect(await call(rt, "taskSprintSet")).toMatchObject({ ok: false, code: "UNSUPPORTED_VERB" });
  });
});

describe("how autonomous mode is turned on", () => {
  const blocked = { autonomous: { enabled: false, allow: [] } };

  it.each([
    ["", undefined, true],
    ["0", undefined, true],
    ["", false, true],
    ["1", undefined, false],
    ["1", false, false],
    ["", true, false],
  ])("env %j and option %j: write goes through = %j", async (env, autonomous, ok) => {
    vi.stubEnv("LLODEV_PM_TASKS_AUTONOMOUS", env);
    const rt = await runtime(blocked, { autonomous });
    expect((await call(rt, "taskClose")).ok).toBe(ok);
    expect(reached).toEqual(ok ? ["taskClose"] : []);
  });
});
