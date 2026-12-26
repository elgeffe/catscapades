import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import { COLOURS } from "./furniture";
import { zone, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import { sign } from "./signs";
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

/** The colour of the grass here. */
const MEADOW = 0x7b9a4e;
/** Last night's fire, long out, clear of anywhere anybody has to walk. */
const FIRE = new THREE.Vector3(-3.3, 0, -3.1);

function barkUv(geometry: THREE.BufferGeometry, girth: number, long: number): THREE.BufferGeometry {
  const uv = geometry.getAttribute("uv");
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, (uv.getY(index) * long) / 0.8, uv.getX(index) * Math.max(1, Math.round((girth * 6.28) / 0.8)));
  return geometry;
}

/** A clump of rushes: stiff stems, a few with a brown head on. */
function rushes(b: Builder, x: number, y: number, z: number, seed: number): void {
  b.at(0, 0, 0, 0);
  for (let stem = 0; stem < 13; stem += 1) {
    const a = Math.abs(Math.sin(stem * 12.9 + seed * 3.7) * 437.5) % 1;
    const c = Math.abs(Math.sin(stem * 78.2 + seed * 1.9) * 125.4) % 1;
    const tall = 0.35 + a * 0.45;
    const at = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((a - 0.5) * 0.35, c * 6, (c - 0.5) * 0.35)).setPosition(x + (a - 0.5) * 0.32, y + tall / 2, z + (c - 0.5) * 0.14);
    b.shape("matte", stem % 3 ? 0x7f9a52 : 0xa6a45c, new THREE.CylinderGeometry(0.0015, 0.0055, tall, 4), at);
    if (stem % 5 === 0) b.shape("matte", 0x6a4a30, new THREE.CapsuleGeometry(0.011, 0.06, 3, 7), at.clone().multiply(new THREE.Matrix4().makeTranslation(0, tall / 2 - 0.03, 0)));
  }
}

/** Ground trodden bare, with an edge that wanders. */
function worn(b: Builder, x: number, z: number, wide: number, deep: number): void {
  const edge = new THREE.Shape();
  for (let step = 0; step <= 36; step += 1) {
    const angle = (step / 36) * Math.PI * 2;
    const far = 1 + 0.12 * Math.sin(angle * 3 + x * 2) + 0.08 * Math.sin(angle * 7 + z);
    if (step === 0) edge.moveTo(Math.cos(angle) * far * wide, Math.sin(angle) * far * deep);
    else edge.lineTo(Math.cos(angle) * far * wide, Math.sin(angle) * far * deep);
  }
  const patch = new THREE.ShapeGeometry(edge).rotateX(-Math.PI / 2);
  const at = patch.getAttribute("position");
  const uv = patch.getAttribute("uv");
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, at.getX(index) / 0.9, at.getZ(index) / 0.9);
  b.at(0, 0, 0, 0);
  b.shape("soil", 0x9a8464, patch, new THREE.Matrix4().makeTranslation(x, 0.003, z), false);
}

/** A ring of stones, black in the middle, with the ends of last night's logs in it. Low enough to walk through. */
function campfire(b: Builder, x: number, z: number): void {
  b.at(x, 0, z, 0);
  b.cylinder("soil", 0x2a2624, [0, 0.008, 0], 0.4, 0.016, { collide: false, segments: 24, shadow: false });
  for (let stone = 0; stone < 11; stone += 1) {
    const angle = (stone / 11) * Math.PI * 2;
    outdoors.rock(b, [Math.sin(angle) * 0.45, 0.04, Math.cos(angle) * 0.45], [0.2, 0.12, 0.15], { round: 0.8, rough: 0.02, grain: 0.06, yaw: angle, tint: stone % 3 ? 0x8f8a82 : 0x6f6a64 });
  }
  for (const turn of [0.3, 1.5, 2.6, 4.4]) b.shape("bark", 0x3a302a, new THREE.CylinderGeometry(0.03, 0.036, 0.42, 9), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.32, turn, 0, "YXZ")).setPosition(Math.sin(turn) * 0.13, 0.06, Math.cos(turn) * 0.13));
}

/** A line pulled tight from somewhere to a peg in the ground. */
function guy(b: Builder, from: THREE.Vector3, to: THREE.Vector3): void {
  const way = to.clone().sub(from);
  b.shape("matte", 0xe9e2c8, new THREE.CylinderGeometry(0.004, 0.004, way.length(), 5), new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()), new THREE.Vector3(1, 1, 1)));
  b.shape("metal", 0xb9bec3, new THREE.CylinderGeometry(0.005, 0.003, 0.12, 5), new THREE.Matrix4().makeRotationZ(0.3).setPosition(to.x, 0.04, to.z));
}

/**
 * The family's tent, to look at: a frame tent with a flat top that sags a
 * little between its poles, walls that belly, a flap tied back, and two
 * sleeping bags inside.
 */
function familyTent(b: Builder, wide: number, tall: number, deep: number): void {
  const cloth = 0xd98a3a;
  const trim = 0x3f6f8f;
  /** A sheet between four corners, bellied out along its normal by `belly`, both sides of it drawn. */
  const sheet = (corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], belly: number, tint: number, flutter = 0.008): void => {
    const [p00, p10, p11, p01] = corners;
    const cuts = 12;
    const normal = p10.clone().sub(p00).cross(p01.clone().sub(p00)).normalize();
    const long = p10.distanceTo(p00);
    const high = p01.distanceTo(p00);
    const plane = new THREE.PlaneGeometry(1, 1, cuts, cuts);
    const at = plane.getAttribute("position");
    const uv = plane.getAttribute("uv");
    const point = new THREE.Vector3();
    for (let index = 0; index < at.count; index += 1) {
      const u = at.getX(index) + 0.5;
      const v = at.getY(index) + 0.5;
      point.copy(p00).multiplyScalar((1 - u) * (1 - v)).addScaledVector(p10, u * (1 - v)).addScaledVector(p11, u * v).addScaledVector(p01, (1 - u) * v);
      point.addScaledVector(normal, belly * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + flutter * Math.sin(u * 23 + v * 5) * Math.sin(Math.PI * v));
      at.setXYZ(index, point.x, point.y, point.z);
      uv.setXY(index, (u * long) / 0.3, (v * high) / 0.3);
    }
    plane.computeVertexNormals();
    const back = plane.clone();
    const order = back.index!;
    for (let index = 0; index < order.count; index += 3) {
      const swap = order.getX(index + 1);
      order.setX(index + 1, order.getX(index + 2));
      order.setX(index + 2, swap);
    }
    const inward = back.getAttribute("position");
    for (let index = 0; index < inward.count; index += 1) inward.setXYZ(index, inward.getX(index) - normal.x * 0.006, inward.getY(index) - normal.y * 0.006, inward.getZ(index) - normal.z * 0.006);
    back.computeVertexNormals();
    b.shape("fabric", tint, plane, new THREE.Matrix4());
    b.shape("fabric", tint, back, new THREE.Matrix4());
  };
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const w = wide / 2;
  const d = deep / 2;
  const foot = 0.09;
  // The walls lean in from the ground to the roof.
  sheet([v(w + foot, 0, -d - foot), v(-w - foot, 0, -d - foot), v(-w, tall, -d), v(w, tall, -d)], 0.03, cloth);
  for (const side of [-1, 1]) {
    const near = v(side * (w + foot), 0, side * (d + foot));
    const far = v(side * (w + foot), 0, side * (-d - foot));
    sheet([near, far, v(side * w, tall, -side * d), v(side * w, tall, side * d)], 0.04, cloth);
    // A mullioned window in each side, of clear stuff with a blue edge.
    b.box("fabric", trim, [side * (w + 0.075), 0.82, 0], [0.012, 0.44, 0.76], { collide: false, round: 0.004 });
    b.box("ceramic", 0x39444a, [side * (w + 0.083), 0.82, 0], [0.008, 0.36, 0.68], { collide: false, shadow: false });
    // The front, either side of the door.
    const a = side > 0 ? [v(0.4, 0, d + foot * 0.6), v(w + foot, 0, d + foot), v(w, tall, d), v(0.4, tall, d)] as const : [v(-w - foot, 0, d + foot), v(-0.4, 0, d + foot * 0.6), v(-0.4, tall, d), v(-w, tall, d)] as const;
    sheet([a[0], a[1], a[2], a[3]], 0.02, cloth);
  }
  // The roof: level enough for a cat, sagging a finger's width, with a valance round it.
  sheet([v(-w - 0.05, tall + 0.055, d + 0.05), v(w + 0.05, tall + 0.055, d + 0.05), v(w + 0.05, tall + 0.055, -d - 0.05), v(-w - 0.05, tall + 0.055, -d - 0.05)], -0.018, 0xc47a30, 0.003);
  for (const side of [-1, 1]) {
    b.box("fabric", trim, [0, tall + 0.01, side * (d + 0.055)], [wide + 0.12, 0.1, 0.012], { collide: false, round: 0.004 });
    b.box("fabric", trim, [side * (w + 0.055), tall + 0.01, 0], [0.012, 0.1, deep + 0.12], { collide: false, round: 0.004 });
    for (const end of [-1, 1]) {
      b.cylinder("metal", 0xb9bec3, [side * (w - 0.03), tall / 2, end * (d - 0.03)], 0.014, tall, { collide: false, segments: 8 });
      guy(b, v(side * w, tall, end * d), v(side * (w + 0.55), 0, end * (d + 0.5)));
    }
  }
  // The flap, rolled and tied back.
  b.shape("fabric", 0xc47a30, new THREE.CapsuleGeometry(0.055, tall - 0.2, 4, 12), new THREE.Matrix4().makeTranslation(0.46, tall / 2, d + 0.09));
  for (const y of [0.4, 0.95]) b.shape("fabric", trim, new THREE.TorusGeometry(0.06, 0.009, 6, 14), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.46, y, d + 0.09));
  // A groundsheet, two sleeping bags and their pillows, and a lantern that somebody meant to turn off.
  b.box("fabric", 0x4a5a5e, [0, 0.004, 0], [wide - 0.06, 0.008, deep - 0.06], { collide: false, shadow: false });
  for (const [x, tint] of [[0.4, 0x3f6f98], [-0.5, 0x9a4238]] as const) {
    for (let tube = 0; tube < 9; tube += 1) b.shape("fabric", tint, new THREE.CapsuleGeometry(0.075, 0.5 - tube * 0.012, 4, 10), new THREE.Matrix4().makeRotationZ(Math.PI / 2).multiply(new THREE.Matrix4().makeScale(0.75, 1, 1.35)).setPosition(x, 0.06, 0.45 - tube * 0.165));
    b.box("fabric", 0xe9e2d2, [x, 0.08, -0.98], [0.5, 0.11, 0.26], { collide: false, round: 0.05 });
  }
}

/** The one-person tent: a dome on two hooped poles, with a fly over it and its door zipped. */
function domeTent(b: Builder): void {
  const skin = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  const at = skin.getAttribute("position");
  const uv = skin.getAttribute("uv");
  for (let index = 0; index < at.count; index += 1) {
    const x = at.getX(index);
    const y = at.getY(index);
    const z = at.getZ(index);
    // Flat between the poles, which cross over the top from corner to corner.
    const angle = Math.atan2(z, x);
    const square = 1 / (Math.abs(Math.cos(angle)) ** 3.4 + Math.abs(Math.sin(angle)) ** 3.4) ** (1 / 3.4);
    const pinch = 1 - 0.045 * Math.sin(Math.PI * y) * Math.abs(Math.cos(angle * 2));
    at.setXYZ(index, x * square * 0.74 * pinch, y ** 0.92 * 0.93, z * square * 1.0 * pinch);
    uv.setXY(index, (angle * 0.9) / 0.3, y / 0.3);
  }
  skin.computeVertexNormals();
  b.shape("fabric", 0x4f8a62, skin, new THREE.Matrix4());
  // The seams over the poles, and the door: a half-moon with a zip round it.
  for (const turn of [Math.atan2(1.0, 0.74), -Math.atan2(1.0, 0.74)]) {
    const points: THREE.Vector3[] = [];
    for (let step = 0; step <= 24; step += 1) {
      const t = (step / 24) * Math.PI;
      const y = Math.sin(t);
      const out = Math.cos(t);
      const square = 1 / (Math.abs(Math.cos(Math.PI / 4)) ** 3.4 * 2) ** (1 / 3.4);
      points.push(new THREE.Vector3(out * square * Math.SQRT1_2 * 0.75, y ** 0.92 * 0.94 + 0.005, out * square * Math.SQRT1_2 * 1.01 * Math.sign(turn)));
    }
    b.shape("fabric", 0x2f5a42, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, 0.014, 6), new THREE.Matrix4());
  }
  const door = new THREE.TorusGeometry(0.27, 0.009, 6, 28, Math.PI);
  b.shape("matte", 0xe9c94a, door, new THREE.Matrix4().makeRotationX(-0.42).setPosition(0, 0.06, 0.985), false);
  b.shape("fabric", 0x3f6f4f, new THREE.CircleGeometry(0.265, 24, 0, Math.PI), new THREE.Matrix4().makeRotationX(-0.42).setPosition(0, 0.06, 0.98), false);
  // Boots left outside, side by side.
  for (const side of [-1, 1]) {
    b.box("fabric", 0x7a5232, [0.42 + side * 0.06, 0.035, 1.16], [0.085, 0.07, 0.24], { collide: false, round: 0.03 });
    b.box("fabric", 0x7a5232, [0.42 + side * 0.06, 0.1, 1.08], [0.08, 0.13, 0.1], { collide: false, round: 0.03 });
    b.box("matte", 0x2a2624, [0.42 + side * 0.06, 0.008, 1.16], [0.092, 0.016, 0.25], { collide: false, round: 0.006 });
  }
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) guy(b, new THREE.Vector3(fx * 0.62, 0.45, fz * 0.8), new THREE.Vector3(fx * 1.0, 0, fz * 1.25));
}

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
  b.box("turf", MEADOW, [0, -0.35, SOUTH + southDepth / 2], [EAST - WEST, 0.7, southDepth], { grain: "x" });
  b.box("turf", MEADOW, [0, -0.35, RIVER[1] + northDepth / 2], [EAST - WEST, 0.7, northDepth], { grain: "x" });
  b.box("gravel", 0x8a7c66, [0, BED - 0.1, (RIVER[0] + RIVER[1]) / 2], [EAST - WEST + 2, 0.2, RIVER[1] - RIVER[0] + 0.1]);
  if (visual) {
    // The water: something to see, and nothing to stand on.
    b.box("water", 0x3f6f78, [0, WATER, (RIVER[0] + RIVER[1]) / 2], [EAST - WEST + 40, 0.02, RIVER[1] - RIVER[0]], { collide: false, shadow: false });
    // Soil showing at the cut banks, and shingle on the south side where the river puts things down.
    for (const side of [0, 1] as const) {
      const bank = RIVER[side];
      const out = side === 0 ? -1 : 1;
      b.box("soil", OUTDOORS.soil, [0, -0.33, bank + out * -0.02], [EAST - WEST, 0.62, 0.06], { collide: false });
      // Stones along the foot of it, half in the water, and rushes standing in the shallows.
      outdoors.stones(b, [WEST - 18, bank - 0.14], [EAST + 18, bank + 0.14], -0.16, 90, 0.15, 0x9a948a, side + 3);
      for (let clump = 0; clump < 26; clump += 1) {
        const x = WEST - 6 + clump * 1.5 + Math.sin(clump * 7.3 + side) * 0.6;
        if (Math.abs(x - STONES_X) < 0.9 || Math.abs(x - BRIDGE_X) < 1 || Math.abs(x - LOG_X) < 0.6 || (side === 0 && x > -4.8 && x < -1.6)) continue;
        rushes(b, x, -0.2, bank - out * (0.1 + 0.12 * Math.abs(Math.sin(clump * 3.1))), clump);
      }
    }
    b.box("gravel", 0xb9ad98, [-3.2, 0.004, 1.45], [2.6, 0.01, 1.0], { collide: false, shadow: false });
    outdoors.stones(b, [-4.5, 1.0], [-1.9, 1.95], 0, 60, 0.045, 0xb0a694, 9);
    // Grass, longer the further it is from where people walk.
    b.grass({ min: [WEST, SOUTH], max: [EAST, RIVER[0]], top: 0, height: 0.055, density: 300, tint: MEADOW, dry: 0xb3a862, flowers: 1.4 });
    b.grass({ min: [WEST, RIVER[1]], max: [EAST, NORTH], top: 0, height: 0.1, density: 170, tint: 0x7f9a52, dry: 0xb3a862, flowers: 2.2 });
    // Where the family have worn it away round the table, and the way everybody goes down to the water.
    for (const [x, z, w, d] of [[TABLE.x, TABLE.z - 0.2, 1.5, 0.95], [-3.2, 0.7, 0.55, 0.7], [FIRE.x, FIRE.z, 1.0, 0.95]] as const) worn(b, x, z, w, d);
    campfire(b, FIRE.x, FIRE.z);
  }
  outdoors.beyond(b, [WEST, SOUTH], [EAST, NORTH + 4], "forest", (_x, z) => z < RIVER[0] - 1.4 || z > RIVER[1] + 1.4);
  outdoors.edge(b, "x", SOUTH - 0.1, WEST, EAST);
  outdoors.edge(b, "z", WEST - 0.1, SOUTH, NORTH);
  outdoors.edge(b, "z", EAST + 0.1, SOUTH, NORTH);
  outdoors.edge(b, "x", NORTH + 0.1, WEST, TRAIL[0]);
  outdoors.edge(b, "x", NORTH + 0.1, TRAIL[1], EAST);
  // The start of the trail: a strip of ground going on north between the trees, and the end of the place.
  b.at(0, 0, 0, 0);
  b.box("soil", 0xa08c6c, [(TRAIL[0] + TRAIL[1]) / 2, -0.1, NORTH + 2], [TRAIL[1] - TRAIL[0] + 0.4, 0.2, 4.2]);
  outdoors.edge(b, "z", TRAIL[0] - 0.2, NORTH, NORTH + 4);
  outdoors.edge(b, "z", TRAIL[1] + 0.2, NORTH, NORTH + 4);
  outdoors.edge(b, "x", NORTH + 4, TRAIL[0], TRAIL[1]);
  if (visual) b.box("soil", 0xa08c6c, [(TRAIL[0] + TRAIL[1]) / 2, 0.004, NORTH - 1.6], [1.2, 0.01, 3.4], { collide: false, shadow: false });

  // ---- three ways over -----------------------------------------------------------------------------
  // The stepping stones: a hop from the bank to each, and from the last to the far bank. A walk is a swim.
  for (const z of STONES) {
    b.at(STONES_X, 0, z, 0);
    b.post([0, (BED - 0.02) / 2, 0], STONE, -0.02 - BED, "ground");
    outdoors.rock(b, [0, (BED - 0.02) / 2, 0], [STONE * 2.15, -0.02 - BED, STONE * 2.05], { tint: 0x9a958c, level: true, round: 0.75, rough: 0.05, grain: 0.09, yaw: z });
  }
  // The log: down across the river from the south bank, and short of the north one by a jump.
  b.at(LOG_X, 0, 0, 0);
  b.solid([0, -0.1, 2.85], [0.26, 0.2, 2.3]);
  if (visual) {
    const log = new THREE.Matrix4().makeRotationX(HALF).setPosition(0, -0.1, 2.85);
    b.shape("bark", 0x7a6350, barkUv(new THREE.CylinderGeometry(0.16, 0.18, 2.3, 18), 0.17, 2.3), log);
    for (const end of [-1, 1]) b.shape("wood", 0xc9ab7e, new THREE.CylinderGeometry(end > 0 ? 0.148 : 0.166, end > 0 ? 0.148 : 0.166, 0.006, 18), new THREE.Matrix4().makeRotationX(HALF).setPosition(0, -0.1, 2.85 + end * 1.152), false);
    b.shape("bark", 0x7a6350, new THREE.CylinderGeometry(0.03, 0.045, 0.34, 8), new THREE.Matrix4().makeRotationZ(-0.9).setPosition(0.22, -0.02, 3.3));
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
    b.box("plastic", 0xf3efe7, [0.75, 0.9, RIVER[0] - 0.5], [0.5, 0.32, 0.03], { collide: false, round: 0.008 });
    sign(b, "BRIDGE CLOSED\nmind the gap", [0.75, 0.9, RIVER[0] - 0.518], 0.48, 0.3, { ink: 0xb5332a, border: true }, Math.PI);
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
    b.box("fabric", 0x3a6a5a, [0, 0.42, 0], [0.5, 0.04, 0.45], { round: 0.018 });
    b.box("fabric", 0x3a6a5a, [0, 0.7, -0.22], [0.5, 0.55, 0.04], { round: 0.01, collide: "obstacle" });
    for (const fx of [-1, 1]) b.box("metal", COLOURS.steel, [fx * 0.24, 0.2, 0], [0.03, 0.4, 0.4], { collide: "obstacle" });
  }
  // Their tent: walls a cat cannot get through, a door flap open at the front, a roof that will bear a cat, and a sleeping bag inside.
  const TENT = new THREE.Vector3(-5.6, 0, -4.0);
  const tentW = 2.2;
  const tentD = 2.4;
  const tentH = 1.3;
  b.at(TENT.x, 0, TENT.z, 0);
  b.solid([0, tentH / 2, -tentD / 2], [tentW, tentH, 0.05], "obstacle");
  for (const side of [-1, 1]) {
    b.solid([(side * tentW) / 2, tentH / 2, 0], [0.05, tentH, tentD], "obstacle");
    b.solid([(side * (tentW / 2 + 0.4)) / 2, tentH / 2, tentD / 2], [tentW / 2 - 0.4, tentH, 0.05], "obstacle");
  }
  b.solid([0, tentH + 0.03, 0], [tentW + 0.1, 0.06, tentD + 0.1]);
  if (visual) familyTent(b, tentW, tentH, tentD);

  // ---- the little dome tent, with somebody asleep in it -----------------------------------------
  const DOME = new THREE.Vector3(5.3, 0, -2.2);
  b.at(DOME.x, 0, DOME.z, 0.3);
  b.solid([0, 0.45, 0], [1.4, 0.9, 1.9]);
  if (visual) {
    domeTent(b);
  }

  // ---- the tree, the picnic table and its map ---------------------------------------------------
  const scratch = outdoors.tree(b, 2.6, -3.2, 2.6, 0.2);
  outdoors.pine(b, -9.4, -4.6, 2.4);
  outdoors.pine(b, 11.2, -1.8, 2.5);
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
  b.box("boards", OUTDOORS.shed, [0, hutH / 2, -hutD / 2], [hutW, hutH, 0.08], { grain: "y" });
  for (const side of [-1, 1]) b.box("boards", OUTDOORS.shed, [side * hutW / 2, hutH / 2, 0], [0.08, hutH, hutD], { grain: "y" });
  const doorSide = (hutW - HUT_DOOR) / 2;
  for (const side of [-1, 1]) b.box("boards", OUTDOORS.shed, [side * (HUT_DOOR / 2 + doorSide / 2), hutH / 2, hutD / 2], [doorSide, hutH, 0.08], { grain: "y" });
  b.box("boards", OUTDOORS.shed, [0, hutH - 0.15, hutD / 2], [HUT_DOOR, 0.3, 0.08], { grain: "y" });
  b.box("felt", 0x7d787e, [0, hutH + 0.05, 0], [hutW + 0.2, 0.1, hutD + 0.2], { round: 0.01 });
  if (visual) {
    // Two bins inside, and the fox's way in under the back.
    b.cylinder("plastic", 0x3f5a3f, [-0.45, 0.4, -0.25], 0.26, 0.8, { segments: 14, collide: false });
    b.cylinder("plastic", 0x3f5a3f, [0.45, 0.4, -0.25], 0.26, 0.8, { segments: 14, collide: false });
  }

  // ---- the ranger's truck, the fisherman, the birdwatcher ---------------------------------------
  outdoors.car(b, 10.8, -7.1, HALF, 0x5a6a4a, "RANGER");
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
  for (const [x, z, height] of [[-10.5, 7.5, 2.6], [-6, 8.4, 2.8], [-1.8, 7.0, 2.4], [3.2, 8.6, 2.9], [7.4, 6.8, 2.5], [12.2, 8.2, 2.7]] as const) outdoors.pine(b, x, z, height);
  b.at(0, 0, 0, 0);
  // A post where the trail starts, with a red ribbon round it.
  b.cylinder("wood", OUTDOORS.fenceDark, [TRAIL[0] - 0.4, 0.5, NORTH - 0.3], 0.06, 1.0, { collide: "obstacle", segments: 8 });
  if (visual) b.cylinder("fabric", 0xc9302a, [TRAIL[0] - 0.4, 0.86, NORTH - 0.3], 0.065, 0.06, { collide: false, segments: 8 });
  // A rock to sit on in the sun, on the far bank.
  b.at(4.0, 0, 5.6, 0.4);
  b.solid([0, 0.2, 0], [0.9, 0.4, 0.7]);
  outdoors.rock(b, [0, 0.17, 0], [1.02, 0.46, 0.84], { level: true, round: 0.55, rough: 0.07, grain: 0.11 });

  const group = b.finish();

  // ---- what moves ----------------------------------------------------------------------------------
  const movers: Record<string, Mover> = {};
  // The hut door: hung on the west side of its doorway, and open, held so by a stick wedged under it.
  movers.hutDoor = new Mover(physics, visual, at(HUT.x - HUT_DOOR / 2, HUT.z + hutD / 2 + 0.04), 0, (m) => {
    m.box("boards", 0x6f8a7c, [HUT_DOOR / 2, (hutH - 0.3) / 2, 0], [HUT_DOOR, hutH - 0.3, 0.04], { collide: "obstacle", grain: "y" });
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
    outlook: "hills",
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
