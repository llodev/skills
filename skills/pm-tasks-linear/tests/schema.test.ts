import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { validateConfig } from "@llodev/pm-tasks-core/init-lib";

const schema: unknown = JSON.parse(
  readFileSync(new URL("../schemas/config.json", import.meta.url), "utf8"),
);

const config = {
  version: "1",
  team: { id: "00000000-0000-4000-8000-000000000001", key: "ENG", name: "Sample Team" },
  states: [{ id: "00000000-0000-4000-8000-000000000504", name: "Done", type: "completed" }],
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
