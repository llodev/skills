# Adapter authoring guide

Rules for writing or changing a `pm-tasks-<tool>` adapter. Today this guide covers one thing: how a transport is tested against the MCP server it talks to. The reasons are in [`roadmap.md` §3](roadmap.md#3-next-p0--transport-conformance-proposed).

## The rule

**Capture the live response shapes before you write a stub, writes first, and keep the captures sanitized.**

A hand-written stub returns what its author assumed the server returns. The transport is written from the same assumption, so the two agree and the tests pass, whatever the server really sends. That is how the Trello transport read a flat `resp.id` from a server that wraps every write result in a named envelope, with 569 green tests ([#90](https://github.com/llodev/skills/pull/90)).

Writes come first because that is where a wrong shape costs the most: the write lands, the transport reports a failure, and the board is left with orphans.

## What an adapter's tests must have

| Half             | What it is                                                                             | Why                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Request guard    | The allowed argument keys of every tool the adapter calls, copied from the live schema | A wrong key is either fatal (`additionalProperties: false`) or silently dropped (Asana, inside `tasks[]`) |
| Response capture | The verbatim response of every call the adapter makes, captured live and sanitized     | The transport is tested against what the server sends, not against what someone assumed                   |

Both come from `@llodev/pm-tasks-testkit`; do not copy the helpers into the adapter.

| Helper                           | Use                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| `createMcpStub(responses, keys)` | The MCP caller for transport tests. Throws on an unknown tool, an unknown key, an unplanned call |
| `createFixtureLoader(dir)`       | Loads `<dir>/<name>.json`                                                                        |
| `scanFixtures(dir, rules)`       | The sanitizer gate: one test that expects no finding                                             |
| `findFixtureLeaks(text, rules)`  | The detector behind the gate. Test it with planted values, so the rules are known to fire        |

`pm-tasks-clickup` is the reference: [`tests/helpers/mcp-stub.ts`](../skills/pm-tasks-clickup/tests/helpers/mcp-stub.ts) and [`tests/fixtures.sanitized.test.ts`](../skills/pm-tasks-clickup/tests/fixtures.sanitized.test.ts).

## Procedure

1. **Run a live spike** in a sandbox workspace of the tool, as the kind of account the adapter will run as. Call every write the adapter will use, then the reads.
2. **Save each response verbatim** as `tests/fixtures/mcp/<tool>.<case>.json`. Save the allowed keys of each tool as `tests/fixtures/mcp/_tool-keys.json`. REST captures go in `tests/fixtures/rest/`.
3. **Sanitize** before the first commit. This is a public repository.
4. **Write the sanitizer test** with the adapter's rules, and its detector cases.
5. **Only then write the transport**, test first, with the captures as the stub's responses.

## Sanitizing

- Replace every email with `user@example.com`. Members then share one email: key them by id in tests.
- Replace ids, names and workspace URLs with synthetic values, and keep them consistent across files so related captures still line up.
- Remove tokens and any URL on a host that serves private files (avatars, attachments).
- Give `scanFixtures` a rule for each of these: `allowedEmails`, `forbiddenPatterns` for the tool's token prefix, `forbiddenHosts`, and `secretEnvVars` for the adapter's token variable.
- Compare hosts by parsed hostname, as `forbiddenHosts` does. A substring or an unanchored regex over a URL is a CodeQL finding and a real bypass.
- Trim long lists to a few representative entries and say so in the design spec.

## Keeping captures honest

- **Change a capture through an override in the test,** not by editing the file: `{ ...fixture("get_task.parent"), status: "cancelled" }`. The file stays what the server sent.
- **Every capture is read by a test.** A capture of a tool the adapter never calls proves nothing about the adapter: wire a test to it or delete it, and keep what it showed in the design spec.
- **Captures are not published.** `tests` stays out of the package's `files`.

## What captures do not do

Captures are frozen. They catch a wrong assumption made while writing the transport and a regression made later. They do not catch a server that changed: the tests stay green. Drift needs a live run, and CI cannot do one (OAuth, agent-driven), so dogfood the write verbs live before a release that touches the transport.

## Adapters that predate this rule

Jira, Linear and Trello each lack at least one half: the coverage table in [`roadmap.md` §3](roadmap.md#3-next-p0--transport-conformance-proposed) says which. Trello has live-captured shapes, written inline in its tests, and no request guard; Jira and Linear guard one tool's keys and have no live capture. Do not backfill them in bulk. When one is next touched, start with a short live dogfood of its write verbs, capture the shapes during it and move that adapter to the testkit helpers.
