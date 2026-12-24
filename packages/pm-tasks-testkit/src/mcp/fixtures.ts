import { readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const toPath = (dir: string | URL): string => (typeof dir === "string" ? dir : fileURLToPath(dir));

/**
 * Build a loader for the JSON captures of one directory: `load("name")` parses
 * `<dir>/name.json`. A missing or malformed file throws.
 */
export function createFixtureLoader(dir: string | URL): (name: string) => unknown {
  const base = toPath(dir);
  return (name) => JSON.parse(readFileSync(path.join(base, `${name}.json`), "utf8")) as unknown;
}

export interface FixtureLeakRules {
  /** Synthetic addresses the fixtures may contain. Every other email is a leak. */
  allowedEmails?: readonly string[];
  /** Patterns that must not appear, such as a credential prefix. */
  forbiddenPatterns?: ReadonlyArray<{ pattern: RegExp; label: string }>;
  /** Hostnames no URL in a fixture may point at, such as a signed-attachment host. */
  forbiddenHosts?: readonly string[];
  /** Environment variables whose current value must not appear in a fixture. */
  secretEnvVars?: readonly string[];
}

const LOCAL_CHAR = /[\w.+-]/;
const HOST_CHAR = /[\w-]/;
const TAIL_CHAR = /[\w.]/;

// Every `local@host.tail` in the text, the same matches as the pattern
// /[\w.+-]+@[\w-]+\.[\w.]+/g. Scanned outward from each "@" so the time is
// linear in the text: that pattern backtracks quadratically on a long run of
// local-part characters with no "@" after it.
function emailsIn(text: string): string[] {
  const found: string[] = [];
  // Matches do not overlap: one match's tail is never the next one's local part.
  let lastEnd = 0;
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    let start = at;
    while (start > lastEnd && LOCAL_CHAR.test(text.charAt(start - 1))) start--;
    let dot = at + 1;
    while (dot < text.length && HOST_CHAR.test(text.charAt(dot))) dot++;
    if (start === at || dot === at + 1 || text.charAt(dot) !== ".") continue;
    let end = dot + 1;
    while (end < text.length && TAIL_CHAR.test(text.charAt(end))) end++;
    if (end === dot + 1) continue;
    found.push(text.slice(start, end));
    lastEnd = end;
  }
  return found;
}
const URL_IN_TEXT = /https?:\/\/[^\s"'\\]+/g;

// Each URL is parsed and its hostname compared exactly, so a host that only
// appears inside another URL's path or query does not count.
function urlHosts(text: string): Set<string> {
  const hosts = new Set<string>();
  for (const [raw] of text.replaceAll("\\/", "/").matchAll(URL_IN_TEXT)) {
    try {
      hosts.add(new URL(raw).hostname);
    } catch {
      // Not a parseable URL: ignore it.
    }
  }
  return hosts;
}

// Read at call time so a value exported in the shell is checked too.
function envValue(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined;
  return raw.replace(/^(["'])(.*)\1$/, "$2") || undefined;
}

/**
 * List what a fixture's raw text leaks under `rules`. A secret's value is never
 * put in a finding, so a leak does not echo it into test output.
 */
export function findFixtureLeaks(text: string, rules: FixtureLeakRules = {}): string[] {
  const leaks: string[] = [];
  const allowedEmails = new Set(rules.allowedEmails ?? []);
  for (const email of emailsIn(text)) {
    if (!allowedEmails.has(email)) leaks.push(`email ${email}`);
  }
  for (const { pattern, label } of rules.forbiddenPatterns ?? []) {
    if (text.search(pattern) !== -1) leaks.push(label);
  }
  if (rules.forbiddenHosts?.length) {
    const hosts = urlHosts(text);
    for (const host of rules.forbiddenHosts) {
      if (hosts.has(host)) leaks.push(`${host} URL`);
    }
  }
  for (const name of rules.secretEnvVars ?? []) {
    const value = envValue(name);
    if (value && text.includes(value)) leaks.push(`value of ${name}`);
  }
  return leaks;
}

/**
 * Scan every `*.json` under `dir`, recursively, and return one
 * `"<relative path>: <leak>"` entry per finding. A missing directory throws, so
 * a wrong path cannot pass as a clean scan.
 */
export async function scanFixtures(
  dir: string | URL,
  rules: FixtureLeakRules = {},
): Promise<string[]> {
  const base = toPath(dir);
  const files = (await readdir(base, { recursive: true }))
    .filter((rel) => rel.endsWith(".json"))
    .sort();
  const findings: string[] = [];
  for (const rel of files) {
    const text = await readFile(path.join(base, rel), "utf8");
    for (const leak of findFixtureLeaks(text, rules)) findings.push(`${rel}: ${leak}`);
  }
  return findings;
}
