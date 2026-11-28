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

/** Evaluates `surface` over a square texture and returns tiling colour, normal and roughness maps. */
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
  const point: SurfacePoint = { height: 0, tone: 1, rough: 0.5 };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      point.height = 0;
      point.tone = 1;
      point.rough = 0.5;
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
      roughData.data[index * 4] = r;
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
