import { readFile } from "node:fs/promises";
import { generateSession } from "./session.js";
import { appendAuditEntry, resolveDataDir } from "../audit.js";
import { autonomousRefusal } from "./autonomous.js";
import type {
  Transport,
  TransportResult,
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
  TaskEstimateSetRequest,
  TaskEstimateSetResponse,
  TaskSprintSetRequest,
  TaskSprintSetResponse,
} from "./transport.js";
// Re-export transport types so adapters can import everything they need
// from the single `@llodev/pm-tasks-core/runtime` subpath (no transport subpath).
export type {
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
  TaskEstimateSetRequest,
  TaskEstimateSetResponse,
  TaskSprintSetRequest,
  TaskSprintSetResponse,
  TaskSnapshot,
  CommentSnapshot,
} from "./transport.js";
import { taskCreateHandler } from "./handlers/task-create.js";
import { taskMoveHandler } from "./handlers/task-move.js";
import { checklistCheckHandler } from "./handlers/checklist-check.js";
import { taskCloseHandler } from "./handlers/task-close.js";
import { taskDueDateSetHandler } from "./handlers/task-due-date-set.js";
import { taskAssigneeAddHandler } from "./handlers/task-assignee-add.js";
import { taskCommentAddHandler } from "./handlers/task-comment-add.js";
import { taskParentSetHandler } from "./handlers/task-parent-set.js";
import { taskEstimateSetHandler } from "./handlers/task-estimate-set.js";
import { taskSprintSetHandler } from "./handlers/task-sprint-set.js";

export interface CreateRuntimeOptions {
  /** Tool name — used for audit-log path and error messages. e.g. "trello", "asana". */
  tool: string;
  /** Absolute or cwd-relative path to .<tool>.json config file. */
  configPath: string;
  /** Transport implementation (Phase 3 provides MCP-bound transports). */
  transport: Transport;
  /** Session id for audit-log correlation. Defaults to generateSession() when omitted. */
  session?: string;
  /** Optional locale hint (forwarded from .<tool>.json locale field for narration). */
  language?: string;
  /**
   * Enforce the `autonomous` block of the config: `enabled` and `allow`. Also on when
   * LLODEV_PM_TASKS_AUTONOMOUS=1, and `false` here does not turn that off.
   */
  autonomous?: boolean;
}

/**
 * Internal context handed to each verb handler. Holds the resolved
 * runtime state so handlers can dispatch via transport, append audit
 * entries, and reference config + locale.
 */
export interface RuntimeContext {
  /** Tool name (e.g. "trello", "asana") — written into audit entries' `tool` field. */
  tool: string;
  /** Parsed config from .<tool>.json (typed `unknown` here; Phase 4.1 may narrow via generic). */
  config: unknown;
  /** Transport implementation for the bound adapter. */
  transport: Transport;
  /** Session id for audit-log correlation. */
  session: string;
  /** Absolute path to audit log file. */
  auditLogPath: string;
  /** Optional locale hint from .<tool>.json. */
  language: string | undefined;
}

export interface Runtime {
  taskCreate(req: TaskCreateRequest): Promise<TransportResult<TaskCreateResponse>>;
  taskMove(req: TaskMoveRequest): Promise<TransportResult<TaskMoveResponse>>;
  checklistCheck(req: ChecklistCheckRequest): Promise<TransportResult<ChecklistCheckResponse>>;
  taskClose(req: TaskCloseRequest): Promise<TransportResult<TaskCloseResponse>>;
  taskDueDateSet(req: TaskDueDateSetRequest): Promise<TransportResult<TaskDueDateSetResponse>>;
  taskAssigneeAdd(req: TaskAssigneeAddRequest): Promise<TransportResult<TaskAssigneeAddResponse>>;
  taskCommentAdd(req: TaskCommentAddRequest): Promise<TransportResult<TaskCommentAddResponse>>;
  // F3 + F7 + F10: required on Runtime; factory guard returns UNSUPPORTED_VERB when transport omits them.
  taskParentSet(req: TaskParentSetRequest): Promise<TransportResult<TaskParentSetResponse>>;
  taskEstimateSet(req: TaskEstimateSetRequest): Promise<TransportResult<TaskEstimateSetResponse>>;
  taskSprintSet(req: TaskSprintSetRequest): Promise<TransportResult<TaskSprintSetResponse>>;
}

export async function createCoreRuntime(opts: CreateRuntimeOptions): Promise<Runtime> {
  const { tool, configPath, transport, language } = opts;

  // 1. Load + parse config; throw clear errors on missing file / invalid JSON
  let raw: string;
  try {
    raw = await readFile(configPath, "utf8");
  } catch {
    throw new Error(
      `pm-tasks-core: config not found at ${configPath} — run 'npx @llodev/pm-tasks-${tool} init' to create one`,
    );
  }

  let config: unknown;
  try {
    config = JSON.parse(raw);
  } catch {
    throw new Error(`pm-tasks-core: invalid JSON in config at ${configPath}`);
  }

  // 2. Resolve session (caller override OR generateSession())
  const session = opts.session ?? generateSession();

  // 3. Resolve audit log path via resolveDataDir(tool) + "/audit.log"
  const auditLogPath = resolveDataDir(tool) + "/audit.log";

  // Internal context — verb handlers close over this.
  const ctx: RuntimeContext = { config, transport, session, auditLogPath, tool, language };

  const autonomous = opts.autonomous === true || process.env.LLODEV_PM_TASKS_AUTONOMOUS === "1";

  // 4. In autonomous mode, a refused verb never reaches the transport; the refusal is audited.
  const verb =
    <Req, Res>(
      name: string,
      handler: (req: Req, ctx: RuntimeContext) => Promise<TransportResult<Res>>,
    ) =>
    async (req: Req): Promise<TransportResult<Res>> => {
      const refusal = autonomous ? autonomousRefusal(config, name) : null;
      if (!refusal) return handler(req, ctx);
      await appendAuditEntry(
        {
          ts: new Date().toISOString(),
          verb: name,
          tool,
          ok: false,
          session,
          code: refusal.code,
        },
        { logPath: auditLogPath },
      );
      return refusal;
    };

  // The last three are optional on Transport: UNSUPPORTED_VERB when the adapter omits them.
  const unsupported = () =>
    Promise.resolve({ ok: false as const, code: "UNSUPPORTED_VERB" as const });
  return {
    taskCreate: verb("task.create", taskCreateHandler),
    taskMove: verb("task.move", taskMoveHandler),
    checklistCheck: verb("checklist.check", checklistCheckHandler),
    taskClose: verb("task.close", taskCloseHandler),
    taskDueDateSet: verb("task.due-date.set", taskDueDateSetHandler),
    taskAssigneeAdd: verb("task.assignee.add", taskAssigneeAddHandler),
    taskCommentAdd: verb("task.comment.add", taskCommentAddHandler),
    taskParentSet: transport.taskParentSet
      ? verb("task.parent.set", taskParentSetHandler)
      : unsupported,
    taskEstimateSet: transport.taskEstimateSet
      ? verb("task.estimate.set", taskEstimateSetHandler)
      : unsupported,
    taskSprintSet: transport.taskSprintSet
      ? verb("task.sprint.set", taskSprintSetHandler)
      : unsupported,
  };
}
