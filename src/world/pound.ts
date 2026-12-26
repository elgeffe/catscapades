import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as city from "./city";
import * as furniture from "./furniture";
import { zone, type LampSpec, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import { sign } from "./signs";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The pound: the animal control building on the edge of town, at night.
 *
 * A kennel block on the west, with a corridor down the middle of it: five
 * pens along the north side of the corridor and two along the south, and a
 * laundry beside those two. The office is east of the corridor, the back
 * passage runs east under the office from the laundry, and the yard is
 * beyond both, with the vans in it and a gate in its far fence. Past the
 * gate there are trees.
 *
 * There are three ways into the office, and how the night shift went
 * decides which of them is open (`src/game/scenes/pound.ts`): its door from
 * the corridor, its door from the back passage, or its window from the
 * yard. This file builds all three, and the movers to shut them.
 *
 * South is -z. This file is the only one that knows where things are here.
 */

const WEST = -12;
const EAST = 15;
const SOUTH = -4.6;
const NORTH = 4.6;
/** The outside walls, the walls between rooms, and the walls between pens. */
const WALL = 3.0;
const PEN_WALL = 2.0;
const THICK = 0.14;
/** The corridor down the kennel block, between its two rows of pen fronts. */
const CORRIDOR = [-1, 1] as const;
/** Where the kennel block stops and the office starts, and where the office and the back passage meet. */
const OFFICE_WEST = 2;
const OFFICE_EAST = 7;
const OFFICE_SOUTH = -2.4;
/** The pens: the middles of the five along the north side, and the two along the south. */
export const NORTH_PENS = [-10.6, -7.8, -5.0, -2.2, 0.6] as const;
export const SOUTH_PENS = [-10.6, -7.8] as const;
const PEN_DIVIDERS = [-9.2, -6.4, -3.6, -0.8] as const;
/** How wide a pen's door is. */
const DOOR = 0.9;
/** The way from the corridor into the laundry, which has no door. */
const LAUNDRY_GAP = [-4.2, -3.2] as const;
/** The high shelf along the corridor, out of reach of a torch. */
export const SHELF = 1.45;
const SILL = 0.95;
/** The yard gate, in the east fence, and how wide it is. */
const GATE_Z = 1.0;
const GATE = 1.2;

/** What a building like this has on its walls and round its floor: a painted dado, pipes, drains, numbers over the pens. */
function details(b: Builder): void {
  b.at(0, 0, 0, 0);
  const dado = 0xa3c0b2;
  const run = (along: "x" | "z", fixed: number, from: number, to: number): void => {
    const mid = (from + to) / 2;
    const long = to - from;
    const put = (kind: "ceramic" | "matte", tint: number, y: number, tall: number): void => {
      b.box(kind, tint, along === "x" ? [mid, y, fixed] : [fixed, y, mid], along === "x" ? [long, tall, 0.006] : [0.006, tall, long], { collide: false, shadow: false });
    };
    put("ceramic", dado, 0.52, 1.04);
    put("matte", 0x5a7a70, 1.06, 0.035);
  };
  const face = THICK / 2 + 0.003;
  run("x", NORTH - face, WEST + face, OFFICE_WEST - face);
  run("x", SOUTH + face, WEST + face, OFFICE_EAST - face);
  run("z", WEST + face, CORRIDOR[1], NORTH - face);
  run("z", WEST + face, SOUTH + face, CORRIDOR[0]);
  for (const x of PEN_DIVIDERS) for (const side of [-1, 1]) run("z", x + side * face, CORRIDOR[1], NORTH - face);
  // A drain down the middle of the corridor, and a number and a clipboard on every pen.
  b.box("metal", 0x5a5f63, [(WEST + OFFICE_WEST) / 2, 0.001, 0], [OFFICE_WEST - WEST - 0.2, 0.004, 0.14], { collide: false, shadow: false });
  for (let x = WEST + 0.2; x < OFFICE_WEST - 0.2; x += 0.09) b.box("matte", 0x15171a, [x, 0.0036, 0], [0.04, 0.002, 0.11], { collide: false, shadow: false });
  [...NORTH_PENS.map((x) => [x, CORRIDOR[1], Math.PI] as const), ...SOUTH_PENS.map((x) => [x, CORRIDOR[0], 0] as const)].forEach(([x, z, turn], index) => {
    const out = turn === 0 ? 1 : -1;
    b.box("metal", 0x3f4448, [x + 0.72, 1.62, z + out * 0.04], [0.24, 0.24, 0.012], { collide: false });
    sign(b, String(index + 1), [x + 0.72, 1.62, z + out * 0.048], 0.22, 0.22, { paper: 0xe9e2c8 }, turn);
    b.box("wood", 0x8a6a4a, [x + 0.72, 1.24, z + out * 0.04], [0.2, 0.28, 0.01], { collide: false });
    b.box("matte", 0xf6f3ea, [x + 0.72, 1.23, z + out * 0.047], [0.17, 0.23, 0.003], { collide: false, shadow: false });
    for (let line = 0; line < 5; line += 1) b.box("matte", 0x7a7f86, [x + 0.72, 1.3 - line * 0.034, z + out * 0.05], [0.12 - (line % 3) * 0.02, 0.006, 0.002], { collide: false, shadow: false });
  });
  // Pipes along the top of the corridor, with a wheel on one.
  for (const [y, z, tint] of [[2.78, CORRIDOR[0] + 0.12, 0x9aa09a], [2.66, CORRIDOR[0] + 0.1, 0xb07a4a]] as const) {
    b.shape("metal", tint, new THREE.CylinderGeometry(0.032, 0.032, 8.4, 10), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-2.2, y, z));
    for (let x = -6; x < 2; x += 1.6) b.box("metal", 0x5a5f63, [x, y, z], [0.03, 0.09, 0.09], { collide: false });
  }
  b.shape("ceramic", 0xb5332a, new THREE.TorusGeometry(0.08, 0.014, 8, 20), new THREE.Matrix4().makeTranslation(-3.0, 2.66, CORRIDOR[0] + 0.2));
  // What can be seen of a yard at night from the gate: somewhere to hose things down.
  b.cylinder("metal", 0x9aa09a, [OFFICE_EAST + 0.12, 0.45, 0.6], 0.018, 0.9, { collide: false, segments: 8 });
  b.shape("plastic", 0x3f7a4a, new THREE.TorusGeometry(0.17, 0.02, 8, 26), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(OFFICE_EAST + 0.12, 0.72, 0.95));
  b.shape("plastic", 0x3f7a4a, new THREE.TorusGeometry(0.13, 0.02, 8, 26), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(OFFICE_EAST + 0.14, 0.72, 0.95));
}

export function buildPound(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
  /** A strip light on a ceiling nobody built, and the light from it. */
  const tube = (x: number, z: number, colour = 0xeaf2ff, intensity = 3.2, distance = 7, tag?: string): void => {
    b.at(0, 0, 0, 0);
    b.box("glow", colour, [x, WALL - 0.04, z], [1.2, 0.04, 0.12], { collide: false, shadow: false });
    lamps.push({ position: at(x, z, WALL - 0.3), colour, intensity, distance, tag });
  };
  /** A wall along x or along z, from one end to the other, with gaps (from, to, bottom, top) where there are doors and windows. */
  const wall = (along: "x" | "z", fixed: number, from: number, to: number, height: number, gaps: readonly (readonly [number, number, number, number])[] = [], tint = 0xd9d4c6): void => {
    b.at(0, 0, 0, 0);
    const pieces: [number, number, number, number][] = [];
    let start = from;
    const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
    for (const [g0, g1, bottom, top] of sorted) {
      if (g0 > start) pieces.push([start, g0, 0, height]);
      if (bottom > 0) pieces.push([g0, g1, 0, bottom]);
      if (top < height) pieces.push([g0, g1, top, height]);
      start = g1;
    }
    if (start < to) pieces.push([start, to, 0, height]);
    for (const [p0, p1, y0, y1] of pieces) {
      const mid = (p0 + p1) / 2;
      const length = p1 - p0;
      if (along === "x") b.box("plaster", tint, [mid, (y0 + y1) / 2, fixed], [length, y1 - y0, THICK], { grain: "x" });
      else b.box("plaster", tint, [fixed, (y0 + y1) / 2, mid], [THICK, y1 - y0, length], { grain: "z" });
    }
  };
  /** The front of a row of pens: bars from one end to the other, with a doorway in the middle of each pen. */
  const bars = (z: number, from: number, to: number, doors: readonly number[]): void => {
    b.at(0, 0, 0, 0);
    const gaps = doors.map((x) => [x - DOOR / 2, x + DOOR / 2] as const);
    let start = from;
    for (const [g0, g1] of [...gaps, [to, to] as const]) {
      if (g0 > start + 0.01) {
        const mid = (start + g0) / 2;
        // One solid thing for a cat to come up against; bars to look at.
        b.solid([mid, PEN_WALL / 2, z], [g0 - start, PEN_WALL, 0.06], "obstacle");
        if (visual) {
          b.box("metal", 0x8e959c, [mid, PEN_WALL - 0.03, z], [g0 - start, 0.05, 0.05], { collide: false });
          b.box("metal", 0x8e959c, [mid, 0.06, z], [g0 - start, 0.05, 0.05], { collide: false });
          for (let x = start + 0.06; x < g0 - 0.02; x += 0.11) b.cylinder("metal", 0xa9afb6, [x, PEN_WALL / 2, z], 0.008, PEN_WALL, { collide: false, segments: 6 });
        }
      }
      start = g1;
    }
  };

  // ---- the floor --------------------------------------------------------------------------------
  outdoors.ground(b, "tile", 0x8a8f86, [WEST, SOUTH], [OFFICE_EAST, NORTH]);
  outdoors.ground(b, "planks", 0x8a6f52, [OFFICE_WEST, OFFICE_SOUTH], [OFFICE_EAST, NORTH], 0.004);
  outdoors.ground(b, "asphalt", 0x6d6e72, [OFFICE_EAST, SOUTH], [EAST, NORTH]);
  // Past the gate: grass, and the dark shapes of trees, and nothing else for a long way.
  outdoors.ground(b, "turf", OUTDOORS.grass, [EAST, GATE_Z - 3], [EAST + 4, GATE_Z + 3]);
  outdoors.beyond(b, [WEST, SOUTH], [EAST + 4, NORTH]);
  for (const [x, z, h] of [[EAST + 2.2, GATE_Z - 2.2, 3.4], [EAST + 3.1, GATE_Z + 1.6, 3.8], [EAST + 1.4, GATE_Z + 2.4, 2.9]] as const) outdoors.tree(b, x, z, h, 0.2);

  // ---- the walls --------------------------------------------------------------------------------
  wall("x", SOUTH, WEST, OFFICE_EAST, WALL);
  wall("x", NORTH, WEST, OFFICE_EAST, WALL);
  wall("z", WEST, SOUTH, NORTH, WALL);
  // The office's east wall is the building's: a door at the end of the back passage, and the office window.
  wall("z", OFFICE_EAST, SOUTH, NORTH, WALL, [[-4.05, -2.95, 0, 2.1], [1.6, 2.8, SILL, 2.0]], 0xcfc6b4);
  // The pens: dividers between them, and bars along the corridor.
  for (const x of PEN_DIVIDERS) wall("z", x, CORRIDOR[1], NORTH, PEN_WALL, [], 0xc9d1c6);
  bars(CORRIDOR[1], WEST, OFFICE_WEST, NORTH_PENS);
  wall("z", -9.2, SOUTH, CORRIDOR[0], PEN_WALL, [], 0xc9d1c6);
  bars(CORRIDOR[0], WEST, -6.4, SOUTH_PENS);
  // The laundry: a wall along the corridor with a way in, and one between it and the tortoise.
  wall("z", -6.4, SOUTH, CORRIDOR[0], WALL);
  wall("x", CORRIDOR[0], -6.4, OFFICE_WEST, WALL, [[LAUNDRY_GAP[0], LAUNDRY_GAP[1], 0, 2.1]]);
  // The office: a door from the end of the corridor, and one from the back passage.
  wall("z", OFFICE_WEST, OFFICE_SOUTH, NORTH, WALL, [[-0.45, 0.45, 0, 2.1]]);
  wall("x", OFFICE_SOUTH, OFFICE_WEST, OFFICE_EAST, WALL, [[4.2, 5.0, 0, 2.1]]);
  // The yard's fence, and the gate in it.
  outdoors.fence(b, "x", SOUTH, OFFICE_EAST, EAST, 2.3, 0x6a6f74);
  outdoors.fence(b, "x", NORTH, OFFICE_EAST, EAST, 2.3, 0x6a6f74);
  outdoors.fence(b, "z", EAST, SOUTH, GATE_Z - GATE / 2, 2.3, 0x6a6f74);
  outdoors.fence(b, "z", EAST, GATE_Z + GATE / 2, NORTH, 2.3, 0x6a6f74);
  outdoors.edge(b, "x", GATE_Z - 3, EAST, EAST + 4);
  outdoors.edge(b, "x", GATE_Z + 3, EAST, EAST + 4);
  outdoors.edge(b, "z", EAST + 4, GATE_Z - 3, GATE_Z + 3);

  // ---- the pens ---------------------------------------------------------------------------------
  // Each has a bench to sleep on along the back, a bowl, and what is particular to whoever lives in it.
  const benchTop = 0.45;
  NORTH_PENS.forEach((x, index) => {
    b.at(x, 0, NORTH - 0.35, 0);
    b.box("wood", 0xa98a66, [0, benchTop - 0.03, 0], [1.9, 0.06, 0.5], { round: 0.01, grain: "x" });
    b.solid([0, benchTop / 2, 0], [1.9, benchTop - 0.06, 0.5]);
    b.box("fabric", [0x6a8a9c, 0x9c6a5a, 0x8a7a4a, 0x5a7a5a, 0x3a3a3a][index] as number, [0.3, benchTop + 0.03, 0], [0.8, 0.06, 0.42], { collide: false, round: 0.02 });
    b.at(0, 0, 0, 0);
    b.cylinder("metal", 0xc7ccd1, [x - 0.8, 0.03, CORRIDOR[1] + 0.35], 0.09, 0.06, { collide: false, segments: 14 });
  });
  // The parrot's perch, in the fourth.
  b.at(0, 0, 0, 0);
  b.cylinder("wood", 0x8a6a4a, [NORTH_PENS[3] + 0.5, 0.6, 2.8], 0.025, 1.2, { collide: "obstacle", segments: 8 });
  b.box("wood", 0x8a6a4a, [NORTH_PENS[3] + 0.5, 1.2, 2.8], [0.6, 0.04, 0.04], { collide: false });
  // The rabbits' hutch, and the tortoise's lamp and lettuce.
  b.at(SOUTH_PENS[0], 0, SOUTH + 0.5, 0);
  b.box("wood", 0xb8956a, [0, 0.2, 0], [1.2, 0.4, 0.6], { round: 0.01 });
  b.box("matte", 0x15130f, [0.3, 0.16, 0.301], [0.24, 0.2, 0.004], { collide: false, shadow: false });
  b.at(SOUTH_PENS[1], 0, 0, 0);
  b.box("glow", 0xffb070, [0, 1.6, SOUTH + 0.8], [0.25, 0.08, 0.25], { collide: false, shadow: false });
  b.box("fabric", 0x8fbf5a, [0.3, 0.02, SOUTH + 1.2], [0.3, 0.04, 0.25], { collide: false, round: 0.02 });
  lamps.push({ position: at(SOUTH_PENS[1], SOUTH + 0.8, 1.4), colour: 0xffb070, intensity: 1.4, distance: 2.5 });

  // ---- the corridor -----------------------------------------------------------------------------
  // A high shelf down the south side, with feed sacks on it, and the sacks it was got up to by.
  b.at(0, 0, 0, 0);
  for (const [from, to] of [[WEST, -6.5], [-2.6, OFFICE_WEST - 0.1]] as const) {
    b.box("wood", 0x8a6a4a, [(from + to) / 2, SHELF - 0.02, CORRIDOR[0] + 0.19], [to - from, 0.04, 0.32], { round: 0.006, grain: "x" });
    for (let x = from + 0.6; x < to - 0.3; x += 1.6) b.box("metal", 0x33363b, [x, SHELF - 0.12, CORRIDOR[0] + 0.05], [0.03, 0.2, 0.03], { collide: false });
  }
  b.box("fabric", 0xc9b08a, [-8.6, SHELF + 0.12, CORRIDOR[0] + 0.19], [0.5, 0.22, 0.28], { round: 0.06 });
  b.box("fabric", 0xc9b08a, [0.9, SHELF + 0.12, CORRIDOR[0] + 0.19], [0.5, 0.22, 0.28], { round: 0.06 });
  // Up at the west end by the sacks; at the east end by the trolley.
  b.box("fabric", 0xb8a07a, [WEST + 0.4, 0.28, CORRIDOR[0] + 0.32], [0.55, 0.56, 0.5], { round: 0.08 });
  b.box("fabric", 0xc9b08a, [WEST + 0.45, 0.68, CORRIDOR[0] + 0.3], [0.45, 0.24, 0.4], { round: 0.06, collide: false });
  b.at(-1.4, 0, CORRIDOR[0] + 0.3, 0);
  b.box("metal", 0xb8bec4, [0, 0.82, 0], [0.8, 0.03, 0.45], { round: 0.01 });
  b.box("metal", 0xb8bec4, [0, 0.3, 0], [0.8, 0.03, 0.45], { collide: false });
  b.solid([0, 0.41, 0], [0.8, 0.8, 0.45], "obstacle");
  tube(-9.2, 0, 0xeaf2ff, 3.2, 7);
  tube(-3.6, 0, 0xeaf2ff, 3.2, 7);
  tube(0.6, 0, 0xeaf2ff, 2.6, 6);
  b.at(0, 0, 0, 0);
  // A notice on the wall at the end: the rules, which nobody reads.
  sign(b, "RULES\nno barking\nno digging\nno opening\nof doors", [OFFICE_WEST - 0.076, 1.5, 0.75], 0.34, 0.44, { border: true }, -Math.PI / 2);
  if (visual) details(b);

  // ---- the laundry and the back passage -----------------------------------------------------
  b.at(0, 0, 0, 0);
  for (const x of [-5.6, -4.8]) furniture.appliance(b, x, 0, SOUTH + 0.35, 0, [0.6, 0.85, 0.6], 0xf3efe7);
  const towelsAt = at(-2.2, SOUTH + 0.55);
  outdoors.washingBasket(b, towelsAt.x, towelsAt.z, 0);
  const lostAt = at(0.9, SOUTH + 0.45);
  city.openBox(b, lostAt.x, lostAt.z, 0, 0.55, 0.42, 0.26);
  put("toyMouse", lostAt.x + 0.08, 0.04, lostAt.z, 0.6, { tag: "lostMouse" });
  b.at(0, 0, 0, 0);
  sign(b, "LOST & FOUND", [lostAt.x, 0.44, SOUTH + 0.078], 0.6, 0.14, { paper: 0x2c2d31, ink: 0xf3efe7 });
  tube(-4.2, -2.8, 0xfff1d6, 2.6, 6, "laundry");
  tube(4.6, -3.5, 0xfff1d6, 2.0, 5, "passage");

  // ---- the office -------------------------------------------------------------------------------
  const deskAt = at(4.6, 2.9);
  furniture.desk(b, deskAt.x, deskAt.z, Math.PI);
  furniture.officeChair(b, deskAt.x, deskAt.z - 0.75, 0);
  const cardAt = at(deskAt.x + 0.35, deskAt.z - 0.05, 0.745);
  b.at(0, 0, 0, 0);
  b.box("matte", 0xf3efe7, [cardAt.x, cardAt.y, cardAt.z], [0.22, 0.004, 0.15], { collide: false, shadow: false });
  b.box("matte", 0xc98a4a, [cardAt.x - 0.05, cardAt.y + 0.002, cardAt.z], [0.08, 0.002, 0.1], { collide: false, shadow: false });
  // The radio, and the ink pad and the forms.
  b.box("plastic", 0x2c2d31, [deskAt.x - 0.5, 0.82, deskAt.z + 0.15], [0.28, 0.16, 0.12], { round: 0.02, collide: false });
  b.box("glow", 0xffb070, [deskAt.x - 0.45, 0.85, deskAt.z + 0.088], [0.1, 0.03, 0.004], { collide: false, shadow: false });
  const inkAt = at(deskAt.x - 0.15, deskAt.z + 0.1, 0.745);
  b.box("plastic", 0x2f3a4a, [inkAt.x, inkAt.y + 0.008, inkAt.z], [0.14, 0.016, 0.09], { collide: false, round: 0.004 });
  const formsAt = at(deskAt.x + 0.1, deskAt.z + 0.2, 0.745);
  b.box("matte", 0xf3efe7, [formsAt.x, formsAt.y + 0.01, formsAt.z], [0.21, 0.02, 0.29], { collide: false });
  // The filing cabinet, and over it the button that opens every pen at once, for when there is a fire.
  const panelAt = at(OFFICE_WEST + 0.45, NORTH - 0.08, 1.38);
  furniture.filingCabinet(b, panelAt.x, NORTH - 0.32, Math.PI, 0.95);
  b.at(0, 0, 0, 0);
  b.box("metal", 0xe9e2d2, [panelAt.x, panelAt.y, panelAt.z], [0.3, 0.3, 0.06], { collide: false });
  b.cylinder("plastic", 0xd9312a, [panelAt.x, panelAt.y, panelAt.z - 0.04], 0.06, 0.03, { collide: false, segments: 16 });
  // The photocopier, which copies what is put on it.
  const copierAt = at(OFFICE_EAST - 0.55, NORTH - 0.5);
  b.at(copierAt.x, 0, copierAt.z, 0);
  b.box("plastic", 0xd9d4c6, [0, 0.45, 0], [0.7, 0.9, 0.6], { round: 0.03 });
  b.box("glass", 0x8fb4c8, [0, 0.905, 0], [0.5, 0.01, 0.4], { collide: false });
  // A counter under the window, to land on coming in from the yard, and a notice board.
  b.at(0, 0, 0, 0);
  b.box("wood", 0xa98a66, [OFFICE_EAST - 0.3, 0.8, 2.2], [0.5, 0.05, 1.9], { round: 0.01 });
  b.solid([OFFICE_EAST - 0.3, 0.39, 2.2], [0.5, 0.78, 1.9], "obstacle");
  b.box("wood", 0x8a6a4a, [OFFICE_WEST + 0.08, 1.6, 2.6], [0.02, 0.8, 1.2], { collide: false });
  for (const [dz, dy, tint] of [[-0.3, 0.15, 0xf3efe7], [0.2, 0.2, 0xe3cf9a], [0.05, -0.2, 0xf3efe7]] as const) b.box("matte", tint, [OFFICE_WEST + 0.095, 1.6 + dy, 2.6 + dz], [0.004, 0.24, 0.18], { collide: false, shadow: false });
  lamps.push({ position: at(deskAt.x, deskAt.z, 1.6), colour: 0xffd9a0, intensity: 2.2, distance: 5, shaded: true });
  tube(4.6, 0.6, 0xeaf2ff, 2.2, 6);
  // Outside the window: a sill to jump up onto from the yard.
  b.box("stucco", OUTDOORS.paving, [OFFICE_EAST + 0.14, SILL - 0.03, 2.2], [0.28, 0.06, 1.3], {});

  // ---- the yard ---------------------------------------------------------------------------------
  // The van, along the south fence with its back to the gate, and room to walk between its cab and the building.
  const vanAt = at(12.6, -2.2);
  outdoors.van(b, vanAt.x, vanAt.z, { lift: false, name: "CITY ANIMAL WARDEN\nstrays collected", livery: 0x2f4a68, paint: 0xd9dde0 });
  put("bin", 9.4, 0.212, NORTH - 0.5, 0, { tint: 0x5f7f6a });
  put("bin", 10.1, 0.212, NORTH - 0.5, 0, { tint: 0x8e959c });
  city.packingCrate(b, OFFICE_EAST + 0.5, 3.9, 0.2, 0.6, 0.55);
  b.at(0, 0, 0, 0);
  b.box("glow", 0xfff1d6, [OFFICE_EAST + 0.1, 2.8, -1.0], [0.1, 0.2, 0.5], { collide: false, shadow: false });
  lamps.push({ position: at(OFFICE_EAST + 1.0, -1.0, 2.6), colour: 0xfff1d6, intensity: 5.5, distance: 10 });
  lamps.push({ position: at(EAST - 0.6, GATE_Z, 2.6), colour: 0xffe1a8, intensity: 2.2, distance: 5 });

  const group = b.finish();

  // ---- what opens -------------------------------------------------------------------------------
  /** A door that turns about a hinge at its west (or south) end. `yaw` is how it is turned shut. */
  const door = (hinge: THREE.Vector3, yaw: number, width: number, height: number, kind: "bars" | "wood" | "glass" | "gate"): Mover => {
    const mover = new Mover(physics, visual, hinge, yaw, (m) => {
      if (kind === "bars") {
        m.solid([width / 2, height / 2 + 0.08, 0], [width, height - 0.08, 0.06], "obstacle");
        if (visual) {
          m.box("metal", 0x8e959c, [width / 2, height - 0.02, 0], [width, 0.04, 0.04], { collide: false });
          m.box("metal", 0x8e959c, [width / 2, 0.1, 0], [width, 0.04, 0.04], { collide: false });
          for (let x = 0.05; x < width - 0.02; x += 0.1) m.cylinder("metal", 0xb8bec4, [x, height / 2 + 0.04, 0], 0.008, height - 0.08, { collide: false, segments: 6 });
          m.box("plastic", 0xd9312a, [width - 0.06, 0.12, 0], [0.06, 0.06, 0.08], { collide: false });
        }
      } else if (kind === "glass") {
        m.box("glass", 0x9ab4c8, [width / 2, 0, 0], [width, height, 0.02], { collide: "obstacle" });
        m.box("wood", 0xf3efe7, [width / 2, height / 2 - 0.02, 0], [width, 0.04, 0.05], { collide: false });
      } else {
        m.box(kind === "gate" ? "metal" : "wood", kind === "gate" ? 0x6a6f74 : 0x7f6a52, [width / 2, height / 2, 0], [width, height, 0.05], { collide: "obstacle" });
        if (kind === "wood") m.box("metal", COLOURS_BRASS, [width - 0.1, 1.0, 0.04], [0.04, 0.12, 0.04], { collide: false });
      }
    });
    group.add(mover.group);
    return mover;
  };
  const movers: Record<string, Mover> = {};
  NORTH_PENS.forEach((x, index) => (movers[`pen${index}`] = door(at(x - DOOR / 2, CORRIDOR[1]), 0, DOOR, PEN_WALL, "bars")));
  // The south pens open the other way, into the corridor too: so they are hung from their east end, turned round.
  SOUTH_PENS.forEach((x, index) => (movers[`pen${5 + index}`] = door(at(x + DOOR / 2, CORRIDOR[0]), Math.PI, DOOR, PEN_WALL, "bars")));
  movers.officeDoor = door(at(OFFICE_WEST, -0.45), -HALF, 0.9, 2.1, "wood");
  movers.backDoor = door(at(4.2, OFFICE_SOUTH), 0, 0.8, 2.1, "wood");
  movers.window = door(at(OFFICE_EAST, 1.6, SILL + 0.525), -HALF, 1.2, 1.05, "glass");
  movers.gate = door(at(EAST, GATE_Z - GATE / 2), -HALF, GATE, 2.1, "gate");
  // The bolts, one at the foot of each pen door, standing in a hole in the floor half in the pen and half out of it.
  const pens = [...NORTH_PENS.map((x) => [x, CORRIDOR[1]] as const), ...SOUTH_PENS.map((x) => [x, CORRIDOR[0]] as const)];
  pens.forEach(([x, z], index) => put("latch", x + (index < 5 ? 1 : -1) * 0.3, 0.026, z, 0, { tag: `latch${index}` }));
  physics.refresh();

  const zones = {
    // Out of its pen: anywhere in the corridor.
    corridor: zone(WEST, -0.1, CORRIDOR[0], OFFICE_WEST, 2.5, CORRIDOR[1]),
    office: zone(OFFICE_WEST + 0.1, -0.1, OFFICE_SOUTH + 0.1, OFFICE_EAST - 0.1, 2.5, NORTH - 0.1),
    card: zone(cardAt.x - 0.2, cardAt.y - 0.05, cardAt.z - 0.18, cardAt.x + 0.2, cardAt.y + 0.5, cardAt.z + 0.18),
    // On top of the filing cabinet, under the button.
    panel: zone(panelAt.x - 0.32, 0.85, NORTH - 0.65, panelAt.x + 0.32, 1.6, NORTH - 0.05),
    ink: zone(inkAt.x - 0.1, inkAt.y - 0.05, inkAt.z - 0.08, inkAt.x + 0.1, inkAt.y + 0.4, inkAt.z + 0.08),
    forms: zone(formsAt.x - 0.14, formsAt.y - 0.05, formsAt.z - 0.18, formsAt.x + 0.14, formsAt.y + 0.4, formsAt.z + 0.18),
    chair: zone(deskAt.x - 0.3, 0.35, deskAt.z - 1.05, deskAt.x + 0.3, 1.0, deskAt.z - 0.45),
    copier: zone(copierAt.x - 0.36, 0.85, copierAt.z - 0.32, copierAt.x + 0.36, 1.5, copierAt.z + 0.32),
    towels: zone(towelsAt.x - 0.4, 0.05, towelsAt.z - 0.3, towelsAt.x + 0.4, 0.7, towelsAt.z + 0.3),
    laundry: zone(-6.4, -0.1, SOUTH, OFFICE_EAST, 2.5, CORRIDOR[0]),
    yard: zone(OFFICE_EAST + 0.1, -0.1, SOUTH, EAST, 3, NORTH),
    // Sat in the gateway, holding the gate.
    gateway: zone(EAST - 0.5, -0.1, GATE_Z - GATE / 2, EAST + 0.5, 0.6, GATE_Z + GATE / 2),
    out: zone(EAST + 0.6, -0.1, GATE_Z - 3, EAST + 4, 2, GATE_Z + 3),
    shelf: zone(WEST, SHELF - 0.1, CORRIDOR[0], OFFICE_WEST, SHELF + 0.6, CORRIDOR[0] + 0.4),
  };

  const deskPost: Post = { position: at(deskAt.x, deskAt.z - 0.6), yaw: 0, seat: 0.47, wait: 22 };
  const posts: Record<string, readonly Post[]> = {
    // At the desk, and now and then a walk down the pens and back.
    warden: [deskPost, { position: at(-9.8, 0), yaw: -HALF, wait: 4 }, { position: at(-3.7, -0.2), yaw: Math.PI, wait: 2 }],
  };

  const spots = {
    desk: deskPost.position.clone(),
    // In each pen, where whoever lives there sits; and in the cat's own, where a netted cat is put back.
    pen0: at(NORTH_PENS[0], 2.6),
    pen1: at(NORTH_PENS[1] + 0.3, CORRIDOR[1] + 0.55),
    pen2: at(NORTH_PENS[2], 3.2),
    pen3: at(NORTH_PENS[3] + 0.5, 2.8, 1.24),
    pen4: at(NORTH_PENS[4], 3.0),
    pen5: at(SOUTH_PENS[0], -3.2),
    pen6: at(SOUTH_PENS[1], -3.4),
    doorA: at(OFFICE_WEST, 0, 1.0),
    doorB: at(4.6, OFFICE_SOUTH, 1.0),
    radio: at(deskAt.x - 0.5, deskAt.z + 0.15, 0.82),
    panel: panelAt,
    // Somewhere high up out of the way, for a parrot that has been let out.
    perch: at(-2.2, CORRIDOR[1] + 0.05, PEN_WALL + 0.05),
    perchOffice: at(OFFICE_WEST + 0.2, 0.6, WALL - 0.4),
    van: at(11.4, -0.6),
    // By the cab door, where a warden who has had enough sits with it locked.
    vanCab: at(vanAt.x - 3.2, vanAt.z + 1.4),
    gateIn: at(EAST - 1.4, GATE_Z),
    gateOut: at(EAST + 2.2, GATE_Z + 0.4),
    yardMid: at(11, GATE_Z - 0.2),
    yardWest: at(OFFICE_EAST + 0.8, 0.6),
    // The way the warden walks: down the corridor, through the laundry and the back passage, and out into the yard.
    officeMid: at(4.6, 0.6),
    officeIn: at(OFFICE_WEST + 0.7, 0),
    corridorEast: at(1.1, 0),
    corridorMid: at(-3.7, 0),
    corridorWest: at(-10.6, 0),
    laundryIn: at(-3.7, -1.7),
    laundryMid: at(-1.2, -2.9),
    passageWest: at(2.4, -3.5),
    passageMid: at(4.6, -3.5),
    backIn: at(4.6, -1.6),
    passageEast: at(6.4, -3.5),
    yardDoor: at(OFFICE_EAST + 0.8, -3.9),
    windowOut: at(OFFICE_EAST + 0.9, 2.2),
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps,
    // In its own pen, on its blanket.
    catStart: { position: new THREE.Vector3(NORTH_PENS[0] - 0.2, 0.02, 2.2), yaw: Math.PI },
    sun: new THREE.Vector3(0.3, -0.85, 0.4).normalize(),
    sunWindows: [],
    openAir: false,
    night: true,
    bounds: zone(WEST, 0, SOUTH, EAST + 4, WALL, NORTH),
    scratchPosts: [new THREE.Vector3(NORTH_PENS[3] + 0.5, 0.3, 2.8)],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 0),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    movers,
  };
}

const COLOURS_BRASS = 0xc9a13c;
