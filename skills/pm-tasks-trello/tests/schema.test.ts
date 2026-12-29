import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { validateConfig } from "@llodev/pm-tasks-core/init-lib";
import { TRELLO_VERBS } from "../src/verbs.js";

const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));

describe("autonomous allowlist written by init", () => {
  it("is every verb of the manifest, and the schema accepts it", async () => {
    const manifest = readJson("../manifest.json") as { verbs: string[] };
    expect([...TRELLO_VERBS].sort()).toEqual([...manifest.verbs].sort());

    const config = {
      version: "1",
      boards: [{ id: "0123456789abcdef01234567", name: "Sample", alias: "sample" }],
      lists: [],
      autonomous: {
        enabled: false,
        allow: [...TRELLO_VERBS],
        scope: { boards: ["0123456789abcdef01234567"], lists: [] },
      },
    };
    expect(await validateConfig(config, readJson("../schemas/config.json"))).toEqual({ ok: true });
  });
});
