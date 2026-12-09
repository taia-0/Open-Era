import type { TickOptions } from "../sim/engine.ts";
import { feedReasonCallCap, stubFeedReasonWriter, type FeedReasonOptions } from "../sim/feed-reasons.ts";
import { resolveAlliances } from "./alliances-flag.ts";
import { resolveExileRecovery } from "./exile-flag.ts";
import { resolveFeedReasons } from "./feed-reasons-flag.ts";
import { resolveLifecycle } from "./lifecycle-flag.ts";
import { resolveNoLayers } from "./no-layers-flag.ts";
import { resolveOccupation } from "./occupation-flag.ts";
import { resolvePortTransfer } from "./port-transfer-flag.ts";
import { resolveSecessionAftermath } from "./secession-aftermath-flag.ts";

/** Flag bag shared by the run CLIs and the dashboard. */
export interface SimFlagValues {
  alliances?: boolean;
  "no-alliances"?: boolean;
  occupation?: boolean;
  "port-transfer"?: boolean;
  "no-port-transfer"?: boolean;
  lifecycle?: boolean;
  "no-lifecycle"?: boolean;
  "secession-aftermath"?: boolean;
  "no-exile-recovery"?: boolean;
  "no-feed-reasons"?: boolean;
  "no-layers"?: boolean;
}

/**
 * Every layer boolean is set, including false, so a true engine default cannot
 * ignore an opt-out. `--no-layers` / `LAYERS=0` forces every layer off and wins
 * over a per-layer opt-in.
 */
export function tickOptionsFromFlags(values: SimFlagValues, env: NodeJS.ProcessEnv = process.env): TickOptions {
  const layersOff = resolveNoLayers(values, env);
  const exileRecovery = layersOff ? false : resolveExileRecovery(values, env);
  const occupation = layersOff ? false : resolveOccupation(values, env);
  const alliances = layersOff ? false : resolveAlliances(values, env);
  const portTransfer = layersOff ? false : resolvePortTransfer(values, env);
  const lifecycle = layersOff ? false : resolveLifecycle(values, env);
  const secessionAftermath = layersOff ? false : resolveSecessionAftermath(values, env);
  const feedReasonsOn = resolveFeedReasons(values, env);
  return {
    exileRecovery,
    occupation,
    alliances,
    portTransfer,
    lifecycle,
    secessionAftermath,
    ai: {
      feedReasons: feedReasonsOn
        ? ({ callCap: feedReasonCallCap(exileRecovery), exileRecovery } as FeedReasonOptions)
        : false,
    },
  };
}

export function simulationTickOptions(
  values: SimFlagValues,
  env: NodeJS.ProcessEnv,
  feedReasons: FeedReasonOptions | false,
): TickOptions {
  const options = tickOptionsFromFlags(values, env);
  if (options.ai) options.ai.feedReasons = feedReasons;
  return options;
}

/** Dashboard advance. With no flags, this is the engine default (ATL). */
export function dashboardTickOptions(values: SimFlagValues = {}, env: NodeJS.ProcessEnv = process.env): TickOptions {
  const options = tickOptionsFromFlags(values, env);
  options.liveSession = true;
  const feed = options.ai?.feedReasons;
  if (feed && typeof feed === "object") feed.writer = stubFeedReasonWriter();
  return options;
}
