#!/usr/bin/env node
/**
 * Reference images for generating chart island art outside this repo.
 *
 *   node --experimental-strip-types tools/islandart/guides.mjs [--out=dir]
 *
 * Writes, to docs/assets/islandart by default:
 *   style-reference.png  the three Quiver chart islands side by side, the
 *                        style every new island has to match
 *   <id>-layout.png      for each island without its own art, its atlas
 *                        coastline, terrain, town, harbour and sites in the
 *                        600 x 400 chart frame, at 2x
 *
 * The layout is the island's top surface as a three-quarter view sees it:
 * the atlas coastline scaled to leave room for cliffs below, and squashed a
 * little top to bottom. A port's harbour opens on the shore at the bearing of
 * the chart dock (chartDock in src/world/atlas.ts); the art is placed on
 * import so that harbour sits where ships lie. PNGs come from headless
 * Chrome.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { WORLD_ATLAS, coastRadiusAt } from "../../src/world/atlas.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? "true"]),
);
const OUT = resolve(ROOT, args.out ?? "docs/assets/islandart");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DRAWN = new Set(["crown-harbor", "verdant-cay", "cinder-key"]);

const ART_W = 600;
const ART_H = 400;
const SCALE = 2;
const INK = "#192D49";
/** Width the shore takes in the frame, against the chart silhouette's 0.92. */
const FIT = 0.74;
/** Top-to-bottom foreshortening of the top surface. */
const SQUASH = 0.8;
/** Centre of the top surface, high in the frame to leave room for cliffs. */
const CENTRE_Y = ART_H * 0.44;

/** Land colour by biome, close to the Quiver islands' fills. */
const LAND = {
  alpine: "#8A9A6C",
  verdant: "#6F9A4A",
  volcanic: "#5D6B3A",
  temperate: "#8FA866",
  granite: "#9C9C88",
  marsh: "#8C9A68",
};
/** Islands whose ground is not their biome's: nothing grows on Ashfall. */
const GROUND = { ashfall: "#6B6F75" };
const PATCH = {
  mountain: { fill: "#78828B", snow: "#F2F1ED" },
  hill: { fill: "#B5A77E" },
  forest: { fill: "#3D7237" },
  marsh: { fill: "#6F8A6A" },
  caldera: { fill: "#273044", core: "#C24F26" },
};

function png(svg, width, height, file) {
  const work = mkdtempSync(join(tmpdir(), "islandart-"));
  try {
    const page = join(work, "page.svg");
    writeFileSync(page, svg);
    execFileSync(CHROME, [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${width},${height}`,
      `--screenshot=${file}`,
      `file://${page}`,
    ], { stdio: "ignore" });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function styleReference() {
  const cells = [...DRAWN].map((id, i) => {
    const body = readFileSync(resolve(ROOT, `app/art/${id}.svg`), "utf8")
      .replace(/^[\s\S]*?<svg[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "");
    return `<g transform="translate(${i * 512} 0)">${body}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="512" viewBox="0 0 1536 512">
<rect width="1536" height="512" fill="#ffffff"/>${cells.join("\n")}</svg>`;
  png(svg, 1536, 512, resolve(OUT, "style-reference.png"));
}

function layout(island) {
  const map = island.map;
  const k = (FIT * 0.5 * ART_W) / (map.size.width * 0.42); // art units per local map unit
  const cx = ART_W / 2;
  const cy = CENTRE_Y;
  const at = (x, y) => [cx + (x - map.size.width / 2) * k, cy + (y - map.size.height / 2) * k * SQUASH];
  const shore = (angle, scale) => {
    const r = coastRadiusAt(map, angle) * k * scale;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r * SQUASH];
  };
  const ring = (scale) => {
    const points = [];
    for (let i = 0; i < 96; i += 1) {
      const [x, y] = shore((i / 96) * Math.PI * 2, scale);
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return `M${points.join("L")}Z`;
  };
  const parts = [];
  parts.push(`<path d="${ring(1.0)}" fill="#E3CE9A" stroke="${INK}" stroke-width="2.5"/>`);
  parts.push(`<path d="${ring(0.88)}" fill="${GROUND[island.id] ?? LAND[island.biome]}" stroke="${INK}" stroke-width="1.5"/>`);
  for (const patch of map.terrain) {
    const [x, y] = at(patch.x, patch.y);
    const r = patch.radius * k;
    if (patch.kind === "shoal" || patch.kind === "beach") continue;
    if (patch.kind === "river") {
      const [sx, sy] = at(map.landing.x, map.landing.y);
      parts.push(`<path d="M${x},${y}Q${(x + sx) / 2 + 14},${(y + sy) / 2} ${sx},${sy}" stroke="#5FA8C6" stroke-width="5" fill="none"/>`);
      continue;
    }
    const style = PATCH[patch.kind];
    parts.push(`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.72 * SQUASH}" fill="${style.fill}" stroke="${INK}" stroke-width="1.5"/>`);
    if (patch.kind === "mountain" && island.biome === "alpine") {
      parts.push(`<ellipse cx="${x}" cy="${y - r * 0.2}" rx="${r * 0.5}" ry="${r * 0.34}" fill="${style.snow}"/>`);
    }
    if (patch.kind === "caldera") {
      parts.push(`<ellipse cx="${x}" cy="${y}" rx="${r * 0.4}" ry="${r * 0.28}" fill="${style.core}"/>`);
    }
  }
  for (const site of map.sites) {
    const [x, y] = at(site.x, site.y);
    if (site.kind === "settlement") {
      for (let h = 0; h < 7; h += 1) {
        const hx = x + ((h % 4) - 1.5) * 15 + (h >= 4 ? 7 : 0);
        const hy = y + (h >= 4 ? 13 : 0);
        parts.push(`<rect x="${hx - 6}" y="${hy - 5}" width="12" height="10" fill="#C24F26" stroke="${INK}" stroke-width="1.5"/>`);
      }
    } else if (site.kind === "lookout") {
      parts.push(`<rect x="${x - 4}" y="${y - 16}" width="8" height="18" fill="#D6C5A2" stroke="${INK}" stroke-width="1.5"/>`);
    } else if (site.kind === "wreck") {
      parts.push(`<path d="M${x - 11},${y - 3}Q${x},${y + 9} ${x + 11},${y - 3}Z" fill="#764D2D" stroke="${INK}" stroke-width="1.5"/>`);
    } else if (site.kind === "ruin") {
      parts.push(`<path d="M${x - 8},${y + 5}V${y - 6}H${x - 2}V${y - 1}H${x + 3}V${y - 8}H${x + 8}V${y + 5}Z" fill="#9AA0A6" stroke="${INK}" stroke-width="1.5"/>`);
    } else if (site.kind === "spring") {
      parts.push(`<circle cx="${x}" cy="${y}" r="5" fill="#5FA8C6" stroke="${INK}" stroke-width="1.5"/>`);
    } else if (site.kind === "camp") {
      parts.push(`<path d="M${x - 8},${y + 5}L${x},${y - 8}L${x + 8},${y + 5}Z" fill="#E8D9B0" stroke="${INK}" stroke-width="1.5"/>`);
    }
  }
  if (island.settled) {
    // The harbour: a cove on the shore toward the chart dock, with a jetty.
    const [dx, dy] = shore(Math.atan2(0.22, 0.16), 0.97);
    parts.push(`<ellipse cx="${dx}" cy="${dy}" rx="26" ry="22" fill="#3E8E95" stroke="${INK}" stroke-width="2"/>`);
    parts.push(`<rect x="${dx - 18}" y="${dy - 4}" width="22" height="6" fill="#9E562D" stroke="${INK}" stroke-width="1.5"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_W * SCALE}" height="${ART_H * SCALE}" viewBox="0 0 ${ART_W} ${ART_H}">
<rect width="${ART_W}" height="${ART_H}" fill="#ffffff"/>${parts.join("\n")}</svg>`;
  png(svg, ART_W * SCALE, ART_H * SCALE, resolve(OUT, `${island.id}-layout.png`));
}

mkdirSync(OUT, { recursive: true });
styleReference();
for (const island of WORLD_ATLAS.islands) {
  if (DRAWN.has(island.id)) continue;
  layout(island);
  console.log(`${island.id}-layout.png`);
}
console.log("style-reference.png");
