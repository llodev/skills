# Linear estimation (v1)

Estimation config and flow for `@llodev/pm-tasks-linear`. All verbs return the core result envelope; see [`../../pm-tasks-core/references/contract.md`](../../pm-tasks-core/references/contract.md).

## Strategies

Chosen in `pm-tasks-linear init` and stored in `.linear.json`:

| Strategy                                                  | Input                                 | Points                                                             | Label               |
| --------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------ | ------------------- |
| `fibonacci`, `story_points`, `planning_poker`, `affinity` | number                                | the input, moved to the nearest value of `scale` when there is one | `est:5`             |
| `t_shirt`                                                 | size                                  | `sizeMap[size]`                                                    | `est:l`             |
| `three_point`                                             | `{ optimistic, likely, pessimistic }` | `(o + 4m + p) / 6`, then `scale` or rounded                        | `est:o-2-m-3-p-8`   |
| `ideal_days`                                              | number                                | none                                                               | `est:2-ideal-days`  |
| `ideal_hours`                                             | number                                | none                                                               | `est:6-ideal-hours` |

`init` writes `scale: [1, 2, 3, 5, 8, 13]` for the first three. With it, an estimate of 21 is stored as 13: extend `scale` when the team uses larger values. The label keeps the original number.

The two `ideal_*` strategies need `linearTarget: "none"`, because Linear has no time field.

## `linearTarget` values

`normalizeEstimate` resolves the input + strategy into a `NormalizedEstimate`. `linearTarget` drives the transport write path:

| `linearTarget` | Native field written                   | Label written |
| -------------- | -------------------------------------- | ------------- |
| `points`       | `UpdateIssue { estimate: { points } }` | `est:<slug>`  |
| `none`         | None — no native field write           | `est:<slug>`  |

The `est:<slug>` label is **always** written regardless of `linearTarget`. Unlike Jira's `story_points`/`time` split, Linear has a single numeric `estimate` field — there is no time-tracking equivalent.

## `normalizeEstimate` core helper

```ts
import { normalizeEstimate } from "@llodev/pm-tasks-core/estimation";

const result = normalizeEstimate(input, config);
// { ok: true, value: { points?, humanReadable, … } } or { ok: false, error }
```

It never throws. A wrong input type, or a size that is not in `sizeMap`, is `ok: false`, and the verb answers `INVALID_REQUEST` before any MCP call.

## `sizeMap` — T-shirt → points

Default size map (written to config at init when `strategy === "t_shirt"`):

| Size | Points |
| ---- | ------ |
| `XS` | 1      |
| `S`  | 2      |
| `M`  | 3      |
| `L`  | 5      |
| `XL` | 8      |

Override by editing `estimation.sizeMap` in `.linear.json` after init.

## `est:<slug>` label strategy

The human-readable original is preserved via an idempotent `est:<slug>` label on the issue. Linear labels are plain strings: robust, idempotent, searchable.

`slug = slugify(normalized.humanReadable)` where `slugify` lowercases and replaces runs of non-`[a-z0-9]` characters with `"-"`, stripping leading/trailing hyphens.

### Order of the writes

1. `RetrieveEntities` reads the labels of the issue.
2. `UpdateIssue` sends `estimate: { points }`, when `linearTarget` is `"points"`. A team with estimates turned off refuses it: the verb answers `NOT_APPLICABLE`, and no label is created. See the end of this file to keep only the label.
3. `UpdateIssue` adds the new `est:` label and removes older ones. Other labels stay:

```json
{
  "issue": { "id": "<uuid>" },
  "labels": [
    { "type": "add", "ids": ["<new est: label>"] },
    { "type": "remove", "ids": ["<old est: label>"] }
  ]
}
```

The label id comes from `config.labels[]`, then from `ListIssueLabels` by name, else `CreateIssueLabel { name, team: { id } }` creates it. When the label fails but the points were written, the result is `ok` with `details.warnings`. With `linearTarget: "none"` the label is the only record, so the verb fails.

## `linearTarget: "points"` guard

Guard fires when `linearTarget` is `"points"` and the strategy gives none (`ideal_days`, `ideal_hours`):

→ return `INVALID_REQUEST`:

```json
{
  "ok": false,
  "code": "INVALID_REQUEST",
  "details": {
    "message": "estimation.strategy \"<strategy>\" does not produce points, but linearTarget is \"points\"",
    "hint": "Set estimation.linearTarget to \"none\", or pick a point-based strategy, then re-run pm-tasks-linear init"
  }
}
```

No MCP calls are made before this guard.

## `.linear.json` estimation config

Fields in the `estimation` block:

```jsonc
{
  "estimation": {
    "strategy": "fibonacci", // one of the strategy names above
    "linearTarget": "points", // "points" | "none"
    "enabled": true, // always written by init
    "scale": [1, 2, 3, 5, 8, 13], // optional; written by init for fibonacci, story_points and planning_poker
    "sizeMap": {
      // optional; present when strategy = "t_shirt"
      "XS": 1,
      "S": 2,
      "M": 3,
      "L": 5,
      "XL": 8,
    },
  },
}
```

`enabled: false` → `task.estimate.set` returns `NOT_APPLICABLE`. `init` writes `false` when the team has estimates turned off. To keep only the label in such a team, set `enabled: true` and `linearTarget: "none"` by hand.
