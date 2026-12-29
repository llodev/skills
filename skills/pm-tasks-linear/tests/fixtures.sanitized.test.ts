import { afterEach, describe, it, expect, vi } from "vitest";
import { findFixtureLeaks, scanFixtures } from "@llodev/pm-tasks-testkit";
import type { FixtureLeakRules } from "@llodev/pm-tasks-testkit";

// What a Linear capture must never keep: a real email, an API or OAuth key (shape, or
// the value exported in the shell), and private upload URLs.
const RULES: FixtureLeakRules = {
  allowedEmails: ["user@example.com"],
  forbiddenPatterns: [{ pattern: /\blin_(?:api|oauth)_\w{8,}/i, label: "Linear key" }],
  forbiddenHosts: ["uploads.linear.app"],
  secretEnvVars: ["LINEAR_API_KEY"],
};

describe("fixture sanitizer", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detector flags planted personal data and key values", () => {
    const planted = `lin_${"api"}_${"x".repeat(16)}`;
    expect(findFixtureLeaks('{"email":"someone@company.io"}', RULES)).toHaveLength(1);
    expect(findFixtureLeaks(`{"note":"${planted}"}`, RULES)).toHaveLength(1);
    expect(findFixtureLeaks('{"url":"https://uploads.linear.app/x.png"}', RULES)).toHaveLength(1);
    vi.stubEnv("LINEAR_API_KEY", "fake-detector-token-0001");
    expect(findFixtureLeaks('{"note":"fake-detector-token-0001"}', RULES)).toEqual([
      "value of LINEAR_API_KEY",
    ]);
  });

  it("fixtures contain no personal data", async () => {
    expect(await scanFixtures(new URL("./fixtures/", import.meta.url), RULES)).toEqual([]);
  });

  it("every UUID in the fixtures is synthetic", async () => {
    const real = /\b(?!00000000-0000-4000-8000-)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/;
    const rules = { ...RULES, forbiddenPatterns: [{ pattern: real, label: "real UUID" }] };
    expect(await scanFixtures(new URL("./fixtures/", import.meta.url), rules)).toEqual([]);
  });
});
