import * as THREE from "three";

/**
 * Procedural surface textures.
 *
 * Every surface in the house is drawn here rather than loaded: a small
 * function describes the surface (how high, how light and how rough it is at
 * a point) and `bake` turns that into colour, normal and roughness maps that
 * tile. Colour maps are grey; the actual colour of a piece of furniture comes
 * from its vertex colours, so one wood texture serves every wooden thing.
 */

export interface SurfaceMaps {
  readonly map: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly roughnessMap: THREE.Texture;
}

export interface SurfacePoint {
  /** Relief, 0..1. */
  height: number;
  /** Lightness of the colour map, 0..1. */
  tone: number;
  /** Roughness, 0..1. */
  rough: number;
  /** How much of what is between things shows here, 0..1: mortar between bricks, moss between stones. */
  accent: number;
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise that repeats every `period` cells in both directions. */
export function noise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const wrap = (value: number): number => ((value % period) + period) % period;
  const a = hash(wrap(x0), wrap(y0), seed);
  const b = hash(wrap(x0 + 1), wrap(y0), seed);
  const c = hash(wrap(x0), wrap(y0 + 1), seed);
  const d = hash(wrap(x0 + 1), wrap(y0 + 1), seed);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fractal noise over the unit square, tiling. `scaleX`/`scaleY` are whole numbers of cells. */
export function fbm(u: number, v: number, scaleX: number, scaleY: number, octaves: number, seed: number): number {
  let total = 0;
  let amplitude = 0.5;
  let norm = 0;
  let sx = scaleX;
  let sy = scaleY;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += noise(u * sx, v * sy, Math.max(sx, sy), seed + octave * 17) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    sx *= 2;
    sy *= 2;
  }
  return total / norm;
}

function canvasTexture(canvas: HTMLCanvasElement, colour: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

/**
 * Evaluates `surface` over a square texture and returns tiling colour, normal and roughness maps.
 * A roughness map is only ever read in its green channel, so the accent goes along in the red one.
 */
export function bake(size: number, relief: number, surface: (u: number, v: number, out: SurfacePoint) => void): SurfaceMaps {
  const heights = new Float32Array(size * size);
  const colour = document.createElement("canvas");
  const normal = document.createElement("canvas");
  const rough = document.createElement("canvas");
  for (const canvas of [colour, normal, rough]) {
    canvas.width = size;
    canvas.height = size;
  }
  const colourContext = colour.getContext("2d")!;
  const normalContext = normal.getContext("2d")!;
  const roughContext = rough.getContext("2d")!;
  const colourData = colourContext.createImageData(size, size);
  const normalData = normalContext.createImageData(size, size);
  const roughData = roughContext.createImageData(size, size);
  const point: SurfacePoint = { height: 0, tone: 1, rough: 0.5, accent: 0 };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      point.height = 0;
      point.tone = 1;
      point.rough = 0.5;
      point.accent = 0;
      surface((x + 0.5) / size, (y + 0.5) / size, point);
      const index = y * size + x;
      heights[index] = point.height;
      // Tone is authored in linear light; store it sRGB-encoded.
      const tone = Math.round(Math.pow(Math.min(1, Math.max(0, point.tone)), 1 / 2.2) * 255);
      colourData.data[index * 4] = tone;
      colourData.data[index * 4 + 1] = tone;
      colourData.data[index * 4 + 2] = tone;
      colourData.data[index * 4 + 3] = 255;
      const r = Math.round(Math.min(1, Math.max(0, point.rough)) * 255);
      roughData.data[index * 4] = Math.round(Math.min(1, Math.max(0, point.accent)) * 255);
      roughData.data[index * 4 + 1] = r;
      roughData.data[index * 4 + 2] = r;
      roughData.data[index * 4 + 3] = 255;
    }
  }
  const at = (x: number, y: number): number => heights[((y + size) % size) * size + ((x + size) % size)] as number;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * relief;
      const dy = (at(x, y + 1) - at(x, y - 1)) * relief;
      const length = Math.hypot(dx, dy, 1);
      const index = (y * size + x) * 4;
      normalData.data[index] = Math.round((-dx / length * 0.5 + 0.5) * 255);
      // Canvas rows run downwards, texture v runs upwards.
      normalData.data[index + 1] = Math.round((dy / length * 0.5 + 0.5) * 255);
      normalData.data[index + 2] = Math.round((1 / length * 0.5 + 0.5) * 255);
      normalData.data[index + 3] = 255;
    }
  }
  colourContext.putImageData(colourData, 0, 0);
  normalContext.putImageData(normalData, 0, 0);
  roughContext.putImageData(roughData, 0, 0);
  return { map: canvasTexture(colour, true), normalMap: canvasTexture(normal, false), roughnessMap: canvasTexture(rough, false) };
}

/** Sawn timber: grain runs along u. */
export function woodSurface(u: number, v: number, out: SurfacePoint): void {
  const wander = fbm(u, v, 2, 3, 3, 11);
  const rings = Math.sin((v * 14 + wander * 5) * Math.PI * 2) * 0.5 + 0.5;
  const streaks = fbm(u, v, 4, 96, 3, 23);
  const pores = fbm(u, v, 24, 192, 2, 41);
  const tone = 0.78 + rings * 0.1 + streaks * 0.16 - pores * 0.05;
  out.tone = tone;
  out.height = 0.5 + (streaks - 0.5) * 0.5 + (rings - 0.5) * 0.15;
  out.rough = 0.5 + pores * 0.2 - rings * 0.08;
}

/** Floorboards: eight boards across v, running along u, with staggered butt joints. */
export function plankSurface(u: number, v: number, out: SurfacePoint): void {
  const boards = 8;
  const board = Math.floor(v * boards);
  const across = v * boards - board;
  const offset = hash(board, 7, 3);
  const along = (u * 2 + offset) % 1;
  const piece = Math.floor(u * 2 + offset);
  const shade = hash(board, piece, 5);
  woodSurface(u + offset, (v * boards * 0.19 + shade) % 1, out);
  const seam = Math.min(across, 1 - across) * (1 / boards);
  const joint = Math.min(along, 1 - along) * 0.5;
  const gap = Math.min(seam / 0.0022, joint / 0.0016);
  const edge = Math.min(1, gap);
  out.tone = out.tone * (0.84 + shade * 0.22) * (0.35 + 0.65 * edge);
  out.height = out.height * 0.35 + 0.65 * Math.min(1, gap * 0.6);
  out.rough = Math.min(1, out.rough * 0.8 + (1 - edge) * 0.4);
}

/** Painted plaster: nearly flat, with the faint orange-peel of a roller. */
export function plasterSurface(u: number, v: number, out: SurfacePoint): void {
  const peel = fbm(u, v, 48, 48, 3, 61);
  const cloud = fbm(u, v, 3, 3, 2, 67);
  out.tone = 0.94 + cloud * 0.06;
  out.height = peel;
  out.rough = 0.86 + peel * 0.1;
}

/** Upholstery: a plain weave. */
export function fabricSurface(u: number, v: number, out: SurfacePoint): void {
  const threads = 72;
  const warp = Math.sin(u * threads * Math.PI * 2);
  const weft = Math.sin(v * threads * Math.PI * 2);
  const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 === 0 ? 1 : -1;
  const weave = (warp * weft * over) * 0.5 + 0.5;
  const slub = fbm(u, v, 6, 80, 2, 71);
  out.tone = 0.82 + weave * 0.12 + slub * 0.08;
  out.height = weave * 0.8 + slub * 0.2;
  out.rough = 0.95;
}

/** Glazed tiles, four to a repeat, in a grid of grout. */
export function tileSurface(u: number, v: number, out: SurfacePoint): void {
  const count = 2;
  const tu = u * count;
  const tv = v * count;
  const iu = Math.floor(tu);
  const iv = Math.floor(tv);
  const fu = tu - iu;
  const fv = tv - iv;
  const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
  const grout = edge < 0.014 ? 0 : Math.min(1, (edge - 0.014) / 0.012);
  const shade = hash(iu, iv, 9);
  const glaze = fbm(u, v, 8, 8, 3, 83);
  out.tone = (0.9 + shade * 0.08 + glaze * 0.03) * (0.62 + 0.38 * grout);
  out.height = grout;
  out.rough = 0.22 + (1 - grout) * 0.65 + glaze * 0.08;
}

/** Deep pile: carpet and rugs. */
export function pileSurface(u: number, v: number, out: SurfacePoint): void {
  const tufts = fbm(u, v, 96, 96, 2, 91);
  const lay = fbm(u, v, 5, 5, 2, 97);
  out.tone = 0.8 + tufts * 0.14 + lay * 0.1;
  out.height = tufts;
  out.rough = 1;
}

// ---- out of doors ---------------------------------------------------------------------------------

/** 1 inside a cell and 0 in the joint round it. `edge` is how far the nearest side is, `joint` half the gap. */
function inside(edge: number, joint: number, soft: number): number {
  return Math.min(1, Math.max(0, (edge - joint) / soft));
}

/** Brickwork in running bond: four bricks across and eight courses up, with mortar for an accent. */
export function brickSurface(u: number, v: number, out: SurfacePoint): void {
  const courses = 8;
  const course = Math.floor(v * courses);
  const along = u * 4 + (course % 2) * 0.5;
  const brick = Math.floor(along) % 4;
  const fu = (along - Math.floor(along)) * 0.225;
  const fv = (v * courses - course) * 0.075;
  const wobble = (fbm(u, v, 24, 24, 2, 131) - 0.5) * 0.004;
  const face = inside(Math.min(fu, 0.225 - fu, fv, 0.075 - fv) + wobble, 0.0045, 0.003);
  const shade = hash(brick, course, 137);
  const grit = fbm(u, v, 64, 64, 3, 139);
  const burnt = hash(brick, course, 149) > 0.86 ? 0.72 : 1;
  out.tone = (0.62 + shade * 0.26 + grit * 0.14) * burnt;
  out.height = face * (0.75 + grit * 0.25);
  out.rough = 0.82 + grit * 0.14;
  out.accent = 1 - face;
}

/** Render on a wall: trowelled, then rained on for some years. */
export function stuccoSurface(u: number, v: number, out: SurfacePoint): void {
  const lumps = fbm(u, v, 20, 20, 4, 151);
  const sweep = fbm(u, v, 5, 9, 3, 157);
  out.tone = 0.86 + sweep * 0.1 + lumps * 0.05;
  out.height = lumps * 0.7 + sweep * 0.3;
  out.rough = 0.88 + lumps * 0.1;
}

/** Paving slabs laid in courses of different widths, with something growing in the joints. */
export function flagSurface(u: number, v: number, out: SurfacePoint): void {
  const courses = 3;
  const course = Math.floor(v * courses);
  const shift = [0, 0.31, 0.62][course % 3] as number;
  const run = (u + shift) % 1;
  const cuts = [[0, 0.4, 0.72, 1], [0, 0.3, 0.66, 1], [0, 0.36, 0.6, 1]][course % 3] as readonly number[];
  let slab = 0;
  while (slab < 2 && run >= (cuts[slab + 1] as number)) slab += 1;
  const fu = Math.min(run - (cuts[slab] as number), (cuts[slab + 1] as number) - run);
  const fv = (v * courses - course) / courses;
  const chip = (fbm(u, v, 18, 18, 3, 163) - 0.5) * 0.012;
  const face = inside(Math.min(fu, fv, 1 / courses - fv) + chip, 0.006, 0.006);
  const shade = hash(slab, course, 167);
  const grit = fbm(u, v, 90, 90, 2, 173);
  const stain = fbm(u, v, 4, 4, 4, 179);
  out.tone = 0.7 + shade * 0.14 + stain * 0.16 + (grit - 0.5) * 0.16;
  out.height = face * (0.8 + (stain - 0.5) * 0.2 + grit * 0.1);
  out.rough = 0.72 + grit * 0.12 + stain * 0.12;
  out.accent = (1 - face) * 0.9;
}

/** Setts: rows of small stones worn round, dirt between them. */
export function cobbleSurface(u: number, v: number, out: SurfacePoint): void {
  const rows = 9;
  const row = Math.floor(v * rows);
  const across = 7;
  const along = (u + hash(row, 1, 181) * 0.5 + 0.02 * Math.sin(v * Math.PI * 2)) * across;
  const stone = ((Math.floor(along) % across) + across) % across;
  const fu = (along - Math.floor(along) - 0.5) * 2;
  const fv = (v * rows - row - 0.5) * 2;
  const wobble = (fbm(u, v, 22, 22, 2, 191) - 0.5) * 0.22;
  // A square with its corners worn off.
  const far = Math.pow(Math.pow(Math.abs(fu), 4) + Math.pow(Math.abs(fv), 4), 0.25) + wobble;
  const face = Math.min(1, Math.max(0, (0.93 - far) / 0.16));
  const dome = Math.sqrt(Math.max(0, 1 - Math.min(1, far) ** 2));
  const shade = hash(stone, row, 193);
  const grit = fbm(u, v, 70, 70, 2, 197);
  out.tone = 0.6 + shade * 0.3 + grit * 0.12;
  out.height = face * (0.45 + dome * 0.45 + grit * 0.1);
  out.rough = 0.5 + grit * 0.2 + (1 - dome) * 0.25;
  out.accent = 1 - face;
}

/** Tarmac: chips of stone in tar, patched. */
export function asphaltSurface(u: number, v: number, out: SurfacePoint): void {
  const chips = noise(u * 170, v * 170, 170, 199);
  const fine = fbm(u, v, 80, 80, 2, 211);
  const wear = fbm(u, v, 4, 4, 4, 223);
  const crack = Math.abs(fbm(u, v, 5, 5, 4, 227) - 0.5);
  const split = crack < 0.006 ? 1 : 0;
  out.tone = (0.62 + wear * 0.24 + (chips > 0.8 ? 0.3 : 0) + (fine - 0.5) * 0.2) * (1 - split * 0.4);
  out.height = chips * 0.5 + fine * 0.4 - split * 0.4;
  out.rough = 0.82 + fine * 0.14;
}

/** Earth, and with more tone in it the bed of a wood. */
export function soilSurface(u: number, v: number, out: SurfacePoint): void {
  const clods = fbm(u, v, 14, 14, 4, 229);
  const crumbs = fbm(u, v, 70, 70, 2, 233);
  out.tone = 0.55 + clods * 0.35 + crumbs * 0.2;
  out.height = clods * 0.7 + crumbs * 0.3;
  out.rough = 0.95;
}

/** The ground under grass: thatch and shade. The blades are something else's business. */
export function turfSurface(u: number, v: number, out: SurfacePoint): void {
  const clumps = fbm(u, v, 12, 12, 3, 239);
  const blades = fbm(u, v, 110, 60, 2, 241);
  out.tone = 0.5 + clumps * 0.3 + blades * 0.28;
  out.height = blades * 0.8 + clumps * 0.2;
  out.rough = 1;
}

/** Bare rock: beds of it, split across. */
export function rockSurface(u: number, v: number, out: SurfacePoint): void {
  const warp = fbm(u, v, 3, 3, 3, 251);
  const beds = fbm(u, v + warp * 0.12, 3, 14, 4, 257);
  const ridge = 1 - Math.abs(fbm(u, v, 5, 6, 5, 263) * 2 - 1);
  const grit = fbm(u, v, 80, 80, 2, 269);
  const split = Math.max(0, ridge - 0.9) * 10;
  out.tone = 0.55 + beds * 0.35 + grit * 0.16 - split * 0.3;
  out.height = beds * 0.55 + (1 - split) * 0.3 + grit * 0.15;
  out.rough = 0.86 + grit * 0.12;
  // Lichen, in blotches.
  out.accent = Math.min(1, Math.max(0, (fbm(u, v, 7, 7, 4, 271) - 0.6) * 5)) * 0.6;
}

/** Bark: ridges running along u, broken into plates. */
export function barkSurface(u: number, v: number, out: SurfacePoint): void {
  const wander = (fbm(u, v, 3, 5, 3, 277) - 0.5) * 0.18;
  const ridge = Math.abs(((v + wander) * 9) % 1 - 0.5) * 2;
  const plates = fbm(u, v, 10, 22, 3, 281);
  const fine = fbm(u, v, 20, 120, 2, 283);
  const relief = Math.pow(ridge, 0.7) * 0.7 + plates * 0.3;
  out.tone = 0.36 + relief * 0.44 + fine * 0.24;
  out.height = relief * 0.85 + fine * 0.15;
  out.rough = 0.95;
}

/** Roof tiles in courses, each one lying on the ends of the two below it. */
export function roofTileSurface(u: number, v: number, out: SurfacePoint): void {
  const courses = 5;
  const course = Math.floor(v * courses);
  const along = u * 6 + (course % 2) * 0.5;
  const tile = Math.floor(along) % 6;
  const fu = along - Math.floor(along);
  // Rows of a canvas run downwards, and a roof's do not.
  const up = 1 - (v * courses - course);
  const gap = inside(Math.min(fu, 1 - fu), 0.025, 0.03);
  const lip = Math.min(1, up / 0.07);
  const shade = hash(tile, course, 293);
  const grit = fbm(u, v, 60, 60, 3, 307);
  out.tone = (0.58 + shade * 0.24 + grit * 0.16) * (0.5 + 0.5 * gap) * (0.55 + 0.45 * lip);
  // Thickest at its bottom edge, where it stands on the one below.
  out.height = gap * lip * (1 - up * 0.6);
  out.rough = 0.8 + grit * 0.15;
  out.accent = Math.min(1, Math.max(0, (fbm(u, v, 6, 6, 4, 311) - 0.62) * 5)) * 0.4;
}

/** Boards side by side running along u, each its own piece of timber: a fence, a shed. */
export function boardSurface(u: number, v: number, out: SurfacePoint): void {
  const boards = 8;
  const board = Math.floor(v * boards);
  const across = v * boards - board;
  const shade = hash(board, 3, 313);
  woodSurface(u, (across * 0.14 + shade) % 1, out);
  const gap = Math.min(1, Math.min(across, 1 - across) / 0.035);
  // A knot or two.
  const ku = Math.abs(u - hash(board, 5, 317));
  const kv = Math.abs(across - 0.3 - 0.4 * hash(board, 7, 331)) * 0.12;
  const knot = Math.max(0, 1 - Math.hypot(ku, kv * 1.6) / 0.018);
  const weather = fbm(u, v, 3, 40, 3, 337);
  out.tone = out.tone * (0.72 + shade * 0.22 + weather * 0.16) * (0.25 + 0.75 * gap) * (1 - knot * 0.45);
  out.height = gap * 0.75 + out.height * 0.25;
  out.rough = 0.8 + weather * 0.15;
}

/** Gravel: a great many small stones. */
export function gravelSurface(u: number, v: number, out: SurfacePoint): void {
  const cells = 34;
  const cu = u * cells;
  const cv = v * cells;
  let nearest = 9;
  let shade = 0;
  for (let dv = -1; dv <= 1; dv += 1) {
    for (let du = -1; du <= 1; du += 1) {
      const iu = Math.floor(cu) + du;
      const iv = Math.floor(cv) + dv;
      const wu = (iu + cells) % cells;
      const wv = (iv + cells) % cells;
      const far = Math.hypot(iu + 0.2 + hash(wu, wv, 347) * 0.6 - cu, iv + 0.2 + hash(wu, wv, 349) * 0.6 - cv);
      if (far < nearest) {
        nearest = far;
        shade = hash(wu, wv, 353);
      }
    }
  }
  const dome = Math.max(0, 1 - (nearest / 0.62) ** 2);
  out.tone = 0.42 + dome * 0.24 + shade * 0.34;
  out.height = Math.sqrt(dome);
  out.rough = 0.88;
}

/** Sand, and with a paler tint old snow: ripples and grains. */
export function sandSurface(u: number, v: number, out: SurfacePoint): void {
  const drift = fbm(u, v, 4, 7, 3, 359);
  const grains = noise(u * 190, v * 190, 190, 367);
  out.tone = 0.84 + drift * 0.1 + (grains - 0.5) * 0.1;
  out.height = drift * 0.8 + grains * 0.2;
  out.rough = 0.95;
}

/** Roofing felt: strips a metre wide with a lap at each edge, and grit all over. */
export function feltSurface(u: number, v: number, out: SurfacePoint): void {
  const lap = Math.min(1, Math.abs(((v * 2) % 1) - 0.5) < 0.485 ? 1 : 0.3);
  const grit = noise(u * 180, v * 180, 180, 373);
  const stain = fbm(u, v, 3, 3, 4, 379);
  out.tone = (0.66 + stain * 0.26 + (grit - 0.5) * 0.18) * (0.6 + 0.4 * lap);
  out.height = grit * 0.35 + lap * 0.5;
  out.rough = 0.92;
}

/** A woven rug: a field, a border and a row of diamonds. Returns an sRGB colour texture for UVs 0..1. */
export function rugTexture(field: string, border: string, accent: string, light: string): THREE.Texture {
  const width = 512;
  const height = 384;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = border;
  context.fillRect(0, 0, width, height);
  context.fillStyle = light;
  context.fillRect(18, 18, width - 36, height - 36);
  context.fillStyle = field;
  context.fillRect(28, 28, width - 56, height - 56);
  context.strokeStyle = accent;
  context.lineWidth = 5;
  context.strokeRect(44, 44, width - 88, height - 88);
  const diamond = (cx: number, cy: number, rx: number, ry: number, colour: string): void => {
    context.fillStyle = colour;
    context.beginPath();
    context.moveTo(cx, cy - ry);
    context.lineTo(cx + rx, cy);
    context.lineTo(cx, cy + ry);
    context.lineTo(cx - rx, cy);
    context.closePath();
    context.fill();
  };
  for (let index = 0; index < 5; index += 1) {
    const cx = 96 + index * 80;
    diamond(cx, height / 2, 34, 78, accent);
    diamond(cx, height / 2, 24, 56, light);
    diamond(cx, height / 2, 12, 28, border);
  }
  for (let index = 0; index < 13; index += 1) {
    diamond(70 + index * 31, 66, 8, 10, light);
    diamond(70 + index * 31, height - 66, 8, 10, light);
  }
  // Tassels of noise so it does not look printed.
  const image = context.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const shade = 0.86 + hash(x, y, 13) * 0.2 + (y % 3 === 0 ? -0.05 : 0);
      const index = (y * width + x) * 4;
      image.data[index] = Math.min(255, (image.data[index] as number) * shade);
      image.data[index + 1] = Math.min(255, (image.data[index + 1] as number) * shade);
      image.data[index + 2] = Math.min(255, (image.data[index + 2] as number) * shade);
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
