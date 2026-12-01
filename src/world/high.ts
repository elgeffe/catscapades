import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import { zone, type Level, type Post, type PropPlacement } from "./level";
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

export function buildHigh(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const ROCK = 0x8d8a84;
  const ROCK_DARK = 0x6f6c68;
  const TURF = 0x7f9a5a;
  /** A shelf of the mountain: its top at `top`, solid all the way down. */
  const shelf = (x0: number, x1: number, z0: number, z1: number, top: number, tint: number, kind: "matte" | "pile" = "matte"): void => {
    b.at(0, 0, 0, 0);
    const depth = top + 1.2;
    b.box(kind, tint, [(x0 + x1) / 2, top - depth / 2, (z0 + z1) / 2], [x1 - x0, depth, z1 - z0], { grain: "x" });
  };

  // ---- the shelves --------------------------------------------------------------------------------
  shelf(WEST, EAST, SOUTH, STREAM[0], 0, 0x5f7a45);
  b.at(0, 0, 0, 0);
  b.box("matte", 0x6b5a44, [0, BED - 0.1, (STREAM[0] + STREAM[1]) / 2], [EAST - WEST, 0.2, STREAM[1] - STREAM[0] + 0.1]);
  if (visual) b.box("plastic", 0x5d8f9c, [0, -0.1, (STREAM[0] + STREAM[1]) / 2], [EAST - WEST, 0.02, STREAM[1] - STREAM[0]], { collide: false, shadow: false });
  shelf(WEST, EAST, MEADOW, ROCKS, HEIGHTS.meadow, TURF);
  shelf(WEST, CLIFF, ROCKS, SNOW, HEIGHTS.rocks, ROCK);
  shelf(WEST, CLIFF, SNOW, LOOKOUT, HEIGHTS.snow, ROCK_DARK);
  shelf(WEST, CLIFF, LOOKOUT, NORTH, HEIGHTS.lookout, 0x8a8a6a);
  // The old snow, on the snow shelf, and a crust of it along the back of the lookout.
  if (visual) {
    b.box("matte", 0xf3f5f7, [-2.6, HEIGHTS.snow + 0.01, 9.4], [4.2, 0.02, 2.2], { collide: false, shadow: false, round: 0.01 });
    b.box("matte", 0xf3f5f7, [-6.2, HEIGHTS.lookout + 0.01, 14.4], [3.2, 0.02, 0.9], { collide: false, shadow: false });
  }
  // The meadow ends on the east at a drop as well, beyond the bushes, past which it is a long way down.
  outdoors.beyond(b, [WEST, SOUTH], [EAST, NORTH]);
  // The mountain itself behind the west side of everything, and a fence of trees across the south.
  b.at(0, 0, 0, 0);
  // In crags of different heights, so that it reads as a mountainside and not as a wall.
  const crags = [[SOUTH, -4, 3.2], [-4, 2, 4.6], [2, 7, 5.8], [7, 11, 7.2], [11, NORTH + 1.2, 8.4]] as const;
  crags.forEach(([z0, z1, height], index) => {
    b.box("matte", index % 2 ? 0x7d7770 : 0x8a847c, [WEST - 0.6 - (index % 2) * 0.3, height / 2 - 1, (z0 + z1) / 2], [1.2 + (index % 2) * 0.6, height + 2, z1 - z0], { collide: "obstacle", round: 0.1 });
  });
  outdoors.edge(b, "x", SOUTH - 0.1, WEST, EAST);
  outdoors.edge(b, "z", EAST + 0.1, SOUTH, ROCKS);
  [[WEST, -3, 4.2], [-3, 2, 3.0], [2, CLIFF, 3.8]].forEach(([x0, x1, height], index) => {
    b.box("matte", index % 2 ? 0x7d7770 : 0x8a847c, [(x0 + x1) / 2, HEIGHTS.lookout + height / 2 - 0.5, NORTH + 0.6 + (index % 2) * 0.3], [x1 - x0, height + 1, 1.2], { collide: "obstacle", round: 0.1 });
  });

  // ---- the trees, the stream -----------------------------------------------------------------------
  const scratch = outdoors.tree(b, -2.8, -8.2, 2.4, 0.2);
  for (const [x, z, height] of [[-6.2, -9.4, 2.6], [-5.6, -6.2, 2.2], [3.4, -9.6, 2.5], [5.8, -6.8, 2.3], [1.6, -6.4, 2.0], [6.8, -9.8, 2.6]] as const) outdoors.tree(b, x, z, height);
  // Two stones across the stream, and a tree that came down over it a long time ago.
  for (const x of [-0.4]) {
    b.at(x, 0, (STREAM[0] + STREAM[1]) / 2, 0);
    b.cylinder("matte", ROCK, [0, (BED - 0.02) / 2, 0], 0.32, -0.02 - BED, { radiusTop: 0.29, segments: 12 });
  }
  b.at(-5.4, 0, 0, 0);
  b.solid([0, 0.05, -4.1], [0.26, 0.2, 2.2]);
  if (visual) b.shape("wood", OUTDOORS.bark, new THREE.CylinderGeometry(0.15, 0.17, 2.2, 12), new THREE.Matrix4().makeRotationX(HALF).setPosition(0, 0.05, -4.1));

  // ---- the meadow -----------------------------------------------------------------------------------
  for (const [x, z, y] of BUSHES) {
    // Low and dense: nothing to stand on, and room under it for a cat.
    if (visual) {
      b.at(0, 0, 0, 0);
      b.shape("matte", 0x4f7046, new THREE.IcosahedronGeometry(0.55, 1), new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.42, z), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.75, 1.1)));
      b.shape("matte", 0x5d8450, new THREE.IcosahedronGeometry(0.35, 1), new THREE.Matrix4().makeTranslation(x + 0.3, y + 0.55, z - 0.2));
    }
  }
  // The marmots' burrows: mounds of earth with a hole in each.
  const burrows = [at(-3.4, 0.2), at(2.6, -0.6), at(0.4, 3.0)];
  for (const burrow of burrows) {
    if (!visual) continue;
    b.at(0, 0, 0, 0);
    b.cylinder("matte", OUTDOORS.soil, [burrow.x, 0.04, burrow.z], 0.32, 0.08, { radiusTop: 0.22, collide: false, segments: 12 });
    b.cylinder("matte", 0x1d1a18, [burrow.x, 0.085, burrow.z], 0.1, 0.01, { collide: false, segments: 10, shadow: false });
  }
  // The boulders at the foot of each shelf, which are the way up.
  const boulder = (x: number, z: number, base: number, top: number, w = 1.0, d = 0.8): void => {
    b.at(x, 0, z, 0.2);
    b.box("matte", ROCK, [0, base + (top - base) / 2, 0], [w, top - base, d], { round: 0.08 });
  };
  boulder(-2.0, ROCKS - 0.55, 0, 0.55);
  boulder(1.8, SNOW - 0.5, HEIGHTS.rocks, HEIGHTS.rocks + 0.55);
  boulder(-4.6, LOOKOUT - 0.5, HEIGHTS.snow, HEIGHTS.snow + 0.45);

  // ---- the rocks, the snow ---------------------------------------------------------------------------
  // Ledges on the cliff face where the goats stand, which nothing else could.
  b.at(0, 0, 0, 0);
  b.box("matte", ROCK_DARK, [CLIFF + 0.35, HEIGHTS.rocks - 0.35, 5.2], [0.7, 0.12, 0.9]);
  b.box("matte", ROCK_DARK, [CLIFF + 0.35, HEIGHTS.snow - 0.2, 9.4], [0.7, 0.12, 0.9]);
  // A face of rock at the back of the snow that gives back whatever is said to it.
  b.box("matte", ROCK_DARK, [-7.0, HEIGHTS.snow + 1.4, 9.5], [0.8, 2.8, 3.0], { collide: "obstacle" });

  // ---- the lookout ------------------------------------------------------------------------------------
  const L = HEIGHTS.lookout;
  // The cairn, at the edge where the view is.
  b.at(1.8, L, LOOKOUT + 0.7, 0);
  b.box("matte", ROCK, [0, 0.12, 0], [0.6, 0.24, 0.5], { round: 0.05 });
  b.box("matte", ROCK_DARK, [0, 0.33, 0], [0.42, 0.18, 0.36], { round: 0.05 });
  b.box("matte", ROCK, [0, 0.49, 0], [0.28, 0.14, 0.24], { round: 0.04 });
  // The ranger station: a hut open along its south side, with the desk across the back of it and the notice board beside the desk.
  const STATION = new THREE.Vector3(-3.0, L, 13.4);
  b.at(STATION.x, L, STATION.z, 0);
  b.box("wood", 0x7a5a40, [0, 1.2, 1.5], [4.0, 2.4, 0.1], { grain: "y" });
  for (const side of [-1, 1]) b.box("wood", 0x7a5a40, [side * 2.0, 1.2, 0.5], [0.1, 2.4, 2.0], { grain: "y" });
  b.box("matte", OUTDOORS.roof, [0, 2.45, 0.6], [4.4, 0.1, 2.6], { round: 0.01 });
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
