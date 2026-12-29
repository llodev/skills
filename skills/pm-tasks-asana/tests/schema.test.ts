import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { validateConfig } from "@llodev/pm-tasks-core/init-lib";

const schema: unknown = JSON.parse(
  readFileSync(new URL("../schemas/config.json", import.meta.url), "utf8"),
);

const validate = (defaults: Record<string, string>) =>
  validateConfig(
    {
      version: "1",
      projects: [{ id: "1200000000000001", name: "Sample", alias: "sample" }],
      sections: [],
      defaults,
    },
    schema,
  );

describe("config schema — defaults", () => {
  it("accepts the section aliases task.move resolves", async () => {
    expect(
      await validate({
        openSectionAlias: "todo",
        wipSectionAlias: "wip",
        doneSectionAlias: "done",
      }),
    ).toEqual({ ok: true });
  });

  it("still rejects an unknown default", async () => {
    expect(await validate({ wipListAlias: "wip" })).toMatchObject({
      ok: false,
      errors: [{ instancePath: "/defaults", keyword: "additionalProperties" }],
    });
  });
});
