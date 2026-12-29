# @llodev/pm-tasks-linear

## 1.4.0

### Minor Changes

- [#153](https://github.com/llodev/skills/pull/153) [`eb7b7e4`](https://github.com/llodev/skills/commit/eb7b7e4a682f046402d9f83dd910f0c9e41b0af7) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Works with the current Linear MCP. Linear replaced the tools of its server (`save_issue`, `save_comment`, `get_issue`, `list_*`), so every verb and the MCP path of `init` failed with an unknown tool.

  - All ten verbs use `CreateIssue`, `UpdateIssue`, `PostComment` and `RetrieveEntities`, tested against answers captured from the live server. `ENG-42` and issue URLs still work as references; they are resolved to the UUID that Linear now requires.
  - A field that Linear skips in a successful answer ("The requested cycle was not applied …") is reported as `NOT_APPLICABLE` instead of a success. So is an estimate in a team with estimates turned off.
  - Any other warning, and every warning of `task.create`, reaches the caller in `data.warnings`. An issue in the trash is `NOT_FOUND` when it is given by key or URL.
  - `task.estimate.set` writes the points first and then only the `est:` label, so other labels are never rewritten and a team that refuses estimates gets no stray label.
  - `task.assignee.add` resolves `"me"` and the alias, name or email of a configured member, and refuses an unknown person before any write.
  - `task.sprint.set` also accepts `"current"` and `"next"`, and an unknown cycle is `NOT_FOUND` before any write.
  - `runInit` is exported, so code can run `init` through the MCP (`runInit({ mcp, locale, pick, yesNo })`). The `npx` command always needed `LINEAR_API_KEY`, and the READMEs now say so. Through the MCP it reads every page of each list. The MCP does not say whether a team uses cycles, so they are enabled when the team already has one.
  - `init` no longer writes `autonomous.auditLog`. Nothing read it: the audit log goes to the default location of `@llodev/pm-tasks-core`. The key is still accepted in existing configs.
  - The skill is reorganized around modes and failures, the setup no longer names an npm package that does not exist, and a new `references/mcp-setup.md` covers the connection.

  The config schema accepts the `attribution` block that the docs describe; it used to require a string.

  The npm package now includes `references/`, `anti-patterns/` and `docs/`. `SKILL.md` tells the agent to read those files, and the package was published without them.

  `McpCaller` keeps its signature, but it now receives the new tool names. The `id` that `task.create` returns is still the UUID.

## 1.3.0

### Minor Changes

- [#113](https://github.com/llodev/skills/pull/113) [`84d55a5`](https://github.com/llodev/skills/commit/84d55a51920df1359294676e7d64989717a9cf0f) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Node 24 floor and self-contained published content.

  - `engines.node` is now `>=24` for every package (Node 20 reached end of life; the toolchain and CI already run on 24).
  - Published skill content no longer points at files that only exist in this repository: the broken lifecycle design link in pm-tasks-core is gone, the internal lint contract moved out of `references/` into the repo docs, and internal roadmap codes and version promises were removed from pm-tasks-jira.
  - The ts-ddd family and ts-query-cqrs read as general TypeScript + DDD guidance: no "this repo" wording, origin-project paths or aliases; example layouts, aliases and the sample `Celebration` domain are labelled as examples to adapt, and stack-specific advice (NestJS, Firestore, Prisma) is framed conditionally.

### Patch Changes

- Updated dependencies [[`84d55a5`](https://github.com/llodev/skills/commit/84d55a51920df1359294676e7d64989717a9cf0f)]:
  - @llodev/pm-tasks-core@1.17.0

## 1.2.0

### Minor Changes

- [#77](https://github.com/llodev/skills/pull/77) [`9d38eea`](https://github.com/llodev/skills/commit/9d38eea822b93c4ccccaf1e202035c319abb2e1e) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Add the U1 narration-language banner and wire installed-locale discovery into the doctor so `C-LANG-1` validates `.linear.json`'s `locale` against installed i18n bundles. Agent-authored narration follows `locale`; issue content still follows the plan. (Linear's `locale` has no schema enum, so `C-LANG-1`'s shape + bundle check is the primary locale guard.)

## 1.1.0

### Minor Changes

- [#60](https://github.com/llodev/skills/pull/60) [`02912ce`](https://github.com/llodev/skills/commit/02912ce4d11e677689becf44d388e5463b68287f) Thanks [@lloliveiradev](https://github.com/lloliveiradev)! - Lifecycle Fidelity R4 (Linear). The typed transport `taskCreate` now maps the core `TaskCreateRequest.dueDate` to Linear `dueDate` (`YYYY-MM-DD`), reaching create-time parity with the Phase 5 publish path. Adds a `references/operations.md` § Temporal handling section documenting that start and close are **already native**: `task.move → started` auto-stamps `startedAt` and `task.close → completed` auto-stamps `completedAt`, while `dueDate` stays = plan and is **never overwritten** (native pattern like Asana/Jira, opposite of Trello). `estimate`/`labels`/`priority` remain on the config-aware SKILL-orchestrated path; no new config knobs. This closes the Lifecycle Fidelity program (core → Asana → Trello → Jira → Linear).
