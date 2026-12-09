import type { TickOptions } from "./engine.ts";

/** Exile on, every other built layer off. The pre-ATL default world. */
export function allLayersOff(overrides: TickOptions = {}): TickOptions {
  return {
    exileRecovery: true,
    alliances: false,
    portTransfer: false,
    lifecycle: false,
    occupation: false,
    secessionAftermath: false,
    ...overrides,
  };
}

/** `--no-layers` / `LAYERS=0`: every built layer off, including exile recovery. */
export function noLayers(overrides: TickOptions = {}): TickOptions {
  return allLayersOff({ exileRecovery: false, ...overrides });
}

/** Alliances, port transfer, and lifecycle on. Occupation and secession aftermath stay off. */
export function atlLayers(overrides: TickOptions = {}): TickOptions {
  return allLayersOff({
    alliances: true,
    portTransfer: true,
    lifecycle: true,
    ...overrides,
  });
}
