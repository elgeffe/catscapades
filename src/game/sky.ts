import * as THREE from "three";
import { Random, clamp, lerp } from "../core/math";

/**
 * What is over the top of a place and a long way past the edge of it: the
 * sky, the clouds in it, and whatever stands along the horizon.
 *
 * It is one picture, painted when the place is set out and wrapped round
 * everything. It does three jobs. It is what is seen above the fences; it
 * is what windows, water and paintwork outside reflect; and the colour
 * along the bottom of it is the colour things fade to with distance, so
 * that the far trees and the painted hills behind them belong together.
 */

export type Hour = "afternoon" | "dawn" | "night";
/** What there is along the horizon. */
export type Outlook = "town" | "hills" | "mountains";

type Rgb = readonly [number, number, number];

interface Palette {
  /** Straight up, half way down, and at the horizon. */
  readonly top: Rgb;
  readonly middle: Rgb;
  readonly low: Rgb;
  /** What the sky turns to round the sun. */
  readonly glow: Rgb;
  readonly glowing: number;
  /** Clouds where the light is on them, and underneath. */
  readonly cloud: Rgb;
  readonly shade: Rgb;
  /** How much of the sky they cover, 0..1. */
  readonly cover: number;
  /** What stands along the horizon, before the air in between has got at it. */
  readonly land: Rgb;
  readonly ground: Rgb;
}

const PALETTES: Record<Hour, Palette> = {
  afternoon: {
    top: [70, 128, 196], middle: [138, 186, 226], low: [222, 230, 228], glow: [255, 236, 196], glowing: 0.65,
    cloud: [255, 252, 244], shade: [176, 190, 208], cover: 0.5, land: [92, 116, 92], ground: [150, 150, 120],
  },
  dawn: {
    top: [92, 124, 182], middle: [206, 170, 186], low: [255, 206, 156], glow: [255, 184, 104], glowing: 0.9,
    cloud: [255, 214, 184], shade: [164, 134, 166], cover: 0.55, land: [104, 100, 112], ground: [168, 144, 116],
  },
  night: {
    top: [8, 12, 26], middle: [16, 22, 44], low: [54, 46, 62], glow: [120, 136, 170], glowing: 0.22,
    cloud: [44, 48, 68], shade: [18, 22, 38], cover: 0.45, land: [14, 16, 26], ground: [18, 18, 24],
  },
};

const WIDTH = 2048;
const HEIGHT = 1024;
/** The clouds are worked out at a quarter of the size and drawn up: they have no edges that would miss it. */
const COARSE = 2;

const GRID = 256;
const lattice = (() => {
  const random = new Random(1234);
  const values = new Float32Array(GRID * GRID);
  for (let index = 0; index < values.length; index += 1) values[index] = random.next();
  return values;
})();

function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = ix & (GRID - 1);
  const x1 = (ix + 1) & (GRID - 1);
  const y0 = (iy & (GRID - 1)) * GRID;
  const y1 = ((iy + 1) & (GRID - 1)) * GRID;
  const a = lattice[y0 + x0] as number;
  const b = lattice[y0 + x1] as number;
  const c = lattice[y1 + x0] as number;
  const d = lattice[y1 + x1] as number;
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

function cloudiness(x: number, y: number, octaves: number): number {
  let sum = 0;
  let size = 0.5;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += noise(x, y) * size;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    size *= 0.5;
  }
  return sum;
}

const css = (colour: Rgb, alpha = 1): string => `rgba(${colour.map((value) => Math.round(clamp(value, 0, 255))).join(",")},${alpha})`;
const between = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A line along the horizon that joins up with itself all the way round. `u` is 0..1 round, the result about -1..1. */
function ridge(u: number, seed: number, rough: number): number {
  const angle = u * Math.PI * 2;
  let sum = 0;
  let size = 1;
  let total = 0;
  for (let harmonic = 4; harmonic < 260; harmonic = Math.ceil(harmonic * 1.7)) {
    sum += Math.sin(angle * harmonic + seed * harmonic * 1.7 + seed) * size;
    total += size;
    size *= rough;
  }
  return (sum / total) * 1.6;
}

/** Degrees above the horizon to rows down the picture. */
const row = (degrees: number): number => (0.5 - degrees / 180) * HEIGHT;

function paintHills(context: CanvasRenderingContext2D, palette: Palette, hour: Hour, high: boolean): void {
  const layers = high ? 5 : 4;
  for (let layer = 0; layer < layers; layer += 1) {
    const near = layer / (layers - 1);
    const rise = high ? lerp(17, 2.5, near ** 0.8) : lerp(5.5, 1.6, near);
    const swing = high ? lerp(8, 1.2, near) : lerp(1.8, 0.8, near);
    const rough = high ? lerp(0.6, 0.56, near) : 0.52;
    const land: Rgb = high && layer < 3 ? between([96, 108, 130], palette.land, near) : palette.land;
    const colour = between(palette.low, land, lerp(high ? 0.5 : 0.22, 0.86, near));
    const line = (x: number): number => {
      const peak = ridge(x / WIDTH, layer * 3.1 + (high ? 2 : 9), rough);
      return row(rise + swing * (high ? 1 - Math.abs(peak) * 2.1 : peak));
    };
    context.fillStyle = css(colour);
    context.beginPath();
    context.moveTo(0, HEIGHT / 2 + 20);
    for (let x = 0; x <= WIDTH; x += 1) {
      // The nearest is wooded, and that shows along its top.
      const trees = near > 0.6 ? Math.abs(Math.sin(x * 1.9 + layer) * Math.sin(x * 0.83)) * lerp(0, 5, near) : 0;
      context.lineTo(x, line(x) - trees);
    }
    context.lineTo(WIDTH, HEIGHT / 2 + 20);
    context.fill();
    if (high && layer < 3 && hour !== "night") {
      // Snow, thick on the tops and running down the gullies, on rock that is lit on one side of each shoulder.
      const lit = between(palette.low, [255, 255, 255], 0.8);
      const shaded = between(palette.low, palette.shade, 0.55);
      for (let x = 0; x < WIDTH; x += 1) {
        const top = line(x);
        const foot = row(rise - swing * 0.9);
        for (let y = top; y < foot; y += 2) {
          const down = (y - top) / (foot - top + 1);
          const gully = cloudiness(x * 0.045 + y * 0.012 + layer * 40, y * 0.02, 4) * 1.06;
          const cover = smooth(0.0, 0.16, gully - 0.24 - down * 0.62 - layer * 0.07);
          if (cover <= 0.02) continue;
          const face = smooth(-0.05, 0.05, cloudiness(x * 0.03 + y * 0.02, y * 0.03 + layer * 9, 3) - cloudiness(x * 0.03 + 0.35 + y * 0.02, y * 0.03 + layer * 9, 3));
          context.fillStyle = css(between(shaded, lit, face), cover * 0.92);
          context.fillRect(x, y, 1, 2);
        }
      }
    }
    // Mist lying at the foot of each.
    const mist = context.createLinearGradient(0, row(rise * 0.8), 0, row(-0.5));
    mist.addColorStop(0, css(palette.low, 0));
    mist.addColorStop(1, css(palette.low, lerp(0.75, 0.35, near)));
    context.fillStyle = mist;
    context.fillRect(0, row(rise * 0.8), WIDTH, row(-0.5) - row(rise * 0.8));
  }
}

function paintTown(context: CanvasRenderingContext2D, palette: Palette, hour: Hour): void {
  const random = new Random(77);
  for (let layer = 0; layer < 3; layer += 1) {
    const near = layer / 2;
    const wall = between(palette.low, palette.land, lerp(0.26, 0.6, near));
    let x = -10;
    while (x < WIDTH + 10) {
      const wide = random.range(14, 34) * lerp(0.8, 1.5, near);
      const tower = random.chance(0.04);
      const tall = lerp(4.6, 3.2, near) * random.range(0.7, 1.15) * (tower ? 1.7 : 1);
      const top = row(tall);
      const warm = random.range(-0.1, 0.12);
      context.fillStyle = css(between(wall, hour === "night" ? palette.land : [186, 148, 122], 0.12 + warm));
      context.fillRect(x, top, wide + 1, HEIGHT / 2 + 20 - top);
      const roof = random.next();
      context.fillStyle = css(between(wall, palette.land, 0.45));
      if (roof < 0.6 && !tower) {
        // A pitched roof, and the chimney on it.
        context.beginPath();
        context.moveTo(x - 1.5, top);
        context.lineTo(x + wide * 0.28, top - wide * 0.24);
        context.lineTo(x + wide * 0.72, top - wide * 0.24);
        context.lineTo(x + wide + 1.5, top);
        context.fill();
        context.fillRect(x + wide * random.range(0.2, 0.7), top - wide * 0.38, wide * 0.1, wide * 0.3);
      } else if (tower && random.chance(0.5)) {
        context.beginPath();
        context.moveTo(x + wide * 0.2, top);
        context.lineTo(x + wide * 0.5, top - wide * 1.1);
        context.lineTo(x + wide * 0.8, top);
        context.fill();
      }
      // Windows: dark by day, and a few of them lit at night.
      for (let wx = x + 3; wx < x + wide - 3; wx += 5) {
        for (let wy = top + 4; wy < HEIGHT / 2; wy += 7) {
          if (hour === "night") {
            if (!random.chance(0.24)) continue;
            context.fillStyle = css([255, 206, 128], lerp(0.35, 0.85, near));
          } else context.fillStyle = css(between(wall, palette.land, 0.7), 0.7);
          context.fillRect(wx, wy, 2, 3);
        }
      }
      if (hour !== "night" && random.chance(0.35)) {
        // A tree in somebody's garden, over the top of the wall.
        context.fillStyle = css(between(palette.low, [84, 112, 74], lerp(0.4, 0.75, near)));
        for (let puff = 0; puff < 5; puff += 1) {
          context.beginPath();
          context.arc(x + random.range(0, 16), row(tall * random.range(0.35, 0.75)), random.range(4, 9), 0, Math.PI * 2);
          context.fill();
        }
      }
      x += wide + (random.chance(0.2) ? random.range(3, 12) : 0);
    }
    const mist = context.createLinearGradient(0, row(5), 0, row(-0.5));
    mist.addColorStop(0, css(palette.low, 0));
    mist.addColorStop(1, css(palette.low, lerp(0.7, 0.25, near)));
    context.fillStyle = mist;
    context.fillRect(0, row(5), WIDTH, row(-0.5) - row(5));
  }
}

/** The colour things a long way off fade to. */
export function haze(hour: Hour, out: THREE.Color): THREE.Color {
  const low = between(PALETTES[hour].low, PALETTES[hour].middle, 0.2);
  return out.setRGB(low[0] / 255, low[1] / 255, low[2] / 255, THREE.SRGBColorSpace);
}

/** Paints a sky. `sun` is the way the light travels, so the sun itself is the other way. */
export function paintSky(hour: Hour, outlook: Outlook, sun: THREE.Vector3): THREE.Texture {
  const palette = PALETTES[hour];
  const w = WIDTH / COARSE;
  const h = HEIGHT / COARSE;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d")!;
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const brush = small.getContext("2d")!;
  const image = brush.createImageData(w, h);
  const data = image.data;
  const sx = -sun.x;
  const sy = -sun.y;
  const sz = -sun.z;
  const flat = Math.hypot(sx, sz) || 1;
  const stars = new Random(5);
  for (let y = 0; y < h; y += 1) {
    const elevation = (0.5 - (y + 0.5) / h) * Math.PI;
    const up = Math.sin(elevation);
    const across = Math.cos(elevation);
    for (let x = 0; x < w; x += 1) {
      const angle = ((x + 0.5) / w - 0.5) * Math.PI * 2;
      const dx = Math.cos(angle) * across;
      const dz = Math.sin(angle) * across;
      let r: number;
      let g: number;
      let b: number;
      if (up < 0) {
        const t = smooth(0, -0.25, up);
        r = lerp(palette.low[0], palette.ground[0], t);
        g = lerp(palette.low[1], palette.ground[1], t);
        b = lerp(palette.low[2], palette.ground[2], t);
      } else {
        const t = smooth(0, 0.42, up);
        const s = smooth(0.2, 1, up);
        r = lerp(lerp(palette.low[0], palette.middle[0], t), palette.top[0], s);
        g = lerp(lerp(palette.low[1], palette.middle[1], t), palette.top[1], s);
        b = lerp(lerp(palette.low[2], palette.middle[2], t), palette.top[2], s);
        const facing = Math.max(0, dx * sx + up * sy + dz * sz);
        const glow = (facing ** 6 * 0.45 + facing ** 60 * 0.55) * palette.glowing;
        r = lerp(r, palette.glow[0], glow);
        g = lerp(g, palette.glow[1], glow);
        b = lerp(b, palette.glow[2], glow);
        if (hour === "night" && stars.next() > 0.9985) {
          const bright = stars.next() * smooth(0.1, 0.5, up) * 150;
          r += bright;
          g += bright;
          b += bright;
        }
        // Clouds lie on a flat sheet overhead, so they crowd together low down.
        const reach = 1.5 / (up + 0.13);
        const px = dx * reach + 40;
        const pz = dz * reach + 40;
        const there = cloudiness(px, pz, 5) + (cloudiness(px * 0.31 + 9, pz * 0.31, 2) - 0.37) * 0.7;
        const edge = 0.68 - palette.cover * 0.36;
        const thick = smooth(edge, edge + 0.17, there) * smooth(0.015, 0.14, up);
        if (thick > 0.002) {
          const sunward = cloudiness(px + (sx / flat) * 0.16, pz + (sz / flat) * 0.16, 4);
          const lit = clamp(0.62 + (there - sunward - 0.02) * 3.6 - smooth(edge + 0.1, edge + 0.4, there) * 0.35 + facing ** 8 * 0.4, 0, 1);
          const cover = thick * 0.94;
          r = lerp(r, lerp(palette.shade[0], palette.cloud[0], lit), cover);
          g = lerp(g, lerp(palette.shade[1], palette.cloud[1], lit), cover);
          b = lerp(b, lerp(palette.shade[2], palette.cloud[2], lit), cover);
        }
      }
      const at = (y * w + x) * 4;
      data[at] = r;
      data[at + 1] = g;
      data[at + 2] = b;
      data[at + 3] = 255;
    }
  }
  brush.putImageData(image, 0, 0);
  context.imageSmoothingQuality = "high";
  context.drawImage(small, 0, 0, WIDTH, HEIGHT);
  if (outlook === "town") paintTown(context, palette, hour);
  else paintHills(context, palette, hour, outlook === "mountains");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.anisotropy = 4;
  return texture;
}
