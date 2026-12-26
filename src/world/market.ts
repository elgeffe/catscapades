import * as THREE from "three";
import { Random } from "../core/math";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as city from "./city";
import { CANOPY, CITY, STALL_TOP } from "./city";
import { zone, type LampSpec, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import { sign } from "./signs";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The market, first thing in the morning: a cobbled street between two rows
 * of tall houses, with the van that brought the cat parked at the west end
 * of it. Stalls down the south side (fish, fruit, cheese, flowers), with a
 * covered alley between them that goes through to the back; along the north
 * side the crates the lettuces came in, a bench, a café with an awning, and
 * at the east end a fire escape.
 *
 * South is -z; the street runs east and west. This file is the only one
 * that knows where things are here. Who is about, and what they are up to,
 * is the scene's business (`src/game/scenes/market.ts`): it finds them by
 * the names given at the bottom of this file.
 */

const WEST = -14.8;
const EAST = 11;
const SOUTH = -4.6;
const NORTH = 4.6;
/** The covered alley through the south row, and how far back it goes. */
const ALLEY = [0.2, 1.8] as const;
const ALLEY_END = -8.4;
/** Where the stalls stand, and where whoever keeps one stands behind it. */
const STALLS = -2.9;
const BEHIND = -3.95;
const FISH = -6;
const FRUIT = -2.6;
const CHEESE = 3.6;
const FLOWERS = 7.6;
/** The café: its front, and the awning over it. */
const CAFE = [4, 9] as const;
const AWNING = 2.25;
/** How far the awning comes down when its rope is let go, metres. */
export const AWNING_DROP = 0.8;
const COLOUR_POST = 0x6a4f3b;

/** What a morning's trade leaves on the ground: nothing anybody could trip over. */
function litter(b: Builder): void {
  const random = new Random(41);
  b.at(0, 0, 0, 0);
  const lay = new THREE.Matrix4();
  for (let index = 0; index < 150; index += 1) {
    const near = random.pick([FISH, FRUIT, CHEESE, FLOWERS, -3.6]);
    const straw = random.chance(0.62);
    const x = near + random.signed() * 1.9;
    const z = near === -3.6 ? 3.4 + random.signed() * 0.8 : STALLS + 0.8 + random.next() * 1.4;
    lay.makeRotationY(random.next() * 6.3).setPosition(x, 0.004, z);
    if (straw) b.shape("matte", 0xd9bf7a, new THREE.BoxGeometry(random.range(0.05, 0.13), 0.002, 0.003), lay.clone(), false);
    else b.shape("matte", random.pick([0x7fa85a, 0x9ab86a, 0x5f8a4a]), new THREE.CircleGeometry(random.range(0.02, 0.045), 7).rotateX(-Math.PI / 2 + random.signed() * 0.3), lay.clone().setPosition(x, 0.012, z), false);
  }
  for (const [x, z, w] of [[FISH + 0.4, STALLS + 1.0, 0.9], [FISH - 0.7, STALLS + 1.3, 0.5], [FLOWERS + 0.5, STALLS + 1.5, 0.6]] as const) {
    b.shape("glass", 0x20262a, new THREE.CircleGeometry(w, 26).rotateX(-Math.PI / 2), new THREE.Matrix4().makeScale(1, 1, 0.5).setPosition(x, 0.003, z), false);
  }
}

export function buildMarket(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

  // ---- the ground ---------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  b.box("cobble", CITY.cobbleDark, [(WEST + EAST) / 2, -0.16, 0], [EAST - WEST + 40, 0.04, 50], { collide: false, shadow: false });
  outdoors.ground(b, "cobble", CITY.cobble, [WEST, SOUTH], [EAST, NORTH]);
  outdoors.ground(b, "cobble", CITY.cobbleDark, [ALLEY[0], ALLEY_END], [ALLEY[1], SOUTH]);
  // The gutter down the middle, where the water goes.
  b.box("stucco", 0x9a948a, [(WEST + EAST) / 2, 0.001, 0], [EAST - WEST, 0.002, 0.3], { collide: false, shadow: false });
  b.box("ceramic", 0x5c5a56, [(WEST + EAST) / 2, 0.0025, 0], [EAST - WEST, 0.001, 0.1], { collide: false, shadow: false });
  // What the morning has left lying about: straw, cabbage leaves, a wet patch in front of the fish.
  if (visual) litter(b);

  // ---- the houses ---------------------------------------------------------------------------
  outdoors.facade(b, "x", SOUTH, WEST, ALLEY[0], { face: 1, tint: CITY.stucco, kind: "stucco", boxes: true, windows: [[-12.4, -11.0], [-9.6, -8.4]],
    shops: [{ from: -7.6, to: -4.2, name: "THE NET LOFT · FISH", tint: CITY.blue }, { from: -4.0, to: -1.0, name: "PLUM & PEAR", tint: CITY.green }] });
  outdoors.facade(b, "x", SOUTH, ALLEY[1], EAST, { face: 1, tint: OUTDOORS.brick, windows: [[9.2, 10.4]],
    shops: [{ from: 2.2, to: 5.4, name: "RIND · CHEESE", tint: 0x4a4038 }, { from: 5.7, to: 8.9, name: "BLOOM", tint: 0x8a3f4a }] });
  outdoors.facade(b, "x", NORTH, WEST, EAST, { face: -1, tint: OUTDOORS.render, kind: "stucco", boxes: true, windows: [[-7.2, -5.9], [-2.4, -1.1], [7.5, 8.8]], doors: [6.3],
    shops: [{ from: -14.0, to: -10.6, name: "CROOKS THE BAKER", tint: 0x7a4a2e }, { from: 0.2, to: 3.9, name: "WICK & SON · CLOCKS", tint: 0x2f3a4a }] });
  outdoors.facade(b, "z", EAST, SOUTH, NORTH, { face: -1, tint: OUTDOORS.brickDark, windows: [[-3.4, -2.2]] });
  outdoors.facade(b, "z", WEST, SOUTH, NORTH, { face: 1, tint: OUTDOORS.brickDark, shops: [{ from: -3.6, to: 0.4, name: "NIGHTINGALE BOOKS", tint: 0x2f5a4a }] });
  // The alley: a way through under the upper floors, with a wall either side and a yard door at the end of it.
  b.at(0, 0, 0, 0);
  const alleyMid = (ALLEY[0] + ALLEY[1]) / 2;
  const alleyDeep = SOUTH - ALLEY_END;
  for (const x of [ALLEY[0] - 0.15, ALLEY[1] + 0.15]) b.box("brick", OUTDOORS.brickDark, [x, 2.6, (SOUTH + ALLEY_END) / 2], [0.3, 5.2, alleyDeep], { grain: "z" });
  b.box("brick", OUTDOORS.brickDark, [alleyMid, 2.6, ALLEY_END - 0.15], [ALLEY[1] - ALLEY[0] + 0.6, 5.2, 0.3], { grain: "x" });
  b.box("stucco", CITY.stucco, [alleyMid, 3.95, (SOUTH + ALLEY_END) / 2 - 0.15], [ALLEY[1] - ALLEY[0], 2.5, alleyDeep + 0.3], { collide: "obstacle", grain: "x" });
  // A porch over the mouth of it, and a sign for something to sit on.
  b.box("fabric", CITY.green, [alleyMid, 2.5, SOUTH + 0.65], [ALLEY[1] - ALLEY[0] + 0.6, 0.06, 1.3], { collide: "obstacle" });
  b.box("wood", 0x2f3a36, [alleyMid, 3.2, SOUTH + 0.3], [1.3, 0.34, 0.6], { collide: "obstacle", round: 0.01 });
  sign(b, "CUT-THROAT ALLEY", [alleyMid, 3.2, SOUTH + 0.606], 1.2, 0.24, { paper: 0x2f3a36, ink: 0xe9e4d6, border: true, font: "serif" });
  // The back door of the cheese shop, half-way down, and what gets put out by it.
  b.box("wood", 0x6a4f3b, [ALLEY[1] - 0.012, 1.0, -6.6], [0.03, 2.0, 0.9], { collide: false });
  b.box("matte", OUTDOORS.paving, [ALLEY[1] - 0.2, 0.03, -6.6], [0.4, 0.06, 1.0], {});
  lamps.push({ position: at(alleyMid, -6.4, 2.3), colour: 0xffd9a0, intensity: 2.4, distance: 5 });
  b.box("glow", 0xffe6b8, [alleyMid, 2.66, -6.4], [0.3, 0.03, 0.12], { collide: false, shadow: false });
  put("bin", ALLEY[0] + 0.3, 0.212, -7.7, 0, { tint: 0x5f7f6a });
  put("scrap", ALLEY[1] - 0.45, 0.06 + 0.02, -6.75, 0.6, { tag: "rind", tint: 0xe3c66a });
  put("box", ALLEY[0] + 0.45, 0.152, -5.6, 0.3);

  // ---- the van, at the west end ---------------------------------------------------------------
  const vanAt = [-10.2, 2.4] as const;
  const vanFloor = outdoors.van(b, vanAt[0], vanAt[1]);
  put("cushion", vanAt[0] + 0.6, vanFloor + 0.22, vanAt[1] - 0.5, 0.3, { tint: 0xd8a23f });
  put("box", vanAt[0] + 1.4, vanFloor + 0.152, vanAt[1] + 0.55, 0.2);

  // ---- the south row ------------------------------------------------------------------------
  // Fish. The big one lies at the front, across the ice; the bucket of what has melted stands by the front corner of the table.
  city.stall(b, FISH, STALLS, 0, 2.4, CITY.blue);
  b.at(FISH, 0, STALLS, 0);
  b.box("ceramic", 0xe8f2f7, [0, STALL_TOP + 0.012, 0.08], [2.1, 0.024, 0.6], { collide: false, round: 0.01 });
  const ice = STALL_TOP + 0.024;
  put("bigFish", FISH, ice + 0.03, STALLS + 0.24, HALF, { tag: "bigFish" });
  put("fish", FISH - 0.7, ice + 0.02, STALLS + 0.02, 0.5);
  put("fish", FISH - 0.45, ice + 0.02, STALLS - 0.08, 0.2);
  put("fish", FISH + 0.7, ice + 0.02, STALLS + 0.0, -0.4);
  put("bucket", FISH + 1.4, 0.132, STALLS + 0.65, 0, { tag: "ice" });
  // Fruit: oranges at the front, and the scales at the far end.
  city.stall(b, FRUIT, STALLS, 0, 2.6, CITY.green);
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 7; column += 1) put("orange", FRUIT - 0.75 + column * 0.1, STALL_TOP + 0.041, STALLS + 0.3 - row * 0.1, 0, { tag: "tower" });
  }
  // A second layer, sat in the hollows of the first.
  for (let column = 0; column < 6; column += 1) put("orange", FRUIT - 0.7 + column * 0.1, STALL_TOP + 0.041 + 0.058, STALLS + 0.25, 0, { tag: "tower" });
  b.at(FRUIT, 0, STALLS, 0);
  b.box("wood", CITY.crateDark, [-0.45, STALL_TOP + 0.09, -0.2], [1.3, 0.18, 0.4], { round: 0.006, grain: "x" });
  b.box("pile", 0x7fae5a, [-0.75, STALL_TOP + 0.22, -0.2], [0.5, 0.1, 0.3], { collide: false, round: 0.04 });
  b.box("pile", 0xb5483a, [-0.15, STALL_TOP + 0.21, -0.2], [0.5, 0.08, 0.3], { collide: false, round: 0.035 });
  put("apple", FRUIT + 0.25, STALL_TOP + 0.038, STALLS - 0.1, 0);
  put("apple", FRUIT + 0.34, STALL_TOP + 0.038, STALLS - 0.18, 0, { tint: 0x8fb04a });
  // The scales: a flat pan on a stand, with a dial.
  const scalesAt = [FRUIT + 0.95, STALLS + 0.05] as const;
  b.at(scalesAt[0], STALL_TOP, scalesAt[1], 0);
  b.box("metal", 0xc8ccd0, [0, 0.03, 0], [0.34, 0.06, 0.34], { round: 0.01 });
  b.cylinder("metal", 0xdfe3e6, [0, 0.075, 0], 0.2, 0.03, { segments: 24 });
  b.box("metal", 0xf3efe7, [0, 0.03, 0.172], [0.2, 0.05, 0.004], { collide: false, shadow: false });
  const scalesTop = STALL_TOP + 0.09;
  // Cheese: nobody is minding it, and an old cat is asleep on the sacks beside it.
  city.stall(b, CHEESE, STALLS, 0, 2.4, CITY.yellow);
  b.at(CHEESE, 0, STALLS, 0);
  b.cylinder("stucco", 0xe3c66a, [-0.6, STALL_TOP + 0.07, 0.05], 0.22, 0.14, { segments: 20 });
  b.cylinder("matte", 0xe9d9a0, [0.1, STALL_TOP + 0.05, -0.1], 0.16, 0.1, { segments: 20 });
  b.box("matte", 0xd9a441, [0.7, STALL_TOP + 0.06, 0.1], [0.3, 0.12, 0.22], { round: 0.02 });
  b.box("matte", 0xe9e4d6, [0.2, STALL_TOP + 0.09, 0.4], [0.3, 0.14, 0.006], { collide: false, shadow: false });
  city.sack(b, CHEESE + 1.75, STALLS + 0.25, 0.2);
  // Flowers: a low stand, and the buckets out in front of it where anybody could knock into them.
  city.stall(b, FLOWERS, STALLS, 0, 1.5, CITY.red, 0.6);
  const bloom = [0xd9573f, 0xe9c13f, 0xb48ad6, 0xf3efe7] as const;
  [-0.9, -0.3, 0.3, 0.9].forEach((dx, index) => put("flowerBucket", FLOWERS + dx, 0.122, STALLS + 1.05, index, { tag: "flowers", tint: bloom[index] as number }));
  put("flower", FLOWERS + 0.3, STALL_TOP + 0.016, STALLS + 0.05, 0.4, { tag: "gift", tint: bloom[0] });
  b.at(FLOWERS, 0, STALLS, 0);
  b.box("pile", 0x5f8a4a, [-0.3, STALL_TOP + 0.08, -0.05], [0.6, 0.16, 0.3], { collide: false, round: 0.05 });

  // ---- the north side -----------------------------------------------------------------------
  // The crates the lettuces came in: one to get up on, and one worth getting into.
  const crateAt = [-3.6, 3.7] as const;
  const crateTop = city.crate(b, crateAt[0], crateAt[1], 0, 0.9, 0.6, 0.34, 0x8fbf6a);
  city.packingCrate(b, crateAt[0] - 1.0, crateAt[1] + 0.2, 0.2, 0.6, 0.5);
  const boxAt = [-1.5, 3.9] as const;
  city.openBox(b, boxAt[0], boxAt[1], -0.2);
  outdoors.parkBench(b, 0.6, 4.05, Math.PI);
  put("newspaper", 0.3, 0.465, 4.0, 0.2);
  // A shop sign on a bracket, high up: somewhere for pigeons.
  b.at(0, 0, 0, 0);
  b.box("wood", 0x2f3a36, [3.0, 3.0, NORTH - 0.32], [1.5, 0.3, 0.06], { collide: "obstacle", round: 0.008 });
  sign(b, "WICK & SON", [3.0, 3.0, NORTH - 0.356], 1.4, 0.26, { paper: 0x2f3a36, ink: 0xe9c13f, font: "serif" }, Math.PI);
  b.box("metal", CITY.iron, [3.0, 3.17, NORTH - 0.32], [1.6, 0.03, 0.1], { collide: "obstacle" });
  // The café: a table under the awning, a board with the day's dishes on it, and somebody's dog tied to the railing.
  const tableAt = [6.2, 3.1] as const;
  const tableTop = city.cafeTable(b, tableAt[0], tableAt[1]);
  city.cafeChair(b, tableAt[0] - 0.75, tableAt[1], HALF);
  city.cafeChair(b, tableAt[0] + 0.75, tableAt[1], -HALF, CITY.red);
  put("plate", tableAt[0] + 0.05, tableTop + 0.013, tableAt[1] - 0.05, 0);
  put("scrap", tableAt[0] + 0.05, tableTop + 0.045, tableAt[1] - 0.05, 0.4, { tag: "titbit" });
  put("mug", tableAt[0] - 0.18, tableTop + 0.049, tableAt[1] + 0.12, 2.2, { tint: 0xf3efe7 });
  city.menuBoard(b, 8.5, 2.3, Math.PI + 0.25);
  b.at(0, 0, 0, 0);
  outdoors.railing(b, "x", NORTH - 0.45, 7.6, CAFE[1], 0.8);
  const dogAnchor = at(8.4, NORTH - 0.5);
  b.box("fabric", 0x7a4a4a, [8.5, 0.02, NORTH - 0.85], [0.5, 0.04, 0.4], { collide: false, round: 0.018 });
  // What the awning's rope is made fast to: a post with a cleat on it, at the corner.
  const hook = at(CAFE[0] - 0.05, 2.3);
  b.cylinder("wood", COLOUR_POST, [hook.x, 0.45, hook.z], 0.06, 0.9, { collide: "obstacle", segments: 12 });
  b.box("metal", CITY.iron, [hook.x, 0.62, hook.z - 0.07], [0.14, 0.03, 0.03], { collide: false });
  // The fire escape up the end wall: crates to start from, and then a landing at a time.
  const escapeX = [9.75, EAST - 0.1] as const;
  city.packingCrate(b, 10.3, -1.9, 0, 0.75, 0.48);
  city.packingCrate(b, 10.3, -1.0, 0, 0.8, 1.05, CITY.crateDark);
  city.landing(b, [escapeX[0], -0.5], [escapeX[1], 0.8], 1.75, "x-");
  city.landing(b, [escapeX[0], 0.8], [escapeX[1], 2.1], 2.45, "x-");
  const escapeTop = 3.15;
  city.landing(b, [escapeX[0], 2.1], [escapeX[1], 3.6], escapeTop, "x-");
  b.at(0, 0, 0, 0);
  for (const z of [-0.5, 0.8, 2.1, 3.6]) b.cylinder("metal", CITY.iron, [escapeX[0], 2.1, z], 0.02, 4.2, { collide: false, segments: 6 });

  // Houses further off, over the roofs: only to look at.
  for (const [x, z, w, h, tint] of [[-20, -3, 8, 9, OUTDOORS.brick], [18, 2, 9, 11, CITY.stucco], [-4, 16, 12, 8, OUTDOORS.brickDark], [6, -18, 14, 10, OUTDOORS.render]] as const) {
    outdoors.farHouse(b, x, z, w, h, 7, tint, { kind: tint === OUTDOORS.brick || tint === OUTDOORS.brickDark ? "brick" : "stucco" });
  }

  const group = b.finish();

  // ---- what moves ---------------------------------------------------------------------------
  // The awning is built about the middle of the café's front at the ground, and let down by putting it lower.
  const awningAt = at((CAFE[0] + CAFE[1]) / 2, (2.0 + NORTH) / 2 - 0.15);
  const awning = new Mover(physics, visual, awningAt, 0, (m) => {
    const width = CAFE[1] - CAFE[0];
    const depth = NORTH - 0.3 - 2.0;
    // It is let down towards the street, which is at -z of it.
    if (visual) m.at(0, 0, 0, Math.PI);
    city.canopy(m, width, -depth / 2, depth / 2, AWNING + 0.012, 11, CITY.red);
    m.at(0, 0, 0, 0);
    for (const side of [-1, 1]) m.box("metal", CITY.iron, [side * (width / 2 - 0.02), AWNING - 0.02, 0], [0.025, 0.025, depth], { collide: false });
    m.solid([0, AWNING, 0], [width, 0.05, depth], "obstacle");
  });
  const rope = new Mover(physics, visual, hook, 0, (m) => {
    m.cylinder("fabric", 0xd9c9a8, [0, (AWNING + 0.6) / 2, -0.09], 0.012, AWNING - 0.6, { collide: false, segments: 6 });
  });
  group.add(awning.group, rope.group);
  physics.refresh();

  const zones = {
    // Out in the middle of it all.
    square: zone(-4.4, -0.1, -1.6, EAST - 1.5, 1.2, 3.3),
    fishStall: zone(FISH - 1.2, STALL_TOP - 0.1, STALLS - 0.45, FISH + 1.2, STALL_TOP + 0.8, STALLS + 0.45),
    fruitStall: zone(FRUIT - 1.3, STALL_TOP - 0.1, STALLS - 0.45, FRUIT + 1.3, STALL_TOP + 0.8, STALLS + 0.45),
    flowerStall: zone(FLOWERS - 0.75, STALL_TOP - 0.1, STALLS - 0.3, FLOWERS + 0.75, STALL_TOP + 0.8, STALLS + 0.3),
    scales: zone(scalesAt[0] - 0.22, scalesTop - 0.06, scalesAt[1] - 0.22, scalesAt[0] + 0.22, scalesTop + 0.7, scalesAt[1] + 0.22),
    // Over the fish: what the pigeons have to cross for the fishmonger to mind.
    overFish: zone(FISH - 1.8, 0, STALLS - 1.4, FISH + 1.8, 6, STALLS + 1.6),
    alley: zone(ALLEY[0], -0.1, ALLEY_END, ALLEY[1], 2, SOUTH - 0.9),
    crate: zone(crateAt[0] - 0.45, crateTop - 0.08, crateAt[1] - 0.3, crateAt[0] + 0.45, crateTop + 0.6, crateAt[1] + 0.3),
    box: zone(boxAt[0] - 0.27, -0.05, boxAt[1] - 0.24, boxAt[0] + 0.27, 0.5, boxAt[1] + 0.24),
    underAwning: zone(CAFE[0], -0.1, 2.0, CAFE[1], 2, NORTH),
    escapeTop: zone(escapeX[0] - 0.1, escapeTop - 0.1, 2.1, escapeX[1], escapeTop + 1.2, 3.6),
    // In front of the flowers, where somebody is pointing a camera.
    frame: zone(FLOWERS - 1.5, -0.1, STALLS + 0.6, FLOWERS + 1.5, 1.2, 0.2),
  };

  const seat = (chairX: number, chairZ: number, yaw: number, wait: number): Post => ({ position: at(chairX + Math.sin(yaw) * 0.24, chairZ + Math.cos(yaw) * 0.24), yaw, seat: 0.455, wait });
  const posts: Record<string, readonly Post[]> = {
    fishmonger: [{ position: at(FISH + 0.1, BEHIND), yaw: 0 }],
    // The fishmonger's best customer, at the front of his stall with her basket.
    customer: [{ position: at(FISH + 0.55, STALLS + 1.25), yaw: Math.PI }],
    // He keeps his stall, and every so often goes over the way to see to his crates.
    greengrocer: [{ position: at(FRUIT - 0.1, BEHIND), yaw: 0, wait: 14 }, { position: at(crateAt[0] + 1.3, crateAt[1] - 0.75), yaw: 0, wait: 11 }],
    florist: [{ position: at(FLOWERS, BEHIND + 0.2), yaw: 0 }],
    // Somebody who is here every morning: sat at the café for most of it, and up now and then to see what there is to eat.
    regular: [seat(tableAt[0] - 0.75, tableAt[1], HALF, 26), { position: at(8.3, 1.75), yaw: 0.25, wait: 5 }],
    tourist: [{ position: at(FLOWERS - 0.2, 0.9), yaw: Math.PI }],
    busker: [{ position: at(2.3, 3.75), yaw: Math.PI }],
  };

  const spots = {
    // Where the pigeons come down, and where they go up to.
    pigeons: at(-1.6, 0.5),
    pigeonsEast: at(3.4, 0.9),
    roostFish: at(FISH, STALLS + 1.2, CANOPY + 0.05),
    roostCheese: at(CHEESE, STALLS + 1.2, CANOPY + 0.05),
    roostNorth: at(3.0, NORTH - 0.32, 3.2),
    gull: at(alleyMid, SOUTH + 0.42, 3.4),
    bigFish: at(FISH, STALLS + 0.24, ice + 0.03),
    // Round the end of the fish table, for somebody who has to come out from behind it.
    fishRound: at(FISH + 1.95, BEHIND),
    fishFront: at(FISH + 1.95, STALLS + 1.0),
    fishBack: at(FISH - 0.6, SOUTH + 0.3, 1.2),
    fruitRound: at(FRUIT + 1.65, BEHIND),
    fruitFront: at(FRUIT + 1.65, STALLS + 1.1),
    flowersRound: at(FLOWERS + 1.3, BEHIND + 0.2),
    flowersFront: at(FLOWERS + 1.3, STALLS + 1.5),
    hook,
    hookStand: at(hook.x + 0.55, hook.z - 0.45),
    table: at(tableAt[0], tableAt[1], tableTop),
    dogAnchor,
    dogBed: at(8.5, NORTH - 0.85),
    tabby: at(CHEESE + 1.75, STALLS + 0.25, 0.05),
    backDoor: at(ALLEY[1] - 0.55, -6.3),
    flowersView: at(FLOWERS, STALLS, 1.0),
  };

  const routes = {
    // The way the old cat shows: along the front of the cheese, and down the alley to the door.
    backDoor: [at(CHEESE + 0.6, STALLS + 1.3), at(alleyMid + 0.2, STALLS + 0.7), at(alleyMid, SOUTH - 0.6), at(ALLEY[1] - 0.6, -6.1)],
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps,
    // On the cobbles behind the van, with the tail lift at its back.
    catStart: { position: new THREE.Vector3(vanAt[0] + 4.4, 0.02, vanAt[1] - 0.1), yaw: HALF },
    // First thing: the sun is low at the east end of the street and shines along it.
    sun: new THREE.Vector3(-0.78, -0.36, 0.3).normalize(),
    sunWindows: [],
    openAir: true,
    dawn: true,
    bounds: zone(WEST, 0, ALLEY_END, EAST, 5.6, NORTH),
    scratchPosts: [new THREE.Vector3(hook.x, 0.3, hook.z)],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 0),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    routes,
    movers: { awning, rope },
  };
}
