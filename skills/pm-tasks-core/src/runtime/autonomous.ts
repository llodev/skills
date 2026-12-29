import type { TransportErrorCode } from "./transport.js";

export interface AutonomousRefusal {
  ok: false;
  code: TransportErrorCode;
  details: { verb: string; message: string };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Check a verb against the `autonomous` block of the config. Returns the refusal, or
 * null when the verb may run. Only for autonomous mode: outside it a human approves
 * each write, and the block does not apply.
 */
export function autonomousRefusal(config: unknown, verb: string): AutonomousRefusal | null {
  const block = isRecord(config) ? config["autonomous"] : undefined;
  if (!isRecord(block) || block["enabled"] !== true) {
    return {
      ok: false,
      code: "INVALID_CONFIG",
      details: { verb, message: "autonomous mode needs autonomous.enabled: true in the config" },
    };
  }
  const allow = block["allow"];
  if (!Array.isArray(allow) || !allow.includes(verb)) {
    return {
      ok: false,
      code: "ALLOWLIST_VIOLATION",
      details: { verb, message: `${verb} is not in autonomous.allow` },
    };
  }
  return null;
}
