import * as THREE from "three";
import { Random } from "../core/math";
import type { Builder, SurfaceKind } from "./builder";
import { bush } from "./plants";
import { sign } from "./signs";

/**
 * Houses, from the outside.
 *
 * To anybody in the street a house is one solid wall with some sills to sit
 * on and a step at its door. Everything else here is for show: the holes
 * the windows are set back in, the frames, the curtains and the dark behind
 * them, the gutters, and a roof of tiles over the top.
 */

const WHITE = 0xf1ede3;
const DARK = 0x23252a;
const DOORS = [0x3f6a5a, 0x7a3430, 0x2f4a68, 0x4a4038, 0xb58a35] as const;
const CURTAINS = [0xe9e1d0, 0xb9695a, 0x7f94a6, 0xd6b978, 0x93a58a] as const;

export interface ShopFront {
  readonly from: number;
  readonly to: number;
  readonly name: string;
  readonly tint: number;
  readonly ink?: number;
}

export interface FacadeOptions {
  /** Windows on the ground floor, as stretches along the wall: each has a sill a cat can sit on, on the side people look at. */
  readonly windows?: readonly (readonly [number, number])[];
  /** Doors, as where the middle of each is along the wall. They are shut. */
  readonly doors?: readonly number[];
  /** Which side of the wall is looked at: 1 the positive side, -1 the negative. */
  readonly face: 1 | -1;
  readonly tint?: number;
  /** How high the wall goes. Two floors, if left out. */
  readonly height?: number;
  /** Bricks unless told otherwise. */
  readonly kind?: "brick" | "stucco";
  /** Shops along the ground floor: a window, a door and a name over them, flat against the wall. */
  readonly shops?: readonly ShopFront[];
  /** What share of the windows have a light on in them, 0..1. */
  readonly lit?: number;
  /** No upper windows over a stretch that something else is built against. */
  readonly blank?: readonly (readonly [number, number])[];
  /** Leaves the roof off, where it would only be in the way. */
  readonly flat?: boolean;
  /** Boxes of flowers on some of the upper sills. */
  readonly boxes?: boolean;
}

interface Hole {
  readonly u0: number;
  readonly u1: number;
  readonly y0: number;
  readonly y1: number;
}

/** A tile roof: two slopes and the ends of them. `u` runs along the ridge, `w` from the front eaves back. */
function pitched(b: Builder, x: boolean, from: number, to: number, front: number, back: number, eaves: number, rise: number, tint: number, gable: number, gableKind: SurfaceKind): void {
  const ridge = (front + back) / 2;
  const at = (u: number, y: number, w: number): THREE.Vector3 => (x ? new THREE.Vector3(u, y, w) : new THREE.Vector3(w, y, u));
  const slope = Math.hypot(rise, ridge - front);
  const over = 0.12;
  for (const eave of [front, back]) {
    const outward = Math.sign(eave - ridge);
    const low = at(from - over, eaves, eave + outward * 0.05);
    const lowEnd = at(to + over, eaves, eave + outward * 0.05);
    const high = at(from - over, eaves + rise, ridge);
    const highEnd = at(to + over, eaves + rise, ridge);
    const quad = new THREE.BufferGeometry();
    const corners = [low, lowEnd, highEnd, low, highEnd, high];
    const uvs: number[] = [];
    const long = (to - from + over * 2) / 1.5;
    const up = slope / 1.5;
    for (const [u, v] of [[0, 0], [long, 0], [long, up], [0, 0], [long, up], [0, up]] as const) uvs.push(u, v);
    // Wound to face up, whichever way the slope goes.
    const normal = new THREE.Vector3().subVectors(lowEnd, low).cross(new THREE.Vector3().subVectors(highEnd, low));
    const order = normal.y > 0 ? [0, 1, 2, 3, 4, 5] : [0, 2, 1, 3, 5, 4];
    quad.setAttribute("position", new THREE.Float32BufferAttribute(order.flatMap((index) => (corners[index] as THREE.Vector3).toArray()), 3));
    quad.setAttribute("uv", new THREE.Float32BufferAttribute(order.flatMap((index) => [uvs[index * 2] as number, uvs[index * 2 + 1] as number]), 2));
    quad.computeVertexNormals();
    b.shape("rooftile", tint, quad, new THREE.Matrix4(), false);
  }
  // The ridge, and the triangle of wall at each end.
  const cap = new THREE.CylinderGeometry(0.09, 0.09, to - from + over * 2, 8);
  b.shape("matte", new THREE.Color(tint).multiplyScalar(0.8).getHex(), cap, new THREE.Matrix4().compose(at((from + to) / 2, eaves + rise + 0.01, ridge), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), x ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)), new THREE.Vector3(1, 1, 1)), false);
  for (const end of [from, to]) {
    const corners = [at(end, eaves - 0.3, front), at(end, eaves - 0.3, back), at(end, eaves + rise, ridge)];
    const wall = new THREE.BufferGeometry();
    const both = [0, 1, 2, 0, 2, 1].map((index) => corners[index] as THREE.Vector3);
    wall.setAttribute("position", new THREE.Float32BufferAttribute(both.flatMap((corner) => corner.toArray()), 3));
    wall.setAttribute("uv", new THREE.Float32BufferAttribute(both.flatMap((corner) => [(x ? corner.z : corner.x) / 0.9, corner.y / 0.9]), 2));
    wall.computeVertexNormals();
    b.shape(gableKind, gable, wall, new THREE.Matrix4(), false);
  }
}

/**
 * The outside of a house, from the outside: a wall along one axis with shut
 * doors, windows with sills, and an upper floor nobody can get to. It is
 * described in the world's frame.
 */
export function facade(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, options: FacadeOptions): void {
  b.at(0, 0, 0, 0);
  const height = options.height ?? 5.2;
  const tint = options.tint ?? 0xb27a64;
  const wall: SurfaceKind = options.kind ?? "brick";
  const side = options.face;
  const thick = 0.3;
  const x = along === "x";
  const mid = (from + to) / 2;
  const length = to - from;
  const random = new Random(Math.round(fixed * 91 + from * 37 + 4000));
  /** A piece of it: `u` along the wall, `w` out from its face. */
  const piece = (kind: SurfaceKind, colour: number, u: number, y: number, w: number, su: number, sy: number, sw: number, collide: "ground" | "obstacle" | false = false, round = 0): void => {
    const across = fixed + side * w;
    if (x) b.box(kind, colour, [u, y, across], [su, sy, sw], { collide, grain: su > sy ? "x" : "y", round });
    else b.box(kind, colour, [across, y, u], [sw, sy, su], { collide, grain: su > sy ? "z" : "y", round });
  };
  // The wall is one solid thing: it shuts out the light and the camera, and nothing stands on top of it.
  if (x) b.solid([mid, height / 2, fixed - (side * thick) / 2], [length, height, thick]);
  else b.solid([fixed - (side * thick) / 2, height / 2, mid], [thick, height, length]);
  // The sills and the steps are the only other things there are to stand on.
  for (const [a, c] of options.windows ?? []) piece(wall === "brick" ? "stucco" : "wood", wall === "brick" ? 0xcfc5b2 : WHITE, (a + c) / 2, 0.98, 0.11, c - a + 0.12, 0.04, 0.22, "ground", 0.008);
  for (const centre of options.doors ?? []) piece("stucco", 0xb9b0a0, centre, 0.03, 0.2, 1.1, 0.06, 0.4, "ground", 0.01);
  if (!b.visual) return;

  // ---- where the holes are -------------------------------------------------------------------------
  const holes: Hole[] = [];
  const taken: (readonly [number, number])[] = [];
  const windows: { hole: Hole; upper: boolean }[] = [];
  const window = (u0: number, u1: number, y0: number, y1: number, upper: boolean): void => {
    const hole = { u0, u1, y0, y1 };
    holes.push(hole);
    windows.push({ hole, upper });
  };
  const floors: number[] = [];
  for (let sill = 3.3; sill + 1.1 < height - 0.35; sill += 2.35) floors.push(sill);
  for (const [a, c] of options.windows ?? []) {
    window(a, c, 1.0, 2.05, false);
    for (const sill of floors) window(a, c, sill, sill + 1.1, true);
    taken.push([a, c]);
  }
  for (const centre of options.doors ?? []) holes.push({ u0: centre - 0.46, u1: centre + 0.46, y0: 0.06, y1: 2.42 });
  // The rest of the upper floor has windows too, wherever there is room for one.
  const busy = [...taken, ...(options.blank ?? [])].sort((p, q) => p[0] - q[0]);
  let start = from + 0.5;
  for (const [a, c] of [...busy, [to - 0.5, to - 0.5] as const]) {
    const room = a - start;
    const many = Math.floor((room - 0.2) / 2.3);
    for (let index = 0; index < many; index += 1) {
      const centre = start + (room * (index + 0.5)) / many;
      for (const sill of floors) window(centre - 0.5, centre + 0.5, sill, sill + 1.1, true);
    }
    start = Math.max(start, c);
  }

  // ---- the wall, in as many pieces as it takes to go round them ------------------------------------------
  const cuts = [...new Set([from, to, ...holes.flatMap((hole) => [hole.u0, hole.u1])])].sort((p, q) => p - q);
  for (let index = 0; index + 1 < cuts.length; index += 1) {
    const u0 = cuts[index] as number;
    const u1 = cuts[index + 1] as number;
    if (u1 - u0 < 1e-4) continue;
    const here = holes.filter((hole) => hole.u0 < u1 - 1e-4 && hole.u1 > u0 + 1e-4).sort((p, q) => p.y0 - q.y0);
    let y = 0;
    for (const hole of [...here, { y0: height, y1: height }]) {
      if (hole.y0 - y > 1e-4) piece(wall, tint, (u0 + u1) / 2, (y + hole.y0) / 2, -thick / 2, u1 - u0, hole.y0 - y, thick);
      y = Math.max(y, hole.y1);
    }
  }
  // And the rest of the house behind it, which is only there to be seen past the end of.
  piece(wall, tint, mid, height / 2, -thick - 3, length, height, 6);
  // A plinth along the bottom, a course of stone between the floors, and one under the eaves.
  const trim = wall === "brick" ? 0xc9bda8 : 0xe9e2d2;
  const stops = (options.doors ?? []).map((centre) => [centre - 0.6, centre + 0.6] as const);
  const runs = (skip: readonly (readonly [number, number])[], each: (a: number, c: number) => void): void => {
    let a = from;
    for (const [p, q] of [...skip].sort((left, right) => left[0] - right[0])) {
      if (p > a) each(a, p);
      a = Math.max(a, q);
    }
    if (a < to) each(a, to);
  };
  runs([...stops, ...(options.shops ?? []).map((shop) => [shop.from, shop.to] as const)], (a, c) => piece("stucco", new THREE.Color(tint).multiplyScalar(0.72).getHex(), (a + c) / 2, 0.13, 0.008, c - a, 0.26, 0.016));
  if (height > 4) piece("stucco", trim, mid, 2.86, 0.014, length, 0.11, 0.028);
  piece("stucco", trim, mid, height - 0.09, 0.03, length, 0.18, 0.06);

  // ---- windows -----------------------------------------------------------------------------------------
  for (const { hole, upper } of windows) {
    const { u0, u1, y0, y1 } = hole;
    const cu = (u0 + u1) / 2;
    const cy = (y0 + y1) / 2;
    const wide = u1 - u0;
    const tall = y1 - y0;
    const lit = random.chance(options.lit ?? 0);
    piece(lit ? "glow" : "matte", lit ? random.pick([0xf2b866, 0xe0a050, 0xf6cf92]) : DARK, cu, cy, -0.292, wide, tall, 0.01);
    // Curtains, drawn back, or a blind part of the way down.
    const cloth = random.pick(CURTAINS);
    if (random.chance(0.75)) {
      const drawn = random.range(0.16, 0.3) * wide;
      for (const edge of [-1, 1]) {
        for (let fold = 0; fold < 3; fold += 1) piece("fabric", cloth, cu + edge * (wide / 2 - (drawn * (fold + 0.5)) / 3), cy, -0.21 - (fold % 2) * 0.02, drawn / 3 + 0.01, tall, 0.03, false, 0.012);
      }
    } else piece("fabric", cloth, cu, y1 - tall * 0.2, -0.2, wide, tall * random.range(0.25, 0.5), 0.02);
    piece("pane", 0x8fa6b4, cu, cy, -0.12, wide, tall, 0.006);
    // The frame: two sashes, one up behind the other, with a bar down the middle.
    const bar = 0.05;
    for (const edge of [-1, 1]) piece("wood", WHITE, cu + edge * (wide / 2 - bar / 2), cy, -0.1, bar, tall, 0.07);
    for (const y of [y0 + bar / 2, y1 - bar / 2]) piece("wood", WHITE, cu, y, -0.1, wide, bar, 0.07);
    piece("wood", WHITE, cu, cy, -0.09, wide, 0.045, 0.05);
    const bars = Math.max(1, Math.round(wide / 0.55) - 1);
    for (let index = 1; index <= bars; index += 1) piece("wood", WHITE, u0 + (wide * index) / (bars + 1), cy, -0.1, 0.024, tall, 0.035);
    // A lintel over it, and for the ones nobody can get to, a sill under.
    piece("stucco", trim, cu, y1 + 0.075, 0.006, wide + 0.24, 0.15, 0.03);
    if (upper) {
      piece("stucco", trim, cu, y0 - 0.03, 0.03, wide + 0.16, 0.06, 0.14);
      if (options.boxes && random.chance(0.45)) {
        piece("wood", 0x7a5a42, cu, y0 + 0.08, 0.09, wide * 0.86, 0.15, 0.16);
        const place = b.toWorld(x ? [cu, y0 + 0.13, fixed + side * 0.1] : [fixed + side * 0.1, y0 + 0.13, cu]);
        for (let clump = -1; clump <= 1; clump += 1) {
          const shift = clump * wide * 0.28;
          bush(b, place.x + (x ? shift : 0), place.y, place.z + (x ? 0 : shift), 0.15, 0.16, 0x6a9a4a, "small", 0.1);
          for (let bloom = 0; bloom < 5; bloom += 1) {
            const du = shift + random.signed() * 0.13;
            const out = random.range(0.0, 0.14);
            piece("matte", clump === 0 ? 0xe05a6a : 0xf3d9e0, cu + du, y0 + 0.2 + random.next() * 0.1, 0.08 + out, 0.035, 0.035, 0.035, false, 0.015);
          }
        }
      }
    }
  }

  // ---- doors -------------------------------------------------------------------------------------------
  for (const centre of options.doors ?? []) {
    const paint = DOORS[Math.floor(random.next() * DOORS.length)] as number;
    piece("wood", paint, centre, 1.05, -0.1, 0.84, 1.98, 0.05);
    for (const [du, y, wide, tall] of [[-0.2, 1.52, 0.27, 0.78], [0.2, 1.52, 0.27, 0.78], [-0.2, 0.6, 0.27, 0.58], [0.2, 0.6, 0.27, 0.58]] as const) {
      piece("wood", new THREE.Color(paint).multiplyScalar(0.72).getHex(), centre + du, y, -0.074, wide, tall, 0.004);
      piece("wood", paint, centre + du, y, -0.07, wide - 0.07, tall - 0.07, 0.016, false, 0.006);
    }
    // A light over the door, and the frame round both.
    piece("matte", (options.lit ?? 0) > 0 ? 0xc99a55 : DARK, centre, 2.24, -0.2, 0.84, 0.28, 0.01);
    piece("pane", 0x9fb0b8, centre, 2.24, -0.1, 0.84, 0.28, 0.006);
    piece("wood", WHITE, centre, 2.07, -0.07, 0.92, 0.07, 0.1);
    for (const edge of [-1, 1]) piece("wood", WHITE, centre + edge * 0.44, 1.24, -0.07, 0.05, 2.36, 0.1);
    piece("wood", WHITE, centre, 2.4, -0.07, 0.92, 0.05, 0.1);
    for (const edge of [-1, 1]) piece("stucco", trim, centre + edge * 0.53, 1.24, 0.014, 0.13, 2.48, 0.04);
    piece("stucco", trim, centre, 2.54, 0.03, 1.26, 0.14, 0.09);
    piece("metal", 0xb99a5a, centre + 0.34, 1.06, -0.05, 0.035, 0.12, 0.05, false, 0.012);
    piece("metal", 0xb99a5a, centre, 1.02, -0.066, 0.24, 0.055, 0.012, false, 0.004);
    piece("metal", 0xb99a5a, centre, 1.46, -0.055, 0.05, 0.11, 0.035, false, 0.012);
    // The flap it came out of.
    piece("plastic", 0x2c2d31, centre - 0.2, 0.2, -0.06, 0.2, 0.22, 0.03, false, 0.01);
  }

  // ---- shops -------------------------------------------------------------------------------------------
  for (const shop of options.shops ?? []) {
    const wide = shop.to - shop.from;
    const cu = (shop.from + shop.to) / 2;
    const deep = new THREE.Color(shop.tint).multiplyScalar(0.7).getHex();
    const lit = (options.lit ?? 0) > 0;
    // The boards under the glass, the glass, and the door at the end of it. All of it stands out no further than a finger.
    const glass = wide - 1.3;
    const gu = shop.from + 0.1 + glass / 2;
    piece("wood", shop.tint, cu, 0.34, 0.02, wide, 0.68, 0.04);
    for (let panel = 0; panel < Math.max(1, Math.round(glass / 0.8)); panel += 1) {
      const each = glass / Math.max(1, Math.round(glass / 0.8));
      piece("wood", deep, shop.from + 0.1 + each * (panel + 0.5), 0.36, 0.042, each - 0.14, 0.44, 0.006);
    }
    piece(lit ? "glow" : "matte", lit ? 0xe8b06a : 0x2a2826, gu, 1.55, 0.006, glass, 1.74, 0.008);
    // What is on show in it.
    for (let thing = 0; thing < glass / 0.24; thing += 1) {
      const size = random.range(0.09, 0.2);
      piece("matte", new THREE.Color().setHSL(random.next(), 0.35, 0.5).getHex(), shop.from + 0.24 + thing * 0.24, 0.72 + size / 2 + (thing % 3 === 0 ? 0.5 : 0), 0.013, size * 0.8, size, 0.006);
    }
    piece("wood", 0x8a6a4a, gu, 1.2, 0.014, glass, 0.03, 0.008);
    piece("pane", 0x8fa6b4, gu, 1.55, 0.024, glass, 1.74, 0.004);
    const lights = Math.max(1, Math.round(glass / 1.1));
    for (let index = 0; index <= lights; index += 1) piece("wood", shop.tint, shop.from + 0.1 + (glass * index) / lights, 1.55, 0.03, 0.06, 1.8, 0.05);
    piece("wood", shop.tint, gu, 2.1, 0.03, glass, 0.045, 0.04);
    piece("wood", shop.tint, gu, 0.7, 0.035, glass + 0.1, 0.06, 0.07);
    const du = shop.to - 0.62;
    piece("wood", shop.tint, du, 1.22, 0.012, 1.0, 2.44, 0.024);
    piece("wood", deep, du, 1.05, 0.03, 0.84, 2.06, 0.016);
    piece(lit ? "glow" : "matte", lit ? 0xd99a55 : 0x2a2826, du, 1.38, 0.041, 0.6, 1.16, 0.004);
    piece("pane", 0x8fa6b4, du, 1.38, 0.045, 0.6, 1.16, 0.004);
    piece("metal", 0xb99a5a, du - 0.34, 1.05, 0.055, 0.03, 0.2, 0.03, false, 0.01);
    // Its name, over the top, between two brackets.
    piece("wood", shop.tint, cu, 2.62, 0.035, wide, 0.38, 0.07);
    piece("wood", deep, cu, 2.83, 0.06, wide + 0.06, 0.06, 0.12);
    for (const edge of [-1, 1]) piece("wood", deep, cu + edge * (wide / 2 - 0.04), 2.6, 0.05, 0.09, 0.44, 0.1);
    const across = fixed + side * 0.074;
    sign(b, shop.name, x ? [cu, 2.62, across] : [across, 2.62, cu], wide - 0.3, 0.27, { paper: shop.tint, ink: shop.ink ?? 0xf6ecd6, font: "serif" }, x ? (side > 0 ? 0 : Math.PI) : side > 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  // ---- the top of it ---------------------------------------------------------------------------------------
  const tiles = random.pick([0x8f5a48, 0x6a6468, 0x9a6650]);
  if (options.flat) {
    piece("felt", 0x6a6668, mid, height + 0.1, -thick / 2 - 2.9, length + 0.1, 0.2, thick + 6.1);
    return;
  }
  // Under the tiles is still the slab that was always there: it is what keeps the light out of the house.
  piece("matte", 0x4a4648, mid, height + 0.03, -thick / 2 - 2.9, length + 0.05, 0.08, thick + 6.2);
  const front = fixed + side * 0.3;
  const back = fixed - side * 6.5;
  pitched(b, x, from, to, front, back, height + 0.02, 2.5, tiles, tint, wall);
  // A gutter along the eaves, and the pipe that takes the rain down from the end of it.
  const gutter = new THREE.CylinderGeometry(0.06, 0.06, length + 0.2, 8, 1);
  const lay = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), x ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)));
  b.shape("plastic", 0x3a3c40, gutter, lay.setPosition(x ? mid : fixed + side * 0.36, height - 0.0, x ? fixed + side * 0.36 : mid));
  for (const end of length > 9 ? [from + 0.35, to - 0.35] : [to - 0.35]) {
    const spot = [fixed + side * 0.05, end] as const;
    b.cylinder("plastic", 0x3a3c40, x ? [end, height / 2, spot[0]] : [spot[0], height / 2, end], 0.036, height, { collide: false, segments: 8 });
  }
  // Chimneys, on the ridge.
  for (let stack = 0; stack < Math.max(1, Math.round(length / 9)); stack += 1) {
    const u = from + (length * (stack + 0.5)) / Math.max(1, Math.round(length / 9)) + random.signed() * 1.2;
    const w = (front + back) / 2;
    const place = (y: number, du = 0): readonly [number, number, number] => (x ? [u + du, y, w] : [w, y, u + du]);
    b.box("brick", 0x9a5f4a, place(height + 2.9), [0.8, 1.6, 0.6], { collide: false, shadow: false });
    b.box("stucco", trim, place(height + 3.72), [0.9, 0.09, 0.7], { collide: false, shadow: false });
    for (const pot of [-0.2, 0.2]) b.cylinder("ceramic", 0xb5654a, place(height + 3.93, pot), 0.08, 0.34, { collide: false, shadow: false, radiusTop: 0.1, segments: 10 });
  }
}

/** A house a long way off, with nothing solid about it: walls, some windows, a roof and a chimney. */
export function farHouse(b: Builder, x: number, z: number, width: number, height: number, depth: number, tint: number, options: { readonly kind?: "brick" | "stucco"; readonly ground?: number; readonly flat?: boolean; readonly lit?: number } = {}): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const ground = options.ground ?? 0;
  const random = new Random(Math.round(x * 71 + z * 133 + 6000));
  const kind = options.kind ?? "brick";
  b.box(kind, tint, [x, ground + height / 2, z], [width, height, depth], { collide: false, shadow: false });
  for (let sill = ground + 1; sill + 1.3 < ground + height; sill += 2.5) {
    for (const [span, reach, turned] of [[width, depth, false], [depth, width, true]] as const) {
      const many = Math.max(1, Math.floor(span / 2.2));
      for (let index = 0; index < many; index += 1) {
        const u = -span / 2 + (span * (index + 0.5)) / many;
        for (const face of [-1, 1]) {
          const put = (surface: SurfaceKind, colour: number, wide: number, tall: number, out: number): void => {
            const w = face * (reach / 2 + out);
            b.box(surface, colour, turned ? [x + w, sill + 0.6, z + u] : [x + u, sill + 0.6, z + w], turned ? [0.03, tall, wide] : [wide, tall, 0.03], { collide: false, shadow: false });
          };
          put("wood", WHITE, 1.02, 1.32, 0);
          const lit = random.chance(options.lit ?? 0);
          put(lit ? "glow" : "ceramic", lit ? 0xe0a050 : 0x2c3640, 0.86, 1.16, 0.01);
          put("wood", WHITE, 0.86, 0.05, 0.02);
          put("wood", WHITE, 0.05, 1.16, 0.02);
        }
      }
    }
  }
  if (options.flat) {
    b.box("felt", 0x7a7672, [x, ground + height + 0.05, z], [width + 0.2, 0.1, depth + 0.2], { collide: false, shadow: false });
    return;
  }
  const across = width >= depth;
  const tiles = random.pick([0x8f5a48, 0x6a6468, 0x9a6650]);
  if (across) pitched(b, true, x - width / 2, x + width / 2, z + depth / 2 + 0.3, z - depth / 2 - 0.3, ground + height, depth * 0.42, tiles, tint, kind);
  else pitched(b, false, z - depth / 2, z + depth / 2, x + width / 2 + 0.3, x - width / 2 - 0.3, ground + height, width * 0.42, tiles, tint, kind);
  b.box("brick", 0x9a5f4a, [x + (across ? width * 0.28 : 0), ground + height + Math.min(width, depth) * 0.42 + 0.4, z + (across ? 0 : depth * 0.28)], [0.8, 1.4, 0.6], { collide: false, shadow: false });
}
