import * as THREE from "three";
import { Random } from "../core/math";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as city from "./city";
import { CITY } from "./city";
import { zone, type LampSpec, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import { flower } from "./plants";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The rooftops, in the afternoon: four flat roofs in a row and a corner.
 * From west to east: the roof the fire escape comes up onto, with a man
 * practising the trumpet on it; over a narrow street, a roof with somebody
 * lying in the sun and a chimney that is still in use; over a wider one,
 * which has to be crossed by the washing line, a roof with a skylight, a
 * pigeon loft and somebody's lunch; and north of that, through a gap in a
 * wall, the roof a ginger tom has decided is his, with a patch of sun and a
 * water tank that is the highest place there is.
 *
 * Every roof is at the same height, which is nought: the streets are a long
 * way down. South is -z. This file is the only one that knows where things
 * are here; who is about is the scene's business
 * (`src/game/scenes/rooftops.ts`).
 */

/** How far down the streets are, and how far a cat falls before it is fetched back. */
const DOWN = -14;
const PIT = -4.5;
const SOUTH = -4;
const NORTH = 4;
/** The four roofs, by their west and east edges. */
const FIRST = [-13, -7] as const;
const SECOND = [-5.5, 1] as const;
const THIRD = [4.3, 11] as const;
/** The tom's roof is north of the third, with a wall between. */
const WALL = 4.15;
const FAR = 11;
/** The washing line: which way across it is, and how wide a thing a cat has under its feet on it. */
const LINE_Z = 0;
const LINE_WIDE = 0.14;
/** Where the party wall can be walked through. */
const GAP = [6.4, 7.8] as const;
const PARAPET = 0.3;
const TANK = 2.4;
const LEDGE = 1.2;
const HOARDING = 2.0;

export function buildRooftops(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

  // ---- a long way down ------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  // The street: somewhere for what is knocked off to stop.
  outdoors.ground(b, "asphalt", 0x6d6e72, [-150, -140], [150, 150], DOWN);

  /** A window in the side of one of them, seen from across the street or from the edge of the roof over it. */
  const window = (along: "x" | "z", u: number, y: number, face: number, side: number): void => {
    if (!visual) return;
    const put = (kind: "wood" | "ceramic" | "stucco" | "fabric", tint: number, du: number, dy: number, out: number, wide: number, tall: number, deep: number): void => {
      const w = face + side * out;
      b.box(kind, tint, along === "x" ? [u + du, y + dy, w] : [w, y + dy, u + du], along === "x" ? [wide, tall, deep] : [deep, tall, wide], { collide: false, shadow: false });
    };
    put("ceramic", 0x222b33, 0, 0, 0.004, 0.9, 1.3, 0.006);
    const blind = Math.abs(Math.sin(u * 7.1 + y * 3.3 + face));
    if (blind > 0.45) put("fabric", blind > 0.75 ? 0xd9cdb6 : 0xa9b3b0, 0, 0.65 - blind * 0.35, 0.008, 0.86, blind * 0.7, 0.006);
    for (const edge of [-1, 1]) put("wood", 0xf1ede3, edge * 0.45, 0, 0.02, 0.06, 1.36, 0.05);
    for (const [dy, tall] of [[0.65, 0.06], [0, 0.045], [-0.65, 0.06]] as const) put("wood", 0xf1ede3, 0, dy, 0.02, 0.92, tall, 0.045);
    put("wood", 0xf1ede3, 0, 0, 0.018, 0.026, 1.3, 0.03);
    put("stucco", 0xcfc5b2, 0, -0.74, 0.06, 1.14, 0.08, 0.16);
    put("stucco", 0xcfc5b2, 0, 0.78, 0.02, 1.2, 0.16, 0.05);
  };

  /** A building with a flat roof at nought, and a low wall round the edge of it wherever nothing is to be crossed. */
  const building = (x: readonly [number, number], z: readonly [number, number], tint: number, roof: number): void => {
    b.at(0, 0, 0, 0);
    const cx = (x[0] + x[1]) / 2;
    const cz = (z[0] + z[1]) / 2;
    const walls = tint === CITY.stucco || tint === OUTDOORS.render ? "stucco" : "brick";
    b.box(walls, tint, [cx, DOWN / 2 - 0.02, cz], [x[1] - x[0], -DOWN, z[1] - z[0]], { grain: "x" });
    outdoors.ground(b, "felt", roof, [x[0], z[0]], [x[1], z[1]]);
    // A cornice just under the roof, and a course of stone at every floor below it.
    if (visual) for (const [y, out, tall] of [[-0.28, 0.12, 0.2], [-0.5, 0.05, 0.1], [-3.4, 0.03, 0.12], [-6.4, 0.03, 0.12], [-9.4, 0.03, 0.12]] as const) {
      b.box("stucco", 0xcfc5b2, [cx, y, cz], [x[1] - x[0] + out * 2, tall, z[1] - z[0] + out * 2], { collide: false });
    }
    // Windows down the sides, for the look of the thing from the next roof.
    for (let floor = 0; floor < 3; floor += 1) {
      for (let across = x[0] + 1.2; across < x[1] - 0.8; across += 2.1) {
        for (const side of [-1, 1]) window("x", across, -1.9 - floor * 3, side < 0 ? z[0] : z[1], side);
      }
      for (let across = z[0] + 1.2; across < z[1] - 0.8; across += 2.1) {
        for (const side of [-1, 1]) window("z", across, -1.9 - floor * 3, side < 0 ? x[0] : x[1], side);
      }
    }
  };
  /** A length of the low wall round a roof: something to stand on, and to stop a cat walking off by accident. */
  const parapet = (along: "x" | "z", fixed: number, from: number, to: number, height = PARAPET): void => {
    b.at(0, 0, 0, 0);
    const mid = (from + to) / 2;
    const length = Math.abs(to - from);
    if (along === "x") b.solid([mid, height / 2, fixed], [length, height, 0.22]);
    else b.solid([fixed, height / 2, mid], [0.22, height, length]);
    if (!visual) return;
    if (along === "x") b.box("brick", OUTDOORS.brickDark, [mid, height / 2 - 0.02, fixed], [length, height - 0.05, 0.18], { collide: false });
    else b.box("brick", OUTDOORS.brickDark, [fixed, height / 2 - 0.02, mid], [0.18, height - 0.05, length], { collide: false });
    // Coping stones along the top, and a skirt of lead where the roof meets the foot of it.
    const many = Math.max(1, Math.round(length / 0.7));
    const each = length / many;
    const start = Math.min(from, to);
    for (let index = 0; index < many; index += 1) {
      const u = start + each * (index + 0.5);
      const shade = new THREE.Color(OUTDOORS.paving).multiplyScalar(0.86 + 0.18 * Math.abs(Math.sin(index * 5.3 + fixed))).getHex();
      b.box("stucco", shade, along === "x" ? [u, height - 0.03, fixed] : [fixed, height - 0.03, u], along === "x" ? [each - 0.01, 0.06, 0.24] : [0.24, 0.06, each - 0.01], { collide: false, round: 0.01 });
    }
    b.box("felt", 0x6a6c70, along === "x" ? [mid, 0.045, fixed] : [fixed, 0.045, mid], along === "x" ? [length, 0.09, 0.21] : [0.21, 0.09, length], { collide: false, shadow: false });
  };
  /** A chimney stack with pots on it. Returns the height of the top of the stack. */
  const chimney = (x: number, z: number, height: number, wide = 0.8, deep = 0.6): number => {
    b.at(x, 0, z, 0);
    b.box("brick", OUTDOORS.brickDark, [0, height / 2, 0], [wide, height, deep], { grain: "x" });
    b.box("brick", OUTDOORS.brick, [0, height - 0.14, 0], [wide + 0.05, 0.075, deep + 0.05], { collide: false });
    b.box("felt", 0x6a6c70, [0, 0.07, 0], [wide + 0.03, 0.14, deep + 0.03], { collide: false });
    b.box("stucco", OUTDOORS.paving, [0, height + 0.02, 0], [wide + 0.08, 0.04, deep + 0.08], { collide: false, round: 0.01 });
    for (const side of [-1, 1]) {
      b.cylinder("matte", 0xb5654a, [side * wide * 0.25, height + 0.2, 0], 0.09, 0.32, { collide: "obstacle", segments: 18 });
      b.cylinder("matte", 0xc27558, [side * wide * 0.25, height + 0.35, 0], 0.104, 0.045, { collide: false, segments: 18 });
      b.cylinder("matte", 0x17120f, [side * wide * 0.25, height + 0.3735, 0], 0.078, 0.004, { collide: false, segments: 18, shadow: false });
    }
    return height + 0.04;
  };

  // ---- the first roof: up from the market ------------------------------------------------------
  building(FIRST, [SOUTH, NORTH], OUTDOORS.brickDark, 0x8c8f93);
  parapet("x", SOUTH + 0.11, FIRST[0], FIRST[1]);
  parapet("x", NORTH - 0.11, FIRST[0], FIRST[1]);
  parapet("z", FIRST[0] + 0.11, SOUTH, -0.9);
  parapet("z", FIRST[0] + 0.11, 0.9, NORTH);
  parapet("z", FIRST[1] - 0.11, SOUTH, -1.4);
  parapet("z", FIRST[1] - 0.11, 1.4, NORTH);
  // The top of the fire escape: the rails of it, standing up over the edge.
  b.at(0, 0, 0, 0);
  for (const z of [-0.9, 0.9]) {
    b.cylinder("metal", CITY.iron, [FIRST[0] + 0.1, 0.5, z], 0.02, 1.0, { collide: false, segments: 6 });
    b.box("metal", CITY.iron, [FIRST[0] - 0.4, 0.95, z], [1.0, 0.03, 0.03], { collide: false });
  }
  chimney(-10.6, -2.8, 1.5);
  // Somebody's music stand, and the crate they keep the case on.
  const trumpetAt = at(-9.4, 2.4);
  b.at(trumpetAt.x + 0.75, 0, trumpetAt.z, 0);
  b.cylinder("metal", CITY.iron, [0, 0.55, 0], 0.012, 1.1, { collide: "obstacle", segments: 6 });
  b.box("metal", CITY.iron, [0, 1.15, 0], [0.03, 0.3, 0.4], { collide: false });
  b.box("matte", 0xf3efe7, [-0.018, 1.16, 0], [0.004, 0.24, 0.34], { collide: false, shadow: false });
  city.packingCrate(b, trumpetAt.x - 0.3, trumpetAt.z + 1.0, 0.3, 0.55, 0.4);
  // The aerial: a pole in a block, with the rods at the top of it. Whoever watches the football lives underneath.
  const aerial = at(-8.2, -2.9);
  b.at(aerial.x, 0, aerial.z, 0.3);
  b.box("stucco", OUTDOORS.paving, [0, 0.08, 0], [0.4, 0.16, 0.4], {});
  b.cylinder("metal", 0xb9bec3, [0, 1.2, 0], 0.02, 2.4, { collide: "obstacle", segments: 8 });
  for (const [y, wide] of [[2.3, 0.9], [2.1, 0.7], [1.9, 0.5]] as const) b.box("metal", 0xb9bec3, [0, y, 0], [wide, 0.015, 0.015], { collide: false });

  // ---- the second roof: over the street --------------------------------------------------------
  building(SECOND, [SOUTH, NORTH], CITY.stucco, 0x9a948a);
  parapet("x", SOUTH + 0.11, SECOND[0], SECOND[1]);
  parapet("x", NORTH - 0.11, SECOND[0], SECOND[1]);
  parapet("z", SECOND[0] + 0.11, SOUTH, -1.4);
  parapet("z", SECOND[0] + 0.11, 1.4, NORTH);
  parapet("z", SECOND[1] - 0.11, SOUTH, -0.7);
  parapet("z", SECOND[1] - 0.11, 0.7, NORTH);
  // Somebody lying in the sun, and their towel beside them for when the sun has moved.
  const loungerAt = at(-3.4, 2.5);
  b.at(loungerAt.x, 0, loungerAt.z, 0);
  b.box("wood", CITY.crate, [0, 0.15, 0], [0.62, 0.3, 1.8], { round: 0.01, grain: "z" });
  b.box("fabric", CITY.blue, [0, 0.315, 0], [0.56, 0.03, 1.7], { collide: false, round: 0.012 });
  const towelAt = at(-2.0, 2.5);
  b.at(towelAt.x, 0, towelAt.z, 0.06);
  b.box("fabric", CITY.yellow, [0, 0.012, 0], [0.8, 0.024, 1.5], { round: 0.01 });
  // The chimney that is still in use, and a crate somebody has left against it.
  const stackAt = at(-2.2, -2.8);
  const stackTop = chimney(stackAt.x, stackAt.z, 0.95, 1.0, 0.7);
  city.packingCrate(b, stackAt.x + 0.95, stackAt.z + 0.1, 0, 0.6, 0.45);
  b.at(stackAt.x, 0, stackAt.z, 0);
  b.box("matte", 0x1c1b1a, [0, stackTop + 0.003, 0.2], [0.5, 0.006, 0.22], { collide: false, shadow: false });

  // ---- the washing line ------------------------------------------------------------------------
  // It goes from a post on one roof to a post on the next, and what a cat walks on is the line and nothing wider.
  b.at(0, 0, 0, 0);
  const lineFrom = SECOND[1] - 0.25;
  const lineTo = THIRD[0] + 0.25;
  const lineMid = (lineFrom + lineTo) / 2;
  const lineLong = lineTo - lineFrom;
  b.box("fabric", 0xe9e4d6, [lineMid, -0.03, LINE_Z], [lineLong, 0.06, 0.06], { collide: false, round: 0.028, grain: "x" });
  b.solid([lineMid, -0.03, LINE_Z], [lineLong, 0.06, LINE_WIDE]);
  for (const x of [lineFrom - 0.1, lineTo + 0.1]) {
    for (const side of [-1, 1]) b.cylinder("metal", CITY.iron, [x, 0.3, LINE_Z + side * 0.45], 0.025, 0.6, { collide: "obstacle", segments: 8 });
  }
  // The pegs stand on the line at the near end, where a paw can get at them from the roof.
  const pegs = [0.14, 0.3, 0.46].map((along) => SECOND[1] + along);
  for (const x of pegs) put("peg", x, 0.046, LINE_Z, HALF, { tag: "peg" });

  // ---- the third roof: the skylight, the loft and the lunch ------------------------------------
  building(THIRD, [SOUTH, WALL], OUTDOORS.brick, 0x8f8a82);
  parapet("x", SOUTH + 0.11, THIRD[0], THIRD[1]);
  parapet("z", THIRD[0] + 0.11, SOUTH, -0.7);
  parapet("z", THIRD[0] + 0.11, 0.7, WALL);
  parapet("z", THIRD[1] - 0.11, SOUTH, WALL);
  // The skylight: a kerb with glass on it, and a dining room underneath.
  const skyAt = at(6.2, -2.3);
  const skyTop = 0.24;
  b.at(skyAt.x, 0, skyAt.z, 0);
  b.box("wood", 0x4a4f55, [0, (skyTop - 0.02) / 2, 0], [1.4, skyTop - 0.02, 1.1], { round: 0.01 });
  b.box("glow", 0xffe2a8, [0, skyTop - 0.018, 0], [1.2, 0.004, 0.9], { collide: false, shadow: false });
  lamps.push({ position: at(skyAt.x, skyAt.z, 0.5), colour: 0xffd9a0, intensity: 1.2, distance: 3 });
  // The pigeon loft: a hut on legs no higher than a step, with a door in the west end of it for pigeons.
  const loftAt = at(9.5, -2.5);
  const loftSize = [1.7, 1.15, 1.5] as const;
  const door = [0.62, 0.66] as const;
  b.at(loftAt.x, 0, loftAt.z, 0);
  b.box("planks", 0x7f8f7a, [0, 0.02, 0], [loftSize[0], 0.04, loftSize[2]], { grain: "x" });
  b.box("planks", 0x7f8f7a, [loftSize[0] / 2 - 0.025, loftSize[1] / 2, 0], [0.05, loftSize[1], loftSize[2]], { grain: "z" });
  for (const side of [-1, 1]) {
    b.box("planks", 0x7f8f7a, [0, loftSize[1] / 2, side * (loftSize[2] / 2 - 0.025)], [loftSize[0], loftSize[1], 0.05], { grain: "x" });
    const post = (loftSize[2] - door[0]) / 2;
    b.box("planks", 0x7f8f7a, [-loftSize[0] / 2 + 0.025, loftSize[1] / 2, side * (door[0] / 2 + post / 2)], [0.05, loftSize[1], post], { grain: "z" });
  }
  b.box("planks", 0x7f8f7a, [-loftSize[0] / 2 + 0.025, (loftSize[1] + door[1]) / 2 + 0.02, 0], [0.05, loftSize[1] - door[1] - 0.04, door[0]], { grain: "z" });
  b.box("planks", 0x5f6f5c, [0, loftSize[1] + 0.03, 0], [loftSize[0] + 0.3, 0.06, loftSize[2] + 0.3], { grain: "x" });
  // A perch along the front of it.
  b.box("wood", CITY.crateDark, [-loftSize[0] / 2 - 0.2, 0.03, 0], [0.4, 0.06, 1.2], { grain: "z" });
  // Somebody's garden: tubs of green along the east wall, a chair, and a table with their lunch on it.
  for (const z of [0.6, 1.9, 3.2]) {
    b.at(THIRD[1] - 0.55, 0, z, 0);
    b.box("boards", CITY.crateDark, [0, 0.2, 0], [0.5, 0.4, 1.0], { grain: "z" });
    if (visual) {
      b.box("soil", OUTDOORS.soil, [0, 0.4, 0], [0.44, 0.02, 0.94], { collide: false });
      const sprouting = new Random(Math.round(z * 10));
      for (const along of [-0.3, 0, 0.3]) outdoors.bush(b, THIRD[1] - 0.55 + sprouting.signed() * 0.05, 0.4, z + along, 0.2, 0.24 + sprouting.next() * 0.2, sprouting.pick([0x6a9a4a, 0x86a052, 0x5a8a56]), "small", 0.13);
      for (let bloom = 0; bloom < 9; bloom += 1) flower(b, sprouting, THIRD[1] - 0.55 + sprouting.signed() * 0.17, 0.4, z + sprouting.signed() * 0.42, Math.round(z), 1.1);
    }
  }
  const tableAt = at(9.0, 2.2);
  const tableTop = city.packingCrate(b, tableAt.x, tableAt.z, 0.1, 1.0, 0.42, CITY.crateDark);
  b.at(tableAt.x, 0, tableAt.z, 0.1);
  b.box("fabric", CITY.cloth, [0, tableTop + 0.004, 0], [0.9, 0.008, 0.9], { collide: false });
  city.cafeChair(b, tableAt.x + 0.2, tableAt.z + 1.0, Math.PI, CITY.blue);
  put("plate", tableAt.x + 0.2, tableTop + 0.021, tableAt.z, 0);
  put("sandwich", tableAt.x + 0.2, tableTop + 0.058, tableAt.z, 0.4, { tag: "lunch" });
  put("mug", tableAt.x + 0.3, tableTop + 0.057, tableAt.z - 0.3, 1.1, { tint: 0x3f6f8f });

  // ---- the tom's roof --------------------------------------------------------------------------
  building(THIRD, [WALL, FAR], CITY.stucco, 0x9c968c);
  // The wall between the two, with the way through it.
  parapet("x", WALL, THIRD[0], GAP[0], 0.55);
  parapet("x", WALL, GAP[1], THIRD[1], 0.55);
  parapet("z", THIRD[0] + 0.11, WALL, FAR);
  parapet("z", THIRD[1] - 0.11, WALL, FAR);
  parapet("x", FAR - 0.11, THIRD[0], 8.6);
  // The best of the sun: a square of old roofing felt that has been warm since noon.
  const sunAt = at(6.6, 7.3);
  b.at(sunAt.x, 0, sunAt.z, 0.1);
  b.box("felt", 0x4d4a46, [0, 0.008, 0], [1.6, 0.016, 1.3], { round: 0.008 });
  chimney(5.2, 9.9, 1.3);
  // The water tank, on a staging: a crate to the staging, the staging to the top of the tank.
  const tankAt = at(9.6, 9.6);
  b.at(tankAt.x, 0, tankAt.z, 0);
  b.box("planks", CITY.crateDark, [0, LEDGE - 0.04, 0], [2.2, 0.08, 2.0], { grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) b.box("metal", CITY.iron, [fx * 1.0, (LEDGE - 0.08) / 2, fz * 0.9], [0.08, LEDGE - 0.08, 0.08], { collide: "obstacle" });
  }
  b.cylinder("metal", 0x7d8a8f, [0.3, (LEDGE + TANK) / 2, 0.1], 0.72, TANK - LEDGE, { segments: 20 });
  b.cylinder("metal", 0x6a767b, [0.3, TANK + 0.01, 0.1], 0.76, 0.02, { collide: false, segments: 20 });
  city.packingCrate(b, tankAt.x - 1.5, tankAt.z - 0.2, 0.1, 0.7, 0.55);
  // Past the tank, the back of a hoarding: a plank walk that goes out over the street towards the hills.
  b.at(0, 0, 0, 0);
  const walkX = tankAt.x + 0.3;
  b.box("planks", CITY.crate, [walkX, HOARDING - 0.03, FAR + 1.05], [0.8, 0.06, 3.3], { grain: "z" });
  for (const z of [FAR + 0.2, FAR + 2.5]) b.box("metal", CITY.iron, [walkX, HOARDING / 2 - 0.03, z], [0.06, HOARDING - 0.06, 0.06], { collide: "obstacle" });
  b.box("matte", 0xd9c9a8, [walkX + 0.45, HOARDING + 0.7, FAR + 1.4], [0.06, 1.6, 2.8], { collide: "obstacle" });

  // ---- what there is to look at ----------------------------------------------------------------
  // Other roofs, lower down and further off; and the hills, a long way north.
  for (const [x, z, w, d, top, tint] of [
    [-22, 2, 10, 12, -2, OUTDOORS.brick],
    [-6, -16, 16, 10, -3, OUTDOORS.render],
    [20, -4, 10, 14, -1.5, OUTDOORS.brickDark],
    [-8, 20, 14, 10, -4, CITY.stucco],
    [24, 18, 12, 12, -2.5, OUTDOORS.render],
  ] as const) {
    outdoors.farHouse(b, x, z, w, top - DOWN, d, tint, { ground: DOWN, kind: tint === CITY.stucco || tint === OUTDOORS.render ? "stucco" : "brick" });
  }
  if (visual) {
    // More of the town beyond those: roofs all the way to the hills.
    const random = new Random(19);
    for (let index = 0; index < 34; index += 1) {
      const angle = random.next() * Math.PI * 2;
      const out = random.range(34, 74);
      const x = Math.cos(angle) * out;
      const z = 4 + Math.sin(angle) * out;
      const wall = random.pick([OUTDOORS.brick, OUTDOORS.brickDark, OUTDOORS.render, CITY.stucco]);
      outdoors.farHouse(b, x, z, random.range(8, 14), random.range(7, 12.5), random.range(7, 12), wall, { ground: DOWN, kind: wall === OUTDOORS.render || wall === CITY.stucco ? "stucco" : "brick" });
    }
    // Vents, a duct and a cable or two: what a flat roof collects.
    for (const [x, z, high] of [[-11.9, 2.9, 0.5], [-4.6, -3.2, 0.4], [0.2, 3.1, 0.45], [5.2, 3.3, 0.4], [10.1, 5.0, 0.5]] as const) {
      b.at(x, 0, z, 0);
      b.cylinder("metal", 0x9aa0a4, [0, high / 2, 0], 0.07, high, { collide: false, segments: 14 });
      b.cylinder("metal", 0x8a9094, [0, high + 0.03, 0], 0.13, 0.05, { collide: false, segments: 16, radiusTop: 0.05 });
      b.cylinder("felt", 0x55575a, [0, 0.02, 0], 0.15, 0.04, { collide: false, segments: 16, radiusTop: 0.1 });
    }
  }

  const group = b.finish();

  // ---- what moves ------------------------------------------------------------------------------
  // The duvet over the line: nothing gets past it while it is there.
  const duvet = new Mover(physics, visual, at(lineMid + 0.25, LINE_Z), 0, (m) => {
    m.box("fabric", 0xf3efe7, [0, 0.02, 0], [1.5, 0.1, 0.34], { collide: false, round: 0.045, grain: "x" });
    for (const side of [-1, 1]) m.box("fabric", 0xe9dfe6, [0, -0.55, side * 0.15], [1.5, 1.1, 0.05], { collide: false, round: 0.02, grain: "y" });
    m.solid([0, 0.3, 0], [1.5, 0.7, 0.4], "obstacle");
  });
  // Where it ends up: over a balcony two floors down.
  const landed = new Mover(physics, visual, at(lineMid, LINE_Z - 0.6, -6.2), 0.4, (m) => {
    m.box("fabric", 0xf3efe7, [0, 0, 0], [1.6, 0.12, 1.3], { collide: false, round: 0.05 });
  });
  landed.show(false);
  // The loft's hatch, tied shut.
  const hatch = new Mover(physics, visual, at(loftAt.x - loftSize[0] / 2 - 0.02, loftAt.z), 0, (m) => {
    m.box("planks", 0x5f6f5c, [0, door[1] / 2 + 0.02, 0], [0.03, door[1], door[0]], { collide: false, grain: "z" });
    m.box("fabric", 0xe9e4d6, [-0.02, door[1] / 2, 0], [0.012, 0.03, door[0] + 0.3], { collide: false, shadow: false });
    m.solid([0, door[1] / 2 + 0.02, 0], [0.06, door[1], door[0]], "obstacle");
  });
  // The skylight's glass: shut, and stood up on its hinges.
  const pane = new Mover(physics, visual, at(skyAt.x, skyAt.z, skyTop), 0, (m) => {
    m.box("glass", 0xbfd6e2, [0, -0.008, 0], [1.3, 0.016, 1.0], { collide: false, shadow: false });
    m.solid([0, -0.012, 0], [1.3, 0.024, 1.0]);
  });
  const paneOpen = new Mover(physics, visual, at(skyAt.x, skyAt.z - 0.5, skyTop), 0, (m) => {
    m.box("glass", 0xbfd6e2, [0, 0.5, 0], [1.3, 1.0, 0.016], { collide: false, shadow: false });
    m.box("wood", 0x8a6a4a, [0.5, 0.35, 0.25], [0.03, 0.9, 0.03], { collide: false });
    m.solid([0, 0.5, 0], [1.3, 1.0, 0.03], "obstacle");
  });
  paneOpen.show(false);
  group.add(duvet.group, landed.group, hatch.group, pane.group, paneOpen.group);
  physics.refresh();

  const zones = {
    // Over the narrow street, on the second roof, with all four feet.
    second: zone(SECOND[0], -0.1, SOUTH, SECOND[1], 2.5, NORTH),
    // Out on the line, and over on the far side of it.
    onLine: zone(lineFrom + 0.5, -0.2, LINE_Z - 0.3, lineTo - 0.5, 0.8, LINE_Z + 0.3),
    east: zone(THIRD[0], -0.1, SOUTH, THIRD[1], 4, FAR),
    loft: zone(loftAt.x - loftSize[0] / 2 + 0.15, 0, loftAt.z - loftSize[2] / 2 + 0.05, loftAt.x + loftSize[0] / 2 - 0.05, loftSize[1], loftAt.z + loftSize[2] / 2 - 0.05),
    loftTop: zone(loftAt.x - loftSize[0] / 2 - 0.1, loftSize[1], loftAt.z - loftSize[2] / 2 - 0.1, loftAt.x + loftSize[0] / 2 + 0.1, loftSize[1] + 0.8, loftAt.z + loftSize[2] / 2 + 0.1),
    skylight: zone(skyAt.x - 0.7, skyTop - 0.08, skyAt.z - 0.55, skyAt.x + 0.7, skyTop + 0.7, skyAt.z + 0.55),
    tomRoof: zone(THIRD[0], -0.1, WALL + 0.15, THIRD[1], 1.0, FAR),
    sun: zone(sunAt.x - 0.8, -0.05, sunAt.z - 0.65, sunAt.x + 0.8, 0.6, sunAt.z + 0.65),
    tankTop: zone(tankAt.x - 0.45, TANK - 0.1, tankAt.z - 0.65, tankAt.x + 1.05, TANK + 0.8, tankAt.z + 0.85),
    hills: zone(walkX - 0.45, HOARDING - 0.1, FAR + 1.6, walkX + 0.45, HOARDING + 0.8, FAR + 2.8),
    towel: zone(towelAt.x - 0.4, -0.05, towelAt.z - 0.75, towelAt.x + 0.4, 0.5, towelAt.z + 0.75),
    stack: zone(stackAt.x - 0.5, stackTop - 0.08, stackAt.z - 0.35, stackAt.x + 0.5, stackTop + 0.7, stackAt.z + 0.35),
  };

  const posts: Record<string, readonly Post[]> = {
    trumpeter: [{ position: trumpetAt, yaw: HALF }],
    sunbather: [{ position: at(loungerAt.x, loungerAt.z + 0.35), yaw: Math.PI, seat: 0.33 }],
  };

  const spots = {
    aerial,
    // Whoever is watching the football, a floor down.
    below: at(aerial.x, aerial.z, -1.5),
    towel: towelAt,
    loftFront: at(loftAt.x - loftSize[0] / 2 - 0.9, loftAt.z),
    loftRoost: at(loftAt.x, loftAt.z, loftSize[1] + 0.07),
    wallRoost: at(8.2, SOUTH + 0.11, PARAPET + 0.01),
    skylight: at(skyAt.x, skyAt.z, skyTop),
    // The kerb of the skylight, on the side that opens.
    kerb: at(skyAt.x, skyAt.z + 0.48, skyTop + 0.03),
    table: at(tableAt.x, tableAt.z, tableTop),
    sun: sunAt,
    sulk: at(5.4, 8.6),
    landed: landed.position.clone(),
  };

  const routes = {
    // The tom's round: his patch of sun, the way in, and the foot of the tank.
    tom: [sunAt, at((GAP[0] + GAP[1]) / 2, WALL + 1.3), at(8.0, 8.3)],
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps,
    // Just up off the fire escape, with the whole of it ahead.
    catStart: { position: new THREE.Vector3(FIRST[0] + 1.2, 0.02, 0), yaw: HALF },
    // The afternoon: the sun is in the south-west and going down.
    sun: new THREE.Vector3(0.52, -0.62, 0.58).normalize(),
    sunWindows: [],
    openAir: true,
    outlook: "hills",
    bounds: zone(FIRST[0], 0, SOUTH, THIRD[1], 5, FAR + 3),
    scratchPosts: [new THREE.Vector3(aerial.x, 0.3, aerial.z)],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 0),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    routes,
    movers: { duvet, landed, hatch, pane, paneOpen },
    pit: PIT,
  };
}
