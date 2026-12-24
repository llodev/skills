# Agent Skills Publishing Guide

> **Language**: this guide is maintained in English (canonical). Translations
> follow the convention `<basename>.<lang-code>.md` — e.g., `publishing-guide.pt-BR.md`,
> `publishing-guide.es.md`. The same applies to other docs and to `SKILL.md` files
> within published skills (`SKILL.pt-BR.md`, `README.es.md`, etc.).

> Generic, tool-agnostic reference. The patterns here apply to any Agent Skill repo — not specific to this monorepo's layout.

Reference guide for authoring and publishing **Agent Skills** — portable packages of instructions/context that extend the behavior of AI agents (Claude Code, Cursor, Copilot, Codex, Gemini CLI, Windsurf, Cline, Roo Code, etc.).

---

## 1. What is a Skill (in 30 seconds)

A skill is, at minimum, **a folder with a `SKILL.md` file**. `SKILL.md` is a markdown file with **YAML frontmatter** that the agent reads to decide _when_ to activate the skill and _how_ to execute the task.

The format is an **open standard** published by Anthropic at `agentskills.io` (Dec/2025), supported by 40+ agents. Vercel maintains `skills.sh` as the public directory/leaderboard; SkillsMP indexes via GitHub (~350k skills in 2026); skillpm and skills-npm bring the model to the npm registry.

There are **three distribution channels** working today — you can use one, two, or all three for the same skill:

| Channel                            | How to install                                           | When to use                                                                       |
| ---------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Git + skills.sh** (Vercel)       | `npx skills add owner/repo`                              | Default. No submission flow; appears on skills.sh via install telemetry.          |
| **npm + skillpm/skills-npm**       | `npx skillpm install <pkg>` or bundle via `node_modules` | When the skill ships with an SDK/lib; gets semver, lockfile, audit, npm registry. |
| **Claude Code plugin marketplace** | `/plugin marketplace add <repo>`                         | When you want to bundle skills + hooks + MCP + agents together.                   |

---

## 2. Anatomy of a Skill

### 2.1 Minimal layout

```
my-skill/
└── SKILL.md
```

### 2.2 Recommended layout (a "real" skill)

```
my-skill/
├── SKILL.md           # required — frontmatter + main instructions
├── README.md          # human documentation (not read by the agent)
├── LICENSE            # MIT or Apache-2.0 (see section 5)
├── package.json       # optional — only if publishing via npm/skillpm
├── scripts/           # optional — executable helpers (bash, node, python)
├── references/        # optional — long docs, checklists, templates loaded on demand
├── assets/            # optional — static templates, sample configs, diagrams
└── examples/          # optional — input/output pairs
```

**Why separate?** `SKILL.md` enters the agent's context every time the skill is considered. Long/conditional content lives in `references/` and is only loaded when an instruction in `SKILL.md` says so — direct token savings.

### 2.3 `SKILL.md` frontmatter

**Required:**

```yaml
---
name: my-skill # kebab-case, unique within your scope
description: Does X for Y projects. Use when the user asks for X or mentions Y.
---
```

- `name` — kebab-case identifier (lowercase + hyphens).
- `description` — **explains what it does AND when to use it**. This is the string the agent reads to decide whether to activate the skill. Start with the verb, mention triggers.

**Optional (part of the portable spec):**

```yaml
license: MIT
compatibility:
  agents: ["claude-code", "cursor", "codex"]
metadata:
  version: 1.2.0 # semver — not required by the spec, but a strong convention
  tags: ["typescript", "ddd"]
allowed-tools: ["Read", "Edit", "Bash"] # experimental, support varies per agent
```

### 2.4 `SKILL.md` body

A structure that works well:

```markdown
# Skill Name

One line about the goal.

## When to use

- Trigger 1
- Trigger 2
- Do NOT use when...

## Step by step

1. ...
2. ...

## Examples

- Input: ... → Output: ...

## References

- See references/<file>.md for case X
```

---

## 3. Conventions

| Item                    | Standard                                                                  |
| ----------------------- | ------------------------------------------------------------------------- |
| Skill name (and folder) | `kebab-case`, no prefix (`auth-flow` OK, not `agent-skill-auth-flow`)     |
| Versioning              | **semver** (`1.0.0`) in git tags and/or `package.json`/`metadata.version` |
| Main branch             | `main`                                                                    |
| Git repository          | 1 repo per skill, public on GitHub (required for `skills.sh` to index)    |
| Human README            | yes, separate from `SKILL.md` (that one is for the agent, not for humans) |
| Changelog               | `CHANGELOG.md` in "Keep a Changelog" — optional but recommended           |
| CI                      | GitHub Actions linting `SKILL.md` (valid frontmatter, broken links)       |

---

## 5. License

The ecosystem has converged on two options:

- **MIT** — used by `skillpm` and most community skills. More permissive. **Recommended** if you want maximum adoption.
- **Apache-2.0** — used by Anthropic's official open-source skills. Has an explicit patent clause — recommended if the skill contains anything potentially patentable.

**Avoid:** GPL/AGPL — friction for commercial use, low adoption in the skill ecosystem.

Place a `LICENSE` at the root of the skill **and** the `license: MIT` (or `Apache-2.0`) field in the `SKILL.md` frontmatter.

---

## 6. Step by step: from zero to published

### 6.1 Prerequisites

```bash
# nothing needs to be installed globally — everything runs via npx
node --version    # >= 18
git --version
gh --version      # GitHub CLI, optional but helpful
```

### 6.2 Scaffold the skill

Inside this workspace:

```bash
cd ~/Workspace/skills
npx skills init my-skill
cd my-skill
```

This creates `my-skill/SKILL.md` from the Vercel template.

### 6.3 Edit `SKILL.md`

Fill in the frontmatter (`name`, `description`) and the body. Keep `SKILL.md` lean — move details to `references/`.

### 6.4 Add extra files as needed

```bash
mkdir scripts references assets examples
touch README.md LICENSE CHANGELOG.md
```

### 6.5 Initialize the git repository

```bash
git init -b main
git add .
git commit -m "feat: initial commit"

# Create the repo on GitHub (requires gh CLI logged in)
gh repo create llodev/my-skill --public --source=. --remote=origin --push
```

### 6.6 Publish (pick one or more channels)

#### Channel A — Git + skills.sh (default, simplest)

There is no "publish" command. The public repo just needs to exist. From that moment on, anyone can install via:

```bash
npx skills add llodev/my-skill
```

`skills.sh` picks up the repo via install telemetry. To make it appear sooner, run the first install yourself in any project.

#### Channel B — npm via skillpm (semver, lockfile)

Add a `package.json` at the root of the skill:

```json
{
  "name": "@llodev/my-skill",
  "version": "0.1.0",
  "description": "Does X for Y projects.",
  "license": "MIT",
  "files": ["SKILL.md", "scripts", "references", "assets"],
  "repository": "github:llodev/my-skill",
  "keywords": ["agent-skill", "claude-code", "cursor"]
}
```

Publish:

```bash
npm login
npm publish --access public
```

Users install with:

```bash
npx skillpm install @llodev/my-skill
# or, with skills-npm (antfu): add it to package.json and run
npx skills-npm
```

#### Channel C — Claude Code plugin marketplace

To bundle the skill as a plugin (alongside hooks/MCP/agents if you want), create `.claude-plugin/marketplace.json` in an aggregator "marketplace" repo:

```json
{
  "name": "llodev",
  "owner": { "name": "llodev", "email": "lloliveira.dev@gmail.com" },
  "plugins": [
    {
      "name": "my-skill",
      "source": "github:llodev/my-skill",
      "description": "Does X for Y projects.",
      "version": "0.1.0"
    }
  ]
}
```

Users add it with:

```
/plugin marketplace add llodev/skills
/plugin install my-skill
```

### 6.7 Subsequent releases

```bash
# bump version (updates package.json AND metadata.version in SKILL.md)
npm version patch     # or minor/major

git push --follow-tags
npm publish           # if using channel B

# create GitHub Release with notes
gh release create v0.1.1 --generate-notes
```

To automate the cycle (AI-generated changelog + npm publish + GitHub release), use Vercel's own `autoship` skill:

```bash
npx skills add vercel-labs/autoship
```

---

## 7. Useful `skills` CLI commands

```bash
npx skills init [name]              # scaffold a new skill
npx skills add <owner/repo>         # install a skill into the current agent
npx skills use <source>             # use without installing
npx skills list                     # list installed skills (alias: ls)
npx skills find [term]              # interactive search or by keyword
npx skills remove [name]            # remove
npx skills check                    # check for available updates
npx skills update [name]            # update to the latest version
```

---

## 8. Quality & validation

Before making a skill public, run:

1. **Frontmatter lint** — `name` unique, `description` clear with triggers.
2. **Test in at least 2 different agents** (Claude Code + Cursor, for example).
3. **Description passes the "1%" test** — does the agent decide to activate with a probability ≥1% on relevant prompts? If not, rewrite.
4. **`SKILL.md` size** — if it exceeds ~200 lines, move detail to `references/`.
5. **No PII, no secrets** — `git secrets` or `trufflehog` in CI.

Use the `skill-judge` skill (already installed in this agent) to audit:

```
/skill-judge my-skill/SKILL.md
```

---

## 9. Discovery and marketing

- **skills.sh** — official Vercel leaderboard. Install telemetry drives ranking.
- **agentskills.io** — registry for the open Anthropic spec.
- **SkillsMP** — GitHub crawler. Indexes any public `SKILL.md`.
- **Claude Plugins directory** (`claude-plugins.dev`, `claudemarketplaces.com`) — if publishing via marketplace.
- **`package.json` keywords / GitHub topics** — `agent-skill`, `claude-code`, `cursor`, `mcp` help discovery.

---

## 10. References

- [Vercel — Agent Skills docs](https://vercel.com/docs/agent-resources/skills)
- [Vercel — Creating, Installing, Sharing skills (KB)](https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context)
- [vercel-labs/skills (CLI source)](https://github.com/vercel-labs/skills)
- [Anthropic — Agent Skills (engineering)](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)
- [anthropics/skills (official reference + spec)](https://github.com/anthropics/skills)
- [agentskills.io (open spec)](https://agentskills.io/home)
- [Claude Code — Plugin marketplaces](https://code.claude.com/docs/en/plugin-marketplaces)
- [skillpm — npm-native package manager](https://github.com/sbroenne/skillpm)
- [antfu/skills-npm — install via npm](https://github.com/antfu/skills-npm)
- [skills (CLI on npm)](https://www.npmjs.com/package/skills)

---

## 11. Headless runtime (pm-tasks v1.9+)

Starting in `@llodev/pm-tasks-trello@1.6.0` and `@llodev/pm-tasks-asana@1.6.0`, both adapters expose a programmatic entry point via the `/adapter` subpath. The runtime is **agent-agnostic**: it has zero coupling to any particular skill orchestration framework; the calling code supplies an MCP-call callback and the adapter handles everything else.

### Import

```ts
// Trello
import { createAdapter } from "@llodev/pm-tasks-trello/adapter";

// Asana — same shape
import { createAdapter } from "@llodev/pm-tasks-asana/adapter";

// Jira — same shape
import { createAdapter } from "@llodev/pm-tasks-jira/adapter";
```

> **Atlassian MCP transport:** The SSE endpoint (`/events`) is retired as of 2026-06-30. All
> `pm-tasks-jira` usage must configure the Streamable-HTTP endpoint:
> `https://mcp.atlassian.com/v1/mcp`. The `mcp__atlassian__*` tools are unchanged.

### `createAdapter` signature

```ts
function createAdapter(opts: {
  configPath: string; // path to .trello.json, .asana.json, or .jira.json
  mcp: (toolName: string, args: Record<string, unknown>) => Promise<unknown>; // McpCaller
  session?: string; // audit-log correlation; auto-generated if omitted
  language?: string; // locale hint
}): Promise<Runtime>;
```

The returned `Runtime` exposes the 7 canonical verbs (`taskCreate`, `taskMove`, `checklistCheck`, `taskClose`, `taskDueDateSet`, `taskAssigneeAdd`, `taskCommentAdd`). Each returns `Promise<TransportResult<T>>` — a discriminated union `{ ok: true, data } | { ok: false, code, details? }`. Codes: `NOT_FOUND`, `ALREADY_IN_STATE`, `RATE_LIMITED`, `AUTH_ERROR`, `MCP_ERROR`, `INVALID_REQUEST`.

### McpCaller contract

The `mcp` callback is the caller's only obligation. It receives a fully-qualified tool name (e.g. `"mcp__trello__trello_get_card"` for Trello, `"mcp__claude_ai_Asana__get_task"` for Asana) and an args object, and must return the MCP server's raw JSON response. Inside the calling agent's runtime this typically wraps the underlying `mcp__*` tool:

```ts
const mcp: McpCaller = async (toolName, args) => {
  // Forward to the agent-runtime tool of the same name
  return await invokeMcpTool(toolName, args);
};
```

If your runtime doesn't expose MCP, stub `mcp` in tests with `createMcpStub` from `@llodev/pm-tasks-testkit`: a recording caller that rejects unknown tools and argument keys, fed with captured responses. The [adapter authoring guide](adapter-authoring-guide.md) has the rule for those captures.

### Minimal CI example

A GitHub Actions step that moves a Trello card to the WIP list when a PR opens:

```yaml
- name: Mark plan card in-progress
  env:
    TRELLO_API_KEY: ${{ secrets.TRELLO_API_KEY }}
    TRELLO_TOKEN: ${{ secrets.TRELLO_TOKEN }}
  run: |
    node -e "
      import('@llodev/pm-tasks-trello/adapter').then(async ({ createAdapter }) => {
        const mcp = async (tool, args) => {
          // CI: forward via @atlassian/trello-mcp-cli or your preferred bridge
          return await callTrelloMcp(tool, args);
        };
        const a = await createAdapter({ configPath: '.trello.json', mcp });
        const r = await a.taskMove({
          taskId: process.env.CARD_ID,
          targetListOrSectionId: process.env.WIP_LIST_ID,
        });
        if (!r.ok && r.code !== 'ALREADY_IN_STATE') {
          console.error('task.move failed:', r.code, r.details);
          process.exit(1);
        }
      });
    "
```

`ALREADY_IN_STATE` is treated as a success here because the workflow may re-run on the same card.

### Plan-execution mode

If the calling agent passes a plan-file reference (`docs/plans/*.md` or a slug or an explicit title list), the adapter can also run discovery via `discoverPlanTasks` and the per-task hooks `onTaskStart` / `onTaskComplete`. Full contract: [`pm-tasks-core/references/plan-execution.md`](../skills/pm-tasks-core/references/plan-execution.md).

### When NOT to use the headless runtime

If the agent is already running the `pm-tasks-trello` or `pm-tasks-asana` skill via your platform's skill mechanism (`/plugin install ...`, Claude Code skill activation, Cursor MCP, etc.), prefer the skill path — it handles config loading, error narration, and locale routing for you. The headless runtime is for cases where the calling code needs direct programmatic access (CI scripts, custom orchestrators, bots, the `pm-tasks-testkit` test harness).

---

## 12. Canary publish lifecycle (pm-tasks v1.10+)

### What & why

The v1.0.1 lesson: a bin wiring bug only manifested at publish time — `pnpm pack` + local `node -e` tests passed clean because the local tree has the right files in place. A **canary publish** catches those regressions _before merge_ by exercising the full publish path (dist-tag, `npm publish`, binary invocation from a fresh install) on every PR, in CI.

### Version shape and dist-tag

Every publishable pm-tasks package on a PR is stamped to:

```
0.0.0-pr-<N>-<short-sha>
```

and published under the dist-tag `pr-<N>`. The `0.0.0` prefix puts canary versions below every real release, so they never accidentally satisfy a `^` semver range in production.

### What auto-publishes

The `canary-publish.yml` workflow fires on PR `opened` and `synchronize`. It derives the publishable package list from the workspace catalog at run time (data-driven — today: `pm-tasks-core`, `pm-tasks-asana`, `pm-tasks-trello`, `pm-tasks-jira`, `pm-tasks-linear`, `pm-tasks-testkit`). All packages in a PR share the same dist-tag.

Dependabot PRs and fork PRs are skipped automatically — neither is granted `id-token: write`, so neither can mint an OIDC token. Add `[skip canary]` anywhere in the PR title or latest commit message to opt out.

Re-running the job is safe: each package is published only if that exact version is not already on the registry. npm forbids republishing a version (`E403 cannot publish over the previously published versions`), so without that check a rerun would die on the first package and never reach the rest of the loop — which matters because the usual reason to rerun is a red E2E step _after_ a successful publish.

### Authentication — two trusted publishers per package

Both publish paths use **npm Trusted Publishing (OIDC)**. There is no long-lived registry token on either one; each workflow declares `id-token: write` and npm exchanges the GitHub OIDC token for a short-lived, publish-scoped credential.

npm allows up to **10 trusted publisher configurations per package** (GA 2026-09-03), so every publishable package carries two, added on npmjs.com under Packages → _package_ → Settings → Trusted publishing:

| Config      | Organization | Repository | Workflow filename    | Environment | Allowed actions      |
| ----------- | ------------ | ---------- | -------------------- | ----------- | -------------------- |
| **release** | `llodev`     | `skills`   | `release.yml`        | _(none)_    | direct `npm publish` |
| **canary**  | `llodev`     | `skills`   | `canary-publish.yml` | _(none)_    | direct `npm publish` |

> [!IMPORTANT]
> A new configuration defaults to **stage only**. The canary config must have direct `npm publish` enabled in its allowed actions, or every canary is staged and waits for manual promotion instead of landing under its `pr-<N>` tag. Configurations are also **immutable** — to correct one, delete it and create a new one.

A new package cannot receive a trusted publisher until it exists on npm. The first version is published from a maintainer's machine (npm login and 2FA) by running `npm publish <tarball> --access public` on the tarball that `pnpm pack` writes, not on the bare directory: a bare `npm publish` ships `workspace:` specifiers unchanged and the package cannot be installed (see the first-publish steps in `AGENTS.md`). `release.yml` cannot do that step: OIDC has nothing to match until the package and its config exist. After that CLI publish, add the `release.yml` trusted publisher (`--allow-publish`) before merge. Add the `canary-publish.yml` config as well only for packages `listCanaryPackages` actually publishes (`@llodev/pm-tasks-*`); an unused config expires after 48 hours. A missing config fails with `E404 ... PUT` on that package alone. Agents must print these commands and must not run `npm publish` themselves — see `AGENTS.md` § First publish of a new package.

#### Unvalidated configs expire after 48 hours

Since 2026-10-02, npm expires a trusted publisher configuration that has **never published** 48 hours after it is created. The first successful publish through a configuration validates it, and from then on it never expires, however long the package goes without a release. An expired configuration still shows up in the settings and in `npm trust list`, but every publish through it fails with `E404 ... PUT`, and it cannot be edited: revoke it and create a new one.

This bit the `core v1.17.0` release: the ts-ddd configs had been created during the OIDC migration and never used, so 9 packages failed with `E404` until they were recreated. In practice:

- Create or recreate a `release` config right before a release that publishes that package, then release within 48 hours.
- A `canary` config only gets validated when a PR publishes a canary of that package. If no PR touches the package within 48 hours, it expires again. That does not affect releases, but the next canary of that package fails until the config is recreated. Create it when you start working on the package.

#### Managing configs from the CLI

`npm trust`, available in npm CLI 11.5.1 and later, does the same as the npmjs.com settings page. It runs as your npm user, so it needs your login and 2FA. Do not use it from CI.

```bash
# List a package's configs (ids, workflow file, allowed actions)
npm trust list @llodev/ts-ddd-entity

# Remove an expired or wrong config (configs are immutable)
npm trust revoke @llodev/ts-ddd-entity --id=<trust-id>

# Create the release config for a set of packages in one go
for p in ts-ddd ts-ddd-controller ts-ddd-domain-service ts-ddd-dto ts-ddd-entity \
         ts-ddd-repository ts-ddd-use-case ts-ddd-value-object ts-query-cqrs; do
  npm trust github "@llodev/$p" --repo llodev/skills --file release.yml --allow-publish -y
done

# Same for the canary config
npm trust github "@llodev/<package>" --repo llodev/skills --file canary-publish.yml --allow-publish -y
```

`--allow-publish` is the "direct `npm publish`" action. Without it, the config is stage only. Add `--dry-run` to preview a change.

If a release fails with `E404 ... PUT` on some packages, the ones that were already published stay on npm. Fix the configs, then re-run only the failed job: `gh run rerun <run-id> --failed`. `changeset publish` skips the versions that are already on npm and publishes the rest.

Only `canary-cleanup.yml` still needs a token, because Trusted Publishing mints a publish/stage-scoped credential and cannot deprecate versions or move dist-tags. Its `NPM_TOKEN` must be a granular token with **Read and write → stage only** and **Bypass 2FA** enabled; without Bypass 2FA every call fails `EOTP` in CI. Stage-only keeps deprecate and dist-tag moves while staying exempt from the January 2027 removal of direct token publishing. Granular write tokens cap at 90 days, so the secret needs rotating quarterly — cleanup is best-effort and a stale token degrades it without failing any PR.

### Installing a canary build

> **Caution:** always install core alongside the adapter in the same project. A published adapter pins core as `^0.0.0-pr-<N>-<sha>`; that prerelease caret range is not PR-scoped, so installing the adapter alone can resolve a different PR's core canary. Installing both together lets npm dedupe core to this PR's exact canary.

```bash
# Install adapter + core together so npm dedupes to this PR's canary
npm install --legacy-peer-deps @llodev/pm-tasks-trello@pr-42 @llodev/pm-tasks-core@pr-42
# Other adapters:
npm install --legacy-peer-deps @llodev/pm-tasks-asana@pr-42 @llodev/pm-tasks-core@pr-42
```

All packages in a PR share the same `pr-<N>` tag. `--legacy-peer-deps` is needed because npm 7+'s strict peer resolver errors `ERESOLVE` on the prerelease caret peer ranges (`^0.0.0-pr-<N>-<sha>`) that canary tarballs carry — even when the exact version is requested. Real released versions don't need the flag.

### CI verification

After publishing, the workflow runs:

```
node scripts/checks/canary-e2e.mjs --from-canary --pr <N> --sha <short-sha>
```

The `--from-canary` mode installs each package from the registry at its exact `0.0.0-pr-<N>-<sha>` version and exercises the smoke flow. This validates the published tarball, not the local workspace.

### Cleanup

When a PR is closed (merged or abandoned), `canary-cleanup.yml` retires that PR's canaries: it deprecates each `0.0.0-pr-<N>-*` version and strips the `pr-<N>` dist-tag. It does not attempt `npm unpublish` — npm only allows that for a leaf package within a 72-hour window and refuses any version that has dependents (`E405` — e.g. `core`, which every adapter depends on), and it is outside what a stage-only token may do. Deprecation is npm's own retirement path: the version persists, marked do-not-use (npm does not garbage-collect it). Cleanup is best-effort and never blocks the PR-close event; any leftover canary versions are harmless — they are never the `latest` tag and never satisfy a `^` range.

### Doctor probe

`pm-tasks-core-doctor` emits:

```
C-VER-1  WARN  running canary build from PR #<N> — do not use in production
```

when the running package version matches the `0.0.0-pr-*` pattern. This is surfaced as a **warn** (not an error) so the build is still usable in a review context.

### Release safeguard

`scripts/shell/pre-release-check.sh` (run by `make pre-release`) hard-aborts if any `skills/*/package.json` still carries a `-pr-` version:

```
ABORT: canary version found in skills/pm-tasks-core/package.json — revert before release
```

This prevents a leftover canary stamp from reaching a real release via an accidental `make release-version` run on a checked-out PR branch.
