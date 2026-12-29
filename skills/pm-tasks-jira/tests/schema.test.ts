import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { validateConfig } from "@llodev/pm-tasks-core/init-lib";

const schema: unknown = JSON.parse(
  readFileSync(new URL("../schemas/config.json", import.meta.url), "utf8"),
);

const type = (id: string, name: string) => ({ id, name });
const config = {
  version: "1",
  site: { cloudId: "00000000-0000-4000-8000-000000000001", url: "https://sample.atlassian.net" },
  project: { key: "KAN", id: "10000" },
  issueTypes: {
    epic: type("1", "Epic"),
    story: type("2", "Story"),
    task: type("3", "Task"),
    subtask: type("4", "Subtask"),
    bug: type("5", "Bug"),
  },
};

describe("config schema", () => {
  it("accepts the attribution block that core documents", async () => {
    expect(await validateConfig(config, schema)).toEqual({ ok: true });
    expect(await validateConfig({ ...config, attribution: { enabled: true } }, schema)).toEqual({
      ok: true,
    });
    expect(await validateConfig({ ...config, attribution: "yes" }, schema)).toMatchObject({
      ok: false,
    });
  });
});
