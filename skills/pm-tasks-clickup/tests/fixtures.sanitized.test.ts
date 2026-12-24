import { afterEach, describe, it, expect, vi } from "vitest";
import { findFixtureLeaks, scanFixtures } from "@llodev/pm-tasks-testkit";
import type { FixtureLeakRules } from "@llodev/pm-tasks-testkit";

const FIXTURES_DIR = new URL("./fixtures/", import.meta.url);

// What a ClickUp capture must never keep: a real email, a personal API token
// (prefix or the value exported in the shell) and signed attachment URLs.
const RULES: FixtureLeakRules = {
  allowedEmails: ["user@example.com"],
  forbiddenPatterns: [{ pattern: /pk_\d+_/i, label: "personal API token prefix (pk_<id>_)" }],
  forbiddenHosts: ["attachments.clickup.com"],
  secretEnvVars: ["CLICKUP_API_TOKEN"],
};

const findLeaks = (text: string): string[] => findFixtureLeaks(text, RULES);

describe("fixture sanitizer", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detector flags planted personal data and token values", () => {
    expect(findLeaks('{"email":"someone@company.io"}')).toEqual(["email someone@company.io"]);
    expect(findLeaks('{"note":"pk_123456_abc"}')).toHaveLength(1);
    expect(findLeaks('{"profilePicture":"https://attachments.clickup.com/x.png"}')).toHaveLength(1);
    expect(
      findLeaks('{"profilePicture":"https:\\/\\/attachments.clickup.com\\/x.png"}'),
    ).toHaveLength(1);

    vi.stubEnv("CLICKUP_API_TOKEN", "fake-detector-token-0001");
    expect(findLeaks('{"note":"fake-detector-token-0001"}')).toEqual([
      "value of CLICKUP_API_TOKEN",
    ]);

    vi.stubEnv("CLICKUP_API_TOKEN", '"fake-detector-token-0002"');
    expect(findLeaks('{"note":"fake-detector-token-0002"}')).toEqual([
      "value of CLICKUP_API_TOKEN",
    ]);
  });

  it("detector allows the synthetic email and clean text", () => {
    vi.stubEnv("CLICKUP_API_TOKEN", "fake-detector-token-0003");
    expect(findLeaks('{"email":"user@example.com","id":"9013000001"}')).toEqual([]);
    expect(findLeaks('{"url":"https://app.clickup.com/t/abc"}')).toEqual([]);
    expect(findLeaks('{"a":"user@example.com","b":"other@example.org"}')).toEqual([
      "email other@example.org",
    ]);
  });

  it("fixtures contain no personal data", async () => {
    expect(await scanFixtures(FIXTURES_DIR, RULES)).toEqual([]);
  });
});
