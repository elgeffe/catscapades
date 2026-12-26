import type { V3 } from "../creature/sdf";
import { clamp01, fbm3, smoothstep } from "../core/math";
import { tone } from "./coats";
import type { Station } from "./plan";

/**
 * The birds, each as a page of measurements. Everything is a share of how
 * long the bird is from bill to tail, which is `long`, in metres; it stands
 * on y = 0 and looks along +z.
 */

export interface BirdSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly up: number;
  readonly ahead: number;
  /** How much of the spot is head, and how much neck. */
  readonly head: number;
  readonly neck: number;
}

type Tone = readonly [number, number, number];

export interface WingPlan {
  /** Where it is hinged. */
  readonly shoulder: V3;
  /** Folded: how long it is, and how deep down the bird's side. */
  readonly length: number;
  readonly depth: number;
  /** Open: from the shoulder to the tip, and from front to back. */
  readonly span: number;
  readonly chord: number;
  /** 0 the tip is round, with the feathers spread like fingers; 1 it is a point. */
  readonly point: number;
  readonly covert: number;
  readonly second: number;
  readonly prime: number;
  readonly edge: number;
  /** Dark bars across the folded wing, or a patch of one colour in it. */
  readonly bars?: number;
  readonly patch?: number;
}

export interface BirdPlan {
  readonly name: string;
  readonly long: number;
  readonly down: number;
  readonly trunk: readonly Station[];
  readonly neck: readonly Station[];
  readonly head: { readonly at: readonly [number, number]; readonly size: V3 };
  readonly bill: { readonly at: readonly [number, number]; readonly length: number; readonly wide: number; readonly deep: number; readonly shape: "cone" | "hook" | "flat"; /** How far the end of a hooked one comes down, in depths of the bill. */ readonly hook?: number; readonly colour: number; readonly tip?: number };
  readonly eye: { readonly at: V3; readonly size: number; readonly iris: number; readonly rim?: number };
  readonly leg: { readonly x: number; readonly hip: readonly [number, number]; readonly heel: readonly [number, number]; readonly toe: number; readonly thick: number; readonly colour: number; readonly webbed?: boolean };
  readonly tail?: { readonly at: readonly [number, number]; readonly length: number; readonly wide: number; readonly tilt: number; readonly count: number; readonly colour: number; readonly end: number };
  readonly wing?: WingPlan;
  readonly paint: (spot: BirdSpot, out: { r: number; g: number; b: number }) => void;
  /** Walks with its head going back and forth, or hops; and rolls from side to side as it goes. */
  readonly gait: "hop" | "walk" | "waddle";
}

type Ink = { r: number; g: number; b: number };
const lay = (out: Ink, over: Tone, amount: number): void => {
  const a = clamp01(amount);
  out.r += (over[0] - out.r) * a;
  out.g += (over[1] - out.g) * a;
  out.b += (over[2] - out.b) * a;
};
const speck = (spot: BirdSpot, size: number, seed = 1): number => fbm3(spot.x * size, spot.y * size, spot.z * size, 2, seed);

const robin: BirdPlan = {
  name: "robin", long: 0.165, down: 0.05,
  trunk: [[0.36, -0.27, 0.05, 0.045], [0.37, -0.12, 0.125, 0.12], [0.385, 0.04, 0.155, 0.158], [0.425, 0.15, 0.12, 0.13]],
  neck: [[0.45, 0.11, 0.115, 0.12], [0.56, 0.18, 0.098, 0.1]],
  head: { at: [0.595, 0.195], size: [0.1, 0.097, 0.112] },
  bill: { at: [0.59, 0.295], length: 0.105, wide: 0.022, deep: 0.02, shape: "cone", colour: 0x3a2d22 },
  eye: { at: [0.0755, 0.612, 0.255], size: 0.0205, iris: 0x1c120a, rim: 0x2a1c12 },
  leg: { x: 0.055, hip: [0.27, 0.0], heel: [0.15, -0.045], toe: 0.05, thick: 0.0095, colour: 0x5a4030 },
  tail: { at: [0.365, -0.26], length: 0.33, wide: 0.08, tilt: 0.06, count: 8, colour: 0x5a432e, end: 0x4a3524 },
  wing: { shoulder: [0.13, 0.44, 0.12], length: 0.5, depth: 0.2, span: 0.78, chord: 0.36, point: 0.35, covert: 0x7a5f43, second: 0x634a33, prime: 0x4c3827, edge: 0x9a7d5a },
  paint: (spot, out) => {
    lay(out, tone(0x7a5f42), 1);
    lay(out, tone(0xe6dccb), smoothstep(0.15, -0.35, spot.up - spot.ahead * 0.2) * smoothstep(0.52, 0.44, spot.y));
    // The red runs from the brow down over the breast, with a grey edge to it.
    const bib = smoothstep(-0.25, 0.25, spot.ahead - spot.up * 0.35 + (spot.head - 0.5) * 0.1) * smoothstep(0.34, 0.4, spot.y) * smoothstep(0.0, 0.07, spot.z);
    lay(out, tone(0x9a978c), smoothstep(-0.45, -0.1, spot.ahead - spot.up * 0.35) * smoothstep(0.4, 0.46, spot.y) * smoothstep(0.02, 0.09, spot.z) * 0.8);
    lay(out, tone(0xc9551f), bib);
    const s = 0.88 + 0.24 * speck(spot, 30);
    out.r *= s; out.g *= s; out.b *= s;
  },
  gait: "hop",
};

const pigeon: BirdPlan = {
  name: "pigeon", long: 0.3, down: 0.028,
  trunk: [[0.35, -0.31, 0.05, 0.04], [0.36, -0.16, 0.115, 0.105], [0.375, 0.03, 0.142, 0.15], [0.425, 0.15, 0.108, 0.125]],
  neck: [[0.46, 0.13, 0.095, 0.112], [0.58, 0.2, 0.058, 0.066], [0.655, 0.23, 0.046, 0.049]],
  head: { at: [0.685, 0.247], size: [0.046, 0.045, 0.056] },
  bill: { at: [0.678, 0.295], length: 0.072, wide: 0.013, deep: 0.013, shape: "cone", colour: 0x4a4440 },
  eye: { at: [0.037, 0.695, 0.262], size: 0.0135, iris: 0xd9621f, rim: 0x6b655f },
  leg: { x: 0.05, hip: [0.26, 0.01], heel: [0.13, -0.025], toe: 0.055, thick: 0.0105, colour: 0xb8443c },
  tail: { at: [0.355, -0.27], length: 0.3, wide: 0.1, tilt: -0.05, count: 10, colour: 0x8a929b, end: 0x33363c },
  wing: { shoulder: [0.115, 0.45, 0.13], length: 0.66, depth: 0.21, span: 1.05, chord: 0.36, point: 0.55, covert: 0xa3abb4, second: 0x9aa2ab, prime: 0x4c5159, edge: 0xb8bfc6, bars: 0x2a2c31 },
  paint: (spot, out) => {
    lay(out, tone(0x929aa4), 1);
    lay(out, tone(0x6b7480), spot.head * 0.9 + spot.neck * 0.5);
    // The neck shines green where it is turned one way and purple the other.
    const neck = smoothstep(0.42, 0.5, spot.y) * smoothstep(0.665, 0.62, spot.y);
    const turn = speck(spot, 12, 4) + spot.ahead * 0.25;
    lay(out, tone(0x2f7a5c), neck * smoothstep(0.35, 0.6, turn) * 0.8);
    lay(out, tone(0x7a4a86), neck * smoothstep(0.6, 0.8, turn) * 0.8);
  },
  gait: "walk",
};

const gull: BirdPlan = {
  name: "gull", long: 0.44, down: 0.024,
  trunk: [[0.375, -0.31, 0.045, 0.038], [0.38, -0.16, 0.1, 0.092], [0.39, 0.03, 0.124, 0.13], [0.43, 0.15, 0.096, 0.11]],
  neck: [[0.465, 0.13, 0.084, 0.096], [0.575, 0.2, 0.054, 0.06], [0.63, 0.225, 0.05, 0.05]],
  head: { at: [0.655, 0.25], size: [0.051, 0.049, 0.07] },
  bill: { at: [0.648, 0.31], length: 0.115, wide: 0.016, deep: 0.022, shape: "hook", hook: 0.3, colour: 0xe3b23a, tip: 0xd9843a },
  eye: { at: [0.0395, 0.668, 0.275], size: 0.0125, iris: 0xe9d98a, rim: 0xa8683a },
  leg: { x: 0.045, hip: [0.29, 0.0], heel: [0.165, -0.03], toe: 0.065, thick: 0.0095, colour: 0xd99a86, webbed: true },
  tail: { at: [0.375, -0.28], length: 0.2, wide: 0.09, tilt: 0, count: 10, colour: 0xf3f1ea, end: 0xf3f1ea },
  wing: { shoulder: [0.1, 0.455, 0.13], length: 0.74, depth: 0.18, span: 1.55, chord: 0.29, point: 0.85, covert: 0x9aa4ad, second: 0x9aa4ad, prime: 0x24262a, edge: 0xe6e8ea },
  paint: (spot, out) => {
    lay(out, tone(0xf4f2ec), 1);
    lay(out, tone(0x9aa4ad), smoothstep(0.55, 0.85, spot.up) * smoothstep(0.13, 0.05, spot.z) * smoothstep(-0.28, -0.2, spot.z) * (1 - spot.head) * (1 - spot.neck));
  },
  gait: "walk",
};

const duck: BirdPlan = {
  name: "duck", long: 0.44, down: 0.026,
  trunk: [[0.25, -0.33, 0.05, 0.04], [0.235, -0.18, 0.132, 0.105], [0.225, 0.02, 0.155, 0.128], [0.255, 0.17, 0.115, 0.112]],
  neck: [[0.29, 0.15, 0.085, 0.094], [0.41, 0.215, 0.05, 0.054], [0.49, 0.235, 0.044, 0.046]],
  head: { at: [0.522, 0.256], size: [0.05, 0.05, 0.068] },
  bill: { at: [0.51, 0.312], length: 0.115, wide: 0.027, deep: 0.017, shape: "flat", colour: 0xb8763a, tip: 0x6b4a2c },
  eye: { at: [0.0415, 0.536, 0.276], size: 0.0115, iris: 0x2a180c, rim: 0x3a2a1c },
  leg: { x: 0.055, hip: [0.13, 0.0], heel: [0.075, -0.035], toe: 0.075, thick: 0.0105, colour: 0xd97a2c, webbed: true },
  tail: { at: [0.26, -0.3], length: 0.15, wide: 0.1, tilt: 0.22, count: 9, colour: 0x9a7d58, end: 0xc9b38a },
  wing: { shoulder: [0.13, 0.3, 0.12], length: 0.5, depth: 0.17, span: 1.0, chord: 0.3, point: 0.7, covert: 0x7d6245, second: 0x6b5238, prime: 0x5a4a3a, edge: 0xc9ad80, patch: 0x3a4f9a },
  paint: (spot, out) => {
    lay(out, tone(0x9a7a54), 1);
    // Every feather has a dark middle, which close to is a brown scribble.
    lay(out, tone(0x4a3420), smoothstep(0.47, 0.62, fbm3(spot.x * 38, spot.y * 55, spot.z * 24, 2, 6)) * (1 - spot.head * 0.75) * 0.85);
    lay(out, tone(0xc9ae86), spot.head * smoothstep(0.545, 0.52, spot.y) * 0.6 + spot.neck * 0.25);
    lay(out, tone(0x4a3522), spot.head * smoothstep(0.55, 0.562, spot.y) * 0.8);
    lay(out, tone(0x4a3522), spot.head * smoothstep(0.01, 0.004, Math.abs(spot.y - 0.533)) * 0.8);
  },
  gait: "waddle",
};

const duckling: BirdPlan = {
  name: "duckling", long: 0.15, down: 0.075,
  trunk: [[0.29, -0.22, 0.08, 0.075], [0.275, -0.08, 0.165, 0.145], [0.28, 0.08, 0.158, 0.145]],
  neck: [[0.34, 0.08, 0.12, 0.12], [0.5, 0.14, 0.095, 0.098]],
  head: { at: [0.565, 0.165], size: [0.112, 0.108, 0.125] },
  bill: { at: [0.54, 0.275], length: 0.13, wide: 0.042, deep: 0.026, shape: "flat", colour: 0xc9884a, tip: 0x8a5a3a },
  eye: { at: [0.09, 0.592, 0.222], size: 0.022, iris: 0x120c08, rim: 0x4a3a1c },
  leg: { x: 0.075, hip: [0.18, 0.01], heel: [0.1, -0.04], toe: 0.11, thick: 0.018, colour: 0xc98a3a, webbed: true },
  paint: (spot, out) => {
    lay(out, tone(0xe6c84a), 1);
    lay(out, tone(0x6b5228), smoothstep(0.35, 0.8, spot.up) * (1 - spot.head) * smoothstep(0.42, 0.5, speck(spot, 7, 3) + 0.08) * 0.85);
    lay(out, tone(0x6b5228), spot.head * smoothstep(0.6, 0.64, spot.y - Math.max(0, spot.ahead) * 0.03) * 0.85);
    lay(out, tone(0x6b5228), spot.head * smoothstep(0.022, 0.01, Math.abs(spot.y - 0.585)) * smoothstep(0.05, 0.08, Math.abs(spot.x)) * 0.8);
  },
  gait: "waddle",
};

const parrot: BirdPlan = {
  name: "parrot", long: 0.36, down: 0.024,
  trunk: [[0.33, -0.19, 0.05, 0.05], [0.355, -0.1, 0.1, 0.1], [0.42, 0.01, 0.118, 0.13], [0.5, 0.08, 0.098, 0.112]],
  neck: [[0.53, 0.07, 0.09, 0.1], [0.62, 0.115, 0.075, 0.08]],
  head: { at: [0.665, 0.135], size: [0.074, 0.074, 0.086] },
  bill: { at: [0.66, 0.2], length: 0.1, wide: 0.03, deep: 0.05, shape: "hook", hook: 0.95, colour: 0x2c2d31 },
  eye: { at: [0.0585, 0.683, 0.178], size: 0.0155, iris: 0xd9a03a, rim: 0xe9e6dc },
  leg: { x: 0.045, hip: [0.25, -0.02], heel: [0.1, -0.03], toe: 0.045, thick: 0.013, colour: 0x6b6a68 },
  tail: { at: [0.33, -0.17], length: 0.48, wide: 0.065, tilt: -0.75, count: 8, colour: 0x2f7a3c, end: 0x2c5fa8 },
  wing: { shoulder: [0.1, 0.53, 0.05], length: 0.5, depth: 0.19, span: 0.95, chord: 0.33, point: 0.5, covert: 0x3f9a42, second: 0x2f7f3a, prime: 0x2a57a0, edge: 0x6bb85a, patch: 0xc93a2c },
  paint: (spot, out) => {
    lay(out, tone(0x3f9a42), 1);
    lay(out, tone(0x7ab84a), smoothstep(0.1, -0.5, spot.up) * 0.7);
    lay(out, tone(0xe3c23a), spot.head * smoothstep(0.05, -0.3, spot.up) + spot.head * smoothstep(0.7, 0.73, spot.y));
    lay(out, tone(0x4a9ac9), spot.head * smoothstep(0.5, 0.8, spot.ahead) * smoothstep(0.68, 0.7, spot.y));
  },
  gait: "walk",
};

const eagle: BirdPlan = {
  name: "eagle", long: 0.98, down: 0.026,
  trunk: [[0.4, -0.27, 0.06, 0.05], [0.4, -0.13, 0.115, 0.105], [0.41, 0.03, 0.132, 0.138], [0.45, 0.14, 0.1, 0.115]],
  neck: [[0.485, 0.12, 0.085, 0.096], [0.58, 0.18, 0.058, 0.062]],
  head: { at: [0.62, 0.205], size: [0.051, 0.048, 0.066] },
  bill: { at: [0.615, 0.258], length: 0.085, wide: 0.019, deep: 0.032, shape: "hook", hook: 0.55, colour: 0x3a3a3c, tip: 0x1c1c1e },
  eye: { at: [0.04, 0.63, 0.23], size: 0.0115, iris: 0xc98a2a, rim: 0x2a1c12 },
  leg: { x: 0.06, hip: [0.27, 0.0], heel: [0.11, -0.02], toe: 0.07, thick: 0.017, colour: 0xe3b23a },
  tail: { at: [0.4, -0.25], length: 0.33, wide: 0.12, tilt: 0, count: 12, colour: 0x4a3828, end: 0x2a1f16 },
  wing: { shoulder: [0.105, 0.47, 0.12], length: 0.62, depth: 0.2, span: 1.2, chord: 0.42, point: 0, covert: 0x5a4430, second: 0x443324, prime: 0x2a1f16, edge: 0x7d6245 },
  paint: (spot, out) => {
    lay(out, tone(0x4f3b28), 1);
    lay(out, tone(0xb08648), (spot.head + spot.neck * 0.8) * smoothstep(0.1, -0.4, spot.ahead));
    lay(out, tone(0x2f2318), smoothstep(0.5, 0.62, speck(spot, 28, 2)) * 0.5);
  },
  gait: "walk",
};

/** The same bird on shorter legs, by so much of its length. */
function lower(plan: BirdPlan, by: number): BirdPlan {
  const row = (stations: readonly Station[]): Station[] => stations.map(([y, z, w, h]) => [y - by, z, w, h]);
  const { head, bill, eye, leg, tail, wing } = plan;
  return {
    ...plan,
    trunk: row(plan.trunk),
    neck: row(plan.neck),
    head: { ...head, at: [head.at[0] - by, head.at[1]] },
    bill: { ...bill, at: [bill.at[0] - by, bill.at[1]] },
    eye: { ...eye, at: [eye.at[0], eye.at[1] - by, eye.at[2]] },
    leg: { ...leg, hip: [leg.hip[0] - by, leg.hip[1]], heel: [leg.heel[0] * 0.6, leg.heel[1]] },
    tail: tail && { ...tail, at: [tail.at[0] - by, tail.at[1]] },
    wing: wing && { ...wing, shoulder: [wing.shoulder[0], wing.shoulder[1] - by, wing.shoulder[2]] },
    paint: (spot, out) => plan.paint({ ...spot, y: spot.y + by }, out),
  };
}

export const BIRDS = { robin, pigeon: lower(pigeon, 0.03), gull: lower(gull, 0.05), duck, duckling, parrot: lower(parrot, 0.12), eagle: lower(eagle, 0.08) } as const;
export type BirdName = keyof typeof BIRDS;
