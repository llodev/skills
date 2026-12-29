import { afterEach, describe, it, expect, vi } from "vitest";
import { findFixtureLeaks, scanFixtures } from "@llodev/pm-tasks-testkit";
import type { FixtureLeakRules } from "@llodev/pm-tasks-testkit";

const FIXTURES_DIR = new URL("./fixtures/", import.meta.url);

// What an Asana capture must never keep: a real email, a personal access token
// (shape, or the value exported in the shell) and private attachment URLs.
const RULES: FixtureLeakRules = {
  allowedEmails: ["user@example.com"],
  forbiddenPatterns: [
    { pattern: /\b[12]\/\d+(?:\/\d+)?:[0-9a-f]{32}\b/i, label: "personal access token" },
  ],
  forbiddenHosts: ["asana-user-private-us-east-1.s3.amazonaws.com"],
  secretEnvVars: ["LLODEV_PM_TASKS_ASANA_PAT"],
};

const findLeaks = (text: string): string[] => findFixtureLeaks(text, RULES);

describe("fixture sanitizer", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detector flags planted personal data and token values", () => {
    const hex = "0123456789abcdef".repeat(2);
    expect(findLeaks('{"email":"someone@company.io"}')).toEqual(["email someone@company.io"]);
    expect(findLeaks(`{"note":"1/1200000000000201:${hex}"}`)).toHaveLength(1);
    expect(findLeaks(`{"note":"2/1200000000000201/1200000000000202:${hex}"}`)).toHaveLength(1);
    expect(
      findLeaks('{"url":"https://asana-user-private-us-east-1.s3.amazonaws.com/x.png"}'),
    ).toHaveLength(1);

    vi.stubEnv("LLODEV_PM_TASKS_ASANA_PAT", "fake-detector-token-0001");
    expect(findLeaks('{"note":"fake-detector-token-0001"}')).toEqual([
      "value of LLODEV_PM_TASKS_ASANA_PAT",
    ]);
  });

  it("detector allows the synthetic email and clean text", () => {
    expect(findLeaks('{"email":"user@example.com","gid":"1200000000000101"}')).toEqual([]);
    expect(findLeaks('{"url":"https://app.asana.com/1/12/project/34/task/56"}')).toEqual([]);
  });

  it("fixtures contain no personal data", async () => {
    expect(await scanFixtures(FIXTURES_DIR, RULES)).toEqual([]);
  });
});
