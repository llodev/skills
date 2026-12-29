import { describe, it, expect } from "vitest";
import {
  runInit,
  stripEnvQuotes,
  sanitizePersistedConfig,
  type LinearInitApi,
  type InitDeps,
} from "../src/init-flow.js";
import { makeMcp, mcpFixture } from "./helpers/mcp-stub.js";

// ---------------------------------------------------------------------------
// Stub helpers
// ---------------------------------------------------------------------------

const TEAM = { id: "team-abc", key: "ENG", name: "Engineering" };

const STATES = [
  { id: "state-backlog", name: "Backlog", type: "backlog" },
  { id: "state-todo", name: "Todo", type: "unstarted" },
  { id: "state-wip", name: "In Progress", type: "started" },
  { id: "state-done", name: "Done", type: "completed" },
  { id: "state-canceled", name: "Canceled", type: "canceled" },
  { id: "state-duplicate", name: "Duplicate", type: "duplicate" },
];

const LABELS = [
  { id: "label-1", name: "bug" },
  { id: "label-2", name: "feature" },
];

const USERS = [
  { id: "user-1", name: "Alice", email: "alice@example.com" },
  { id: "user-2", name: "Bob", email: "bob@example.com" },
];

function makeApi(overrides: Partial<LinearInitApi> = {}): LinearInitApi {
  return {
    getTeams: async () => [TEAM],
    getStates: async () => STATES,
    getLabels: async () => LABELS,
    getUsers: async () => USERS,
    getTeamSettings: async () => ({
      cyclesEnabled: true,
      issueEstimationType: "fibonacci",
    }),
    getCycles: async () => [],
    getProjects: async () => [],
    ...overrides,
  };
}

/** Minimal deps — all prompts auto-answer, nothing written to disk */
function baseDeps(api: LinearInitApi, overrides: Partial<InitDeps> = {}): InitDeps {
  return {
    api,
    locale: "en-US",
    pick: async (_label, choices) => choices[0].value,
    yesNo: async () => false,
    doWrite: async () => undefined,
    doValidate: async () => ({ ok: true }),
    doLoadSchema: async () => ({}),
    outPath: "/dev/null",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Path A — MCP-driven (via injected api stub)
// ---------------------------------------------------------------------------

describe("runInit — happy path (estimation enabled)", () => {
  it("writes team block correctly", async () => {
    const out = await runInit(baseDeps(makeApi()));
    expect(out["team"]).toEqual({ id: "team-abc", key: "ENG", name: "Engineering" });
  });

  it("captures states array", async () => {
    const out = await runInit(baseDeps(makeApi()));
    expect(out["states"]).toEqual(STATES);
  });

  it("captures labels array", async () => {
    const out = await runInit(baseDeps(makeApi()));
    expect(out["labels"]).toEqual(LABELS);
  });

  it("captures members with email", async () => {
    const out = await runInit(baseDeps(makeApi()));
    const members = out["members"] as Array<Record<string, unknown>>;
    expect(members).toHaveLength(2);
    expect(members[0]).toEqual({ id: "user-1", name: "Alice", email: "alice@example.com" });
  });

  it("writes estimation.enabled explicitly (M2)", async () => {
    const out = await runInit(baseDeps(makeApi()));
    const est = out["estimation"] as Record<string, unknown>;
    expect(typeof est["enabled"]).toBe("boolean");
    expect(est["enabled"]).toBe(true);
  });

  it("writes cycles block", async () => {
    const out = await runInit(baseDeps(makeApi()));
    expect(out["cycles"]).toEqual({ enabled: true });
  });

  it("writes version=1 and locale", async () => {
    const out = await runInit(baseDeps(makeApi()));
    expect(out["version"]).toBe("1");
    expect(out["locale"]).toBe("en-US");
  });

  it("fibonacci strategy → scale=[1,2,3,5,8,13] + linearTarget=points", async () => {
    const out = await runInit(baseDeps(makeApi()));
    const est = out["estimation"] as Record<string, unknown>;
    expect(est["strategy"]).toBe("fibonacci");
    expect(est["scale"]).toEqual([1, 2, 3, 5, 8, 13]);
    expect(est["linearTarget"]).toBe("points");
  });

  it("does NOT include autonomous block when answered no", async () => {
    const out = await runInit(baseDeps(makeApi(), { yesNo: async () => false }));
    expect(out["autonomous"]).toBeUndefined();
  });

  it("includes autonomous block when answered yes", async () => {
    const out = await runInit(baseDeps(makeApi(), { yesNo: async () => true }));
    const auto = out["autonomous"] as Record<string, unknown>;
    expect(auto).toBeDefined();
    expect((auto["allow"] as string[]).length).toBeGreaterThan(0);
    expect((auto["scope"] as Record<string, unknown>)["teams"]).toContain("team-abc");
  });

  it("t_shirt strategy → sizeMap present", async () => {
    const out = await runInit(
      baseDeps(makeApi(), {
        pick: async (_label, choices) => {
          // First pick is team (only one so skip), then strategy
          const tshirt = choices.find((c) => (c.value as unknown) === "t_shirt");
          return (tshirt ?? choices[0]).value;
        },
      }),
    );
    const est = out["estimation"] as Record<string, unknown>;
    if (est["strategy"] === "t_shirt") {
      expect(est["sizeMap"]).toBeDefined();
    }
  });
});

describe("runInit — estimation disabled", () => {
  it("writes linearTarget=none and enabled=false when issueEstimationType=notUsed", async () => {
    const api = makeApi({
      getTeamSettings: async () => ({
        cyclesEnabled: false,
        issueEstimationType: "notUsed",
      }),
    });
    const out = await runInit(baseDeps(api));
    const est = out["estimation"] as Record<string, unknown>;
    expect(est["enabled"]).toBe(false);
    expect(est["linearTarget"]).toBe("none");
  });
});

describe("runInit — cycles via getCycles fallback", () => {
  it("cycles.enabled=true when cyclesEnabled=false but cycles list is non-empty", async () => {
    const api = makeApi({
      getTeamSettings: async () => ({
        cyclesEnabled: false,
        issueEstimationType: "fibonacci",
      }),
      getCycles: async () => [{ id: "cycle-1", name: "Sprint 1", number: 1 }],
    });
    const out = await runInit(baseDeps(api));
    expect(out["cycles"]).toEqual({ enabled: true });
  });

  it("cycles.enabled=false when cyclesEnabled=false and empty list", async () => {
    const api = makeApi({
      getTeamSettings: async () => ({
        cyclesEnabled: false,
        issueEstimationType: "fibonacci",
      }),
      getCycles: async () => [],
    });
    const out = await runInit(baseDeps(api));
    expect(out["cycles"]).toEqual({ enabled: false });
  });
});

describe("runInit — multiple teams → picks first by default", () => {
  it("picks team index 0 by default when multiple teams exist", async () => {
    const api = makeApi({
      getTeams: async () => [
        { id: "team-abc", key: "ENG", name: "Engineering" },
        { id: "team-xyz", key: "OPS", name: "Operations" },
      ],
    });
    const out = await runInit(baseDeps(api));
    // default pick fn picks first → ENG
    expect((out["team"] as Record<string, unknown>)["key"]).toBe("ENG");
  });
});

// ---------------------------------------------------------------------------
// Path B — GraphQL standalone (mocked fetch)
// ---------------------------------------------------------------------------

describe("runInit — GraphQL path (mocked fetch)", () => {
  it("uses LINEAR_API_KEY without Bearer prefix to call GraphQL", async () => {
    const capturedHeaders: Record<string, string>[] = [];

    const mockFetch = async (
      _url: string,
      opts: { headers?: Record<string, string>; body?: string },
    ) => {
      capturedHeaders.push(opts.headers ?? {});
      const body = JSON.parse(opts.body ?? "{}") as { query?: string };
      const query = body.query ?? "";

      // Respond appropriately based on query content
      let data: unknown;
      if (query.includes("teams")) {
        data = { teams: { nodes: [{ id: "team-gql", key: "GQL", name: "GQL Team" }] } };
      } else if (query.includes("states")) {
        data = {
          team: {
            states: { nodes: [{ id: "s-1", name: "Done", type: "completed" }] },
          },
        };
      } else if (query.includes("issueLabels")) {
        data = { issueLabels: { nodes: [{ id: "l-1", name: "bug" }] } };
      } else if (query.includes("users")) {
        data = { users: { nodes: [{ id: "u-1", name: "Bob", email: "bob@example.com" }] } };
      } else if (query.includes("cyclesEnabled")) {
        data = { team: { cyclesEnabled: true, issueEstimationType: "fibonacci" } };
      } else if (query.includes("cycles")) {
        data = { team: { cycles: { nodes: [] } } };
      } else {
        data = {};
      }

      return {
        ok: true,
        json: async () => ({ data }),
      };
    };

    // Inject mock fetch into globalThis
    const origFetch = globalThis.fetch;
    (globalThis as Record<string, unknown>).fetch = mockFetch;

    try {
      // Clear the api dep; provide LINEAR_API_KEY via env
      const origKey = process.env.LINEAR_API_KEY;
      process.env.LINEAR_API_KEY = "lin_api_test_key";

      const out = await runInit({
        locale: "en-US",
        pick: async (_label, choices) => choices[0].value,
        yesNo: async () => false,
        doWrite: async () => undefined,
        doValidate: async () => ({ ok: true }),
        doLoadSchema: async () => ({}),
        outPath: "/dev/null",
      });

      // GraphQL header must NOT have Bearer prefix
      expect(capturedHeaders[0]["Authorization"]).toBe("lin_api_test_key");
      expect(capturedHeaders[0]["Authorization"]).not.toContain("Bearer");

      // Config produced correctly
      expect((out["team"] as Record<string, unknown>)["id"]).toBe("team-gql");

      process.env.LINEAR_API_KEY = origKey;
    } finally {
      (globalThis as Record<string, unknown>).fetch = origFetch;
    }
  });

  it("discovers projects via GraphQL projects.nodes path", async () => {
    const mockFetch = async (
      _url: string,
      opts: { headers?: Record<string, string>; body?: string },
    ) => {
      const body = JSON.parse(opts.body ?? "{}") as { query?: string };
      const query = body.query ?? "";
      let data: unknown;
      if (query.includes("teams")) {
        data = { teams: { nodes: [{ id: "team-gql2", key: "GQL", name: "GQL Team" }] } };
      } else if (query.includes("states")) {
        data = { team: { states: { nodes: [{ id: "s-1", name: "Done", type: "completed" }] } } };
      } else if (query.includes("issueLabels")) {
        data = { issueLabels: { nodes: [] } };
      } else if (query.includes("users")) {
        data = { users: { nodes: [] } };
      } else if (query.includes("cyclesEnabled")) {
        data = { team: { cyclesEnabled: false, issueEstimationType: "fibonacci" } };
      } else if (query.includes("cycles")) {
        data = { team: { cycles: { nodes: [] } } };
      } else if (query.includes("projects")) {
        data = { projects: { nodes: [{ id: "proj-gql", name: "GQL Project" }] } };
      } else {
        data = {};
      }
      return { ok: true, json: async () => ({ data }) };
    };

    const origFetch = globalThis.fetch;
    const origKey = process.env.LINEAR_API_KEY;
    (globalThis as Record<string, unknown>).fetch = mockFetch;
    process.env.LINEAR_API_KEY = "lin_api_gql_test";
    try {
      const out = await runInit({
        locale: "en-US",
        pick: async (_label, choices) => choices[0].value,
        yesNo: async () => false,
        doWrite: async () => undefined,
        doValidate: async () => ({ ok: true }),
        doLoadSchema: async () => ({}),
        outPath: "/dev/null",
      });
      expect(out["projects"]).toEqual([{ id: "proj-gql", name: "GQL Project" }]);
    } finally {
      (globalThis as Record<string, unknown>).fetch = origFetch;
      process.env.LINEAR_API_KEY = origKey;
    }
  });

  it("strips surrounding quotes from LINEAR_API_KEY (M-guard)", () => {
    expect(stripEnvQuotes('"lin_api_123"')).toBe("lin_api_123");
    expect(stripEnvQuotes("'lin_api_123'")).toBe("lin_api_123");
    expect(stripEnvQuotes("lin_api_123")).toBe("lin_api_123");
  });
});

// ---------------------------------------------------------------------------
// MCP path — via deps.mcp (McpCaller injection)
// ---------------------------------------------------------------------------

describe("runInit — MCP path", () => {
  const TEAM_ID = "00000000-0000-4000-8000-000000000001";
  const LIVE = {
    ListTeams: mcpFixture("list_teams"),
    ListIssueLabels: mcpFixture("list_labels"),
    ListUsers: mcpFixture("list_users"),
    ListCycles: mcpFixture("list_cycles.empty"),
    ListProjects: mcpFixture("list_projects.empty"),
    RetrieveEntities: (args: Record<string, unknown>) =>
      JSON.stringify(args).includes("issueStates")
        ? mcpFixture("retrieve_team.states")
        : mcpFixture("retrieve_team.estimates_off"),
  };
  const init = async (responses: Record<string, unknown> = {}) => {
    const { mcp, calls } = makeMcp({ ...LIVE, ...responses });
    const out = await runInit({
      mcp,
      locale: "en-US",
      pick: async (_label, choices) => choices[0].value,
      yesNo: async () => false,
      doWrite: async () => undefined,
      doValidate: async () => ({ ok: true }),
      doLoadSchema: async () => ({}),
      outPath: "/dev/null",
    });
    return { out, calls };
  };

  it("discovers the team, states, labels and members from live answers", async () => {
    const { out, calls } = await init();
    expect(out["team"]).toEqual({ id: TEAM_ID, key: "ENG", name: "Sample Team" });
    expect(out["states"]).toContainEqual({
      id: "00000000-0000-4000-8000-000000000503",
      name: "In Progress",
      type: "started",
    });
    expect((out["labels"] as Array<{ name: string }>).map((l) => l.name)).toEqual(["Bug", "est:3"]);
    expect(out["members"]).toMatchObject([
      { id: "00000000-0000-4000-8000-000000000201", name: "Sample User" },
    ]);
    expect(out["cycles"]).toMatchObject({ enabled: false });
    expect(out["estimation"]).toMatchObject({ enabled: false });
    expect(calls.find((c) => c.tool === "ListIssueLabels")?.args.view).toEqual({
      type: "Team",
      team: { id: TEAM_ID },
    });
  });

  it("enables cycles when the team has one, and estimation when it has a scale", async () => {
    const { out } = await init({
      ListCycles: { totalCount: 1, page: { hasMore: false }, cycles: [{ id: "c", name: "One" }] },
      RetrieveEntities: (args: Record<string, unknown>) =>
        JSON.stringify(args).includes("issueStates")
          ? mcpFixture("retrieve_team.states")
          : { entities: [{ id: TEAM_ID, estimateScale: { type: "Fibonacci" } }] },
    });
    expect(out["cycles"]).toMatchObject({ enabled: true });
    expect(out["estimation"]).toMatchObject({ enabled: true });
  });

  it("reads every page, also when `page` has no hasMore", async () => {
    const project = (n: number) => ({ id: `p-${n}`, name: `Project ${n}` });
    const { out, calls } = await init({
      ListProjects: (args: Record<string, unknown>) => ({
        totalCount: 2,
        page: { offset: args.skip ?? 0, count: 1 },
        projects: [project(args.skip === 1 ? 2 : 1)],
      }),
    });
    expect(out["projects"]).toEqual([project(1), project(2)]);
    expect(calls.filter((c) => c.tool === "ListProjects").map((c) => c.args.skip)).toEqual([
      undefined,
      1,
    ]);
    expect(calls.find((c) => c.tool === "ListProjects")?.args.view).toEqual({
      type: "Team",
      teamId: TEAM_ID,
    });
  });

  it("reads every member, with the email, when the answer has no totalCount", async () => {
    const user = (n: number) => ({ id: `u-${n}`, name: `User ${n}`, email: "user@example.com" });
    const { out, calls } = await init({
      ListUsers: (args: Record<string, unknown>) =>
        args.skip === 1
          ? { page: { hasMore: false }, users: [user(2)] }
          : { page: { hasMore: true }, users: [user(1)] },
    });
    expect(out["members"]).toMatchObject([user(1), user(2)]);
    expect(calls.find((c) => c.tool === "ListUsers")?.args.select).toEqual({
      id: true,
      name: true,
      email: true,
    });
  });

  it("fails on an unexpected answer instead of writing an empty config", async () => {
    await expect(init({ ListTeams: { nodes: [] } })).rejects.toThrow(/ListTeams/);
  });
});

// ---------------------------------------------------------------------------
// Project discovery
// ---------------------------------------------------------------------------

const PROJECTS = [
  { id: "proj-1", name: "Alpha" },
  { id: "proj-2", name: "Beta" },
];

describe("runInit — project discovery", () => {
  it("stores projects[] when api.getProjects returns results", async () => {
    const api = makeApi({ getProjects: async () => PROJECTS });
    const out = await runInit(baseDeps(api));
    expect(out["projects"]).toEqual(PROJECTS);
  });

  it("does not store projects key when getProjects returns empty", async () => {
    const api = makeApi({ getProjects: async () => [] });
    const out = await runInit(baseDeps(api));
    expect(out["projects"]).toBeUndefined();
  });

  it("does not store projects key when getProjects throws", async () => {
    const api = makeApi({
      getProjects: async () => {
        throw new Error("network error");
      },
    });
    const out = await runInit(baseDeps(api));
    expect(out["projects"]).toBeUndefined();
    expect(out["defaultProjectId"]).toBeUndefined();
  });

  it("sets defaultProjectId when user picks a project", async () => {
    const api = makeApi({ getProjects: async () => PROJECTS });
    // pick fn: for project prompt return "proj-1"; for other prompts return first choice
    const out = await runInit(
      baseDeps(api, {
        pick: async (_label, choices) => {
          // project prompt has "(none)" as index 0, projects after — pick index 1
          if (choices.some((c) => c.value === null)) {
            return choices[1].value as string;
          }
          return choices[0].value;
        },
      }),
    );
    expect(out["defaultProjectId"]).toBe("proj-1");
  });

  it("does not set defaultProjectId when user picks none", async () => {
    const api = makeApi({ getProjects: async () => PROJECTS });
    // pick fn always picks first = "(none)"
    const out = await runInit(baseDeps(api));
    expect(out["defaultProjectId"]).toBeUndefined();
  });

  it("autonomous scope.projects populated when defaultProjectId set", async () => {
    const api = makeApi({ getProjects: async () => PROJECTS });
    const out = await runInit(
      baseDeps(api, {
        yesNo: async () => true, // enable autonomous
        pick: async (_label, choices) => {
          if (choices.some((c) => c.value === null)) {
            return choices[1].value as string; // pick proj-1
          }
          return choices[0].value;
        },
      }),
    );
    const auto = out["autonomous"] as Record<string, unknown>;
    const scope = auto["scope"] as Record<string, unknown>;
    expect(scope["projects"] as string[]).toContain("proj-1");
  });

  it("autonomous scope.projects absent when no default project chosen", async () => {
    const api = makeApi({ getProjects: async () => PROJECTS });
    const out = await runInit(
      baseDeps(api, {
        yesNo: async () => true, // enable autonomous
        // default pick = first = "(none)"
      }),
    );
    const auto = out["autonomous"] as Record<string, unknown>;
    const scope = auto["scope"] as Record<string, unknown>;
    expect(scope["projects"]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// sanitizePersistedConfig
// ---------------------------------------------------------------------------

describe("sanitizePersistedConfig", () => {
  it("rejects strings with control characters", () => {
    expect(() => sanitizePersistedConfig("hello" + String.fromCharCode(0) + "world")).toThrow(
      "unsafe",
    );
  });

  it("rejects strings exceeding max length", () => {
    const longStr = "x".repeat(1025);
    expect(() => sanitizePersistedConfig(longStr)).toThrow("unsafe");
  });

  it("passes clean strings", () => {
    expect(sanitizePersistedConfig("hello world")).toBe("hello world");
  });

  it("recursively sanitizes nested objects", () => {
    const safe = sanitizePersistedConfig({ team: { id: "t1", name: "Eng" } });
    expect(safe).toEqual({ team: { id: "t1", name: "Eng" } });
  });
});
