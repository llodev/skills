# @llodev/pm-tasks-testkit

## 0.4.0

### Minor Changes

- [#147](https://github.com/llodev/skills/pull/147) [`3e79549`](https://github.com/llodev/skills/commit/3e79549a7deff214b57f6ce43e137152d1857427) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - MCP stub, fixture loader and fixture sanitizer for testing an adapter transport against captured MCP responses.

  - `createMcpStub(responses, allowedKeys)`: a recording MCP caller that throws on an unknown tool, on an argument key outside the tool's allow-list and on a call with no configured response.
  - `createFixtureLoader(dir)`: loads `<dir>/<name>.json` captures.
  - `findFixtureLeaks(text, rules)` and `scanFixtures(dir, rules)`: flag emails outside an allow-list, forbidden patterns, URLs on forbidden hosts (compared by parsed hostname) and the current value of secret environment variables.

  The fakes are unchanged. `@llodev/pm-tasks-clickup` now takes these helpers from the testkit in its own tests; its published files do not change.

## 0.3.0

### Minor Changes

- [#113](https://github.com/llodev/skills/pull/113) [`84d55a5`](https://github.com/llodev/skills/commit/84d55a51920df1359294676e7d64989717a9cf0f) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Node 24 floor and self-contained published content.

  - `engines.node` is now `>=24` for every package (Node 20 reached end of life; the toolchain and CI already run on 24).
  - Published skill content no longer points at files that only exist in this repository: the broken lifecycle design link in pm-tasks-core is gone, the internal lint contract moved out of `references/` into the repo docs, and internal roadmap codes and version promises were removed from pm-tasks-jira.
  - The ts-ddd family and ts-query-cqrs read as general TypeScript + DDD guidance: no "this repo" wording, origin-project paths or aliases; example layouts, aliases and the sample `Celebration` domain are labelled as examples to adapt, and stack-specific advice (NestJS, Firestore, Prisma) is framed conditionally.

## 0.2.0

### Minor Changes

- [#41](https://github.com/llodev/skills/pull/41) [`dc31cdf`](https://github.com/llodev/skills/commit/dc31cdffe7dad3338f07190cdec43d71c9eb6f8b) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Refresh published package metadata for the flattened `skills/` + `packages/` repository layout. `homepage` and `repository.directory` now point at the new paths, so npm and registry "Repository"/"Homepage" links resolve instead of 404ing against the removed `pm-tasks/*` and `django/*` folders. Documentation-only for consumers — no API, runtime, or behavior changes.

## 0.1.0

### Minor Changes

- v1.5.0 — Adapters TypeScript migration, @llodev/pm-tasks-testkit, 7th canonical verb `task.move`, E2E canary.

  **Core (`@llodev/pm-tasks-core` 1.4.0 → 1.5.0)** — adds the 7th canonical verb `task.move` to the public contract.

  - New verb `task.move({ cardId, targetList })` formalizes the WIP transition that the autonomous-mode lifecycle has always required but no canonical verb expressed. `targetList` accepts the enum `"open" | "wip" | "done"` plus raw list IDs.
  - `task.move` is INDEPENDENT of `task.close`: move only repositions, close moves AND sets the completion flag. Useful in adapters where the visual transition and the closed-flag are separate operations (Asana section change vs. `completed: true`).
  - Schema regex updated to recognize `task.move` as canonical (no namespace prefix required).
  - `pm-tasks-core/schemas/adapter-manifest.schema.json` + `references/contract.md` + `references/crud-vocabulary.md` + `references/autonomous-mode.md` updated.
  - Contract-check (`scripts/checks/contract-check.mjs`) `CANONICAL_VERBS` Set updated; regression test added.
  - Additive only — existing consumers calling the original 6 verbs continue to work unchanged.

  **Adapters (`@llodev/pm-tasks-asana` 1.3.1 → 1.4.0, `@llodev/pm-tasks-trello` 1.3.1 → 1.4.0)** — full TypeScript migration mirroring core's v1.4.0 pattern.

  - Source moved from `scripts/init.mjs` to `src/bin/init.ts` (strict TS).
  - Build pipeline: `tsc` produces `dist/bin/init.{js,d.ts,js.map,d.ts.map}`. `dist/bin/init.js` is `chmod +x` so the bin works on install.
  - `package.json` exports map points at compiled `dist/`; `bin` field exposes `npx @llodev/pm-tasks-<tool> init`.
  - i18n parity tests migrated from `node:test` to Vitest 2.x (2/2 tests per adapter).
  - Both adapters now declare `task.move` in their `manifest.json` `verbs` array (7 canonical verbs) and document the MCP mapping in `references/operations.md`:
    - Trello: `mcp__trello__move_card({ cardId, idList })` resolving `"wip"`/`"done"`/`"open"` from `lists.<alias>` in `.trello.json`.
    - Asana: `mcp__claude_ai_Asana__update_tasks` with `memberships: [{ project, section }]` resolving via `defaults.<state>SectionAlias` in `.asana.json`.
  - Trello autonomous overlay (`pm-tasks-trello/references/autonomous.md`) updated to invoke canonical `task.move` at task start and before task close.
  - Backwards compatibility: consumers keep importing `@llodev/pm-tasks-core/init-lib` via the subpath; resolution now hits the v1.5.0 dist.

  **Testkit (`@llodev/pm-tasks-testkit` 0.0.0 → 0.1.0)** — new package, first release.

  - Pure TypeScript library. 7 in-memory fakes covering every canonical verb: `task.create`, `task.move`, `task.close`, `task.comment.add`, `task.due-date.set`, `task.assignee.add`, `checklist.check`.
  - `createFakeAdapter({ idGenerator?, clock? })` returns an adapter-shaped object with all 7 verbs plus introspection (`getTask`, `getAllTasks`, `reset`).
  - `peerDependencies`: `@llodev/pm-tasks-core ^1.4.0`.
  - Useful for testing custom skills/adapters without hitting real MCP servers; 14/14 vitest tests cover each fake's behavior and idempotency.

  **Pipeline hardening — E2E canary** — `scripts/checks/canary-e2e.mjs` packs all 4 packages, npm-installs them in a clean sandbox, and exercises core/asana/trello/testkit smoke checks. Wired into `make e2e`, a new `.github/workflows/e2e.yml` (PR + manual dispatch), and as a gate in `release.yml`. Runs in ~3.4 s; catches tarball drift the snapshot test alone misses.

  **Skill-judge:** non-functional change (TS migration of adapter source + additive task.move documentation in SKILL.md verb lists). Expect Δ ≈ 0; ratchet baseline with updated `capturedAt` per v1.5.0 release per NOISE_BAND policy.

## 0.0.0

Initial release — in-memory fakes for all 7 canonical pm-tasks CRUD verbs.
