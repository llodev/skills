---
"@llodev/pm-tasks-core": patch
---

Reject t-shirt sizes that are not in `sizeMap`

`normalizeEstimate` looked a size up with `in`, so a name every object inherits, such as `"constructor"`, passed as a known size and returned a function as its points. It now checks the map's own keys and answers `Unknown t-shirt size`.
