import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { validateConfig } from "@llodev/pm-tasks-core/init-lib";
import { ASANA_VERBS } from "../src/verbs.js";

const schema: unknown = JSON.parse(
  readFileSync(new URL("../schemas/config.json", import.meta.url), "utf8"),
);

const validate = (defaults: Record<string, string>, extra: Record<string, unknown> = {}) =>
  validateConfig(
    {
      version: "1",
      projects: [{ id: "1200000000000001", name: "Sample", alias: "sample" }],
      sections: [],
      defaults,
      ...extra,
    },
    schema,
  );

describe("autonomous allowlist written by init", () => {
  it("is every verb of the manifest, and the schema accepts it", async () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
    ) as { verbs: string[] };
    expect([...ASANA_VERBS].sort()).toEqual([...manifest.verbs].sort());

    const autonomous = {
      enabled: false,
      allow: [...ASANA_VERBS],
      scope: { projects: ["1200000000000001"], sections: [] },
    };
    expect(await validate({}, { autonomous })).toEqual({ ok: true });
  });
});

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
