/**
 * A tiny software rasterizer for the reference renders.
 *
 * Why not WebGL? The renders are generated in CI and on laptops with no GPU
 * context, and the output must be byte-for-byte repeatable. Three.js still does
 * the real work here: it builds the geometry, poses the scene, and supplies the
 * camera matrices. This file only walks the resulting triangles, shades them
 * with the same hemisphere light the live viewer uses, and writes a PNG with
 * the node standard library.
 */
import { deflateSync } from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Encodes an RGBA buffer as a truecolour-with-alpha PNG. */
export function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export class Canvas {
  constructor(width, height, background) {
    this.width = width;
    this.height = height;
    this.pixels = Buffer.alloc(width * height * 4);
    this.depth = new Float32Array(width * height).fill(Infinity);
    if (background) {
      for (let y = 0; y < height; y += 1) {
        const mix = y / Math.max(1, height - 1);
        const color = background(mix);
        for (let x = 0; x < width; x += 1) {
          this.set(x, y, color[0], color[1], color[2], 255);
        }
      }
    }
  }

  set(x, y, r, g, b, a = 255) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 4;
    this.pixels[i] = r;
    this.pixels[i + 1] = g;
    this.pixels[i + 2] = b;
    this.pixels[i + 3] = a;
  }

  blend(x, y, r, g, b, a) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 4;
    const keep = 1 - a;
    this.pixels[i] = Math.round(this.pixels[i] * keep + r * a);
    this.pixels[i + 1] = Math.round(this.pixels[i + 1] * keep + g * a);
    this.pixels[i + 2] = Math.round(this.pixels[i + 2] * keep + b * a);
    this.pixels[i + 3] = 255;
  }

  /**
   * Fills a triangle with a flat colour, blending by `alpha`.
   * `depth` (one value per vertex, in camera units) enables the z-buffer, so
   * the mast is never painted over by a sail behind it.
   */
  triangle(a, b, c, color, alpha = 1, depth) {
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    if (minX > maxX || minY > maxY) return;
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-7) return;
    const sign = area < 0 ? -1 : 1;
    const invArea = 1 / area;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) * sign;
        const w1 = ((c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x)) * sign;
        const w2 = ((a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x)) * sign;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        if (depth) {
          const z = (w1 * depth[0] + w2 * depth[1] + w0 * depth[2]) * invArea * sign;
          const i = y * this.width + x;
          if (z >= this.depth[i]) continue;
          this.depth[i] = z;
        }
        this.blend(x, y, color[0], color[1], color[2], alpha);
      }
    }
  }

  line(from, to, color, thickness = 2) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
    const radius = Math.max(0.5, thickness / 2);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      this.disc(x, y, radius, color);
    }
  }

  disc(cx, cy, radius, color, alpha = 1) {
    const minX = Math.floor(cx - radius);
    const maxX = Math.ceil(cx + radius);
    const minY = Math.floor(cy - radius);
    const maxY = Math.ceil(cy + radius);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius * radius) {
          this.blend(x, y, color[0], color[1], color[2], alpha);
        }
      }
    }
  }

  ring(cx, cy, radius, color, thickness = 1.5, alpha = 1) {
    const steps = Math.ceil(radius * 8);
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      this.disc(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, thickness / 2, color, alpha);
    }
  }

  /** Blits another canvas, averaging when shrinking, for the contact sheets. */
  copyFrom(source, dx, dy, scale) {
    const width = Math.round(source.width * scale);
    const height = Math.round(source.height * scale);
    const step = Math.max(1, Math.round(1 / scale));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let sy = 0; sy < step; sy += 1) {
          for (let sx = 0; sx < step; sx += 1) {
            const i = ((Math.floor(y / scale) + sy) * source.width + (Math.floor(x / scale) + sx)) * 4;
            r += source.pixels[i];
            g += source.pixels[i + 1];
            b += source.pixels[i + 2];
            count += 1;
          }
        }
        this.set(dx + x, dy + y, Math.round(r / count), Math.round(g / count), Math.round(b / count), 255);
      }
    }
  }

  /** Box-filtered downsample, so the supersampled edges stay clean. */
  downsample(factor) {
    const width = this.width / factor;
    const height = this.height / factor;
    const out = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let dy = 0; dy < factor; dy += 1) {
          for (let dx = 0; dx < factor; dx += 1) {
            const i = ((y * factor + dy) * this.width + (x * factor + dx)) * 4;
            r += this.pixels[i];
            g += this.pixels[i + 1];
            b += this.pixels[i + 2];
          }
        }
        const count = factor * factor;
        const o = (y * width + x) * 4;
        out[o] = Math.round(r / count);
        out[o + 1] = Math.round(g / count);
        out[o + 2] = Math.round(b / count);
        out[o + 3] = 255;
      }
    }
    return { width, height, pixels: out };
  }
}
