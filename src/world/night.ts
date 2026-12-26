import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as city from "./city";
import { CITY } from "./city";
import { zone, type LampSpec, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import { sign } from "./signs";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The night shift: street level again, after dark and after rain. A street
 * with a tram line down the south side of it, a row of three restaurants
 * along the north side, and behind them the alley their kitchens open onto.
 * A passage at each end joins the two. The warden's van is parked at the
 * east end of the street with its back open; the tram stops at the west end
 * and at the east.
 *
 * South is -z; the street runs east and west. This file is the only one
 * that knows where things are here. Who is about, when the tram goes and
 * what the kitchens do is the scene's business
 * (`src/game/scenes/night.ts`).
 */

const WEST = -14;
const EAST = 14;
const SOUTH = -3;
/** The row of restaurants: its two ends, its front on the street and its back on the alley. */
const ROW = [-10.5, 10.5] as const;
const FRONT = 3;
const BACK = 6.5;
const NORTH = 9.5;
/** Where the tram runs, and where it stops. */
export const TRACK = -1.7;
export const STOPS = [-8, 8] as const;
/** The tram: how long and wide, and how high its floor is. */
const TRAM = [5, 1.7] as const;
export const TRAM_FLOOR = 0.36;
/** The three kitchens, by where their back doors are. */
const KITCHENS = [-6.5, 0, 6.5] as const;
const SILL = 1.15;

/** What the rain left: a sheet of water lying in the low places, with an edge that wanders. */
function puddle(b: Builder, x: number, z: number, wide: number, deep: number): void {
  const edge = new THREE.Shape();
  for (let step = 0; step <= 40; step += 1) {
    const angle = (step / 40) * Math.PI * 2;
    const far = 1 + 0.16 * Math.sin(angle * 3 + x) + 0.1 * Math.sin(angle * 5 + z * 2) + 0.05 * Math.sin(angle * 9);
    if (step === 0) edge.moveTo(Math.cos(angle) * far * wide, Math.sin(angle) * far * deep);
    else edge.lineTo(Math.cos(angle) * far * wide, Math.sin(angle) * far * deep);
  }
  b.at(0, 0, 0, 0);
  b.shape("pane", 0x10151c, new THREE.ShapeGeometry(edge).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 0.004, z), false);
}

/** The street side of one of the restaurants: a window with people's evenings going on behind it, a door, and a name lit up over both. */
function restaurant(b: Builder, x: number, tint: number, name: string): void {
  const dark = new THREE.Color(tint).multiplyScalar(0.35).getHex();
  const put = (kind: "wood" | "glow" | "fabric" | "pane" | "metal" | "matte", colour: number, at: readonly [number, number], out: number, size: readonly [number, number], deep: number): void => {
    b.box(kind, colour, [x + at[0], at[1], FRONT - out], [size[0], size[1], deep], { collide: false, shadow: false });
  };
  const middle = -0.6;
  // Lamps low over the tables, heads at them, and the dark wood along the bottom.
  for (const at of [-0.8, 0, 0.8]) {
    put("matte", 0x7a4a2a, [middle + at, 1.99], 0.011, [0.01, 0.5], 0.004);
    put("matte", 0x8a3a2a, [middle + at, 1.72], 0.012, [0.22, 0.1], 0.004);
    for (const side of [-1, 1]) {
      const head = new THREE.CircleGeometry(0.075, 14).rotateY(Math.PI);
      b.shape("matte", 0x6a4226, head, new THREE.Matrix4().makeTranslation(x + middle + at + side * 0.2, 1.36, FRONT - 0.012), false);
      put("matte", 0x6a4226, [middle + at + side * 0.22, 1.17], 0.012, [0.2, 0.24], 0.002);
    }
    put("matte", 0xf3e6cc, [middle + at, 1.08], 0.013, [0.34, 0.05], 0.002);
  }
  put("fabric", 0xefe6d2, [middle, 2.16], 0.016, [2.4, 0.18], 0.006);
  put("pane", 0x8a6a4a, [middle, 1.6], 0.022, [2.4, 1.3], 0.004);
  for (const edge of [-1.22, -0.41, 0.41, 1.22]) put("wood", dark, [middle + edge, 1.6], 0.028, [0.06, 1.42], 0.05);
  for (const y of [0.93, 1.95, 2.28]) put("wood", dark, [middle, y], 0.028, [2.5, 0.06], 0.05);
  put("wood", tint, [middle, 0.46], 0.02, [2.5, 0.92], 0.04);
  for (const at of [-0.8, 0, 0.8]) put("wood", dark, [middle + at, 0.48], 0.043, [0.66, 0.6], 0.006);
  put("wood", dark, [1.6, 1.08], 0.02, [1.08, 2.18], 0.03);
  put("wood", tint, [1.6, 1.05], 0.034, [0.9, 2.06], 0.012);
  put("glow", 0xd99a55, [1.6, 1.4], 0.042, [0.62, 1.0], 0.004);
  put("pane", 0x8a6a4a, [1.6, 1.4], 0.046, [0.62, 1.0], 0.003);
  put("metal", 0xb99a5a, [1.24, 1.05], 0.055, [0.03, 0.22], 0.03);
  sign(b, name, [x, 3.2, FRONT - 0.05], 2.9, 0.42, { lit: true, paper: dark, ink: 0xffdc9a, border: true, font: "serif" }, Math.PI);
  b.box("wood", dark, [x, 3.2, FRONT - 0.02], [3.0, 0.5, 0.05], { collide: false, shadow: false });
  // The rooms over it.
  for (const at of [-1.5, 0, 1.5]) {
    const lit = Math.abs(Math.sin(x * 3 + at * 5)) > 0.55;
    put(lit ? "glow" : "matte", lit ? 0xe0a050 : 0x1c1f26, [at, 4.35], 0.005, [0.9, 1.1], 0.008);
    if (lit) for (const side of [-1, 1]) put("fabric", 0xb9695a, [at + side * 0.35, 4.35], 0.012, [0.2, 1.1], 0.006);
    put("pane", 0x8fa6b4, [at, 4.35], 0.018, [0.9, 1.1], 0.004);
    for (const [dx, dy, w, h] of [[-0.45, 0, 0.06, 1.16], [0.45, 0, 0.06, 1.16], [0, 0.55, 0.96, 0.06], [0, -0.55, 0.96, 0.06], [0, 0, 0.9, 0.04], [0, 0, 0.025, 1.1]] as const) put("wood", 0xd9d3c6, [at + dx, 4.35 + dy], 0.024, [w, h], 0.04);
  }
}

export function buildNight(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
  /** A lamp over a door or under an awning: a strip that glows, and the light it gives. */
  const light = (x: number, y: number, z: number, colour: number, intensity = 2.2, distance = 6): void => {
    b.at(0, 0, 0, 0);
    b.box("glow", colour, [x, y, z], [0.3, 0.04, 0.12], { collide: false, shadow: false });
    lamps.push({ position: at(x, z, y - 0.25), colour, intensity, distance });
  };

  // ---- the ground -----------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  b.box("cobble", 0x4a4c50, [0, -0.16, 3], [EAST - WEST + 40, 0.04, 50], { collide: false, shadow: false });
  outdoors.ground(b, "cobble", 0x6a6d72, [WEST, SOUTH], [EAST, FRONT]);
  outdoors.ground(b, "cobble", 0x5e6064, [WEST, FRONT], [ROW[0], NORTH]);
  outdoors.ground(b, "cobble", 0x5e6064, [ROW[1], FRONT], [EAST, NORTH]);
  outdoors.ground(b, "cobble", 0x5a5c60, [ROW[0], BACK], [ROW[1], NORTH]);
  // The wire it runs under, and the rails it runs on, and what the rain left.
  b.box("matte", 0x15161a, [0, 3.55, TRACK], [EAST - WEST, 0.012, 0.012], { collide: false, shadow: false });
  for (const side of [-1, 1]) b.box("metal", 0x9aa0a6, [0, 0.002, TRACK + side * 0.55], [EAST - WEST, 0.004, 0.06], { collide: false, shadow: false });
  for (const [x, z, w, d] of [[-4, 0.6, 2.2, 1.3], [5.5, -0.2, 1.6, 1.0], [-11.8, 5.4, 1.4, 1.8], [2.5, 8.2, 2.4, 0.9], [12.2, 6.8, 1.2, 1.5]] as const) {
    if (visual) puddle(b, x, z, w * 0.62, d * 0.62);
  }

  // ---- the houses -----------------------------------------------------------------------------
  outdoors.facade(b, "x", SOUTH, WEST, EAST, { face: 1, tint: OUTDOORS.brickDark, lit: 0.4,
    shops: [{ from: -12.6, to: -9.2, name: "MIDNIGHT MENDING", tint: 0x2f3a4a }, { from: 4.6, to: 8.2, name: "LAMPS & BULBS", tint: 0x5a3040 }] });
  outdoors.facade(b, "x", NORTH, WEST, EAST, { face: -1, tint: OUTDOORS.brickDark, lit: 0.3 });
  outdoors.facade(b, "z", WEST, SOUTH, NORTH, { face: 1, tint: OUTDOORS.brick, lit: 0.35 });
  outdoors.facade(b, "z", EAST, SOUTH, NORTH, { face: -1, tint: OUTDOORS.brick, lit: 0.35 });
  // The row: one block, with three fronts painted on the street side of it.
  b.at(0, 0, 0, 0);
  const rowMid = (FRONT + BACK) / 2;
  b.box("stucco", CITY.stucco, [0, 2.6, rowMid], [ROW[1] - ROW[0], 5.2, BACK - FRONT], { grain: "x" });
  if (visual) {
    b.box("felt", 0x7a7672, [0, 5.22, rowMid], [ROW[1] - ROW[0] + 0.3, 0.05, BACK - FRONT + 0.3], { collide: false });
    for (const z of [FRONT, BACK]) b.box("stucco", 0xb7ab92, [0, 5.05, z], [ROW[1] - ROW[0] + 0.24, 0.34, 0.24], { collide: false });
    // The back of it has its own windows, over the kitchens: bathrooms, by the look of the glass.
    for (let x = ROW[0] + 1.6; x < ROW[1] - 1; x += 2.6) {
      b.box(Math.abs(Math.sin(x * 3)) > 0.6 ? "glow" : "matte", Math.abs(Math.sin(x * 3)) > 0.6 ? 0xd9a860 : 0x1c1f26, [x, 4.0, BACK + 0.005], [0.7, 0.9, 0.008], { collide: false, shadow: false });
      for (const [dx, dy, w, h] of [[-0.36, 0, 0.06, 0.96], [0.36, 0, 0.06, 0.96], [0, 0.46, 0.78, 0.06], [0, -0.46, 0.86, 0.08], [0, 0, 0.7, 0.03]] as const) b.box("wood", 0xd9d3c6, [x + dx, 4.0 + dy, BACK + 0.02], [w, h, 0.04], { collide: false });
    }
    for (const x of [-9.6, -3.2, 3.2, 9.7]) b.cylinder("metal", 0x4a4d52, [x, 2.6, BACK + 0.06], 0.05, 5.2, { collide: false, segments: 10 });
  }
  const signs = [CITY.red, CITY.yellow, CITY.blue] as const;
  KITCHENS.forEach((x, index) => {
    // The front: a lit window, a door beside it, and a sign over both.
    b.at(0, 0, 0, 0);
    b.box("glow", 0xffd9a0, [x - 0.6, 1.6, FRONT - 0.004], [2.4, 1.3, 0.008], { collide: false, shadow: false });
    b.box("wood", 0x3a2d22, [x + 1.6, 1.05, FRONT - 0.006], [0.95, 2.1, 0.012], { collide: false, shadow: false });
    if (!visual) b.box("fabric", signs[index] as number, [x, 2.75, FRONT - 0.3], [4.6, 0.08, 0.6], { collide: "obstacle" });
    else {
      b.solid([x, 2.75, FRONT - 0.3], [4.6, 0.08, 0.6], "obstacle");
      b.at(x, 0, FRONT - 0.3, Math.PI);
      city.canopy(b, 4.6, -0.3, 0.3, 2.78, 11, signs[index] as number);
      b.at(0, 0, 0, 0);
      restaurant(b, x, signs[index] as number, ["CASA LUPO", "THE LATE PLATE", "MR FINN'S"][index] as string);
    }
    lamps.push({ position: at(x - 0.6, FRONT - 0.9, 2.2), colour: 0xffd9a0, intensity: 2.6, distance: 6 });
    // The back: a door onto the alley, and a lamp over it.
    b.box("wood", 0x4f5a55, [x, 1.0, BACK + 0.006], [0.9, 2.0, 0.012], { collide: false, shadow: false });
    b.box("stucco", OUTDOORS.paving, [x, 0.04, BACK + 0.25], [1.1, 0.08, 0.5], {});
    light(x, 2.35, BACK + 0.2, index === 1 ? 0xffe2b0 : 0xd9e6ff, 4.5, 8);
  });
  // The window of the middle one has a sill wide enough to sit on, and a table on the other side of the glass.
  const dateAt = at(KITCHENS[1] - 0.6, FRONT - 0.17, 0.92);
  b.at(0, 0, 0, 0);
  b.box("stucco", OUTDOORS.paving, [dateAt.x, dateAt.y - 0.03, dateAt.z], [2.5, 0.06, 0.34], {});

  // ---- the street -----------------------------------------------------------------------------
  // Lamps, the one on the corner with something pasted to it.
  const corner = at(ROW[0] - 0.5, FRONT + 0.4);
  for (const [x, z] of [[corner.x, corner.z], [3.5, 2.6], [-4.5, SOUTH + 0.35], [11, SOUTH + 0.35]] as const) {
    outdoors.lampPost(b, x, z);
    lamps.push({ position: at(x, z + 0.4, 3.9), colour: 0xffe1a8, intensity: 5.5, distance: 9 });
  }
  b.at(corner.x, 0, corner.z, 0);
  b.box("matte", 0xf3efe7, [0, 1.45, 0.05], [0.26, 0.36, 0.004], { collide: false, shadow: false });
  b.box("matte", 0xc98a4a, [0, 1.5, 0.053], [0.16, 0.16, 0.002], { collide: false, shadow: false });
  b.box("matte", 0x2c2d31, [0, 1.335, 0.053], [0.2, 0.03, 0.002], { collide: false, shadow: false });
  // The tram stop: a sign on a pole, and a bench with its back to the shop fronts.
  b.at(0, 0, 0, 0);
  b.cylinder("metal", CITY.iron, [STOPS[0] + 3.0, 1.2, TRACK + 1.25], 0.03, 2.4, { collide: "obstacle", segments: 8 });
  b.box("metal", CITY.iron, [STOPS[0] + 3.0, 2.25, TRACK + 1.25], [0.54, 0.34, 0.036], { collide: false });
  for (const face of [-1, 1]) sign(b, "TRAM\n7 · 12 · N4", [STOPS[0] + 3.0, 2.25, TRACK + 1.25 + face * 0.02], 0.5, 0.3, { lit: true, ink: 0x9c3d2e }, face > 0 ? 0 : Math.PI);
  outdoors.parkBench(b, STOPS[0] - 0.5, 0.9, Math.PI);
  b.at(0, 0, 0, 0);
  b.cylinder("metal", CITY.iron, [STOPS[1] - 3.0, 1.2, TRACK + 1.25], 0.03, 2.4, { collide: "obstacle", segments: 8 });
  b.box("metal", CITY.iron, [STOPS[1] - 3.0, 2.25, TRACK + 1.25], [0.54, 0.34, 0.036], { collide: false });
  for (const face of [-1, 1]) sign(b, "TRAM\n7 · 12 · N4", [STOPS[1] - 3.0, 2.25, TRACK + 1.25 + face * 0.02], 0.5, 0.3, { lit: true, ink: 0x9c3d2e }, face > 0 ? 0 : Math.PI);
  // A taxi, with its driver asleep in it.
  const taxiAt = at(-3.4, 1.95);
  outdoors.car(b, taxiAt.x, taxiAt.z, HALF, 0xd8a23f);
  b.at(taxiAt.x, 0, taxiAt.z, 0);
  b.box("glow", 0xffe9a0, [-0.25, 1.5, 0], [0.16, 0.14, 0.42], { collide: false, shadow: false });
  for (const face of [-1, 1]) sign(b, "TAXI", [-0.25 + face * 0.083, 1.5, 0], 0.4, 0.13, { lit: true, paper: 0xffe9a0 }, face > 0 ? HALF : -HALF);
  // The warden's van, back open, with the things of the trade laid out in the back of it.
  const vanAt = at(8.3, 1.8);
  const vanFloor = outdoors.van(b, vanAt.x, vanAt.z, { name: "CITY ANIMAL WARDEN\nstrays collected", livery: 0x2f4a68, paint: 0xd9dde0 });
  const kit = vanAt.x + 1.75;
  put("keys", kit, vanFloor + 0.012, vanAt.z - 0.6, 0.4, { tag: "keys" });
  put("torch", kit, vanFloor + 0.027, vanAt.z, 0.2, { tag: "torch" });
  put("net", kit - 0.1, vanFloor + 0.032, vanAt.z + 0.62, 0, { tag: "net" });
  lamps.push({ position: at(vanAt.x + 1.2, vanAt.z, 2.6), colour: 0xdfe9ff, intensity: 1.6, distance: 4 });

  // ---- the passages ---------------------------------------------------------------------------
  light(WEST + 0.2, 2.4, 6.2, 0xffe2b0, 4, 8);
  light(ROW[1] + 0.2, 2.4, 4.6, 0xd9e6ff, 3, 7);
  put("bin", WEST + 0.5, 0.212, 4.2, 0, { tint: 0x5f7f6a });
  city.packingCrate(b, WEST + 0.6, 5.3, 0.2, 0.6, 0.5);
  // A dry doorway at the east end, and in it a box that is exactly the right size.
  const boxAt = at(EAST - 0.55, 5.0);
  b.at(0, 0, 0, 0);
  b.box("wood", 0x3a2d22, [EAST - 0.012, 1.05, boxAt.z], [0.02, 2.1, 1.3], { collide: false, shadow: false });
  b.box("fabric", CITY.green, [EAST - 0.5, 2.3, boxAt.z], [1.0, 0.06, 1.7], { collide: "obstacle" });
  city.openBox(b, boxAt.x, boxAt.z, HALF + 0.1);
  light(EAST - 0.2, 2.15, boxAt.z, 0xffe2b0, 1.6, 4);

  // ---- the alley ------------------------------------------------------------------------------
  // The first kitchen: bins by the door, and a shelf over it where a plate has been left to cool.
  const [first, second, third] = KITCHENS;
  put("bin", first - 1.1, 0.212, BACK + 0.45, 0, { tag: "bins" });
  put("bin", first - 1.75, 0.212, BACK + 0.5, 0, { tag: "bins", tint: 0x8e959c });
  const shelf = at(first + 0.9, BACK + 0.14, 2.2);
  b.at(0, 0, 0, 0);
  b.box("wood", CITY.crateDark, [shelf.x, shelf.y - 0.02, shelf.z], [0.6, 0.04, 0.28], {});
  put("scrap", shelf.x, shelf.y + 0.022, shelf.z, 0.3, { tag: "dinner:bins" });
  // The second: a crate by the step with somebody's supper on it, which he means to get back to.
  const supper = at(second - 1.05, BACK + 0.5);
  const supperTop = city.packingCrate(b, supper.x, supper.z, 0.1, 0.6, 0.42);
  put("plate", supper.x, supperTop + 0.013, supper.z, 0);
  put("scrap", supper.x, supperTop + 0.045, supper.z, 1.1, { tag: "dinner:cook", tint: 0xd9a06a });
  city.sack(b, second + 2.4, BACK + 0.45, 0.1);
  // The third: nobody comes out. There is the window, a fish on the sill of it, a ledge along the wall, and a dog.
  b.at(0, 0, 0, 0);
  b.box("glow", 0xffd9a0, [third, 1.75, BACK + 0.004], [0.9, 1.1, 0.008], { collide: false, shadow: false });
  b.box("stucco", OUTDOORS.paving, [third + 1.3, SILL - 0.03, BACK + 0.16], [3.6, 0.06, 0.32], {});
  put("fish", third - 0.1, SILL + 0.022, BACK + 0.16, 0.2, { tag: "dinner:window" });
  city.packingCrate(b, third + 2.75, BACK + 0.42, 0, 0.7, 0.98, CITY.crateDark);
  city.packingCrate(b, third + 3.5, BACK + 0.45, 0.15, 0.65, 0.5);
  const dogAnchor = at(third, BACK + 0.35);
  b.at(0, 0, 0, 0);
  b.box("metal", CITY.iron, [dogAnchor.x, 0.25, BACK + 0.03], [0.06, 0.06, 0.06], { collide: false });
  b.box("fabric", 0x6a4f3b, [third - 0.6, 0.02, BACK + 0.6], [0.6, 0.04, 0.45], { collide: false, round: 0.018 });
  // What else there is in an alley.
  put("box", -3.2, 0.152, NORTH - 0.5, 0.4);
  put("bottle", 3.4, 0.11, NORTH - 0.35, 0);
  city.packingCrate(b, -10.2, NORTH - 0.5, 0.3, 0.7, 0.6);
  light(-3, 2.6, NORTH - 0.15, 0xb3322a, 1.4, 5);

  const group = b.finish();

  // ---- what moves -----------------------------------------------------------------------------
  // The tram: a floor to stand on, open down the side the stops are on, with a seat along the other and a roof over all of it.
  const tram = new Mover(physics, visual, at(STOPS[0], TRACK), 0, (m) => {
    const [long, wide] = TRAM;
    const red = 0x9c3d2e;
    const cream = 0xe9dfc6;
    m.box("paint", red, [0, TRAM_FLOOR / 2, 0], [long, TRAM_FLOOR, wide], { round: 0.03, grain: "x" });
    m.box("planks", 0x8a6a4a, [0, TRAM_FLOOR + 0.004, 0], [long - 0.1, 0.008, wide - 0.1], { collide: false, grain: "x" });
    m.box("paint", red, [0, 1.0, -wide / 2 + 0.03], [long, 1.0, 0.06], { collide: "obstacle" });
    for (const end of [-1, 1]) m.box("paint", red, [end * (long / 2 - 0.03), 1.0, 0], [0.06, 1.0, wide], { collide: "obstacle" });
    m.box("boards", 0xa9835a, [0, TRAM_FLOOR + 0.3, -wide / 2 + 0.28], [long - 1.2, 0.06, 0.4], { collide: "obstacle", grain: "x" });
    m.box("paint", cream, [0, 2.33, 0], [long + 0.2, 0.06, wide + 0.2], { collide: "obstacle", round: 0.02 });
    if (!visual) return;
    // Cream above the waist, a gold line between, and the number of it on the side.
    m.box("paint", cream, [0, 1.42, -wide / 2 + 0.03], [long, 0.12, 0.07], { collide: false });
    for (const side of [-1, 1]) m.box("metal", 0xc9a04a, [0, TRAM_FLOOR - 0.03, side * (wide / 2 + 0.002)], [long - 0.1, 0.014, 0.004], { collide: false, shadow: false });
    m.box("metal", 0xc9a04a, [0, 1.32, -wide / 2 - 0.002], [long - 0.1, 0.016, 0.004], { collide: false, shadow: false });
    sign(m, "CITY TRAMWAYS   7", [0, 0.95, -wide / 2 - 0.004], 2.6, 0.26, { ink: 0xe3c06a, bare: true, font: "serif" }, Math.PI);
    sign(m, "7", [long / 2 - 0.5, TRAM_FLOOR / 2, wide / 2 + 0.004], 0.24, 0.24, { ink: 0xe3c06a, bare: true, font: "serif" });
    // Windows along the back, with the city's lamps in them.
    for (let bay = 0; bay < 5; bay += 1) {
      const u = -long / 2 + (long * (bay + 0.5)) / 5;
      m.box("pane", 0x9fb0b8, [u, 1.88, -wide / 2 + 0.03], [long / 5 - 0.06, 0.8, 0.008], { collide: false });
      m.box("wood", 0x7a4f30, [u - long / 10, 1.88, -wide / 2 + 0.03], [0.06, 0.86, 0.06], { collide: false, grain: "y" });
      m.box("glow", 0xffe6b4, [u, 2.27, 0], [0.12, 0.05, 0.12], { collide: false, shadow: false });
      m.cylinder("metal", 0xc9a04a, [u, 2.3, 0], 0.09, 0.02, { collide: false, segments: 14 });
    }
    m.box("wood", 0x7a4f30, [long / 2 - 0.03, 1.88, -wide / 2 + 0.03], [0.06, 0.86, 0.06], { collide: false, grain: "y" });
    // Straps, and the brass poles the standing passengers hold.
    m.box("metal", 0xc9a04a, [0, 2.12, 0.35], [long - 0.5, 0.022, 0.022], { collide: false, round: 0.008 });
    for (let strap = 0; strap < 9; strap += 1) {
      const u = -long / 2 + 0.55 + strap * ((long - 1.1) / 8);
      m.box("fabric", 0x5a3a26, [u, 2.03, 0.35], [0.02, 0.18, 0.006], { collide: false });
      m.shape("wood", 0xd9c39a, new THREE.TorusGeometry(0.042, 0.007, 6, 14), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(u, 1.9, 0.35));
    }
    for (const end of [-1, 1]) {
      const at = end * (long / 2);
      for (const side of [-1, 1]) m.cylinder("metal", 0xc9a04a, [at - end * 0.05, 1.3, side * (wide / 2 - 0.05)], 0.022, 2.0, { collide: false, segments: 10 });
      m.box("pane", 0x9fb0b8, [at - end * 0.03, 1.9, 0], [0.008, 0.76, wide - 0.2], { collide: false });
      for (const u of [-0.28, 0.28]) m.box("wood", 0x7a4f30, [at - end * 0.03, 1.9, u], [0.05, 0.8, 0.05], { collide: false, grain: "y" });
      m.box("paint", cream, [at - end * 0.03, 1.46, 0], [0.07, 0.1, wide], { collide: false });
      // A lamp in a brass ring, where it is going, and a fender.
      m.shape("metal", 0xc9a04a, new THREE.TorusGeometry(0.12, 0.02, 8, 24), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(at + end * 0.01, 0.98, 0), false);
      m.shape("glow", 0xfff1c9, new THREE.SphereGeometry(0.11, 16, 10), new THREE.Matrix4().makeScale(0.35, 1, 1).setPosition(at + end * 0.008, 0.98, 0), false);
      sign(m, end > 0 ? "7 · HARBOUR" : "7 · OLD TOWN", [at + end * 0.12, 2.36, 0], 1.0, 0.18, { lit: true, paper: 0x15161a, ink: 0xffd98a }, end > 0 ? HALF : -HALF);
      m.box("matte", 0x1f2124, [at + end * 0.03, 0.12, 0], [0.08, 0.12, wide - 0.2], { collide: false, round: 0.02 });
      m.box("matte", 0x15130f, [end * 1.45, 0.07, 0], [0.9, 0.14, wide - 0.5], { collide: false });
    }
    // The bow on the roof that reaches up to the wire.
    for (const side of [-1, 1]) {
      m.shape("metal", 0x3a3d40, new THREE.CylinderGeometry(0.014, 0.014, 0.95, 6), new THREE.Matrix4().makeRotationZ(0.9).setPosition(-0.35, 2.66, side * 0.3));
      m.shape("metal", 0x3a3d40, new THREE.CylinderGeometry(0.014, 0.014, 0.95, 6), new THREE.Matrix4().makeRotationZ(-0.9).setPosition(-0.35, 3.22, side * 0.3));
    }
    m.box("metal", 0x3a3d40, [0.02, 3.52, 0], [0.04, 0.03, 1.0], { collide: false });
  });
  group.add(tram.group);
  physics.refresh();

  const zones = {
    // Under the lamp with the poster on it.
    poster: zone(corner.x - 1.1, -0.1, corner.z - 1.0, corner.x + 1.1, 1.2, corner.z + 1.2),
    box: zone(boxAt.x - 0.26, -0.05, boxAt.z - 0.3, boxAt.x + 0.26, 0.5, boxAt.z + 0.3),
    // On the sill, looking in at two people having their dinner.
    date: zone(dateAt.x - 1.25, dateAt.y - 0.08, dateAt.z - 0.2, dateAt.x + 1.25, dateAt.y + 0.7, dateAt.z + 0.2),
    // On the taxi, anywhere.
    taxi: zone(taxiAt.x - 2.0, 0.75, taxiAt.z - 0.85, taxiAt.x + 2.0, 2.2, taxiAt.z + 0.85),
    // What the cook at the second kitchen thinks of as his.
    supper: zone(supper.x - 0.35, supperTop - 0.08, supper.z - 0.35, supper.x + 0.35, supperTop + 0.7, supper.z + 0.35),
    // In the back of the van.
    van: zone(vanAt.x - 2.25, vanFloor - 0.1, vanAt.z - 1.1, vanAt.x + 2.25, vanFloor + 1.6, vanAt.z + 1.1),
    alley: zone(ROW[0], -0.1, BACK, ROW[1], 3, NORTH),
  };

  const posts: Record<string, readonly Post[]> = {
    // The beat: the van, the middle of the street, the corner with the lamp, and back.
    warden: [
      { position: at(12.6, 0.9), yaw: -HALF, wait: 7 },
      { position: at(2, 0.1), yaw: -HALF, wait: 4 },
      { position: at(-12, 1.2), yaw: 0, wait: 5 },
      { position: at(2, 0.1), yaw: HALF, wait: 3 },
    ],
    // On his break at the back door, and now and then along to the sacks for a sit.
    cook: [
      { position: at(second + 0.1, BACK + 0.75), yaw: 0, wait: 16 },
      { position: at(second + 2.3, BACK + 1.1), yaw: 0.3, wait: 7 },
    ],
    // Waiting for the tram, and wishing to be left alone to do it.
    umbrella: [{ position: at(STOPS[0] + 1.6, TRACK + 1.45), yaw: Math.PI }],
  };

  const spots = {
    van: at(vanAt.x + 2.6, vanAt.z),
    corner,
    bins: at(first - 1.4, BACK + 0.5),
    // Where what comes out of the first kitchen's door lands.
    thrown: at(first + 0.2, BACK + 1.2, 0.05),
    firstDoor: at(first, BACK + 0.1, 1.5),
    thirdWindow: at(third, BACK + 0.1, 1.7),
    date: dateAt,
    dateInside: at(dateAt.x, FRONT + 0.3, 1.4),
    taxi: at(taxiAt.x - 0.6, taxiAt.z, 1.3),
    dogAnchor,
    dogBed: at(third - 0.6, BACK + 0.6),
    // Where the tom sits, if he came along.
    tom: at(ROW[0] - 1.2, BACK + 1.6, 0.02),
    umbrellaAside: at(STOPS[0] + 3.9, TRACK + 1.9),
    // The corners of things, for whoever has to walk round the row.
    streetWest: at(-12.2, 0.6),
    streetMid: at(2, 0.1),
    streetEast: at(12.6, 0.9),
    passageWest: at(-12.2, 4.8),
    alleyWest: at(-12, 8),
    alleyMidWest: at(-4, 8.2),
    alleyMidEast: at(4, 8.2),
    alleyEast: at(12.2, 8),
    passageEast: at(12.4, 4.8),
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps,
    // In the west passage, having come down off the roofs by way of a drainpipe.
    catStart: { position: new THREE.Vector3(WEST + 1.4, 0.02, 6.4), yaw: Math.PI },
    // No sun. What there is of a moon is high and in the south.
    sun: new THREE.Vector3(0.3, -0.85, 0.4).normalize(),
    sunWindows: [],
    openAir: true,
    night: true,
    bounds: zone(WEST, 0, SOUTH, EAST, 5.6, NORTH),
    scratchPosts: [new THREE.Vector3(corner.x, 0.3, corner.z)],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 0),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    movers: { tram },
  };
}
