---
"@llodev/pm-tasks-core": patch
---

Reject t-shirt sizes that are not in `sizeMap`

`normalizeEstimate` looked a size up with `in`, so a name every object inherits, such as `"constructor"`, passed as a known size and returned a function as its points. It now checks the map's own keys and answers `Unknown t-shirt size`.

`references/crud-vocabulary.md` named a `memberships` argument for `task.move` on Asana that the Asana MCP drops without a warning. It now names `add_projects`.
