# @llodev/pm-tasks-jira

## 1.4.1

### Patch Changes

- [#159](https://github.com/llodev/skills/pull/159) [`18ffe7f`](https://github.com/llodev/skills/commit/18ffe7fcf310cbfa35190ced4b98b1df148086c7) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Ship the files the skill points at, and connect the right Atlassian server

  - The npm package left out `references/`, `anti-patterns/` and `docs/`, which `SKILL.md` tells the agent to read. They are included now.
  - The setup instructions named `@anthropic-ai/mcp-server-atlassian`, a package that does not exist. They now give Atlassian's own commands for `https://mcp.atlassian.com/v2/mcp`.
  - New `references/mcp-setup.md` with the tools that Atlassian renamed in v2, so the agent finds the new name instead of reporting an operation as unsupported.
  - The config schema accepts the `attribution` block that the skill reads. Until now a config with it was invalid.
  - The autonomous scope is documented under its real name, `autonomous.scope.projects`.

  - `init` no longer says that it can run through the MCP. It uses the Jira REST API and needs the three `ATLASSIAN_*` variables.

  **Known limitation:** the typed adapter (`@llodev/pm-tasks-jira/adapter`) still calls the v1 tools, and its arguments were never confirmed against a live server. On v2, `task.create`, `task.move`, `checklist.check`, `task.close` and `task.comment.add` fail, and other writes may fail too. Use the skill from your agent there.

## 1.4.0

### Minor Changes

- [#113](https://github.com/llodev/skills/pull/113) [`84d55a5`](https://github.com/llodev/skills/commit/84d55a51920df1359294676e7d64989717a9cf0f) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Node 24 floor and self-contained published content.

  - `engines.node` is now `>=24` for every package (Node 20 reached end of life; the toolchain and CI already run on 24).
  - Published skill content no longer points at files that only exist in this repository: the broken lifecycle design link in pm-tasks-core is gone, the internal lint contract moved out of `references/` into the repo docs, and internal roadmap codes and version promises were removed from pm-tasks-jira.
  - The ts-ddd family and ts-query-cqrs read as general TypeScript + DDD guidance: no "this repo" wording, origin-project paths or aliases; example layouts, aliases and the sample `Celebration` domain are labelled as examples to adapt, and stack-specific advice (NestJS, Firestore, Prisma) is framed conditionally.

### Patch Changes

- Updated dependencies [[`84d55a5`](https://github.com/llodev/skills/commit/84d55a51920df1359294676e7d64989717a9cf0f)]:
  - @llodev/pm-tasks-core@1.17.0

## 1.3.0

### Minor Changes

- [#76](https://github.com/llodev/skills/pull/76) [`2cffaf1`](https://github.com/llodev/skills/commit/2cffaf1d3400252f6a15f5fc79c514bbe8806b39) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Add the U1 narration-language banner and wire installed-locale discovery into the doctor so `C-LANG-1` validates `.jira.json`'s `locale` against installed i18n bundles. Agent-authored narration follows `locale`; issue content still follows the plan. (Jira's `locale` has no schema enum, so `C-LANG-1`'s shape + bundle check is the primary locale guard.)

## 1.2.0

### Minor Changes

- [#58](https://github.com/llodev/skills/pull/58) [`6ef408e`](https://github.com/llodev/skills/commit/6ef408e5fcf0f87a18ea8a32a4e0ab8574a7b705) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Lifecycle Fidelity R4 (Jira). The typed transport `taskCreate` now maps the core `TaskCreateRequest.dueDate` to Jira `duedate` (`YYYY-MM-DD`), reaching create-time parity with the Phase 5 publish path. Adds a `references/operations.md` § Temporal handling section documenting the native-timestamp close: transitioning to `done` lets Jira auto-stamp `resolutiondate` (the actual completion) while `duedate` stays = plan and is **never overwritten** (the same native pattern as Asana, opposite of Trello). Jira has no wired start-date field — documented as an optional custom-field increment, not implemented. `estimate`/`labels`/`priority` remain on the config-aware SKILL-orchestrated path; no new config knobs. Hardened the Jira transport test mock with an allowed-key guard for `createJiraIssue` (param conformance).

## 1.1.0

### Minor Changes

- [#41](https://github.com/llodev/skills/pull/41) [`dc31cdf`](https://github.com/llodev/skills/commit/dc31cdffe7dad3338f07190cdec43d71c9eb6f8b) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Refresh published package metadata for the flattened `skills/` + `packages/` repository layout. `homepage` and `repository.directory` now point at the new paths, so npm and registry "Repository"/"Homepage" links resolve instead of 404ing against the removed `pm-tasks/*` and `django/*` folders. Documentation-only for consumers — no API, runtime, or behavior changes.

### Patch Changes

- Updated dependencies [[`dc31cdf`](https://github.com/llodev/skills/commit/dc31cdffe7dad3338f07190cdec43d71c9eb6f8b)]:
  - @llodev/pm-tasks-core@1.12.0

## 1.0.1

### Patch Changes

- [#34](https://github.com/llodev/skills/pull/34) [`2dc2125`](https://github.com/llodev/skills/commit/2dc21251c75465decf59c94d09f629adec0b2cc4) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - fix(pm-tasks-jira): sanitize network-derived metadata before persisting the init config

  The `init` flow assembles the local `.jira.json` from Atlassian REST responses
  (project keys, issue-type names, status/field ids, member display names) and
  writes it to disk. `runFlow` now passes the assembled config through
  `sanitizePersistedConfig`, which rejects any string carrying an ASCII control
  character or exceeding a length bound before it reaches the filesystem — so a
  malformed or hostile instance can't write corrupt data into a file downstream
  tooling reads. Rebuilding the config from guard-checked primitives also severs
  the network→file data flow flagged by CodeQL (`js/http-to-file-access`).

  No behavior change for well-formed Jira metadata.

## 1.0.0

### Major Changes

Initial release of the Jira adapter for the pm-tasks family.

**9 canonical verbs implemented:**

- `task.create` — create a Jira issue in a team-managed project
- `task.move` — transition an issue to a new status
- `task.close` — resolve/close an issue
- `task.due-date.set` — set issue due date
- `task.assignee.add` — assign an issue to a Jira account
- `task.comment.add` — add a comment to an issue
- `task.parent.set` (F3) — link an issue as a child of an epic or parent issue
- `task.estimate.set` (F7) — set story points / time estimate via `normalizeEstimate`
- `checklist.check` — update a sub-task status (via issue transition)

**Headless `/adapter` subpath:** `import { createAdapter } from "@llodev/pm-tasks-jira/adapter"` — same agent-agnostic `McpCaller` shape as trello/asana adapters.

**Init + doctor:** `pm-tasks-jira --init` bootstraps `.jira.json`; `--doctor` validates config, board connectivity, and field availability.

**Estimation module:** `normalizeEstimate(raw, unit)` maps plain numbers and textual estimates (`"3d"`, `"8h"`, `"L"`, `"XL"`) to Jira story-point values and time-tracking seconds.

**MCP backend:** `mcp__atlassian__*` tools via `https://mcp.atlassian.com/v1/mcp` (Streamable-HTTP; SSE endpoint retired 2026-06-30).
