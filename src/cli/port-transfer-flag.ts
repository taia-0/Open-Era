import { PORT_TRANSFER_DEFAULT } from "../sim/port-transfer.ts";

/** PORT_TRANSFER is on by default. `--no-port-transfer` (or PORT_TRANSFER=0) opts out. `--port-transfer` is a deprecated no-op. */
export const PORT_TRANSFER_FLAG_OPTIONS = {
  "port-transfer": { type: "boolean", default: false },
  "no-port-transfer": { type: "boolean", default: false },
} as const;

export const PORT_TRANSFER_FLAG_HELP = [
  "  --no-port-transfer    opt out of PORT_TRANSFER (on by default); also PORT_TRANSFER=0",
  "  --port-transfer       deprecated no-op: PORT_TRANSFER is on by default",
].join("\n");

export function resolvePortTransfer(
  values: { "port-transfer"?: boolean; "no-port-transfer"?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (values["no-port-transfer"] === true || env.PORT_TRANSFER === "0") return false;
  return PORT_TRANSFER_DEFAULT;
}
