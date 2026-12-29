/**
 * Linear MCP transport — implements the @llodev/pm-tasks-core Transport
 * interface by dispatching every canonical verb through
 * `mcp__linear__*` tool calls. The MCP dispatcher is injected
 * (caller-supplied callback) so this module stays:
 *
 *   - testable           — tests inject a recording stub
 *   - side-effect free   — `import` does not throw, log, or call anything
 *   - decoupled at build — no `mcp__*` symbols are referenced at compile time
 *
 * What is specific to the Linear MCP:
 *   - Every mutation is `UpdateIssue`, and its `issue.id` takes a UUID only. A key
 *     (`ENG-42`) or a URL is resolved first with `RetrieveEntities`.
 *   - Related entities are objects (`state: { id }`, `parent: { id }`), not strings.
 *   - A field the team does not support can be skipped in a successful answer that
 *     only carries `warnings`. That is a failure here.
 *   - Checklist items are sub-issues; "check" moves one to a completed state.
 *   - `taskAssigneeAdd` replaces: Linear has one assignee.
 *   - `taskEstimateSet` also keeps one `est:<slug>` label. Gated on
 *     config.estimation.enabled.
 *   - `taskSprintSet` assigns a cycle. Gated on config.cycles.enabled.
 */

import type {
  Transport,
  TransportResult,
  TransportErrorCode,
  TaskCreateRequest,
  TaskCreateResponse,
  TaskMoveRequest,
  TaskMoveResponse,
  ChecklistCheckRequest,
  ChecklistCheckResponse,
  TaskCloseRequest,
  TaskCloseResponse,
  TaskDueDateSetRequest,
  TaskDueDateSetResponse,
  TaskAssigneeAddRequest,
  TaskAssigneeAddResponse,
  TaskCommentAddRequest,
  TaskCommentAddResponse,
  TaskParentSetRequest,
  TaskParentSetResponse,
  TaskEstimateSetResponse,
  TaskSprintSetRequest,
  TaskSprintSetResponse,
} from "@llodev/pm-tasks-core/runtime";
import { listAll } from "./list-all.js";
import { normalizeEstimate } from "@llodev/pm-tasks-core/estimation";
import type { EstimateInput, EstimationStrategy } from "@llodev/pm-tasks-core/estimation";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * MCP-call dispatcher. The agent runtime that loads this transport
 * provides a function that proxies to the real `mcp__linear__*`
 * tools; it receives the tool name without the prefix. Tests inject a recording stub.
 */
export type McpCaller = (toolName: string, args: Record<string, unknown>) => Promise<unknown>;

/**
 * Linear workspace/team identity — NOT exported; adapter.ts narrows from
 * the parsed `.linear.json` config. Transport closes over these values at
 * factory time so that no verb needs to read them from the request.
 */
interface LinearConfig {
  team: { id: string; key: string; name: string };
  states?: Array<{ id: string; name: string; type: string }>;
  labels?: Array<{ id: string; name: string }>;
  members?: Array<{ id: string; name: string; email?: string; alias?: string }>;
  estimation?: {
    strategy: string;
    linearTarget: "points" | "none";
    enabled?: boolean;
    scale?: number[];
    sizeMap?: Record<string, number>;
  };
  cycles?: { enabled: boolean };
  projects?: Array<{ id: string; name: string }>;
  defaultProjectId?: string;
}

export interface CreateLinearTransportOptions {
  mcp: McpCaller;
  config: LinearConfig;
}

/**
 * Linear-specific estimation config — uses `linearTarget` instead of the
 * Jira-named `jiraTarget` field from core's EstimationConfig.
 * Mapped to EstimationConfig internally before calling normalizeEstimate.
 */
export interface LinearEstimationConfig {
  strategy: EstimationStrategy;
  /** "points" → write Linear estimate field + est: label; "none" → label only */
  linearTarget: "points" | "none";
  scale?: number[];
  sizeMap?: Record<string, number>;
}

/** Linear-specific override of TaskEstimateSetRequest with linearTarget config. */
export interface LinearTaskEstimateSetRequest {
  taskId: string;
  input: EstimateInput;
  config: LinearEstimationConfig;
}

/** A verb whose data can also carry the warnings Linear gave on a write that landed. */
type WithWarnings<Verb> = Verb extends (req: infer Req) => Promise<TransportResult<infer Data>>
  ? (req: Req) => Promise<TransportResult<Data & { warnings?: string[] }>>
  : Verb;

/**
 * Transport whose results can carry `data.warnings`, and whose taskEstimateSet takes
 * LinearTaskEstimateSetRequest (linearTarget, not jiraTarget).
 */
export type LinearTransport = {
  [K in keyof Omit<Transport, "taskEstimateSet">]: WithWarnings<Transport[K]>;
} & {
  taskEstimateSet?(
    req: LinearTaskEstimateSetRequest,
  ): Promise<TransportResult<TaskEstimateSetResponse & { warnings?: string[] }>>;
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function isObjectWith<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === "object" && value !== null && key in value;
}

/**
 * Classify a thrown error into a TransportErrorCode. Linear answers "could not find
 * or access" for a missing entity and for one the user cannot see. Its messages carry
 * UUIDs, so HTTP codes must match as whole words.
 */
function classifyError(e: unknown): { code: TransportErrorCode; details: Record<string, unknown> } {
  if (!(e instanceof Error)) return { code: "MCP_ERROR", details: { message: String(e) } };
  const msg = e.message.toLowerCase();
  const details = { message: e.message };
  if (msg.includes("could not find") || msg.includes("not found") || /\b404\b/.test(msg)) {
    return { code: "NOT_FOUND", details };
  }
  if (msg.includes("estimates turned off")) return { code: "NOT_APPLICABLE", details };
  if (msg.includes("invalid arguments") || msg.includes("has no active")) {
    return { code: "INVALID_REQUEST", details };
  }
  if (/\b40[13]\b/.test(msg) || msg.includes("unauthorized") || msg.includes("forbidden")) {
    return { code: "AUTH_ERROR", details };
  }
  if (/\b429\b/.test(msg) || msg.includes("rate limit")) return { code: "RATE_LIMITED", details };
  return { code: "MCP_ERROR", details };
}

/** Warnings of a write that landed, passed on in `data.warnings`. */
type Written = { ok: true; notes: { warnings?: string[] } };

function readWarnings(resp: unknown): Written["notes"] {
  const list = isObjectWith(resp, "warnings") ? resp.warnings : undefined;
  return Array.isArray(list) && list.length > 0 ? { warnings: list.map(String) } : {};
}

type Failure = { ok: false; code: TransportErrorCode; details?: Record<string, unknown> };

function failure(e: unknown): Failure {
  return { ok: false, ...classifyError(e) };
}

function shapeError(verb: string): {
  ok: false;
  code: TransportErrorCode;
  details: Record<string, unknown>;
} {
  return {
    ok: false,
    code: "MCP_ERROR",
    details: { message: "Linear MCP returned unexpected response shape", verb },
  };
}

/**
 * Map a core move target to a Linear state type string.
 * open → "unstarted", wip → "started", done → "completed"
 */
function coreTargetToLinearType(target: string): string {
  switch (target) {
    case "open":
      return "unstarted";
    case "wip":
      return "started";
    case "done":
      return "completed";
    default:
      // Allow pass-through of raw Linear type strings
      return target;
  }
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const STATE_TYPES = [
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
  "duplicate",
];

type StateRef = { id: string } | { type: string } | { name: string };

/**
 * Turn a move target (core target, state type, id or name) into the `state` object.
 * A configured state of that type wins, because a team can have several per type.
 */
function resolveState(states: LinearConfig["states"], target: string): StateRef {
  const wanted = coreTargetToLinearType(target);
  const match = states?.find((s) => s.type === wanted || s.id === wanted || s.name === wanted);
  if (match) return { id: match.id };
  if (UUID.test(wanted)) return { id: wanted };
  return STATE_TYPES.includes(wanted) ? { type: wanted } : { name: wanted };
}

const refValue = (ref: StateRef): string => Object.values(ref)[0];

/** Read `<key>.id` from an answer such as `{ issue: { id, title, identifier } }`. */
function entityId(resp: unknown, key: string): string | undefined {
  if (!isObjectWith(resp, key)) return undefined;
  const entity = resp[key];
  return isObjectWith(entity, "id") && typeof entity.id === "string" ? entity.id : undefined;
}

/**
 * Produce a label-safe slug: lowercase, runs of non-[a-z0-9] → "-",
 * strip leading/trailing "-". Used to build idempotent `est:<slug>` labels.
 */
function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      // Single leading/trailing dash only — the previous replace already collapsed
      // runs to one dash, so no `+` quantifier (avoids polynomial-ReDoS). Matches core aliasOf.
      .replace(/^-|-$/g, "")
  );
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createLinearTransport(opts: CreateLinearTransportOptions): LinearTransport {
  const { mcp, config } = opts;
  const team = { id: config.team.id };

  /** Read one issue by UUID, key (`ENG-42`) or URL; undefined when Linear has none. */
  async function readIssue(
    ref: string,
    fields: string[],
  ): Promise<Record<string, unknown> | undefined> {
    const resp = await mcp("RetrieveEntities", {
      entities: [{ type: "Issue", id: ref }],
      selectByType: { Issue: Object.fromEntries(fields.map((f) => [f, true])) },
    });
    if (!isObjectWith(resp, "entities") || !Array.isArray(resp.entities)) {
      throw new Error("Linear MCP returned unexpected response shape for RetrieveEntities");
    }
    const issue = resp.entities[0] as Record<string, unknown> | undefined;
    // A deleted issue still comes back, marked as trashed.
    return issue?.id !== undefined && issue.trashed !== true ? issue : undefined;
  }

  async function issueUuid(ref: string): Promise<string> {
    if (UUID.test(ref)) return ref;
    const issue = await readIssue(ref, ["identifier"]);
    if (typeof issue?.id !== "string") throw new Error(`Issue not found: ${ref}`);
    return issue.id;
  }

  /**
   * Write fields to one issue. Linear can skip a field and still answer with the issue,
   * saying so in `warnings` ("The requested cycle was not applied because …"): that is a
   * failure. Any other warning goes to the caller.
   */
  async function updateIssue(
    ref: string,
    fields: Record<string, unknown>,
    verb: string,
  ): Promise<Failure | Written> {
    const resp = await mcp("UpdateIssue", { issue: { id: await issueUuid(ref) }, ...fields });
    if (entityId(resp, "issue") === undefined) return shapeError(verb);
    const notes = readWarnings(resp);
    if (notes.warnings?.some((w) => /not applied/i.test(w))) {
      return { ok: false, code: "NOT_APPLICABLE", details: { verb, ...notes } };
    }
    return { ok: true, notes };
  }

  /** Resolve a config alias, name or email, or "me", to the user UUID Linear requires. */
  async function userUuid(ref: string): Promise<string | undefined> {
    if (!ref) return undefined;
    if (UUID.test(ref)) return ref;
    if (ref === "me") return entityId(await mcp("GetCurrentUser", {}), "user");
    return config.members?.find((m) => [m.id, m.alias, m.name, m.email].includes(ref))?.id;
  }

  /** Id of the `est:` label: from the config, then from Linear, else created. */
  async function estLabelId(name: string): Promise<string> {
    const known = config.labels?.find((l) => l.name === name);
    if (known) return known.id;
    const found = await mcp("ListIssueLabels", { view: { type: "Team", team }, name });
    const label: unknown =
      isObjectWith(found, "labels") && Array.isArray(found.labels) ? found.labels[0] : undefined;
    if (isObjectWith(label, "id") && typeof label.id === "string") return label.id;
    const created = entityId(await mcp("CreateIssueLabel", { name, team }), "issueLabel");
    if (created === undefined) {
      throw new Error("Linear MCP returned unexpected response shape for CreateIssueLabel");
    }
    return created;
  }

  /** Leave exactly one `est:` label on the issue; other labels are not touched. */
  async function writeEstLabel(
    issueId: string,
    labels: unknown,
    name: string,
  ): Promise<Failure | Written> {
    const current = (Array.isArray(labels) ? labels : []).filter(
      (l): l is { id: string; name: string } =>
        isObjectWith(l, "id") && isObjectWith(l, "name") && typeof l.name === "string",
    );
    const stale = current.filter((l) => l.name.startsWith("est:") && l.name !== name);
    const changes: Array<Record<string, unknown>> = [];
    if (!current.some((l) => l.name === name)) {
      changes.push({ type: "add", ids: [await estLabelId(name)] });
    }
    if (stale.length > 0) changes.push({ type: "remove", ids: stale.map((l) => l.id) });
    if (changes.length === 0) return { ok: true, notes: {} };
    return updateIssue(issueId, { labels: changes }, "task.estimate.set");
  }

  /** `number` is not in the default fields of ListCycles, so it is selected. */
  async function cycleUuid(ref: string): Promise<string> {
    if (UUID.test(ref)) return ref;
    const cycles = await listAll(mcp, "ListCycles", "cycles", {
      team,
      select: { id: true, name: true, number: true },
    });
    const match = cycles.find((c) => c.name === ref || String(c.number) === ref);
    if (typeof match?.id !== "string") throw new Error(`Cycle not found: ${ref}`);
    return match.id;
  }

  return {
    // 1. task.create → CreateIssue. The answer has no URL, so it is read afterwards;
    // the issue exists by then, and a failed read must not report a failed create.
    async taskCreate(req: TaskCreateRequest): Promise<TransportResult<TaskCreateResponse>> {
      try {
        const resp = await mcp("CreateIssue", {
          team,
          title: req.name,
          ...(req.description != null ? { description: req.description } : {}),
          ...(config.defaultProjectId != null ? { project: { id: config.defaultProjectId } } : {}),
          ...(req.dueDate != null ? { dueDate: { date: req.dueDate.slice(0, 10) } } : {}),
        });
        const id = entityId(resp, "issue");
        if (id === undefined) return shapeError("task.create");

        const issue = await readIssue(id, ["url"]).catch(() => undefined);
        return {
          ok: true,
          data: {
            id,
            ...(typeof issue?.url === "string" ? { url: issue.url } : {}),
            ...readWarnings(resp),
          },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 2. task.move → UpdateIssue { state }
    async taskMove(req: TaskMoveRequest): Promise<TransportResult<TaskMoveResponse>> {
      try {
        const state = resolveState(config.states, req.targetListOrSectionId);
        const written = await updateIssue(req.taskId, { state }, "task.move");
        if (!written.ok) return written;
        return {
          ok: true,
          data: {
            previousListOrSectionId: null,
            newListOrSectionId: refValue(state),
            ...written.notes,
          },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 3. checklist.check → UpdateIssue { state } on the sub-issue (req.itemId)
    async checklistCheck(
      req: ChecklistCheckRequest,
    ): Promise<TransportResult<ChecklistCheckResponse>> {
      try {
        const complete = req.targetState === "complete";
        const state = resolveState(config.states, complete ? "done" : "open");
        const written = await updateIssue(req.itemId, { state }, "checklist.check");
        if (!written.ok) return written;
        return {
          ok: true,
          data: {
            previousState: complete ? "incomplete" : "complete",
            newState: req.targetState,
            ...written.notes,
          },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 4. task.close → UpdateIssue { state } of type "completed"
    async taskClose(req: TaskCloseRequest): Promise<TransportResult<TaskCloseResponse>> {
      try {
        const state = resolveState(config.states, "done");
        const written = await updateIssue(req.taskId, { state }, "task.close");
        if (!written.ok) return written;
        return {
          ok: true,
          data: { closed: true, movedToListOrSectionId: refValue(state), ...written.notes },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 5. task.due-date.set → UpdateIssue { dueDate: { date } }
    async taskDueDateSet(
      req: TaskDueDateSetRequest,
    ): Promise<TransportResult<TaskDueDateSetResponse>> {
      if (typeof req.dueAt !== "string" || req.dueAt.length < 10) {
        return {
          ok: false,
          code: "INVALID_REQUEST",
          details: { message: "dueAt must be ISO 8601", verb: "taskDueDateSet" },
        };
      }
      try {
        const date = req.dueAt.slice(0, 10);
        const written = await updateIssue(req.taskId, { dueDate: { date } }, "task.due-date.set");
        if (!written.ok) return written;
        return { ok: true, data: { previousDueAt: null, newDueAt: date, ...written.notes } };
      } catch (e) {
        return failure(e);
      }
    },

    // 6. task.assignee.add → UpdateIssue { assignee: { id } }. Replaces the assignee.
    async taskAssigneeAdd(
      req: TaskAssigneeAddRequest,
    ): Promise<TransportResult<TaskAssigneeAddResponse>> {
      try {
        const id = await userUuid(req.userId);
        if (id === undefined) {
          return {
            ok: false,
            code: "INVALID_REQUEST",
            details: {
              message: `"${req.userId}" is not a user UUID, "me", or an entry of members[] in .linear.json`,
              verb: "task.assignee.add",
            },
          };
        }
        const written = await updateIssue(req.taskId, { assignee: { id } }, "task.assignee.add");
        if (!written.ok) return written;
        return { ok: true, data: { added: true, currentAssigneeIds: [id], ...written.notes } };
      } catch (e) {
        return failure(e);
      }
    },

    // 7. task.comment.add → PostComment. The answer has no timestamp, so postedAt is
    // the local time of the call.
    async taskCommentAdd(
      req: TaskCommentAddRequest,
    ): Promise<TransportResult<TaskCommentAddResponse>> {
      try {
        const resp = await mcp("PostComment", {
          body: req.text,
          target: { type: "Issue", id: await issueUuid(req.taskId) },
        });
        const commentId = entityId(resp, "comment");
        if (commentId === undefined) return shapeError("task.comment.add");
        return { ok: true, data: { commentId, postedAt: new Date().toISOString() } };
      } catch (e) {
        return failure(e);
      }
    },

    // 8. task.parent.set → UpdateIssue { parent }. A null parentId detaches.
    async taskParentSet(
      req: TaskParentSetRequest,
    ): Promise<TransportResult<TaskParentSetResponse>> {
      try {
        const parent = req.parentId ? { id: await issueUuid(req.parentId) } : null;
        const written = await updateIssue(req.taskId, { parent }, "task.parent.set");
        if (!written.ok) return written;
        return {
          ok: true,
          data: { previousParentId: null, newParentId: req.parentId, ...written.notes },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 9. task.estimate.set → UpdateIssue { estimate, labels }. Labels are add and
    // remove operations, so labels other than `est:*` are never touched.
    async taskEstimateSet(
      req: LinearTaskEstimateSetRequest,
    ): Promise<TransportResult<TaskEstimateSetResponse>> {
      // Guard: estimation must be enabled
      if (config.estimation?.enabled === false) {
        return {
          ok: false,
          code: "NOT_APPLICABLE",
          details: { reason: "estimation_disabled", taskId: req.taskId },
        };
      }

      // Step 1 — normalize via core (never throws; returns Result)
      // Map linearTarget → jiraTarget so core's EstimationConfig contract is satisfied.
      const coreConfig = {
        ...req.config,
        jiraTarget: (req.config.linearTarget === "points" ? "story_points" : "none") as
          "story_points" | "none",
      };
      const r = normalizeEstimate(req.input, coreConfig);
      if (!r.ok) {
        return { ok: false, code: "INVALID_REQUEST", details: { message: r.error } };
      }
      const n = r.value;

      // Guard: linearTarget must match strategy output
      if (config.estimation?.linearTarget === "points" && n.points == null) {
        return {
          ok: false,
          code: "INVALID_REQUEST",
          details: {
            message: `estimation.strategy "${req.config.strategy}" does not produce points, but linearTarget is "points"`,
            hint: 'Set estimation.linearTarget to "none", or pick a point-based strategy, then re-run pm-tasks-linear init',
          },
        };
      }

      try {
        const issue = await readIssue(req.taskId, ["labels"]);
        if (typeof issue?.id !== "string") throw new Error(`Issue not found: ${req.taskId}`);

        // The estimate goes first: a team can refuse it, and then no label is created.
        const points = config.estimation?.linearTarget === "points" ? n.points : undefined;
        const warnings: string[] = [];
        if (points != null) {
          const written = await updateIssue(
            issue.id,
            { estimate: { points } },
            "task.estimate.set",
          );
          if (!written.ok) return written;
          warnings.push(...(written.notes.warnings ?? []));
        }

        const estLabel = `est:${slugify(n.humanReadable)}`;
        const label = await writeEstLabel(issue.id, issue.labels, estLabel).catch(failure);
        if (label.ok) {
          warnings.push(...(label.notes.warnings ?? []));
        } else if (points == null) {
          return label;
        } else {
          // The points are the estimate; without the label they still count.
          const reason = label.details?.message ?? label.details?.warnings;
          warnings.push(`Label ${estLabel} was not written: ${String(reason)}`);
        }
        return {
          ok: true,
          data: {
            normalized: n,
            fieldWritten: points != null ? "estimate" : null,
            ...(warnings.length > 0 ? { warnings } : {}),
          },
        };
      } catch (e) {
        return failure(e);
      }
    },

    // 10. task.sprint.set → UpdateIssue { cycle }. sprintRef is a cycle UUID, name or
    // number, or "current" / "next".
    async taskSprintSet(
      req: TaskSprintSetRequest,
    ): Promise<TransportResult<TaskSprintSetResponse>> {
      if (!config.cycles?.enabled) {
        return {
          ok: false,
          code: "NOT_APPLICABLE",
          details: { reason: "cycles_disabled", taskId: req.taskId },
        };
      }
      try {
        const cycle =
          req.sprintRef === "current" || req.sprintRef === "next"
            ? { type: req.sprintRef }
            : { id: await cycleUuid(req.sprintRef) };
        const written = await updateIssue(req.taskId, { cycle }, "task.sprint.set");
        if (!written.ok) return written;
        return {
          ok: true,
          data: {
            previousSprintRef: null,
            newSprintRef: cycle.id ?? req.sprintRef,
            ...written.notes,
          },
        };
      } catch (e) {
        return failure(e);
      }
    },
  };
}
