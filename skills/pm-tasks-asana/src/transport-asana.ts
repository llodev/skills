/**
 * Asana MCP transport — implements the @llodev/pm-tasks-core Transport
 * interface by dispatching every canonical verb through
 * `mcp__claude_ai_Asana__*` tool calls. The MCP dispatcher is injected
 * (caller-supplied callback, matching the established `probeMCP` pattern in
 * pm-tasks-core/src/init-lib.ts) so this module stays:
 *
 *   - testable           — tests inject a recording stub
 *   - side-effect free   — `import` does not throw, log, or call anything
 *   - decoupled at build — no `mcp__*` symbols are referenced at compile time
 *
 * Verb mappings follow `pm-tasks-asana/references/operations.md` verbatim.
 * Idempotency fetches stay at the handler / Phase 5 hook layer per the
 * Phase 2 contract; this transport is a thin dispatcher that classifies
 * MCP errors into TransportErrorCode and wraps each result in a typed
 * TransportResult<T> envelope.
 *
 * Asana-specific deltas vs the Trello transport:
 *   - Five of seven verbs route through `update_tasks` (Asana's general
 *     batch update endpoint) — the `tasks: [{ task, ...fields }]` shape
 *     is uniform across move / checklist.check / close / due-date / assignee.
 *   - The batch tools answer `{ data, failed, summary }` and do NOT throw when
 *     a task is rejected: the error is in `failed[]`. An unknown item key is
 *     dropped silently and leaves both arrays empty. Both are failures here.
 *   - `taskMove` needs the section's project (`add_projects`), which the core
 *     request does not carry: it comes from `.asana.json`, else from the task's
 *     only project.
 *   - `taskClose` is single-call: the visual "move to Done" is a separate
 *     caller-driven `task.move` per operations.md L12. `closeListOrSectionId`
 *     is IGNORED at the transport layer; the response data omits
 *     `movedToListOrSectionId` entirely.
 *   - `taskDueDateSet` converts ISO 8601 → `YYYY-MM-DD` via `.slice(0,10)`
 *     because Asana's `due_on` field rejects full timestamps. Malformed
 *     input short-circuits to `INVALID_REQUEST` BEFORE the MCP call.
 *   - `taskAssigneeAdd` sets the single primary `assignee` field; multi-
 *     followers semantics are deferred to handler / Phase 5 hooks per
 *     operations.md L14 simplification.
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
} from "@llodev/pm-tasks-core/runtime";

/**
 * MCP-call dispatcher. The agent runtime that loads this transport
 * provides a function that proxies to the real `mcp__claude_ai_Asana__*`
 * tools. Tests inject a recording stub.
 */
export type McpCaller = (toolName: string, args: Record<string, unknown>) => Promise<unknown>;

/** The part of `.asana.json` the transport reads. */
export interface AsanaConfig {
  projects?: Array<{ id: string; alias?: string }>;
  sections?: Array<{ id: string; projectAlias?: string }>;
}

export interface CreateAsanaTransportOptions {
  mcp: McpCaller;
  /** Used by `taskMove` to find a section's project without an extra read. */
  config?: AsanaConfig;
}

type Failure = Extract<TransportResult<never>, { ok: false }>;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function isObjectWith<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === "object" && value !== null && key in value;
}

function classifyError(e: unknown): { code: TransportErrorCode; details: Record<string, unknown> } {
  if (!(e instanceof Error)) return { code: "MCP_ERROR", details: { message: String(e) } };
  const msg = e.message.toLowerCase();
  if (msg.includes("not found") || msg.includes("404")) {
    return { code: "NOT_FOUND", details: { message: e.message } };
  }
  if (
    msg.includes("401") ||
    msg.includes("403") ||
    msg.includes("unauthorized") ||
    msg.includes("forbidden")
  ) {
    return { code: "AUTH_ERROR", details: { message: e.message } };
  }
  if (msg.includes("429") || msg.includes("rate limit")) {
    return { code: "RATE_LIMITED", details: { message: e.message } };
  }
  return { code: "MCP_ERROR", details: { message: e.message } };
}

function shapeError(verb: string): Failure {
  return {
    ok: false,
    code: "MCP_ERROR",
    details: { message: "Asana MCP returned unexpected response shape", verb },
  };
}

/** Single-resource tools answer `{ data: {...} }`; a caller may already have unwrapped it. */
function unwrap(resp: unknown): unknown {
  return isObjectWith(resp, "data") ? resp.data : resp;
}

/** The first error in a batch tool's `failed[]`, or null when nothing failed. */
function batchFailure(resp: unknown, verb: string): Failure | null {
  if (!isObjectWith(resp, "failed") || !Array.isArray(resp.failed) || resp.failed.length === 0) {
    return null;
  }
  const entry: unknown = resp.failed[0];
  const first: unknown =
    isObjectWith(entry, "errors") && Array.isArray(entry.errors) ? entry.errors[0] : undefined;
  const error = isObjectWith(first, "error") ? String(first.error) : "";
  const message = isObjectWith(first, "message")
    ? String(first.message)
    : "Asana rejected the task";
  const code =
    error === "bad_request"
      ? "INVALID_REQUEST"
      : classifyError(new Error(`${error.replaceAll("_", " ")}: ${message}`)).code;
  return { ok: false, code, details: { message, verb } };
}

/**
 * Validate ISO 8601 prefix `YYYY-MM-DD` and return the date portion.
 * Returns null when the input is empty or doesn't start with that shape.
 * Asana's `due_on` field accepts only `YYYY-MM-DD`, not full timestamps.
 */
function isoToDueOn(input: string): string | null {
  if (typeof input !== "string" || input.length < 10) return null;
  const head = input.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(head)) return null;
  return head;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createAsanaTransport(opts: CreateAsanaTransportOptions): Transport {
  const { mcp, config } = opts;

  /** Update one task. Returns the failure, or null when the server applied it. */
  async function updateTask(verb: string, item: Record<string, unknown>): Promise<Failure | null> {
    const resp = await mcp("mcp__claude_ai_Asana__update_tasks", { tasks: [item] });
    const failure = batchFailure(resp, verb);
    if (failure) return failure;
    const updated = isObjectWith(resp, "data") && Array.isArray(resp.data) && resp.data.length > 0;
    return updated ? null : shapeError(verb);
  }

  /** The project a section belongs to: from the config, else the task's only project. */
  async function projectOfSection(sectionId: string, taskId: string): Promise<string | Failure> {
    const alias = config?.sections?.find((s) => s.id === sectionId)?.projectAlias;
    const known = alias && config?.projects?.find((p) => p.alias === alias)?.id;
    if (known) return known;

    const task = unwrap(
      await mcp("mcp__claude_ai_Asana__get_task", {
        task_id: taskId,
        include_comments: false,
        include_subtasks: false,
        opt_fields: "memberships.project.gid",
      }),
    );
    if (!isObjectWith(task, "memberships") || !Array.isArray(task.memberships)) {
      return shapeError("task.move");
    }
    const ids = task.memberships.flatMap((m: unknown) =>
      isObjectWith(m, "project") &&
      isObjectWith(m.project, "gid") &&
      typeof m.project.gid === "string"
        ? [m.project.gid]
        : [],
    );
    if (ids.length === 1) return ids[0];
    return {
      ok: false,
      code: "INVALID_REQUEST",
      details: {
        message: `section ${sectionId} is not in .asana.json and the task is in ${ids.length} projects, so its project is unknown`,
        verb: "task.move",
      },
    };
  }

  return {
    // -------------------------------------------------------------------
    // 1. task.create → mcp__claude_ai_Asana__create_tasks
    // -------------------------------------------------------------------
    async taskCreate(req: TaskCreateRequest): Promise<TransportResult<TaskCreateResponse>> {
      const notes = req.clientToken
        ? `[ct:${req.clientToken}] ${req.description ?? ""}`.trim()
        : req.description;
      const taskPayload: Record<string, unknown> = {
        name: req.name,
        project_id: req.boardOrProjectId,
        section_id: req.listOrSectionId,
      };
      if (notes !== undefined) taskPayload.notes = notes;
      if (req.dueDate !== undefined) {
        const dueOn = isoToDueOn(req.dueDate);
        if (dueOn === null) {
          return {
            ok: false,
            code: "INVALID_REQUEST",
            details: { message: "dueDate must be ISO 8601", verb: "taskCreate" },
          };
        }
        taskPayload.due_on = dueOn;
      }
      try {
        const resp = await mcp("mcp__claude_ai_Asana__create_tasks", { tasks: [taskPayload] });
        const failure = batchFailure(resp, "task.create");
        if (failure) return failure;
        const created = unwrap(resp);
        const first: unknown = Array.isArray(created) ? created[0] : undefined;
        if (!isObjectWith(first, "gid") || typeof first.gid !== "string") {
          return shapeError("task.create");
        }
        let url: string | undefined;
        if (isObjectWith(first, "permalink_url") && typeof first.permalink_url === "string") {
          url = first.permalink_url;
        }
        return { ok: true, data: { id: first.gid, ...(url !== undefined ? { url } : {}) } };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 2. task.move → mcp__claude_ai_Asana__update_tasks
    // -------------------------------------------------------------------
    async taskMove(req: TaskMoveRequest): Promise<TransportResult<TaskMoveResponse>> {
      try {
        const project = await projectOfSection(req.targetListOrSectionId, req.taskId);
        if (typeof project !== "string") return project;
        const failure = await updateTask("task.move", {
          task: req.taskId,
          add_projects: [{ project_id: project, section_id: req.targetListOrSectionId }],
        });
        if (failure) return failure;
        return {
          ok: true,
          data: {
            previousListOrSectionId: null,
            newListOrSectionId: req.targetListOrSectionId,
          },
        };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 3. checklist.check → mcp__claude_ai_Asana__update_tasks (subtask)
    // -------------------------------------------------------------------
    async checklistCheck(
      req: ChecklistCheckRequest,
    ): Promise<TransportResult<ChecklistCheckResponse>> {
      try {
        const failure = await updateTask("checklist.check", {
          task: req.itemId,
          completed: req.targetState === "complete",
        });
        if (failure) return failure;
        const previousState: "complete" | "incomplete" =
          req.targetState === "complete" ? "incomplete" : "complete";
        return {
          ok: true,
          data: { previousState, newState: req.targetState },
        };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 4. task.close → mcp__claude_ai_Asana__update_tasks (single-call)
    //   closeListOrSectionId is IGNORED for Asana — visual move is a
    //   separate caller-driven task.move per operations.md L12.
    // -------------------------------------------------------------------
    async taskClose(req: TaskCloseRequest): Promise<TransportResult<TaskCloseResponse>> {
      try {
        const failure = await updateTask("task.close", { task: req.taskId, completed: true });
        if (failure) return failure;
        return { ok: true, data: { closed: true } };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 5. task.due-date.set → mcp__claude_ai_Asana__update_tasks
    //   Converts ISO 8601 → YYYY-MM-DD (Asana's due_on shape).
    //   Malformed input short-circuits to INVALID_REQUEST.
    // -------------------------------------------------------------------
    async taskDueDateSet(
      req: TaskDueDateSetRequest,
    ): Promise<TransportResult<TaskDueDateSetResponse>> {
      const dueOn = isoToDueOn(req.dueAt);
      if (dueOn === null) {
        return {
          ok: false,
          code: "INVALID_REQUEST",
          details: { message: "dueAt must be ISO 8601", verb: "taskDueDateSet" },
        };
      }
      try {
        const failure = await updateTask("task.due-date.set", { task: req.taskId, due_on: dueOn });
        if (failure) return failure;
        return {
          ok: true,
          data: { previousDueAt: null, newDueAt: req.dueAt },
        };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 6. task.assignee.add → mcp__claude_ai_Asana__update_tasks
    //   Single-assignee model at this layer; multi-followers deferred
    //   to handler / Phase 5 hooks per operations.md L14.
    // -------------------------------------------------------------------
    async taskAssigneeAdd(
      req: TaskAssigneeAddRequest,
    ): Promise<TransportResult<TaskAssigneeAddResponse>> {
      try {
        const failure = await updateTask("task.assignee.add", {
          task: req.taskId,
          assignee: req.userId,
        });
        if (failure) return failure;
        return {
          ok: true,
          data: { added: true, currentAssigneeIds: [req.userId] },
        };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },

    // -------------------------------------------------------------------
    // 7. task.comment.add → mcp__claude_ai_Asana__add_comment
    // -------------------------------------------------------------------
    async taskCommentAdd(
      req: TaskCommentAddRequest,
    ): Promise<TransportResult<TaskCommentAddResponse>> {
      const text = req.clientToken ? `[ct:${req.clientToken}] ${req.text}` : req.text;
      try {
        const story = unwrap(
          await mcp("mcp__claude_ai_Asana__add_comment", { task_id: req.taskId, text }),
        );
        if (!isObjectWith(story, "gid") || typeof story.gid !== "string") {
          return shapeError("task.comment.add");
        }
        const postedAt =
          isObjectWith(story, "created_at") && typeof story.created_at === "string"
            ? story.created_at
            : new Date().toISOString();
        return {
          ok: true,
          data: { commentId: story.gid, postedAt },
        };
      } catch (e) {
        const { code, details } = classifyError(e);
        return { ok: false, code, details };
      }
    },
  };
}
