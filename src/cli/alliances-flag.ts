import { ALLIANCES_DEFAULT } from "../sim/alliances.ts";

/** ALLIANCES is on by default. `--no-alliances` (or ALLIANCES=0) opts out. `--alliances` is a deprecated no-op. */
export const ALLIANCES_FLAG_OPTIONS = {
  alliances: { type: "boolean", default: false },
  "no-alliances": { type: "boolean", default: false },
} as const;

export const ALLIANCES_FLAG_HELP = [
  "  --no-alliances        opt out of ALLIANCES (on by default); also ALLIANCES=0",
  "  --alliances           deprecated no-op: ALLIANCES is on by default",
].join("\n");

export function resolveAlliances(
  values: { alliances?: boolean; "no-alliances"?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (values["no-alliances"] === true || env.ALLIANCES === "0") return false;
  return ALLIANCES_DEFAULT;
}
