import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import { COLOURS } from "./furniture";
import { zone, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The campsite: dawn at the edge of the national park, the morning after
 * the pound.
 *
 * A river runs east to west across the middle of it. The campsite is on the
 * south bank: a family's pitch with breakfast cooking on a table, their
 * tent and their cool box; a little dome tent with somebody asleep in it; a
 * tree; a picnic table with a map on it; a hut where the rubbish is kept, and
 * the fox lives under; the ranger's truck. A man fishes off the bank with a
 * bucket beside him, and a birdwatcher sits at the west end waiting for
 * something rare.
 *
 * The north bank is trees, and the trail up the mountain leaves it at the
 * north-east corner. There are three ways over the river that do not end
 * in it: stepping stones, which are a hop each; a fallen log that stops
 * short of the far bank; and the footbridge, closed, with a hole in the
 * middle that a good jump clears. Anything else is a swim, and the river
 * puts a swimming cat back on the shingle on the south side, soaked.
 *
 * South is -z. This file is the only one that knows where things are here.
 */

const WEST = -13;
const EAST = 13;
const SOUTH = -8;
const NORTH = 10;
/** The river: its banks, how far down its bed is, and where the top of the water is. */
export const RIVER = [2.0, 4.4] as const;
const BED = -0.6;
const WATER = -0.1;
/** The stepping stones, all at one x; the log, at another; the footbridge, at a third. */
const STONES_X = 5.5;
export const STONES = [2.62, 3.55] as const;
const STONE = 0.32;
const LOG_X = -8.2;
const BRIDGE_X = -0.2;
/** Where the trail up the mountain leaves, in the north edge: from, to. */
const TRAIL = [9.8, 11.2] as const;
/** The cook's table, and how high its top is. */
const TABLE = new THREE.Vector3(-1.5, 0.74, -0.4);
/** The hut the rubbish is kept in, and the door in its north side. */
const HUT = new THREE.Vector3(8.5, 0, -5.5);
const HUT_SIZE = [1.8, 1.5, 1.4] as const;
const HUT_DOOR = 0.7;

export function buildCampsite(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

  // ---- the ground, the river, and the edges ------------------------------------------------------
  b.at(0, 0, 0, 0);
  // Each bank is deep enough to stand on and to be a bank: the river is cut down into it.
  const southDepth = RIVER[0] - SOUTH;
  const northDepth = NORTH - RIVER[1];
  b.box("matte", OUTDOORS.grass, [0, -0.35, SOUTH + southDepth / 2], [EAST - WEST, 0.7, southDepth], { grain: "x" });
  b.box("matte", OUTDOORS.grass, [0, -0.35, RIVER[1] + northDepth / 2], [EAST - WEST, 0.7, northDepth], { grain: "x" });
  b.box("matte", 0x6b5a44, [0, BED - 0.1, (RIVER[0] + RIVER[1]) / 2], [EAST - WEST + 2, 0.2, RIVER[1] - RIVER[0] + 0.1]);
  if (visual) {
    // The water: something to see, and nothing to stand on.
    b.box("plastic", 0x4d7f8c, [0, WATER, (RIVER[0] + RIVER[1]) / 2], [EAST - WEST + 40, 0.02, RIVER[1] - RIVER[0]], { collide: false, shadow: false });
    // Soil showing at the cut banks, and shingle on the south side where the river puts things down.
    b.box("matte", OUTDOORS.soil, [0, -0.2, RIVER[0] - 0.02], [EAST - WEST, 0.36, 0.06], { collide: false });
    b.box("matte", OUTDOORS.soil, [0, -0.2, RIVER[1] + 0.02], [EAST - WEST, 0.36, 0.06], { collide: false });
    b.box("matte", 0xb9ad98, [-3.2, 0.004, 1.45], [2.6, 0.01, 1.0], { collide: false, shadow: false });
  }
  outdoors.beyond(b, [WEST, SOUTH], [EAST, NORTH + 4]);
  outdoors.edge(b, "x", SOUTH - 0.1, WEST, EAST);
  outdoors.edge(b, "z", WEST - 0.1, SOUTH, NORTH);
  outdoors.edge(b, "z", EAST + 0.1, SOUTH, NORTH);
  outdoors.edge(b, "x", NORTH + 0.1, WEST, TRAIL[0]);
  outdoors.edge(b, "x", NORTH + 0.1, TRAIL[1], EAST);
  // The start of the trail: a strip of ground going on north between the trees, and the end of the place.
  b.at(0, 0, 0, 0);
  b.box("matte", 0x9a8a6a, [(TRAIL[0] + TRAIL[1]) / 2, -0.1, NORTH + 2], [TRAIL[1] - TRAIL[0] + 0.4, 0.2, 4.2]);
  outdoors.edge(b, "z", TRAIL[0] - 0.2, NORTH, NORTH + 4);
  outdoors.edge(b, "z", TRAIL[1] + 0.2, NORTH, NORTH + 4);
  outdoors.edge(b, "x", NORTH + 4, TRAIL[0], TRAIL[1]);
  if (visual) b.box("matte", 0x9a8a6a, [(TRAIL[0] + TRAIL[1]) / 2, 0.004, NORTH - 1.6], [1.2, 0.01, 3.4], { collide: false, shadow: false });

  // ---- three ways over -----------------------------------------------------------------------------
  // The stepping stones: a hop from the bank to each, and from the last to the far bank. A walk is a swim.
  for (const z of STONES) {
    b.at(STONES_X, 0, z, 0);
    b.cylinder("matte", 0x8d8a84, [0, (BED - 0.02) / 2, 0], STONE, -0.02 - BED, { radiusTop: STONE - 0.03, segments: 12 });
  }
  // The log: down across the river from the south bank, and short of the north one by a jump.
  b.at(LOG_X, 0, 0, 0);
  b.solid([0, -0.1, 2.85], [0.26, 0.2, 2.3]);
  if (visual) {
    const log = new THREE.Matrix4().makeRotationX(HALF).setPosition(0, -0.1, 2.85);
    b.shape("wood", OUTDOORS.bark, new THREE.CylinderGeometry(0.16, 0.18, 2.3, 12), log);
  }
  // The footbridge: the two ends of it, with nothing in the middle where the planks have come up, and a sign.
  b.at(BRIDGE_X, 0, 0, 0);
  for (const [from, to] of [[RIVER[0] - 0.3, 2.75], [3.65, RIVER[1] + 0.3]] as const) {
    b.box("planks", OUTDOORS.fence, [0, 0.03, (from + to) / 2], [1.1, 0.06, to - from], { grain: "z" });
    // A handrail each side: a cat walks under it, and cannot get off the side of the bridge but into the river.
    for (const side of [-1, 1]) {
      b.box("wood", OUTDOORS.fenceDark, [side * 0.55, 0.72, (from + to) / 2], [0.05, 0.05, to - from], { collide: false, grain: "z" });
      for (const z of [from + 0.05, (from + to) / 2, to - 0.05]) b.box("wood", OUTDOORS.fenceDark, [side * 0.55, 0.36, z], [0.05, 0.72, 0.05], { collide: "obstacle" });
    }
  }
  // Under it, its posts standing in the water.
  for (const z of [2.75, 3.65]) for (const side of [-1, 1]) b.cylinder("wood", OUTDOORS.fenceDark, [side * 0.5, (BED + 0.03) / 2, z], 0.06, 0.03 - BED, { collide: "obstacle", segments: 8 });
  if (visual) {
    b.box("plastic", 0xd9822a, [0, 0.55, 2.72], [1.0, 0.08, 0.02], { collide: false });
    b.box("plastic", 0xd9822a, [0, 0.55, 3.68], [1.0, 0.08, 0.02], { collide: false });
    b.box("plastic", 0xf3efe7, [0.75, 0.9, RIVER[0] - 0.5], [0.5, 0.32, 0.03], { collide: false });
    b.box("plastic", 0xc9453a, [0.75, 0.9, RIVER[0] - 0.515], [0.42, 0.08, 0.005], { collide: false, shadow: false });
    b.cylinder("metal", COLOURS.steel, [0.75, 0.37, RIVER[0] - 0.5], 0.02, 0.74, { collide: "obstacle", segments: 6 });
  }

  // ---- the family's pitch --------------------------------------------------------------------------
  outdoors.gardenTable(b, TABLE.x, TABLE.z, 0, 1.2, 0.7, TABLE.y, 0x5d6a72);
  b.at(TABLE.x + 0.42, TABLE.y, TABLE.z, 0);
  // A camping stove with a pan on it, still going.
  b.box("metal", 0x6a6f74, [0, 0.05, 0], [0.3, 0.1, 0.26], { round: 0.01 });
  b.cylinder("metal", 0x2c2d31, [0, 0.13, 0], 0.13, 0.05, { segments: 16 });
  if (visual) b.cylinder("glow", 0x5a8cff, [0, 0.102, 0], 0.06, 0.004, { collide: false, shadow: false, segments: 12 });
  // The plate at the far end from the stove, with the first two done.
  put("plate", TABLE.x - 0.36, TABLE.y + 0.012, TABLE.z, 0, { tag: "breakfastPlate" });
  put("sausage", TABLE.x - 0.4, TABLE.y + 0.045, TABLE.z - 0.05, 0.3, { tag: "sausage" });
  put("sausage", TABLE.x - 0.31, TABLE.y + 0.045, TABLE.z + 0.05, -0.2, { tag: "sausage" });
  // Their cool box, and two camp chairs.
  outdoors.coolBox(b, -4.2, -1.0, HALF);
  for (const [x, z, yaw] of [[-2.6, -1.3, 0.4], [-0.3, -1.4, -0.3]] as const) {
    b.at(x, 0, z, yaw);
    b.box("fabric", 0x3a6a5a, [0, 0.42, 0], [0.5, 0.04, 0.45], { round: 0.01 });
    b.box("fabric", 0x3a6a5a, [0, 0.7, -0.22], [0.5, 0.55, 0.04], { round: 0.01, collide: "obstacle" });
    for (const fx of [-1, 1]) b.box("metal", COLOURS.steel, [fx * 0.24, 0.2, 0], [0.03, 0.4, 0.4], { collide: "obstacle" });
  }
  // Their tent: walls a cat cannot get through, a door flap open at the front, a roof that will bear a cat, and a sleeping bag inside.
  const TENT = new THREE.Vector3(-5.6, 0, -4.0);
  const tentW = 2.2;
  const tentD = 2.4;
  const tentH = 1.3;
  b.at(TENT.x, 0, TENT.z, 0);
  b.box("fabric", 0xd9822a, [0, tentH / 2, -tentD / 2], [tentW, tentH, 0.05], { collide: "obstacle" });
  for (const side of [-1, 1]) b.box("fabric", 0xd9822a, [side * tentW / 2, tentH / 2, 0], [0.05, tentH, tentD], { collide: "obstacle" });
  for (const side of [-1, 1]) b.box("fabric", 0xd9822a, [side * (tentW / 2 + 0.4) / 2, tentH / 2, tentD / 2], [(tentW / 2 - 0.4), tentH, 0.05], { collide: "obstacle" });
  b.box("fabric", 0xc26f22, [0, tentH + 0.03, 0], [tentW + 0.1, 0.06, tentD + 0.1], { round: 0.02 });
  if (visual) {
    b.box("fabric", 0x3f78a8, [0.3, 0.06, -0.3], [0.7, 0.1, 1.8], { collide: false, round: 0.04 });
    b.box("fabric", 0x8a3a3a, [-0.5, 0.06, -0.3], [0.7, 0.1, 1.8], { collide: false, round: 0.04 });
    // The flap, tied back.
    b.box("fabric", 0xc26f22, [0.55, tentH / 2, tentD / 2 + 0.06], [0.3, tentH - 0.1, 0.06], { collide: false });
  }

  // ---- the little dome tent, with somebody asleep in it -----------------------------------------
  const DOME = new THREE.Vector3(5.3, 0, -2.2);
  b.at(DOME.x, 0, DOME.z, 0.3);
  b.solid([0, 0.45, 0], [1.4, 0.9, 1.9]);
  if (visual) {
    const dome = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0), new THREE.Quaternion(), new THREE.Vector3(0.78, 0.98, 1.06));
    b.shape("fabric", 0x4f8a5a, new THREE.SphereGeometry(0.95, 20, 10, 0, Math.PI * 2, 0, HALF), dome);
    b.box("fabric", 0x3f6a4a, [0, 0.22, 0.97], [0.42, 0.4, 0.02], { collide: false });
  }

  // ---- the tree, the picnic table and its map ---------------------------------------------------
  const scratch = outdoors.tree(b, 2.6, -3.2, 2.6, 0.2);
  outdoors.tree(b, -9.4, -4.6, 2.4);
  outdoors.tree(b, 11.2, -1.8, 2.5);
  const PICNIC = new THREE.Vector3(1.6, 0.75, -6.0);
  outdoors.gardenTable(b, PICNIC.x, PICNIC.z, 0, 1.8, 0.8, PICNIC.y);
  for (const side of [-1, 1]) {
    b.at(PICNIC.x, 0, PICNIC.z + side * 0.62, 0);
    b.box("wood", OUTDOORS.fence, [0, 0.43, 0], [1.8, 0.04, 0.28], { grain: "x" });
    for (const fx of [-1, 1]) b.box("wood", OUTDOORS.fenceDark, [fx * 0.8, 0.2, 0], [0.05, 0.4, 0.2], { collide: "obstacle" });
  }
  b.at(0, 0, 0, 0);
  if (visual) {
    b.box("fabric", 0xe9e1c8, [PICNIC.x + 0.1, PICNIC.y + 0.003, PICNIC.z], [0.62, 0.004, 0.44], { collide: false, shadow: false });
    b.box("fabric", 0x6f9a55, [PICNIC.x + 0.02, PICNIC.y + 0.006, PICNIC.z - 0.05], [0.22, 0.003, 0.16], { collide: false, shadow: false });
    b.box("fabric", 0x4d7f8c, [PICNIC.x + 0.1, PICNIC.y + 0.007, PICNIC.z + 0.08], [0.62, 0.003, 0.05], { collide: false, shadow: false });
  }

  // ---- the rubbish hut --------------------------------------------------------------------------
  const [hutW, hutH, hutD] = HUT_SIZE;
  b.at(HUT.x, 0, HUT.z, 0);
  b.box("wood", OUTDOORS.shed, [0, hutH / 2, -hutD / 2], [hutW, hutH, 0.08], { grain: "y" });
  for (const side of [-1, 1]) b.box("wood", OUTDOORS.shed, [side * hutW / 2, hutH / 2, 0], [0.08, hutH, hutD], { grain: "y" });
  const doorSide = (hutW - HUT_DOOR) / 2;
  for (const side of [-1, 1]) b.box("wood", OUTDOORS.shed, [side * (HUT_DOOR / 2 + doorSide / 2), hutH / 2, hutD / 2], [doorSide, hutH, 0.08], { grain: "y" });
  b.box("wood", OUTDOORS.shed, [0, hutH - 0.15, hutD / 2], [HUT_DOOR, 0.3, 0.08], { grain: "y" });
  b.box("matte", OUTDOORS.roof, [0, hutH + 0.05, 0], [hutW + 0.2, 0.1, hutD + 0.2], { round: 0.01 });
  if (visual) {
    // Two bins inside, and the fox's way in under the back.
    b.cylinder("plastic", 0x3f5a3f, [-0.45, 0.4, -0.25], 0.26, 0.8, { segments: 14, collide: false });
    b.cylinder("plastic", 0x3f5a3f, [0.45, 0.4, -0.25], 0.26, 0.8, { segments: 14, collide: false });
  }

  // ---- the ranger's truck, the fisherman, the birdwatcher ---------------------------------------
  outdoors.car(b, 10.8, -7.1, HALF, 0x5a6a4a);
  const FISHER = new THREE.Vector3(9.4, 0, 1.3);
  b.at(FISHER.x, 0, FISHER.z - 0.25, 0);
  b.box("fabric", 0x4f5a3a, [0, 0.36, 0], [0.36, 0.04, 0.32], { round: 0.01 });
  for (const fx of [-1, 1]) b.box("metal", COLOURS.steel, [fx * 0.15, 0.17, 0], [0.03, 0.34, 0.28], { collide: "obstacle" });
  // His bucket, standing, with a fish lying across the top of it.
  const BUCKET = new THREE.Vector3(10.1, 0, 1.15);
  b.at(BUCKET.x, 0, BUCKET.z, 0);
  b.cylinder("plastic", 0xd9d4c6, [0, 0.15, 0], 0.15, 0.3, { radiusTop: 0.17, segments: 16, collide: "obstacle" });
  if (visual) b.cylinder("plastic", 0x4d7f8c, [0, 0.27, 0], 0.15, 0.01, { segments: 16, collide: false, shadow: false });
  put("fish", BUCKET.x, 0.33, BUCKET.z, 0.4, { tag: "bucketFish" });
  const WATCHER = new THREE.Vector3(-11.2, 0, -1.6);
  b.at(WATCHER.x - 0.25, 0, WATCHER.z, HALF);
  b.box("fabric", 0x6a5a3a, [0, 0.36, 0], [0.36, 0.04, 0.32], { round: 0.01 });
  for (const fx of [-1, 1]) b.box("metal", COLOURS.steel, [fx * 0.15, 0.17, 0], [0.03, 0.34, 0.28], { collide: "obstacle" });

  // ---- the north bank ----------------------------------------------------------------------------
  for (const [x, z, height] of [[-10.5, 7.5, 2.6], [-6, 8.4, 2.8], [-1.8, 7.0, 2.4], [3.2, 8.6, 2.9], [7.4, 6.8, 2.5], [12.2, 8.2, 2.7]] as const) outdoors.tree(b, x, z, height);
  b.at(0, 0, 0, 0);
  // A post where the trail starts, with a red ribbon round it.
  b.cylinder("wood", OUTDOORS.fenceDark, [TRAIL[0] - 0.4, 0.5, NORTH - 0.3], 0.06, 1.0, { collide: "obstacle", segments: 8 });
  if (visual) b.cylinder("fabric", 0xc9302a, [TRAIL[0] - 0.4, 0.86, NORTH - 0.3], 0.065, 0.06, { collide: false, segments: 8 });
  // A rock to sit on in the sun, on the far bank.
  b.at(4.0, 0, 5.6, 0.4);
  b.box("matte", 0x8d8a84, [0, 0.2, 0], [0.9, 0.4, 0.7], { round: 0.12 });

  const group = b.finish();

  // ---- what moves ----------------------------------------------------------------------------------
  const movers: Record<string, Mover> = {};
  // The hut door: hung on the west side of its doorway, and open, held so by a stick wedged under it.
  movers.hutDoor = new Mover(physics, visual, at(HUT.x - HUT_DOOR / 2, HUT.z + hutD / 2 + 0.04), 0, (m) => {
    m.box("wood", 0x6f8a7c, [HUT_DOOR / 2, (hutH - 0.3) / 2, 0], [HUT_DOOR, hutH - 0.3, 0.04], { collide: "obstacle", grain: "y" });
  });
  group.add(movers.hutDoor.group);
  // Lying along the inside edge of the open door, at its foot: in the way of its swinging shut, and of nothing else.
  put("stick", HUT.x - HUT_DOOR / 2 + 0.17, 0.02, HUT.z + hutD / 2 + 0.5, 0, { tag: "stick" });
  physics.refresh();

  const zones = {
    // In the water, rather than over it on something.
    river: zone(WEST - 1, BED - 0.6, RIVER[0], EAST + 1, WATER + 0.05, RIVER[1]),
    southBank: zone(WEST, -0.2, SOUTH, EAST, 3, RIVER[0]),
    farBank: zone(WEST, -0.2, RIVER[1] + 0.05, EAST, 3, NORTH),
    table: zone(TABLE.x - 0.7, -0.1, TABLE.z - 0.45, TABLE.x + 0.7, 1.2, TABLE.z + 0.45),
    // Round the cook's table, where a cat is noticed.
    pitch: zone(TABLE.x - 1.1, -0.1, TABLE.z - 1.0, TABLE.x + 1.1, 1.4, TABLE.z + 0.9),
    tent: zone(TENT.x - tentW / 2 + 0.05, -0.1, TENT.z - tentD / 2 + 0.05, TENT.x + tentW / 2 - 0.05, 1.0, TENT.z + tentD / 2),
    bag: zone(TENT.x - 0.9, -0.1, TENT.z - 1.15, TENT.x + 0.7, 0.6, TENT.z + 0.6),
    dome: zone(DOME.x - 0.8, 0.8, DOME.z - 1.1, DOME.x + 0.8, 1.6, DOME.z + 1.1),
    map: zone(PICNIC.x - 0.22, PICNIC.y - 0.05, PICNIC.z - 0.24, PICNIC.x + 0.42, PICNIC.y + 0.5, PICNIC.z + 0.24),
    hut: zone(HUT.x - hutW / 2 + 0.05, -0.1, HUT.z - hutD / 2 + 0.05, HUT.x + hutW / 2 - 0.05, 1.2, HUT.z + hutD / 2 + 0.02),
    // In front of the birdwatcher, in the way of whatever he has been waiting all morning for.
    sightline: zone(WATCHER.x + 0.8, -0.1, WATCHER.z - 1.2, WATCHER.x + 4.5, 1.5, WATCHER.z + 1.2),
    trail: zone(TRAIL[0] - 0.3, -0.3, NORTH + 0.6, TRAIL[1] + 0.3, 2, NORTH + 4),
  };

  const posts: Record<string, readonly Post[]> = {
    cook: [{ position: at(TABLE.x, TABLE.z - 0.75), yaw: 0 }],
    fisher: [{ position: FISHER.clone(), yaw: 0, seat: 0.38 }],
    watcher: [{ position: WATCHER.clone(), yaw: HALF, seat: 0.38 }],
    dad: [{ position: at(PICNIC.x - 0.4, PICNIC.z - 0.95), yaw: 0.2 }],
  };

  const spots = {
    table: TABLE.clone(),
    plate: at(TABLE.x - 0.36, TABLE.z, TABLE.y),
    cook: at(TABLE.x, TABLE.z - 0.75),
    coolBox: at(-3.6, -1.0),
    tentDoor: at(TENT.x + 0.0, TENT.z + tentD / 2 + 0.6),
    tentIn: at(TENT.x, TENT.z),
    tree: at(2.6, -3.2),
    branch: at(2.75, -3.0, 2.3),
    underTree: at(2.6, -2.4),
    hut: at(HUT.x, HUT.z - 0.1),
    // Out in front of the door, clear of it when it stands open.
    hutDoor: at(HUT.x, HUT.z + hutD / 2 + 1.0),
    // Where the river puts down whatever goes in it.
    shingle: at(-3.2, 1.45, 0.02),
    stonesNear: at(STONES_X, RIVER[0] - 0.35),
    stonesFar: at(STONES_X, RIVER[1] + 0.4),
    logFoot: at(LOG_X, 1.6),
    fisher: FISHER.clone(),
    bucket: BUCKET.clone(),
    watcher: WATCHER.clone(),
    picnic: PICNIC.clone(),
    dome: DOME.clone(),
    dogHome: at(-0.5, -2.1),
    ducks: at(-6.6, 1.35),
    hedgehog: at(-8.4, -6.6),
    trail: at((TRAIL[0] + TRAIL[1]) / 2, NORTH + 1.4),
    rock: at(4.0, 5.6, 0.4),
  };

  return {
    group,
    props,
    zones,
    home: null,
    lamps: [],
    // Out of the trees at the south-west corner, the way it came in the dark.
    catStart: { position: new THREE.Vector3(-11.6, 0.02, -6.6), yaw: 0.8 },
    // Low, from the east, and just up: the far bank is in the sun first.
    sun: new THREE.Vector3(-0.8, -0.42, -0.3).normalize(),
    sunWindows: [],
    openAir: true,
    dawn: true,
    bounds: zone(WEST, BED, SOUTH, EAST, 4, NORTH + 4),
    scratchPosts: [scratch],
    bowl: null,
    flyHaunt: new THREE.Vector3(-1.5, 1.0, -0.4),
    rugs: [],
    rugThickness: 0.012,
    spots,
    posts,
    movers,
  };
}
