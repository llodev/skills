---
"@llodev/pm-tasks-testkit": minor
---

MCP stub, fixture loader and fixture sanitizer for testing an adapter transport against captured MCP responses.

- `createMcpStub(responses, allowedKeys)`: a recording MCP caller that throws on an unknown tool, on an argument key outside the tool's allow-list and on a call with no configured response.
- `createFixtureLoader(dir)`: loads `<dir>/<name>.json` captures.
- `findFixtureLeaks(text, rules)` and `scanFixtures(dir, rules)`: flag emails outside an allow-list, forbidden patterns, URLs on forbidden hosts (compared by parsed hostname) and the current value of secret environment variables.

The fakes are unchanged. `@llodev/pm-tasks-clickup` now takes these helpers from the testkit in its own tests; its published files do not change.
