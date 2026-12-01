import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as furniture from "./furniture";
import { COLOURS } from "./furniture";
import { buildCeiling, buildFloor, buildOutside, buildWall, window as windowOpening, WALL_HEIGHT } from "./house";
import { zone, type LampSpec, type Level, type PropPlacement } from "./level";
import type { PropKind } from "./prop-catalogue";

/**
 * The cat gym: the spare room, which somebody spent a weekend and a good
 * deal of money turning into a place for a cat to keep fit in, and which the
 * cat has until now used for sleeping in the box it all came in.
 *
 * It is laid out as a round: out of bed in one corner, a strip to run down,
 * steps to get up, platforms to cross, one long leap, shelves to climb, a
 * beam to walk, a post to scratch, a bench to clear and a mouse to catch.
 * Each is there to teach one thing, and each needs only what the ones before
 * it taught. Nobody else is in it. North is +z. This file is the only one
 * that knows where things are here.
 */

const WEST = -5;
const EAST = 5;
const SOUTH = -4;
const NORTH = 4;
/** How far a wall's face stands in from the line it is built on. */
const WALL = 0.07;
/** The height of the platforms the round is made over, and of the one the long leap comes down on. */
const HIGH = 0.9;
const LANDING = 0.8;
/** The two wall shelves. */
const SHELF = [1.35, 1.85] as const;
const BEAM = 0.4;
const BENCH = 0.45;

const MAT = { blue: 0x4f7b83, red: 0xc66a4a, mustard: 0xd8a23f, green: 0x8fa58a, cream: 0xefe6d4 } as const;

export function buildGym(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  /**
   * A mat on the floor: paint, as far as paws are concerned. One laid on top of
   * another (`layer` 1) sits a few millimetres higher, or the two tops fight over
   * which is drawn and the upper one comes and goes in jagged, flickering steps.
   */
  const mat = (tint: number, min: readonly [number, number], max: readonly [number, number], layer = 0): void => {
    const top = 0.006 + layer * 0.004;
    b.at(0, 0, 0, 0);
    b.box("fabric", tint, [(min[0] + max[0]) / 2, top / 2, (min[1] + max[1]) / 2], [max[0] - min[0], top, max[1] - min[1]], { collide: false, shadow: false });
  };
  /** A padded block to get up on. */
  const block = (tint: number, min: readonly [number, number], max: readonly [number, number], height: number): void => {
    b.at(0, 0, 0, 0);
    b.box("fabric", tint, [(min[0] + max[0]) / 2, height / 2, (min[1] + max[1]) / 2], [max[0] - min[0], height, max[1] - min[1]], { round: 0.03 });
  };
  /** A platform on a post, with a carpeted top. */
  const platform = (tint: number, min: readonly [number, number], max: readonly [number, number], height: number): void => {
    const x = (min[0] + max[0]) / 2;
    const z = (min[1] + max[1]) / 2;
    b.at(0, 0, 0, 0);
    b.box("wood", COLOURS.oak, [x, 0.02, z], [(max[0] - min[0]) * 0.8, 0.04, (max[1] - min[1]) * 0.8], { round: 0.01 });
    b.cylinder("pile", COLOURS.sisal, [x, height / 2, z], 0.07, height - 0.06, { collide: "obstacle", segments: 14 });
    b.box("pile", tint, [x, height - 0.03, z], [max[0] - min[0], 0.06, max[1] - min[1]], { round: 0.02 });
  };

  // ---- the room ------------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  buildFloor(b, { kind: "planks", tint: 0xc09a6b, min: [WEST - WALL, SOUTH - WALL], max: [EAST + WALL, NORTH + WALL], grain: "x" });
  buildCeiling(b, [WEST - WALL, SOUTH - WALL], [EAST + WALL, NORTH + WALL]);
  buildOutside(b, [WEST - WALL, SOUTH - WALL], [EAST + WALL, NORTH + WALL]);
  const outside = 0xd9cfbd;
  const inside = 0xe6ecea;
  const SOUTH_WINDOW = [-4.3, -2.2, 0.95, 2.1] as const;
  const WEST_WINDOW = [1.0, 2.6, 1.0, 2.1] as const;
  buildWall(b, { along: "x", fixed: SOUTH, from: WEST - WALL, to: EAST + WALL, tintNegative: outside, tintPositive: inside, openings: [windowOpening(SOUTH_WINDOW[0], SOUTH_WINDOW[1], SOUTH_WINDOW[2], SOUTH_WINDOW[3], 0.14)] });
  buildWall(b, { along: "x", fixed: NORTH, from: WEST - WALL, to: EAST + WALL, tintNegative: inside, tintPositive: outside });
  buildWall(b, { along: "z", fixed: WEST, from: SOUTH - WALL, to: NORTH + WALL, tintNegative: outside, tintPositive: inside, openings: [windowOpening(WEST_WINDOW[0], WEST_WINDOW[1], WEST_WINDOW[2], WEST_WINDOW[3], 0.14)] });
  buildWall(b, { along: "z", fixed: EAST, from: SOUTH - WALL, to: NORTH + WALL, tintNegative: inside, tintPositive: outside });
  lamps.push({ position: furniture.pendantLamp(b, -1.0, 0.6, 2.25), colour: 0xffe2b8, intensity: 2.4, distance: 7 });
  lamps.push({ position: furniture.pendantLamp(b, 2.6, -0.8, 2.25), colour: 0xffe2b8, intensity: 2.4, distance: 7 });
  furniture.picture(b, -1.0, 1.55, NORTH - WALL, Math.PI, 0.9, 0.5, [MAT.blue, MAT.mustard, MAT.cream, MAT.red]);
  furniture.picture(b, EAST - WALL, 1.7, -1.2, -Math.PI / 2, 0.5, 0.6, [MAT.green, MAT.cream, MAT.red]);

  // ---- 1. out of bed, and somewhere to run -----------------------------------------------------
  const bed = [-4.1, 3.0] as const;
  furniture.catBed(b, bed[0], bed[1]);
  mat(MAT.cream, [-3.3, 2.55], [3.0, 3.45]);
  for (let x = -2.8; x < 3; x += 1.0) mat(MAT.red, [x, 2.93], [x + 0.5, 3.07], 1);
  // The box it all came in.
  put("box", -4.35, 0.152, 1.9, 0.4);

  // ---- 2. steps: a tap of a jump at a time -----------------------------------------------------
  const STEPS_X = [3.8, 4.6] as const;
  block(MAT.mustard, [STEPS_X[0], 2.2], [STEPS_X[1], 3.0], 0.3);
  block(MAT.red, [STEPS_X[0], 1.4], [STEPS_X[1], 2.2], 0.6);
  block(MAT.blue, [STEPS_X[0], 0.6], [STEPS_X[1], 1.4], HIGH);

  // ---- 3. platforms: an aimed leap from each to the next ----------------------------------------
  mat(MAT.green, [3.55, -2.45], [4.85, 0.4]);
  platform(MAT.cream, [3.85, -0.75], [4.55, -0.05], HIGH);
  platform(MAT.cream, [3.85, -2.2], [4.55, -1.5], HIGH);

  // ---- 4. the long leap: from the corner, along the wall, onto the crash mat ---------------------
  const PAD = [3.7, 4.7] as const;
  const LAND = [0.9, 2.0] as const;
  const LANE = [-3.9, -3.05] as const;
  block(MAT.red, [PAD[0], LANE[0]], [PAD[1], LANE[1]], HIGH);
  block(MAT.blue, [LAND[0], LANE[0]], [LAND[1], LANE[1]], LANDING);
  mat(MAT.mustard, [LAND[1], LANE[0]], [PAD[0], LANE[1]]);

  // ---- 5. shelves: up the wall --------------------------------------------------------------------
  const SHELF_Z = SOUTH + WALL;
  // Deep enough to be in the way of a cat coming along the wall from the blue block, wherever on it that cat came down.
  const SHELF_DEPTH = 0.7;
  furniture.wallShelf(b, 0.15, SHELF[0], SHELF_Z, 0, 0.8, SHELF_DEPTH, COLOURS.oak);
  furniture.wallShelf(b, -1.05, SHELF[1], SHELF_Z, 0, 0.8, SHELF_DEPTH, COLOURS.oak);

  // ---- 6. the beam ---------------------------------------------------------------------------------
  const BEAM_X = [-2.6, 0.4] as const;
  const BEAM_Z = 0.6;
  b.at(0, 0, 0, 0);
  mat(MAT.blue, [BEAM_X[0] - 0.5, BEAM_Z - 0.6], [BEAM_X[1] + 0.5, BEAM_Z + 0.6]);
  b.box("wood", COLOURS.oak, [(BEAM_X[0] + BEAM_X[1]) / 2, BEAM - 0.04, BEAM_Z], [BEAM_X[1] - BEAM_X[0], 0.08, 0.2], { round: 0.015, grain: "x" });
  for (const x of [BEAM_X[0] + 0.3, BEAM_X[1] - 0.3]) {
    b.box("wood", COLOURS.walnut, [x, (BEAM - 0.08) / 2, BEAM_Z], [0.08, BEAM - 0.08, 0.4], { collide: "obstacle" });
  }

  // ---- 7. the post -----------------------------------------------------------------------------------
  const POST = [1.9, 1.3] as const;
  b.at(POST[0], 0, POST[1], 0);
  b.box("pile", COLOURS.cream, [0, 0.025, 0], [0.6, 0.05, 0.6], { round: 0.02 });
  b.cylinder("pile", COLOURS.sisal, [0, 0.5, 0], 0.075, 0.9, { collide: "obstacle", segments: 16 });
  b.cylinder("pile", COLOURS.cream, [0, 0.97, 0], 0.11, 0.05, { collide: "obstacle", segments: 16 });
  const post = b.toWorld([0, 0.3, 0]);

  // ---- 8. the bench, and what is stood along it -------------------------------------------------------
  const BENCH_X = -4.25;
  const BENCH_Z = [-1.7, 0.2] as const;
  b.at(0, 0, 0, 0);
  b.box("wood", COLOURS.oak, [BENCH_X, BENCH - 0.025, (BENCH_Z[0] + BENCH_Z[1]) / 2], [0.42, 0.05, BENCH_Z[1] - BENCH_Z[0]], { round: 0.012, grain: "z" });
  for (const z of [BENCH_Z[0] + 0.15, BENCH_Z[1] - 0.15]) {
    b.box("wood", COLOURS.walnut, [BENCH_X, (BENCH - 0.05) / 2, z], [0.36, BENCH - 0.05, 0.06], { collide: "obstacle" });
  }
  put("tin", BENCH_X, BENCH + 0.057, -0.55, 0, { tag: "skittle", tint: MAT.red });
  put("tin", BENCH_X, BENCH + 0.057, -0.95, 0, { tag: "skittle", tint: MAT.mustard });
  put("tin", BENCH_X, BENCH + 0.057, -1.35, 0, { tag: "skittle", tint: MAT.blue });

  // ---- 9. the mouse ------------------------------------------------------------------------------------
  mat(MAT.green, [-3.1, -2.7], [-1.7, -1.3]);
  put("toyMouse", -2.4, 0.02, -2.0, 2.1, { tag: "toyMouse" });
  put("yarn", 0.9, 0.057, 1.9, 0, { tint: MAT.red });
  put("ball", -0.6, 0.092, -1.6, 0, { tint: MAT.mustard });

  const group = b.finish();
  physics.refresh();

  const on = (min: readonly [number, number], max: readonly [number, number], height: number) => zone(min[0] - 0.05, height - 0.1, min[1] - 0.05, max[0] + 0.05, height + 0.9, max[1] + 0.05);
  const zones = {
    catBed: zone(bed[0] - 0.35, -0.02, bed[1] - 0.35, bed[0] + 0.35, 0.5, bed[1] + 0.35),
    stepsTop: on([STEPS_X[0], 0.6], [STEPS_X[1], 1.4], HIGH),
    lastPlatform: on([3.85, -2.2], [4.55, -1.5], HIGH),
    launch: on([PAD[0], LANE[0]], [PAD[1], LANE[1]], HIGH),
    landing: on([LAND[0], LANE[0]], [LAND[1], LANE[1]], LANDING),
    topShelf: on([-1.45, SOUTH + WALL], [-0.65, SOUTH + WALL + SHELF_DEPTH], SHELF[1]),
    beam: on([BEAM_X[0], BEAM_Z - 0.1], [BEAM_X[1], BEAM_Z + 0.1], BEAM),
    beamWest: on([BEAM_X[0], BEAM_Z - 0.1], [BEAM_X[0] + 0.7, BEAM_Z + 0.1], BEAM),
    beamEast: on([BEAM_X[1] - 0.7, BEAM_Z - 0.1], [BEAM_X[1], BEAM_Z + 0.1], BEAM),
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps,
    catStart: { position: new THREE.Vector3(bed[0], 0.05, bed[1]), yaw: 1.75 },
    // Before breakfast: the sun is only just up, and comes in low and a long way across the floor.
    sun: new THREE.Vector3(0.5, -0.3, 0.71).normalize(),
    dawn: true,
    sunWindows: [
      { along: "x", fixed: SOUTH, from: SOUTH_WINDOW[0], to: SOUTH_WINDOW[1], bottom: SOUTH_WINDOW[2], top: SOUTH_WINDOW[3] },
      { along: "z", fixed: WEST, from: WEST_WINDOW[0], to: WEST_WINDOW[1], bottom: WEST_WINDOW[2], top: WEST_WINDOW[3] },
    ],
    openAir: false,
    bounds: zone(WEST - WALL, 0, SOUTH - WALL, EAST + WALL, WALL_HEIGHT, NORTH + WALL),
    scratchPosts: [post],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 0),
    rugs: [],
    rugThickness: 0.012,
  };
}
