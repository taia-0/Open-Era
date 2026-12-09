/** Every built layer off: exile recovery, alliances, port transfer, lifecycle, occupation, secession aftermath. */
export const NO_LAYERS_FLAG_OPTIONS = {
  "no-layers": { type: "boolean", default: false },
} as const;

export const NO_LAYERS_FLAG_HELP =
  "  --no-layers           turn every layer off (exile recovery, alliances, port transfer, lifecycle, occupation, secession aftermath); also LAYERS=0";

export function resolveNoLayers(
  values: { "no-layers"?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return values["no-layers"] === true || env.LAYERS === "0";
}
