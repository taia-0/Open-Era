import { readdirSync, readFileSync } from "node:fs";

const app = new URL("../app/", import.meta.url);

/** One chart module's source, by its require name without the folder: `chartModule("camera")`. */
export function chartModule(name: string): string {
  return readFileSync(new URL(`chart/${name}.luau`, app), "utf8");
}

/**
 * The chart script (`app/world.luau`) and its modules (`app/chart/*.luau`) as
 * one text, for checks that look for a definition wherever it lives.
 */
export function chartSource(): string {
  const modules = readdirSync(new URL("chart/", app))
    .filter((file) => file.endsWith(".luau"))
    .sort()
    .map((file) => readFileSync(new URL(`chart/${file}`, app), "utf8"));
  return [readFileSync(new URL("world.luau", app), "utf8"), ...modules].join("\n");
}
