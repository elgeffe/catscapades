import * as THREE from "three";
import type { Builder } from "./builder";

/**
 * Furniture.
 *
 * Each piece is described in its own frame: origin on the floor under its
 * middle, +z out of its front (the side you sit on or stand at). Everything
 * solid is a collider as well as a mesh; anything the cat should be able to
 * stand on is "ground", and thin or awkward parts are "obstacle".
 */

export const COLOURS = {
  oak: 0xc9a06f,
  oakLight: 0xdcbb8c,
  walnut: 0x7a563b,
  walnutDark: 0x5a3e2b,
  white: 0xf3efe7,
  cream: 0xeadfcb,
  charcoal: 0x33363b,
  black: 0x1b1c1f,
  steel: 0xc7ccd1,
  brass: 0xc9a25a,
  sofa: 0x4f7b83,
  sofaDark: 0x436970,
  mustard: 0xd8a23f,
  terracotta: 0xc66a4a,
  sage: 0x8fa58a,
  kitchen: 0x4f6f5c,
  kitchenDark: 0x3f5a4a,
  stone: 0xd9d4ca,
  linen: 0xece4d6,
  blush: 0xdfb3a6,
  navy: 0x34495e,
  sisal: 0xcfb78b,
} as const;

const matrix = new THREE.Matrix4();

export function sofa(b: Builder, x: number, z: number, yaw: number, width = 2.0): void {
  const depth = 0.92;
  const arm = 0.2;
  const back = 0.24;
  const seat = 0.44;
  b.at(x, 0, z, yaw);
  // Feet.
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.cylinder("wood", COLOURS.walnutDark, [fx * (width / 2 - 0.08), 0.04, fz * (depth / 2 - 0.08)], 0.025, 0.08, { collide: false, segments: 10 });
    }
  }
  b.box("fabric", COLOURS.sofaDark, [0, 0.2, 0], [width, 0.24, depth], { round: 0.03 });
  // Seat cushions.
  const inner = width - arm * 2;
  const cushions = width > 1.4 ? 2 : 1;
  for (let index = 0; index < cushions; index += 1) {
    const cw = inner / cushions;
    const cx = -inner / 2 + cw * (index + 0.5);
    b.box("fabric", COLOURS.sofa, [cx, seat - 0.07, back / 2], [cw - 0.012, 0.14, depth - back - 0.01], { round: 0.045, collide: false });
  }
  b.solid([0, seat - 0.07, back / 2], [inner, 0.14, depth - back]);
  // Back and arms.
  b.box("fabric", COLOURS.sofaDark, [0, 0.52, -depth / 2 + back / 2], [width, 0.68, back], { round: 0.06 });
  for (let index = 0; index < cushions; index += 1) {
    const cw = inner / cushions;
    const cx = -inner / 2 + cw * (index + 0.5);
    b.box("fabric", COLOURS.sofa, [cx, 0.62, -depth / 2 + back + 0.07], [cw - 0.03, 0.36, 0.16], { round: 0.07, collide: false });
  }
  for (const side of [-1, 1]) {
    b.box("fabric", COLOURS.sofaDark, [side * (width / 2 - arm / 2), 0.38, 0], [arm, 0.52, depth], { round: 0.07 });
  }
}

export function coffeeTable(b: Builder, x: number, z: number, yaw: number): void {
  const width = 1.05;
  const depth = 0.56;
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.oak, [0, 0.385, 0], [width, 0.035, depth], { round: 0.012, grain: "x" });
  b.box("wood", COLOURS.oakLight, [0, 0.14, 0], [width - 0.14, 0.02, depth - 0.12], { round: 0.006, grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.box("wood", COLOURS.oak, [fx * (width / 2 - 0.05), 0.185, fz * (depth / 2 - 0.05)], [0.04, 0.37, 0.04], { collide: "obstacle", grain: "y" });
    }
  }
}

export function diningTable(b: Builder, x: number, z: number, yaw: number): void {
  const width = 1.5;
  const depth = 0.86;
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.oak, [0, 0.73, 0], [width, 0.04, depth], { round: 0.012, grain: "x" });
  b.box("wood", COLOURS.oak, [0, 0.67, 0], [width - 0.18, 0.08, depth - 0.18], { collide: false, grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.box("wood", COLOURS.oak, [fx * (width / 2 - 0.07), 0.355, fz * (depth / 2 - 0.07)], [0.06, 0.71, 0.06], { collide: "obstacle", grain: "y", round: 0.008 });
    }
  }
}

/** A dining chair facing +z. */
export function chair(b: Builder, x: number, z: number, yaw: number, tint: number = COLOURS.walnut): void {
  b.at(x, 0, z, yaw);
  b.box("wood", tint, [0, 0.44, 0], [0.42, 0.035, 0.42], { round: 0.012, grain: "z" });
  b.box("fabric", COLOURS.mustard, [0, 0.468, 0.005], [0.38, 0.024, 0.37], { round: 0.011, collide: false });
  for (const fx of [-1, 1]) {
    b.box("wood", tint, [fx * 0.18, 0.21, 0.18], [0.034, 0.42, 0.034], { collide: false, grain: "y" });
    b.box("wood", tint, [fx * 0.18, 0.46, -0.19], [0.034, 0.92, 0.034], { collide: false, grain: "y" });
  }
  b.box("wood", tint, [0, 0.8, -0.19], [0.36, 0.2, 0.024], { round: 0.01, collide: "obstacle", grain: "x" });
  b.box("wood", tint, [0, 0.6, -0.19], [0.36, 0.035, 0.02], { collide: false, grain: "x" });
}

export interface CounterOptions {
  readonly sink?: number;
  readonly hob?: number;
  /** Leave the front plain (for an end that faces a wall). */
  readonly doors?: boolean;
}

/** A run of kitchen base units `length` long, worktop 0.9 high, front at +z. */
export function counter(b: Builder, x: number, z: number, yaw: number, length: number, options: CounterOptions = {}): void {
  const depth = 0.62;
  b.at(x, 0, z, yaw);
  b.box("matte", COLOURS.kitchenDark, [0, 0.05, -0.03], [length, 0.1, depth - 0.08], { collide: false });
  if (options.sink === undefined) {
    b.box("matte", COLOURS.kitchen, [0, 0.48, 0], [length, 0.76, depth - 0.02], { collide: "ground" });
    b.box("wood", COLOURS.oakLight, [0, 0.88, 0.01], [length + 0.01, 0.04, depth + 0.02], { round: 0.008, grain: "x" });
  } else sinkRun(b, length, depth, options.sink);
  if (options.doors !== false) {
    const units = Math.max(1, Math.round(length / 0.6));
    const unit = length / units;
    for (let index = 0; index < units; index += 1) {
      const cx = -length / 2 + unit * (index + 0.5);
      b.box("matte", COLOURS.kitchen, [cx, 0.47, depth / 2 - 0.006], [unit - 0.012, 0.7, 0.018], { round: 0.006, collide: false });
      b.box("metal", COLOURS.brass, [cx, 0.76, depth / 2 + 0.014], [0.14, 0.012, 0.012], { collide: false });
    }
  }
  if (options.sink !== undefined) {
    const sx = options.sink;
    b.cylinder("metal", COLOURS.steel, [sx, 1.02, -0.245], 0.014, 0.24, { collide: "obstacle", segments: 10 });
    b.box("metal", COLOURS.steel, [sx, 1.13, -0.165], [0.022, 0.022, 0.18], { collide: false, round: 0.01 });
  }
  if (options.hob !== undefined) {
    const hx = options.hob;
    b.box("ceramic", COLOURS.black, [hx, 0.902, 0], [0.58, 0.006, 0.5], { collide: false, shadow: false });
    for (const [rx, rz] of [[-0.14, -0.11], [0.14, -0.11], [-0.14, 0.12], [0.14, 0.12]] as const) {
      b.cylinder("matte", 0x3a3d42, [hx + rx, 0.906, rz], 0.085, 0.003, { collide: false, segments: 24, shadow: false });
    }
    b.box("ceramic", COLOURS.black, [hx, 0.46, depth / 2 + 0.006], [0.56, 0.5, 0.012], { collide: false });
    b.box("metal", COLOURS.steel, [hx, 0.76, depth / 2 + 0.03], [0.46, 0.016, 0.016], { collide: false });
  }
}

/** The sink's hole, in the counter's own frame: wide enough along the run for a cat to lie in, and how far down it goes. */
const BASIN = { width: 0.54, depth: 0.38, drop: 0.2 } as const;

/**
 * The body and worktop of a run with a sink in it, built round a hole so
 * that the sink is a real basin a cat can get down into (and has to jump
 * out of: its sides are higher than a cat steps). The body and the top are
 * each four pieces round the hole, and the basin is a steel floor and four
 * steel sides below it.
 */
function sinkRun(b: Builder, length: number, depth: number, sx: number): void {
  const half = length / 2;
  const left = sx - BASIN.width / 2;
  const right = sx + BASIN.width / 2;
  const back = -BASIN.depth / 2;
  const front = BASIN.depth / 2;
  const bodyBack = -(depth - 0.02) / 2;
  const bodyFront = (depth - 0.02) / 2;
  const topBack = -depth / 2 + 0.01 - 0.005;
  const topFront = depth / 2 + 0.01 + 0.005;
  // Either side of the hole, the whole depth of the run.
  const sides: [number, number][] = [[-half, left], [right, half]];
  for (const [from, to] of sides) {
    if (to - from < 0.001) continue;
    const mid = (from + to) / 2;
    const end = from === -half ? -0.005 : 0.005;
    b.box("matte", COLOURS.kitchen, [mid, 0.48, 0], [to - from, 0.76, depth - 0.02], { collide: "ground" });
    b.box("wood", COLOURS.oakLight, [mid + end / 2, 0.88, 0.01], [to - from + 0.005, 0.04, depth + 0.02], { round: 0.008, grain: "x" });
  }
  // Behind and in front of it, as wide as the hole.
  for (const [from, to, topFrom, topTo] of [[bodyBack, back, topBack, back], [front, bodyFront, front, topFront]] as const) {
    b.box("matte", COLOURS.kitchen, [sx, 0.48, (from + to) / 2], [BASIN.width, 0.76, to - from], { collide: "ground" });
    b.box("wood", COLOURS.oakLight, [sx, 0.88, (topFrom + topTo) / 2], [BASIN.width, 0.04, topTo - topFrom], { grain: "x" });
  }
  // Under the basin, the cupboard goes on (and is what the floor stands on).
  const floor = 0.9 - BASIN.drop;
  b.box("matte", COLOURS.kitchen, [sx, (0.1 + floor) / 2, 0], [BASIN.width, floor - 0.1, BASIN.depth], { collide: "ground" });
  // The basin: a floor, four sides just inside the hole, and a rim on the worktop round it.
  const steel = 0x9aa1a7;
  b.box("metal", steel, [sx, floor + 0.006, 0], [BASIN.width - 0.01, 0.012, BASIN.depth - 0.01], { collide: false, shadow: false });
  b.cylinder("metal", 0x5b6166, [sx + 0.12, floor + 0.013, 0.05], 0.03, 0.002, { collide: false, segments: 16, shadow: false });
  for (const side of [-1, 1]) {
    b.box("metal", steel, [sx, floor + BASIN.drop / 2, side * (BASIN.depth / 2 - 0.004)], [BASIN.width, BASIN.drop, 0.008], { collide: false });
    b.box("metal", steel, [sx + side * (BASIN.width / 2 - 0.004), floor + BASIN.drop / 2, 0], [0.008, BASIN.drop, BASIN.depth], { collide: false });
    b.box("metal", COLOURS.steel, [sx, 0.902, side * (BASIN.depth / 2 + 0.02)], [BASIN.width + 0.08, 0.006, 0.04], { collide: false, shadow: false });
    b.box("metal", COLOURS.steel, [sx + side * (BASIN.width / 2 + 0.02), 0.902, 0], [0.04, 0.006, BASIN.depth], { collide: false, shadow: false });
  }
}

/**
 * A cardboard box standing open on the floor, big enough inside for a cat.
 * It is fixed where it is (a box that can be pushed about cannot be stood
 * in, because a cat stands only on the house), and its sides are higher than
 * a cat steps: in and out are both a jump, the way a cat gets into a box.
 * The sides are ground, not obstacles, because a leap is planned from where
 * the ground changes height: sides it cannot see would hide the box's inside.
 */
/** How thick a cardboard box's sides are to a cat. */
const SIDE = 0.05;

export function openBox(b: Builder, x: number, z: number, yaw: number, width = 0.62, depth = 0.48, height = 0.28): void {
  const card = 0xc4a074;
  const inside = 0xa8865d;
  b.at(x, 0, z, yaw);
  b.box("matte", inside, [0, 0.008, 0], [width, 0.016, depth], {});
  for (const side of [-1, 1]) {
    b.box("matte", card, [0, height / 2, side * (depth / 2 - 0.004)], [width, height, 0.008], { collide: false });
    b.box("matte", card, [side * (width / 2 - 0.004), height / 2, 0], [0.008, height, depth], { collide: false });
    // What a cat meets is thicker than the card, and stands outside it: the ground is looked at every few centimetres
    // when a leap is planned, and a side as thin as card falls between two looks and is not there at all.
    b.solid([0, height / 2, side * (depth / 2 + SIDE / 2 - 0.008)], [width + SIDE * 2 - 0.016, height, SIDE]);
    b.solid([side * (width / 2 + SIDE / 2 - 0.008), height / 2, 0], [SIDE, height, depth]);
    // The insides are a shade darker, so that the box reads as open from above.
    b.box("matte", inside, [0, height / 2 + 0.004, side * (depth / 2 - 0.009)], [width - 0.02, height - 0.016, 0.002], { collide: false, shadow: false });
    b.box("matte", inside, [side * (width / 2 - 0.009), height / 2 + 0.004, 0], [0.002, height - 0.016, depth - 0.02], { collide: false, shadow: false });
    b.box("matte", 0xd9c39a, [0, height - 0.02, side * (depth / 2 - 0.003)], [0.07, 0.04, 0.009], { collide: false });
    // The long flaps, folded right back and hanging down the outside: what says at a glance that the box is open.
    b.box("matte", 0xb8956a, [0, height - 0.085, side * (depth / 2 + 0.006)], [width - 0.012, 0.17, 0.005], { collide: false });
  }
}

/** Wall cupboards: bottom at 1.5, front at +z. */
export function wallCupboard(b: Builder, x: number, z: number, yaw: number, length: number): void {
  b.at(x, 0, z, yaw);
  b.box("matte", COLOURS.kitchen, [0, 1.84, 0], [length, 0.68, 0.34], { collide: "ground" });
  const units = Math.max(1, Math.round(length / 0.5));
  const unit = length / units;
  for (let index = 0; index < units; index += 1) {
    const cx = -length / 2 + unit * (index + 0.5);
    b.box("matte", COLOURS.kitchen, [cx, 1.84, 0.176], [unit - 0.012, 0.65, 0.016], { round: 0.006, collide: false });
    b.box("metal", COLOURS.brass, [cx, 1.57, 0.192], [0.1, 0.012, 0.012], { collide: false });
  }
}

export function fridge(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("plastic", 0xe9ecee, [0, 0.89, 0], [0.7, 1.78, 0.66], { round: 0.03 });
  b.box("plastic", 0xf4f6f7, [0, 1.3, 0.335], [0.67, 0.9, 0.02], { round: 0.012, collide: false });
  b.box("plastic", 0xf4f6f7, [0, 0.43, 0.335], [0.67, 0.78, 0.02], { round: 0.012, collide: false });
  b.box("metal", COLOURS.steel, [-0.27, 1.25, 0.36], [0.022, 0.42, 0.022], { round: 0.01, collide: false });
  b.box("metal", COLOURS.steel, [-0.27, 0.62, 0.36], [0.022, 0.3, 0.022], { round: 0.01, collide: false });
}

/** An open bookcase; `shelves` are the heights of the boards. Books are placed separately. */
export function bookcase(b: Builder, x: number, z: number, yaw: number, width: number, shelves: readonly number[], tint: number = COLOURS.walnut): number {
  const depth = 0.3;
  const top = (shelves[shelves.length - 1] as number) + 0.38;
  b.at(x, 0, z, yaw);
  for (const side of [-1, 1]) b.box("wood", tint, [side * (width / 2 - 0.012), top / 2, 0], [0.024, top, depth], { collide: "obstacle", grain: "y" });
  b.box("wood", tint, [0, top / 2, -depth / 2 + 0.008], [width, top, 0.016], { collide: "obstacle", grain: "y" });
  for (const height of [...shelves, top - 0.012]) {
    b.box("wood", tint, [0, height, 0.004], [width - 0.04, 0.024, depth - 0.012], { grain: "x" });
  }
  b.box("wood", tint, [0, 0.04, 0.01], [width - 0.04, 0.08, depth - 0.03], { collide: "obstacle", grain: "x" });
  return top;
}

/** A row of books standing on a shelf, spines towards +z. Solid as one block. */
export function bookRow(b: Builder, from: number, to: number, y: number, z: number, seed: number): void {
  const spines = [0x9c3d2e, 0x2f4858, 0xd9a441, 0x4c6b4f, 0x7a4a6b, 0xe5dcc9, 0x33658a, 0xb5651d, 0x5a5a66, 0xc97b63];
  let cursor = from;
  let index = seed;
  let tallest = 0;
  while (cursor < to - 0.02) {
    index += 1;
    const pseudo = Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1;
    const thick = Math.min(to - cursor, 0.022 + pseudo * 0.03);
    const tall = 0.19 + ((pseudo * 7) % 1) * 0.09;
    const deep = 0.15 + ((pseudo * 13) % 1) * 0.05;
    tallest = Math.max(tallest, tall);
    b.box("matte", spines[index % spines.length] as number, [cursor + thick / 2, y + tall / 2, z - (0.2 - deep) / 2], [thick - 0.002, tall, deep], {
      collide: false,
      round: 0.003,
    });
    cursor += thick;
  }
  b.solid([(from + to) / 2, y + tallest / 2, z], [to - from, tallest, 0.2], "obstacle");
}

export function tvStand(b: Builder, x: number, z: number, yaw: number): void {
  const width = 1.6;
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.walnut, [0, 0.27, 0], [width, 0.42, 0.42], { round: 0.012, grain: "x" });
  for (const fx of [-1, 1]) b.box("wood", COLOURS.walnutDark, [fx * (width / 2 - 0.1), 0.03, 0], [0.05, 0.06, 0.3], { collide: false });
  for (const fx of [-0.52, 0, 0.52]) b.box("wood", COLOURS.walnutDark, [fx, 0.27, 0.212], [0.5, 0.36, 0.012], { collide: false, round: 0.004, grain: "x" });
  // The television.
  b.box("plastic", COLOURS.black, [0, 0.5, -0.02], [0.4, 0.02, 0.2], { collide: false });
  b.box("plastic", COLOURS.black, [0, 0.56, -0.05], [0.06, 0.12, 0.04], { collide: false });
  b.box("plastic", COLOURS.black, [0, 0.93, -0.05], [1.16, 0.68, 0.035], { collide: "obstacle", round: 0.008 });
  b.box("ceramic", 0x0c0f14, [0, 0.93, -0.031], [1.12, 0.64, 0.004], { collide: false, shadow: false });
}

export function sideTable(b: Builder, x: number, z: number, height = 0.52, radius = 0.24): void {
  b.at(x, 0, z, 0);
  b.cylinder("wood", COLOURS.oak, [0, height - 0.015, 0], radius, 0.03, { segments: 28 });
  b.cylinder("metal", COLOURS.charcoal, [0, (height - 0.03) / 2, 0], 0.018, height - 0.03, { collide: "obstacle", segments: 10 });
  b.cylinder("metal", COLOURS.charcoal, [0, 0.008, 0], radius * 0.7, 0.016, { collide: false, segments: 24 });
}

/** Returns where the light bulb is, in the world. */
export function floorLamp(b: Builder, x: number, z: number): THREE.Vector3 {
  b.at(x, 0, z, 0);
  b.cylinder("metal", COLOURS.charcoal, [0, 0.012, 0], 0.15, 0.024, { collide: false, segments: 24 });
  b.cylinder("metal", COLOURS.charcoal, [0, 0.78, 0], 0.012, 1.52, { collide: "obstacle", segments: 8 });
  b.cylinder("glow", 0xffe2b0, [0, 1.6, 0], 0.2, 0.3, { collide: "obstacle", radiusTop: 0.14, segments: 24, open: true });
  return b.toWorld([0, 1.56, 0]);
}

export function pendantLamp(b: Builder, x: number, z: number, height: number): THREE.Vector3 {
  b.at(x, 0, z, 0);
  b.cylinder("matte", COLOURS.black, [0, (2.6 + height + 0.16) / 2, 0], 0.004, 2.6 - height - 0.16, { collide: false, segments: 6 });
  b.cylinder("matte", COLOURS.mustard, [0, height + 0.08, 0], 0.2, 0.16, { collide: false, radiusTop: 0.05, segments: 24, open: true });
  b.cylinder("glow", 0xfff0cc, [0, height + 0.02, 0], 0.05, 0.05, { collide: false, segments: 12 });
  return b.toWorld([0, height - 0.02, 0]);
}

export function desk(b: Builder, x: number, z: number, yaw: number): void {
  const width = 1.5;
  const depth = 0.72;
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.oakLight, [0, 0.725, 0], [width, 0.035, depth], { round: 0.01, grain: "x" });
  b.box("wood", COLOURS.white, [-width / 2 + 0.02, 0.355, 0], [0.03, 0.71, depth - 0.06], { collide: "obstacle" });
  // Drawer pedestal on the right.
  b.box("wood", COLOURS.white, [width / 2 - 0.22, 0.355, 0], [0.42, 0.71, depth - 0.06], { collide: "obstacle" });
  for (const [y, h] of [[0.6, 0.16], [0.42, 0.16], [0.18, 0.28]] as const) {
    b.box("wood", COLOURS.white, [width / 2 - 0.22, y, depth / 2 - 0.022], [0.39, h, 0.016], { collide: false, round: 0.005 });
    b.box("metal", COLOURS.brass, [width / 2 - 0.22, y + h / 2 - 0.035, depth / 2 - 0.008], [0.1, 0.01, 0.012], { collide: false });
  }
  b.box("wood", COLOURS.white, [-0.2, 0.5, -depth / 2 + 0.05], [width - 0.5, 0.36, 0.016], { collide: false });
}

/** A swivel chair facing +z. */
export function officeChair(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2;
    matrix.makeRotationY(angle).setPosition(Math.sin(angle) * 0.14, 0.05, Math.cos(angle) * 0.14);
    b.shape("plastic", COLOURS.charcoal, new THREE.BoxGeometry(0.04, 0.03, 0.3), matrix.clone());
    b.cylinder("plastic", COLOURS.black, [Math.sin(angle) * 0.28, 0.025, Math.cos(angle) * 0.28], 0.025, 0.04, { collide: false, segments: 10 });
  }
  b.cylinder("metal", COLOURS.steel, [0, 0.25, 0], 0.025, 0.36, { collide: "obstacle", segments: 10 });
  b.box("fabric", COLOURS.navy, [0, 0.47, 0], [0.48, 0.08, 0.46], { round: 0.035 });
  b.box("fabric", COLOURS.navy, [0, 0.82, -0.22], [0.44, 0.5, 0.07], { round: 0.03, collide: "obstacle" });
  b.box("plastic", COLOURS.charcoal, [0, 0.56, -0.24], [0.06, 0.2, 0.03], { collide: false });
}

/** A board on the wall with brackets under it. `y` is the height of its top. */
export function wallShelf(b: Builder, x: number, y: number, z: number, yaw: number, length: number, depth = 0.24, tint: number = COLOURS.oak): void {
  b.at(x, 0, z, yaw);
  b.box("wood", tint, [0, y - 0.015, depth / 2], [length, 0.03, depth], { round: 0.006, grain: "x" });
  for (const side of [-1, 1]) {
    b.box("metal", COLOURS.charcoal, [side * (length / 2 - 0.12), y - 0.09, 0.012], [0.02, 0.14, 0.012], { collide: false });
    b.box("metal", COLOURS.charcoal, [side * (length / 2 - 0.12), y - 0.04, depth / 2 - 0.02], [0.02, 0.012, depth - 0.06], { collide: false });
  }
}

export function filingCabinet(b: Builder, x: number, z: number, yaw: number, height = 0.68): void {
  b.at(x, 0, z, yaw);
  b.box("metal", 0x8c98a4, [0, height / 2, 0], [0.45, height, 0.55], { round: 0.008 });
  const drawers = 2;
  for (let index = 0; index < drawers; index += 1) {
    const y = (height / drawers) * (index + 0.5);
    b.box("metal", 0x9aa6b2, [0, y, 0.278], [0.42, height / drawers - 0.02, 0.012], { collide: false, round: 0.004 });
    b.box("metal", COLOURS.steel, [0, y + 0.07, 0.29], [0.12, 0.012, 0.012], { collide: false });
  }
}

export function bed(b: Builder, x: number, z: number, yaw: number): void {
  const width = 1.6;
  const length = 2.05;
  b.at(x, 0, z, yaw);
  // Frame; the headboard is at -z. It stands a little proud of the mattress all round, and that rail is no place for
  // a paw: a cat that steps down onto it from the mattress has its paws a hand's breadth lower than its chest can go.
  b.box("wood", COLOURS.walnut, [0, 0.2, 0], [width + 0.06, 0.2, length + 0.04], { round: 0.02, grain: "z", collide: "obstacle" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) b.box("wood", COLOURS.walnutDark, [fx * (width / 2 - 0.06), 0.05, fz * (length / 2 - 0.06)], [0.07, 0.1, 0.07], { collide: "obstacle" });
  }
  b.box("wood", COLOURS.walnut, [0, 0.6, -length / 2 - 0.02], [width + 0.1, 1.0, 0.06], { round: 0.02, collide: "obstacle", grain: "x" });
  b.box("fabric", COLOURS.white, [0, 0.41, 0], [width, 0.22, length - 0.02], { round: 0.06 });
  // Duvet, turned back at the top.
  b.box("fabric", COLOURS.blush, [0, 0.545, 0.26], [width + 0.05, 0.07, length - 0.56], { round: 0.034 });
  b.box("fabric", COLOURS.linen, [0, 0.575, -0.44], [width + 0.05, 0.05, 0.2], { round: 0.024, collide: false });
  for (const side of [-1, 1]) {
    b.box("fabric", COLOURS.white, [side * 0.4, 0.59, -0.75], [0.64, 0.14, 0.4], { round: 0.065 });
  }
}

export function nightstand(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.walnut, [0, 0.27, 0], [0.45, 0.42, 0.4], { round: 0.012, grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) b.box("wood", COLOURS.walnutDark, [fx * 0.18, 0.03, fz * 0.15], [0.03, 0.06, 0.03], { collide: false });
  }
  b.box("wood", COLOURS.walnutDark, [0, 0.33, 0.202], [0.4, 0.14, 0.012], { collide: false, round: 0.004 });
  b.box("metal", COLOURS.brass, [0, 0.33, 0.214], [0.08, 0.012, 0.012], { collide: false });
}

export function wardrobe(b: Builder, x: number, z: number, yaw: number, width = 1.4): void {
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.white, [0, 1.0, 0], [width, 2.0, 0.58], { round: 0.012 });
  for (const side of [-1, 1]) {
    b.box("wood", COLOURS.cream, [side * (width / 4), 1.02, 0.295], [width / 2 - 0.02, 1.9, 0.014], { collide: false, round: 0.006 });
    b.box("metal", COLOURS.brass, [side * 0.05, 1.05, 0.31], [0.012, 0.2, 0.012], { collide: false });
  }
}

/** A climbing tree: a post wrapped in sisal with two platforms. Returns the post's world position. */
export function catTree(b: Builder, x: number, z: number, yaw: number): THREE.Vector3 {
  b.at(x, 0, z, yaw);
  b.box("pile", COLOURS.cream, [0, 0.03, 0], [0.56, 0.06, 0.56], { round: 0.02 });
  b.cylinder("pile", COLOURS.sisal, [-0.14, 0.31, -0.12], 0.05, 0.5, { collide: "obstacle", segments: 14 });
  b.box("pile", COLOURS.cream, [0.02, 0.58, -0.04], [0.46, 0.05, 0.42], { round: 0.02 });
  b.cylinder("pile", COLOURS.sisal, [0.14, 0.855, 0.06], 0.05, 0.5, { collide: "obstacle", segments: 14 });
  b.box("pile", COLOURS.cream, [0.1, 1.13, 0.02], [0.44, 0.05, 0.4], { round: 0.02 });
  for (const [sx, sz, w, d] of [[0.1, 0.21, 0.44, 0.03], [0.1, -0.17, 0.44, 0.03], [0.31, 0.02, 0.03, 0.4], [-0.11, 0.02, 0.03, 0.4]] as const) {
    b.box("pile", COLOURS.cream, [sx, 1.18, sz], [w, 0.06, d], { round: 0.012, collide: false });
  }
  return b.toWorld([-0.14, 0.3, -0.12]);
}

/** A round cat bed with a raised rim. */
export function catBed(b: Builder, x: number, z: number): void {
  b.at(x, 0, z, 0);
  b.cylinder("fabric", COLOURS.terracotta, [0, 0.025, 0], 0.3, 0.05, { segments: 28 });
  const rim = new THREE.TorusGeometry(0.28, 0.055, 10, 32);
  matrix.makeRotationX(Math.PI / 2).setPosition(0, 0.07, 0);
  b.shape("fabric", COLOURS.terracotta, rim, matrix.clone());
  // The rim is something to step over, and to lay a chin on: a ring of short blocks, a little lower than the top of the padding.
  const PARTS = 16;
  const length = 2 * 0.28 * Math.tan(Math.PI / PARTS);
  for (let part = 0; part < PARTS; part += 1) {
    const angle = (part / PARTS) * Math.PI * 2;
    b.solid([Math.sin(angle) * 0.28, 0.06, Math.cos(angle) * 0.28], [length, 0.112, 0.066], "ground", angle);
  }
  b.cylinder("pile", COLOURS.cream, [0, 0.055, 0], 0.23, 0.02, { collide: false, segments: 24, shadow: false });
}

/** Curtains gathered either side of a window on a wall running along `along`. */
export function curtains(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, side: 1 | -1, tint: number): void {
  b.at(0, 0, 0, 0);
  const height = 2.3;
  const rod = 0.012;
  const out = fixed + side * 0.13;
  const span = to - from + 0.5;
  const mid = (from + to) / 2;
  if (along === "x") b.box("metal", COLOURS.brass, [mid, 2.36, out], [span, rod * 2, rod * 2], { collide: false, round: rod });
  else b.box("metal", COLOURS.brass, [out, 2.36, mid], [rod * 2, rod * 2, span], { collide: false, round: rod });
  for (const end of [from - 0.14, to + 0.14]) {
    for (let fold = 0; fold < 4; fold += 1) {
      const offset = (fold - 1.5) * 0.065;
      const depth = fold % 2 === 0 ? 0.05 : 0.03;
      if (along === "x") b.box("fabric", tint, [end + offset, 2.36 - height / 2, out + (fold % 2 === 0 ? 0.01 : -0.01)], [0.075, height, depth], { collide: false, round: 0.02, grain: "y" });
      else b.box("fabric", tint, [out + (fold % 2 === 0 ? 0.01 : -0.01), 2.36 - height / 2, end + offset], [depth, height, 0.075], { collide: false, round: 0.02, grain: "y" });
    }
  }
}

/** A framed picture hung on a wall. `normal` is the yaw the picture faces. */
export function picture(b: Builder, x: number, y: number, z: number, yaw: number, width: number, height: number, colours: readonly number[]): void {
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.walnutDark, [0, y, 0.012], [width + 0.05, height + 0.05, 0.024], { collide: false, round: 0.004 });
  b.box("matte", 0xf6f1e6, [0, y, 0.026], [width, height, 0.004], { collide: false, shadow: false });
  // A little abstract painting: bands of colour.
  const bands = colours.length;
  for (let index = 0; index < bands; index += 1) {
    const h = (height - 0.06) / bands;
    b.box("matte", colours[index] as number, [0, y - (height - 0.06) / 2 + h * (index + 0.5), 0.03], [width - 0.06, h * 0.86, 0.003], { collide: false, shadow: false });
  }
}

/** Food and water bowls on a mat. */
export function bowls(b: Builder, x: number, z: number, yaw: number): { food: THREE.Vector3; water: THREE.Vector3 } {
  b.at(x, 0, z, yaw);
  b.box("plastic", 0x7c8f9c, [0, 0.004, 0], [0.52, 0.008, 0.3], { collide: false, round: 0.003, shadow: false });
  for (const side of [-1, 1]) {
    b.cylinder("ceramic", side < 0 ? 0xf2efe9 : 0x9fc2d8, [side * 0.12, 0.028, 0], 0.075, 0.045, { collide: "obstacle", radiusTop: 0.09, segments: 22 });
  }
  b.cylinder("matte", 0x4f86b5, [0.12, 0.046, 0], 0.078, 0.004, { collide: false, segments: 22, shadow: false });
  return { food: b.toWorld([-0.12, 0.05, 0]), water: b.toWorld([0.12, 0.05, 0]) };
}

/** A small appliance on a worktop (toaster, coffee machine, microwave): a rounded box with a dark panel. */
export function appliance(b: Builder, x: number, y: number, z: number, yaw: number, size: readonly [number, number, number], tint: number): void {
  b.at(x, y, z, yaw);
  b.box("metal", tint, [0, size[1] / 2, 0], size, { round: Math.min(0.03, size[1] * 0.2), collide: "obstacle" });
  b.box("ceramic", COLOURS.black, [0, size[1] * 0.55, size[2] / 2 + 0.002], [size[0] * 0.7, size[1] * 0.5, 0.004], { collide: false, shadow: false });
}
