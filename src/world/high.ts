import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import { zone, type Level, type Post, type PropPlacement } from "./level";
import { limb } from "./plants";
import { sign } from "./signs";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The high country: the last of the mountain trail, from the trees to the
 * ranger station at the lookout, in the afternoon going on evening.
 *
 * It goes up northwards in shelves. The trees are at the bottom, with a
 * stream along the top of them. Above the stream is the open meadow, where
 * the marmots live and the big bird hunts, with a few low bushes to get
 * under. Then a rocky shelf where the goats stand, then the old snow, then
 * the lookout, with the ranger station on it. Each shelf is a jump up from
 * the last by way of a boulder at its foot. The east side of the upper
 * shelves is a long way down, and a cat that goes over is fetched back up.
 *
 * South is -z. This file is the only one that knows where things are here.
 */

const WEST = -8;
const EAST = 8;
/** Where the shelves above the meadow end on the east: past it, there is nothing. */
const CLIFF = 6;
const SOUTH = -11;
/** The shelves: where each starts going north, and how high its top is. */
const STREAM = [-4.6, -3.6] as const;
const MEADOW = -3.6;
const ROCKS = 4;
const SNOW = 8;
const LOOKOUT = 11;
const NORTH = 15;
export const HEIGHTS = { meadow: 0, rocks: 1.0, snow: 2.0, lookout: 2.8 } as const;
const BED = -0.5;
/** The bushes on the open ground, which a cat can get in under. */
export const BUSHES: readonly (readonly [number, number, number])[] = [
  [-5.2, -1.2, 0],
  [1.2, -2.2, 0],
  [5.2, -0.4, 0],
  [-1.6, 1.6, 0],
  [3.4, 2.8, 0],
  [-5.4, 5.6, HEIGHTS.rocks],
  [3.6, 6.0, HEIGHTS.rocks],
];

/** Old snow: a drift with an edge that has melted back unevenly, thick in the middle. */
function snow(b: Builder, x: number, y: number, z: number, wide: number, deep: number): void {
  const rings = 7;
  const around = 40;
  const points: number[] = [];
  const faces: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    for (let step = 0; step < around; step += 1) {
      const angle = (step / around) * Math.PI * 2;
      const far = 1 + 0.13 * Math.sin(angle * 3 + x) + 0.09 * Math.sin(angle * 5 + z) + 0.04 * Math.sin(angle * 11);
      points.push(Math.cos(angle) * far * wide * t, 0.028 * Math.sqrt(1 - t * t) * (1 + 0.3 * Math.sin(angle * 2 + t * 5)) + 0.002, Math.sin(angle) * far * deep * t);
    }
  }
  for (let ring = 0; ring < rings; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const a = ring * around + step;
      const c = ring * around + ((step + 1) % around);
      faces.push(a, c, a + around, c, c + around, a + around);
    }
  }
  const drift = new THREE.BufferGeometry();
  drift.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  drift.setIndex(faces);
  drift.computeVertexNormals();
  b.at(0, 0, 0, 0);
  b.shape("sand", 0xffffff, drift, new THREE.Matrix4().makeTranslation(x, y, z), false);
}

/** Juniper: low, dense, dark, and open underneath, where a cat can be out of sight. */
function thicket(b: Builder, x: number, y: number, z: number): void {
  b.at(0, 0, 0, 0);
  for (let stem = 0; stem < 5; stem += 1) {
    const angle = stem * 1.3 + x;
    b.shape("bark", 0x6a5444, limb([new THREE.Vector3(x + Math.cos(angle) * 0.05, y - 0.03, z + Math.sin(angle) * 0.05), new THREE.Vector3(x + Math.cos(angle) * 0.2, y + 0.2, z + Math.sin(angle) * 0.2), new THREE.Vector3(x + Math.cos(angle) * 0.36, y + 0.42, z + Math.sin(angle) * 0.32)], 0.028, 0.012, 6, 5), new THREE.Matrix4());
  }
  for (const [dx, dy, dz, r, h, tint] of [[0, 0.24, 0, 0.6, 0.52, 0x5f7f4a], [0.34, 0.26, -0.2, 0.36, 0.42, 0x6f8f50], [-0.32, 0.22, 0.18, 0.38, 0.36, 0x577646]] as const) outdoors.bush(b, x + dx, y + dy, z + dz, r, h, tint, "small", 0.17);
}

/** What is only here to be seen: grass, stones, and the drop on the open side with a valley at the bottom of it. */
function dress(b: Builder): void {
  b.grass({ min: [WEST, SOUTH], max: [EAST, STREAM[0]], top: 0, height: 0.075, density: 220, tint: 0x6f8646, dry: 0xa89a5a, flowers: 0.8 });
  b.grass({ min: [WEST, MEADOW], max: [EAST, ROCKS], top: 0, height: 0.095, density: 300, tint: 0x86984e, dry: 0xc0ad66, flowers: 7 });
  b.grass({ min: [WEST, LOOKOUT], max: [CLIFF, NORTH], top: HEIGHTS.lookout, height: 0.05, density: 150, tint: 0x8d9360, dry: 0xb9a970, flowers: 1.5 });
  // Tufts, where they can get a hold, on the bare shelves.
  b.grass({ min: [WEST, ROCKS], max: [CLIFF, SNOW], top: HEIGHTS.rocks, height: 0.07, density: 26, tint: 0x8a9152, dry: 0xc0ad66, flowers: 1.2 });
  outdoors.stones(b, [WEST + 0.3, ROCKS + 0.2], [CLIFF - 0.2, SNOW - 0.1], HEIGHTS.rocks, 110, 0.05, 0xa09a8e, 2);
  outdoors.stones(b, [WEST + 0.3, SNOW + 0.2], [CLIFF - 0.2, LOOKOUT - 0.1], HEIGHTS.snow, 80, 0.05, 0x968f84, 3);
  for (const bank of STREAM) outdoors.stones(b, [WEST, bank - 0.12], [EAST, bank + 0.12], -0.12, 46, 0.13, 0x9a958a, bank + 12);
  b.at(0, 0, 0, 0);
  // The face of each step up, broken, instead of a kerb a metre high.
  for (const [z, from, to] of [[ROCKS, 0, HEIGHTS.rocks], [SNOW, HEIGHTS.rocks, HEIGHTS.snow], [LOOKOUT, HEIGHTS.snow, HEIGHTS.lookout]] as const) {
    for (let x = WEST; x < CLIFF - 0.01; x += 2) outdoors.rock(b, [x + 1, (from + to) / 2 - 0.13, z + 0.12], [2.25, to - from + 0.22, 0.42], { level: true, rough: 0.09, grain: 0.14, round: 0.1, tint: Math.abs(Math.sin(x * 5 + z)) > 0.5 ? 0x9f988d : 0x8f897f });
  }
  // And the drop: rock going down out of sight along the whole of the open side.
  for (let z = SOUTH; z < ROCKS; z += 3) outdoors.rock(b, [EAST - 0.25, -8.1, z + 1.5], [1.5, 16, 3.6], { level: true, rough: 0.35, grain: 0.5, round: 0.08, tint: 0x8f897f });
  for (let z = ROCKS; z < NORTH + 1; z += 2.4) {
    const top = z < SNOW - 1 ? HEIGHTS.rocks : z < LOOKOUT - 1 ? HEIGHTS.snow : HEIGHTS.lookout;
    outdoors.rock(b, [CLIFF - 0.32, top - 8.12, z + 1.2], [1.0, 16, 2.9], { level: true, rough: 0.26, grain: 0.45, round: 0.08, tint: 0x968f85 });
  }
  // The forest that it was a climb up through, to the south.
  b.at(0, 0, 0, 0);
  b.box("turf", 0x7a8c4e, [-12, -0.36, SOUTH - 25], [66, 0.4, 50], { collide: false, shadow: false });
  for (let index = 0; index < 54; index += 1) {
    const x = -34 + ((index * 61) % 54) + Math.sin(index * 3.7);
    const z = SOUTH - 2.2 - ((index * 23) % 31) * 0.95;
    if (x > 19) continue;
    outdoors.fir(b, x, z, -0.2, 5 + ((index * 53) % 17) * 0.36, 1.35 + ((index * 29) % 7) * 0.13, false, { leaf: index % 3 ? 0x4f7446 : 0x5d7f4a });
  }
  for (let x = 9; x < 21; x += 3.6) outdoors.rock(b, [x + 1.6, -8.2, SOUTH - 0.4], [4.2, 16, 1.6], { level: true, rough: 0.4, grain: 0.6, tint: 0x8f897f });
  // The valley floor, a long way down, with the tops of its trees.
  b.at(0, 0, 0, 0);
  b.box("turf", 0x7f9456, [70, -16.2, 0], [190, 0.4, 260], { collide: false, shadow: false });
  b.box("water", 0x5f8f9a, [34, -15.95, 6], [5, 0.02, 220], { collide: false, shadow: false });
  for (let index = 0; index < 90; index += 1) {
    const x = 12 + ((index * 37) % 71) * 0.9;
    const z = -42 + ((index * 53) % 97);
    if (Math.abs(x - 34) < 4.5) continue;
    outdoors.fir(b, x, z, -16, 5 + ((index * 31) % 13) * 0.45, 1.5, false, { leaf: index % 3 ? 0x557a4a : 0x47694a });
  }
}

/** What makes four walls and a roof into somewhere a ranger works. In its own frame. */
function station(b: Builder): void {
  for (const side of [-1, 1]) {
    b.box("wood", 0x6f5138, [side * 1.98, 1.2, -0.52], [0.14, 2.4, 0.14], { collide: false, grain: "y" });
    b.box("wood", 0x6f5138, [side * 1.0, 2.36, 0.6], [0.1, 0.12, 2.5], { collide: false, grain: "z" });
  }
  b.box("wood", 0x6f5138, [0, 2.34, -0.6], [4.4, 0.16, 0.1], { collide: false, grain: "x" });
  sign(b, "RANGER STATION · 2,140 m", [0, 2.62, -0.66], 2.6, 0.3, { paper: 0x3f5a42, ink: 0xf3ecd6, border: true }, Math.PI);
  b.box("wood", 0x4f3a2a, [0, 2.62, -0.63], [2.68, 0.36, 0.04], { collide: false });
  // Shelves along the side wall: tins, rope, a radio that hears one station.
  for (const y of [1.25, 1.65]) b.box("wood", 0x9a7a58, [1.83, y, 0.6], [0.24, 0.025, 1.5], { collide: false, grain: "z" });
  for (let tin = 0; tin < 9; tin += 1) b.cylinder("metal", [0xb5483a, 0x3f6f8f, 0xd8a23f, 0x8a9a8a][tin % 4] as number, [1.83, 1.32 + (tin % 2) * 0.4, 0.0 + tin * 0.14], 0.042, 0.11, { collide: false, segments: 14 });
  b.box("plastic", 0x2c2d31, [1.82, 1.34, 1.2], [0.14, 0.16, 0.26], { collide: false, round: 0.015 });
  b.shape("fabric", 0xd9822a, new THREE.TorusGeometry(0.15, 0.028, 8, 22), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-1.9, 1.5, 0.7));
  // A lamp on a hook, and a map of the whole mountain.
  b.cylinder("metal", 0x2c2d31, [0.4, 2.2, 0.8], 0.006, 0.4, { collide: false, segments: 5 });
  b.cylinder("metal", 0x4f6f5a, [0.4, 1.98, 0.8], 0.14, 0.1, { collide: false, segments: 18, radiusTop: 0.05 });
  b.box("fabric", 0xe3d9ba, [0.55, 1.55, 1.44], [1.1, 0.72, 0.006], { collide: false, shadow: false });
  for (let contour = 1; contour < 6; contour += 1) b.shape("matte", 0x9a7a52, new THREE.TorusGeometry(0.055 * contour, 0.0022, 4, 34), new THREE.Matrix4().makeScale(1.3, 0.85, 1).setPosition(0.5 + contour * 0.012, 1.55, 1.434), false);
  b.box("matte", 0x5f8f9a, [0.75, 1.42, 1.434], [0.6, 0.012, 0.002], { collide: false, shadow: false });
}

export function buildHigh(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const TURF = 0x86984e;
  /** A shelf of the mountain: its top at `top`, solid all the way down. */
  const shelf = (x0: number, x1: number, z0: number, z1: number, top: number, tint: number, kind: "rock" | "turf" | "gravel" = "rock"): void => {
    b.at(0, 0, 0, 0);
    const depth = top + 1.2;
    b.box(kind, tint, [(x0 + x1) / 2, top - depth / 2, (z0 + z1) / 2], [x1 - x0, depth, z1 - z0], { grain: "x" });
  };

  // ---- the shelves --------------------------------------------------------------------------------
  shelf(WEST, EAST, SOUTH, STREAM[0], 0, 0x6f8646, "turf");
  b.at(0, 0, 0, 0);
  b.box("gravel", 0x8f8674, [0, BED - 0.1, (STREAM[0] + STREAM[1]) / 2], [EAST - WEST, 0.2, STREAM[1] - STREAM[0] + 0.1]);
  if (visual) b.box("water", 0x4a7f88, [0, -0.1, (STREAM[0] + STREAM[1]) / 2], [EAST - WEST, 0.02, STREAM[1] - STREAM[0]], { collide: false, shadow: false });
  shelf(WEST, EAST, MEADOW, ROCKS, HEIGHTS.meadow, TURF, "turf");
  shelf(WEST, CLIFF, ROCKS, SNOW, HEIGHTS.rocks, 0xa39d90, "gravel");
  shelf(WEST, CLIFF, SNOW, LOOKOUT, HEIGHTS.snow, 0x9a9488, "gravel");
  shelf(WEST, CLIFF, LOOKOUT, NORTH, HEIGHTS.lookout, 0x8d9360, "turf");
  // The old snow, on the snow shelf, and a crust of it along the back of the lookout.
  if (visual) {
    snow(b, -2.6, HEIGHTS.snow, 9.4, 2.3, 1.25);
    snow(b, 3.9, HEIGHTS.snow, 10.2, 1.3, 0.5);
    snow(b, -6.2, HEIGHTS.lookout, 14.4, 1.7, 0.5);
    dress(b);
  }
  // The meadow ends on the east at a drop as well, beyond the bushes, past which it is a long way down.
  // The mountain itself behind the west side of everything, and a fence of trees across the south.
  b.at(0, 0, 0, 0);
  // In crags of different heights, so that it reads as a mountainside and not as a wall.
  const crags = [[SOUTH, -4, 3.2], [-4, 2, 4.6], [2, 7, 5.8], [7, 11, 7.2], [11, NORTH + 1.2, 8.4]] as const;
  crags.forEach(([z0, z1, height], index) => {
    const thick = 1.2 + (index % 2) * 0.6;
    b.solid([WEST - 0.6 - (index % 2) * 0.3, height / 2 - 1, (z0 + z1) / 2], [thick, height + 2, z1 - z0], "obstacle");
    // It leans back from there, and goes on up behind.
    outdoors.rock(b, [WEST - 0.75 - (index % 2) * 0.3, height / 2 - 0.9, (z0 + z1) / 2], [thick + 0.2, height + 2.2, z1 - z0 + 0.8], { tint: index % 2 ? 0x8f897f : 0x9c958a, rough: 0.28, grain: 0.3, round: 0.12, kind: index > 1 ? "snowrock" : "mossrock" });
    outdoors.rock(b, [WEST - 4.2, height / 2 + 1.4 + index * 0.5, (z0 + z1) / 2 + 0.6], [6, height + 6 + index, z1 - z0 + 2.2], { tint: index % 2 ? 0x8a847a : 0x7f7a72, rough: 0.6, grain: 0.6, round: 0.3, kind: index > 1 ? "snowrock" : "mossrock" });
  });
  outdoors.edge(b, "x", SOUTH - 0.1, WEST, EAST);
  outdoors.edge(b, "z", EAST + 0.1, SOUTH, ROCKS);
  [[WEST, -3, 4.2], [-3, 2, 3.0], [2, CLIFF, 3.8]].forEach(([x0, x1, height], index) => {
    b.solid([(x0 + x1) / 2, HEIGHTS.lookout + height / 2 - 0.5, NORTH + 0.6 + (index % 2) * 0.3], [x1 - x0, height + 1, 1.2], "obstacle");
    outdoors.rock(b, [(x0 + x1) / 2, HEIGHTS.lookout + height / 2 - 0.45, NORTH + 0.7 + (index % 2) * 0.3], [x1 - x0 + 0.6, height + 1.2, 1.4], { tint: index % 2 ? 0x8f897f : 0x9c958a, rough: 0.26, grain: 0.3, round: 0.12, kind: "snowrock" });
  });

  // ---- the trees, the stream -----------------------------------------------------------------------
  const scratch = outdoors.tree(b, -2.8, -8.2, 2.4, 0.2);
  for (const [x, z, height] of [[-6.2, -9.4, 2.6], [-5.6, -6.2, 2.2], [3.4, -9.6, 2.5], [5.8, -6.8, 2.3], [1.6, -6.4, 2.0], [6.8, -9.8, 2.6]] as const) outdoors.pine(b, x, z, height);
  // Two stones across the stream, and a tree that came down over it a long time ago.
  for (const x of [-0.4]) {
    b.at(x, 0, (STREAM[0] + STREAM[1]) / 2, 0);
    b.post([0, (BED - 0.02) / 2, 0], 0.32, -0.02 - BED, "ground");
    outdoors.rock(b, [0, (BED - 0.02) / 2, 0], [0.7, -0.02 - BED, 0.66], { level: true, round: 0.75, rough: 0.05, grain: 0.09 });
  }
  b.at(-5.4, 0, 0, 0);
  b.solid([0, 0.05, -4.1], [0.26, 0.2, 2.2]);
  if (visual) b.shape("bark", 0x7a6350, new THREE.CylinderGeometry(0.15, 0.17, 2.2, 18), new THREE.Matrix4().makeRotationX(HALF).setPosition(0, 0.05, -4.1));

  // ---- the meadow -----------------------------------------------------------------------------------
  for (const [x, z, y] of BUSHES) {
    // Low and dense: nothing to stand on, and room under it for a cat.
    if (visual) {
      b.at(0, 0, 0, 0);
      thicket(b, x, y, z);
    }
  }
  // The marmots' burrows: mounds of earth with a hole in each.
  const burrows = [at(-3.4, 0.2), at(2.6, -0.6), at(0.4, 3.0)];
  for (const burrow of burrows) {
    if (!visual) continue;
    b.at(0, 0, 0, 0);
    b.shape("soil", 0x8a6c50, new THREE.SphereGeometry(1, 22, 8, 0, Math.PI * 2, 0, HALF), new THREE.Matrix4().makeScale(0.36, 0.085, 0.33).setPosition(burrow.x, 0, burrow.z));
    outdoors.stones(b, [burrow.x - 0.4, burrow.z - 0.4], [burrow.x + 0.4, burrow.z + 0.4], 0, 9, 0.035, 0x9a8f7c, burrow.x + 9);
    b.cylinder("matte", 0x1d1a18, [burrow.x, 0.085, burrow.z], 0.1, 0.01, { collide: false, segments: 10, shadow: false });
  }
  // The boulders at the foot of each shelf, which are the way up.
  const boulder = (x: number, z: number, base: number, top: number, w = 1.0, d = 0.8): void => {
    b.at(x, 0, z, 0.2);
    b.solid([0, base + (top - base) / 2, 0], [w, top - base, d]);
    outdoors.rock(b, [0, base + (top - base) / 2 - 0.05, 0], [w + 0.12, top - base + 0.1, d + 0.14], { level: true, round: 0.5, rough: 0.08, grain: 0.11 });
  };
  boulder(-2.0, ROCKS - 0.55, 0, 0.55);
  boulder(1.8, SNOW - 0.5, HEIGHTS.rocks, HEIGHTS.rocks + 0.55);
  boulder(-4.6, LOOKOUT - 0.5, HEIGHTS.snow, HEIGHTS.snow + 0.45);

  // ---- the rocks, the snow ---------------------------------------------------------------------------
  // Ledges on the cliff face where the goats stand, which nothing else could.
  b.at(0, 0, 0, 0);
  for (const [y, z] of [[HEIGHTS.rocks - 0.35, 5.2], [HEIGHTS.snow - 0.2, 9.4]] as const) {
    b.solid([CLIFF + 0.35, y, z], [0.7, 0.12, 0.9]);
    outdoors.rock(b, [CLIFF + 0.3, y - 0.12, z], [0.84, 0.36, 1.05], { level: true, round: 0.4, rough: 0.06, grain: 0.12, tint: 0x8a857b });
  }
  // A face of rock at the back of the snow that gives back whatever is said to it.
  b.solid([-7.0, HEIGHTS.snow + 1.4, 9.5], [0.8, 2.8, 3.0], "obstacle");
  outdoors.rock(b, [-7.05, HEIGHTS.snow + 1.4, 9.5], [0.95, 2.9, 3.2], { tint: 0x8a857b, rough: 0.14, grain: 0.18, round: 0.1, kind: "snowrock" });

  // ---- the lookout ------------------------------------------------------------------------------------
  const L = HEIGHTS.lookout;
  // The cairn, at the edge where the view is.
  b.at(1.8, L, LOOKOUT + 0.7, 0);
  for (const [y, w, h, d, yaw] of [[0.12, 0.6, 0.24, 0.5, 0.1], [0.33, 0.42, 0.18, 0.36, 0.7], [0.49, 0.28, 0.14, 0.24, -0.4]] as const) {
    b.solid([0, y, 0], [w, h, d]);
    outdoors.rock(b, [0, y, 0], [w * 1.08, h * 1.02, d * 1.08], { level: true, round: 0.6, rough: 0.03, grain: 0.07, yaw, tint: y === 0.33 ? 0x857f76 : 0xa19b90 });
  }
  // The ranger station: a hut open along its south side, with the desk across the back of it and the notice board beside the desk.
  const STATION = new THREE.Vector3(-3.0, L, 13.4);
  b.at(STATION.x, L, STATION.z, 0);
  b.box("boards", 0x9a7452, [0, 1.2, 1.5], [4.0, 2.4, 0.1], { grain: "y" });
  for (const side of [-1, 1]) b.box("boards", 0x9a7452, [side * 2.0, 1.2, 0.5], [0.1, 2.4, 2.0], { grain: "y" });
  b.box("felt", 0x7d787e, [0, 2.45, 0.6], [4.4, 0.1, 2.6], { round: 0.01 });
  if (visual) station(b);
  const deskTop = 0.76;
  b.box("wood", 0x9a7a58, [0.4, deskTop - 0.02, 1.1], [1.6, 0.04, 0.6], { round: 0.006, grain: "x" });
  for (const fx of [-1, 1]) b.box("wood", 0x8a6a48, [0.4 + fx * 0.74, (deskTop - 0.04) / 2, 1.1], [0.06, deskTop - 0.04, 0.54], { collide: "obstacle" });
  if (visual) {
    // The paperwork on the desk, and the book that people sign, open on the table by the door.
    b.box("fabric", 0xf3efe7, [0.2, deskTop + 0.004, 1.1], [0.42, 0.006, 0.32], { collide: false, shadow: false });
    // The notice board, and on it, faded, the poster.
    b.box("wood", 0xc9a77a, [-1.2, 1.4, 1.43], [1.1, 0.8, 0.04], { collide: false });
    b.box("fabric", 0xe9e2c8, [-1.3, 1.42, 1.405], [0.36, 0.48, 0.006], { collide: false, shadow: false });
    b.box("fabric", 0x8a6a4a, [-1.3, 1.5, 1.4], [0.24, 0.18, 0.004], { collide: false, shadow: false });
    b.box("fabric", 0xc9453a, [-1.3, 1.62, 1.4], [0.3, 0.05, 0.004], { collide: false, shadow: false });
    b.box("fabric", 0xf3efe7, [-0.85, 1.3, 1.405], [0.22, 0.3, 0.006], { collide: false, shadow: false });
  }
  const BOOK = new THREE.Vector3(0.6, L, LOOKOUT + 2.1);
  // A little table for it, built here because the garden one stands on the ground at nought.
  b.at(BOOK.x, L, BOOK.z, 0);
  b.box("wood", OUTDOORS.fence, [0, 0.68, 0], [0.8, 0.04, 0.5], { round: 0.008, grain: "x" });
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) b.box("wood", OUTDOORS.fence, [fx * 0.34, 0.33, fz * 0.19], [0.05, 0.66, 0.05], { collide: "obstacle", grain: "y" });
  if (visual) {
    b.at(0, 0, 0, 0);
    b.box("fabric", 0xf3efe7, [BOOK.x, L + 0.705, BOOK.z], [0.34, 0.01, 0.24], { collide: false, shadow: false });
    b.box("fabric", 0x3a4f3f, [BOOK.x, L + 0.702, BOOK.z], [0.36, 0.006, 0.26], { collide: false, shadow: false });
  }

  // ---- things to carry --------------------------------------------------------------------------------
  put("pineCone", 2.2, 0.04, -7.6, 0.4, { tag: "keepsake" });
  put("feather", 2.0, 0.02, 1.0, 1.2, { tag: "keepsake" });
  put("glove", -3.2, HEIGHTS.rocks + 0.02, 6.6, -0.5, { tag: "keepsake" });
  // The ribbon has come off the trail marker at the top of the snow.
  b.at(0, 0, 0, 0);
  b.cylinder("wood", OUTDOORS.fenceDark, [0.8, HEIGHTS.snow + 0.5, 10.4], 0.05, 1.0, { collide: "obstacle", segments: 8 });
  put("ribbon", 1.1, HEIGHTS.snow + 0.02, 10.2, 0.6, { tag: "keepsake" });

  const group = b.finish();
  physics.refresh();

  const zones = {
    stream: zone(WEST, BED - 0.6, STREAM[0], EAST, -0.05, STREAM[1]),
    // At the water's edge, on either bank.
    drink: zone(WEST, -0.1, STREAM[0] - 0.45, EAST, 0.6, STREAM[1] + 0.45),
    trees: zone(WEST, -0.2, SOUTH, EAST, 3, STREAM[0]),
    meadow: zone(WEST, -0.2, MEADOW, EAST, 1, ROCKS),
    // Where the bird hunts: the meadow, and the rocks above it.
    open: zone(WEST, -0.2, MEADOW, EAST, HEIGHTS.rocks + 0.6, SNOW),
    snow: zone(-4.7, HEIGHTS.snow - 0.1, 8.3, -0.5, HEIGHTS.snow + 0.6, 10.5),
    // Above the trees: the snow shelf and anything higher.
    above: zone(WEST, HEIGHTS.snow - 0.1, SNOW, CLIFF, 6, NORTH),
    view: zone(-1.0, L - 0.1, LOOKOUT, 4.0, L + 0.8, LOOKOUT + 1.0),
    cairn: zone(1.6, L + 0.5, LOOKOUT + 0.55, 2.0, L + 1.0, LOOKOUT + 0.85),
    echo: zone(-6.6, HEIGHTS.snow - 0.1, 8.0, -5.0, HEIGHTS.snow + 0.8, 11.0),
    desk: zone(STATION.x - 0.4, L + deskTop - 0.05, STATION.z + 0.8, STATION.x + 1.2, L + deskTop + 0.6, STATION.z + 1.4),
    book: zone(BOOK.x - 0.2, L + 0.65, BOOK.z - 0.15, BOOK.x + 0.2, L + 1.2, BOOK.z + 0.15),
    station: zone(STATION.x - 2.0, L - 0.1, STATION.z - 0.6, STATION.x + 2.0, L + 2, STATION.z + 1.5),
  };

  const posts: Record<string, readonly Post[]> = {
    ranger: [{ position: at(STATION.x + 1.5, STATION.z + 0.4, L), yaw: -HALF + 0.4 }],
    hiker: [{ position: at(3.2, LOOKOUT + 0.6, L), yaw: Math.PI }],
  };

  const spots = {
    start: at(0, -9.6),
    // Out of the stream, on the bank it was got into from.
    bank: at(-0.4, STREAM[0] - 0.5, 0.02),
    burrow0: burrows[0] as THREE.Vector3,
    burrow1: burrows[1] as THREE.Vector3,
    burrow2: burrows[2] as THREE.Vector3,
    // Where the lynx is first seen, on a rock a long way off; and where it goes back into the trees.
    lynxRock: at(CLIFF - 0.6, 6.8, HEIGHTS.rocks),
    lynxOff: at(CLIFF - 0.2, 4.4, HEIGHTS.rocks),
    lynxMeet: at(-1.0, -2.6),
    goat0: at(CLIFF + 0.35, 5.2, HEIGHTS.rocks - 0.29),
    goat1: at(CLIFF + 0.35, 9.4, HEIGHTS.snow - 0.14),
    deer: at(4.4, -8.4),
    foxStart: at(-6.4, -2.8),
    foxGoes: at(-2.2, 2.9),
    station: STATION.clone(),
    deskTop: at(STATION.x + 0.4, STATION.z + 1.1, L + deskTop),
    book: BOOK.clone(),
    cairn: at(1.8, LOOKOUT + 0.7, L),
    echo: at(-7.0, 9.5, HEIGHTS.snow + 1.2),
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps: [],
    catStart: { position: new THREE.Vector3(0, 0.02, -9.6), yaw: 0 },
    // Late in the afternoon, from the west: the long shadows lie east, down the mountain.
    sun: new THREE.Vector3(0.75, -0.5, -0.3).normalize(),
    sunWindows: [],
    openAir: true,
    outlook: "mountains",
    bounds: zone(WEST, -3, SOUTH, EAST, 8, NORTH),
    scratchPosts: [scratch],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.0, 0),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    pit: -2.5,
  };
}
