import { LIFECYCLE_DEFAULT } from "../sim/lifecycle.ts";

/** LIFECYCLE is on by default. `--no-lifecycle` (or LIFECYCLE=0) opts out. `--lifecycle` is a deprecated no-op. */
export const LIFECYCLE_FLAG_OPTIONS = {
  lifecycle: { type: "boolean", default: false },
  "no-lifecycle": { type: "boolean", default: false },
} as const;

export const LIFECYCLE_FLAG_HELP = [
  "  --no-lifecycle        opt out of LIFECYCLE (on by default); also LIFECYCLE=0",
  "  --lifecycle           deprecated no-op: LIFECYCLE is on by default",
].join("\n");

export function resolveLifecycle(
  values: { lifecycle?: boolean; "no-lifecycle"?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (values["no-lifecycle"] === true || env.LIFECYCLE === "0") return false;
  return LIFECYCLE_DEFAULT;
}
