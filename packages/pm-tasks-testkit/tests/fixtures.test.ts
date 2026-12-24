import { afterAll, afterEach, beforeAll, describe, it, expect, vi } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createFixtureLoader, findFixtureLeaks, scanFixtures } from "../src/index.js";
import type { FixtureLeakRules } from "../src/index.js";

const RULES: FixtureLeakRules = {
  allowedEmails: ["user@example.com"],
  forbiddenPatterns: [{ pattern: /pk_\d+_/gi, label: "personal token prefix" }],
  forbiddenHosts: ["attachments.example.com"],
  secretEnvVars: ["TESTKIT_FAKE_TOKEN"],
};

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "testkit-fixtures-"));
  await mkdir(path.join(dir, "mcp"));
  await writeFile(path.join(dir, "mcp", "get_task.json"), '{"id":"t1","email":"user@example.com"}');
  await writeFile(path.join(dir, "mcp", "leaky.json"), '{"email":"someone@company.io"}');
  await writeFile(path.join(dir, "broken.json"), "{not json");
  await writeFile(path.join(dir, "notes.txt"), "ignored@company.io");
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createFixtureLoader", () => {
  it("parses <dir>/<name>.json from a path or a file URL", () => {
    const fromPath = createFixtureLoader(path.join(dir, "mcp"));
    const fromUrl = createFixtureLoader(pathToFileURL(path.join(dir, "mcp") + path.sep));
    expect(fromPath("get_task")).toEqual({ id: "t1", email: "user@example.com" });
    expect(fromUrl("get_task")).toEqual(fromPath("get_task"));
  });

  it("a missing or malformed fixture throws", () => {
    const load = createFixtureLoader(dir);
    expect(() => load("nope")).toThrow(/ENOENT/);
    expect(() => load("broken")).toThrow(SyntaxError);
  });
});

describe("findFixtureLeaks", () => {
  it("flags every email outside the allow-list, with no rules too", () => {
    expect(findFixtureLeaks('{"a":"user@example.com","b":"other@example.org"}', RULES)).toEqual([
      "email other@example.org",
    ]);
    expect(findFixtureLeaks('{"a":"user@example.com"}')).toEqual(["email user@example.com"]);
    expect(findFixtureLeaks('{"id":"9013000001"}')).toEqual([]);
  });

  it("finds the same emails as the pattern it replaces, in linear time", () => {
    const pattern = /[\w.+-]+@[\w-]+\.[\w.]+/g;
    for (const text of [
      "a.b+c@host-1.example.org, x@y.z",
      "no-at-sign.example.org",
      "@host.org a@ a@host a@host. a@.org a@-.x",
      "a@b@c.d e@f.g@h.i",
      '{"email":"first@example.com","other":"second@sub.example.co.uk."}',
      "trailing@example.com",
    ]) {
      const leaks = findFixtureLeaks(text).map((leak) => leak.replace(/^email /, ""));
      expect(leaks, text).toEqual(text.match(pattern) ?? []);
    }

    const started = performance.now();
    expect(findFixtureLeaks("+".repeat(200_000))).toEqual([]);
    expect(findFixtureLeaks("a@".repeat(100_000))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("flags a forbidden pattern once, on every call, whatever its flags", () => {
    const text = '{"note":"pk_123456_abc pk_9_x"}';
    expect(findFixtureLeaks(text, RULES)).toEqual(["personal token prefix"]);
    expect(findFixtureLeaks(text, RULES)).toEqual(["personal token prefix"]);
  });

  it("flags a forbidden host by parsed hostname, plain or JSON-escaped", () => {
    expect(findFixtureLeaks('{"p":"https://attachments.example.com/x.png"}', RULES)).toEqual([
      "attachments.example.com URL",
    ]);
    expect(findFixtureLeaks('{"p":"https:\\/\\/attachments.example.com\\/x.png"}', RULES)).toEqual([
      "attachments.example.com URL",
    ]);
  });

  it("a forbidden host inside another URL's path, query or subdomain label is not a leak", () => {
    for (const url of [
      "https://app.example.com/attachments.example.com/x",
      "https://app.example.com/?next=attachments.example.com",
      "https://attachments.example.com.evil.test/x",
      "https://[bad/x",
    ]) {
      expect(findFixtureLeaks(JSON.stringify({ url }), RULES), url).toEqual([]);
    }
  });

  it("flags the current value of a secret env var without echoing it", () => {
    vi.stubEnv("TESTKIT_FAKE_TOKEN", "fake-detector-token-0001");
    expect(findFixtureLeaks('{"note":"fake-detector-token-0001"}', RULES)).toEqual([
      "value of TESTKIT_FAKE_TOKEN",
    ]);

    vi.stubEnv("TESTKIT_FAKE_TOKEN", '"fake-detector-token-0002"');
    expect(findFixtureLeaks('{"note":"fake-detector-token-0002"}', RULES)).toEqual([
      "value of TESTKIT_FAKE_TOKEN",
    ]);
  });

  it("an unset, blank or empty-quoted secret env var matches nothing", () => {
    for (const value of [undefined, "  ", '""']) {
      vi.stubEnv("TESTKIT_FAKE_TOKEN", value);
      expect(findFixtureLeaks('{"note":"anything"}', RULES)).toEqual([]);
    }
  });
});

describe("scanFixtures", () => {
  it("scans *.json recursively and prefixes each finding with the relative path", async () => {
    expect(await scanFixtures(dir, RULES)).toEqual([
      `${path.join("mcp", "leaky.json")}: email someone@company.io`,
    ]);
  });

  it("applies no allow-list when called without rules", async () => {
    expect(await scanFixtures(pathToFileURL(dir + path.sep))).toEqual([
      `${path.join("mcp", "get_task.json")}: email user@example.com`,
      `${path.join("mcp", "leaky.json")}: email someone@company.io`,
    ]);
  });

  it("a missing directory throws instead of passing as clean", async () => {
    await expect(scanFixtures(path.join(dir, "nope"), RULES)).rejects.toThrow(/ENOENT/);
  });
});
