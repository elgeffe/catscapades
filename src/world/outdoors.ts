import * as THREE from "three";
import type { Builder, SurfaceKind } from "./builder";
import { COLOURS } from "./furniture";

/**
 * What stands out of doors: grass, paving, fences, sheds, trees, and the
 * things people leave in gardens and streets.
 *
 * As with the furniture, each piece is described in its own frame with its
 * origin on the ground under its middle, and everything solid is a collider
 * as well as a mesh. What a cat may stand on is "ground"; what is too thin
 * or too awkward to stand on (a fence, a trunk, a post) is "obstacle".
 */

export const OUTDOORS = {
  grass: 0x6f9a55,
  grassFar: 0x7ba05c,
  paving: 0xcfc6b4,
  pavement: 0xb9b6ae,
  tarmac: 0x4a4b50,
  brick: 0xb86f52,
  brickDark: 0x9a5a44,
  render: 0xe9e1d0,
  fence: 0xa98a66,
  fenceDark: 0x8a6f52,
  soil: 0x5b4433,
  sand: 0xe3cf9a,
  bark: 0x6b5140,
  leaf: 0x5d8450,
  leafLight: 0x6a935a,
  hedge: 0x4f7046,
  roof: 0x5a5560,
  shed: 0x7f9a8c,
} as const;

type Corner = readonly [number, number];
const matrix = new THREE.Matrix4();

/** A stretch of ground between two corners, with its top at `top`. */
/*
 * Whatever here is described by where it is in the place, and not by a spot and a heading, says so to the
 * builder first: the frame the last piece of furniture was built in is still set when the next thing is asked for.
 */

export function ground(b: Builder, kind: "pile" | "tile" | "matte" | "planks", tint: number, min: Corner, max: Corner, top = 0): void {
  b.at(0, 0, 0, 0);
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  b.box(kind, tint, [(min[0] + max[0]) / 2, top - 0.1, (min[1] + max[1]) / 2], [width, 0.2, depth], { grain: width > depth ? "x" : "z" });
}

/**
 * What is seen past the edge of the place: more grass, and a house or two
 * and some trees a long way off. None of it is solid, and none of it can be
 * got to.
 */
export function beyond(b: Builder, min: Corner, max: Corner): void {
  const margin = 26;
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[1] + max[1]) / 2;
  b.at(0, 0, 0, 0);
  b.box("matte", OUTDOORS.grassFar, [cx, -0.16, cz], [max[0] - min[0] + margin * 2, 0.04, max[1] - min[1] + margin * 2], { collide: false, shadow: false });
  const far: readonly (readonly [number, number, number])[] = [
    [min[0] - 6, min[1] - 5, 2.6],
    [cx - 3, min[1] - 8, 3.1],
    [cx + 5, min[1] - 6, 2.4],
    [max[0] + 6, min[1] - 4, 2.8],
    [max[0] + 7, cz - 2, 2.5],
    [min[0] - 7, cz + 1, 2.7],
  ];
  for (const [x, z, height] of far) treeShape(b, x, z, height, 0.16, false);
}

/** How high the unseen edge of a place stands, metres. */
const EDGE = 2.2;

/** A thing nobody can see or get through, along the edge of the place: there is nothing to land on past it. */
export function edge(b: Builder, along: "x" | "z", fixed: number, from: number, to: number): void {
  b.at(0, 0, 0, 0);
  const mid = (from + to) / 2;
  const length = to - from;
  // No taller than it has to be to stand behind a fence: it keeps the sun off whatever is beside it, as anything solid does.
  if (along === "x") b.solid([mid, EDGE / 2, fixed], [length, EDGE, 0.2], "obstacle");
  else b.solid([fixed, EDGE / 2, mid], [0.2, EDGE, length], "obstacle");
}

/** A close-boarded fence along one axis: too thin to walk the top of. */
export function fence(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, height = 1.8, tint: number = OUTDOORS.fence): void {
  b.at(0, 0, 0, 0);
  const mid = (from + to) / 2;
  const length = to - from;
  const x = along === "x";
  if (x) b.box("wood", tint, [mid, height / 2, fixed], [length, height, 0.05], { collide: "obstacle", grain: "y" });
  else b.box("wood", tint, [fixed, height / 2, mid], [0.05, height, length], { collide: "obstacle", grain: "y" });
  const posts = Math.max(1, Math.round(length / 1.8));
  for (let index = 0; index <= posts; index += 1) {
    const u = from + (length * index) / posts;
    if (x) b.box("wood", OUTDOORS.fenceDark, [u, (height + 0.08) / 2, fixed], [0.09, height + 0.08, 0.09], { collide: false, grain: "y" });
    else b.box("wood", OUTDOORS.fenceDark, [fixed, (height + 0.08) / 2, u], [0.09, height + 0.08, 0.09], { collide: false, grain: "y" });
  }
  for (const y of [0.3, height - 0.25]) {
    if (x) b.box("wood", OUTDOORS.fenceDark, [mid, y, fixed], [length, 0.07, 0.07], { collide: false, grain: "x" });
    else b.box("wood", OUTDOORS.fenceDark, [fixed, y, mid], [0.07, 0.07, length], { collide: false, grain: "z" });
  }
}

/** A clipped hedge along one axis. Nothing gets through it or stands on it. */
export function hedge(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, height = 1.1, thick = 0.5): void {
  b.at(0, 0, 0, 0);
  const mid = (from + to) / 2;
  const length = to - from;
  if (along === "x") b.box("pile", OUTDOORS.hedge, [mid, height / 2, fixed], [length, height, thick], { collide: "obstacle", round: 0.12 });
  else b.box("pile", OUTDOORS.hedge, [fixed, height / 2, mid], [thick, height, length], { collide: "obstacle", round: 0.12 });
}

/** A low brick wall with a coping on it, wide enough to walk along. Runs along local x. Returns the height of its top. */
export function lowWall(b: Builder, x: number, z: number, yaw: number, length: number, height = 0.5, width = 0.36): number {
  b.at(x, 0, z, yaw);
  b.box("plaster", OUTDOORS.brick, [0, (height - 0.04) / 2, 0], [length, height - 0.04, width - 0.06], { collide: false, grain: "x" });
  b.box("plaster", OUTDOORS.paving, [0, height - 0.02, 0], [length + 0.04, 0.04, width], { collide: false, round: 0.008, grain: "x" });
  // One solid thing to stand on and bump into, the size of the coping.
  b.solid([0, height / 2, 0], [length + 0.04, height, width]);
  return height;
}

function treeShape(b: Builder, x: number, z: number, height: number, girth: number, solid: boolean): void {
  b.at(0, 0, 0, 0);
  b.cylinder("matte", OUTDOORS.bark, [x, height / 2, z], girth, height, { collide: solid ? "obstacle" : false, radiusTop: girth * 0.8, segments: 12 });
  const crown = girth * 8.5;
  b.shape("matte", OUTDOORS.leaf, new THREE.IcosahedronGeometry(crown, 1), new THREE.Matrix4().makeTranslation(x, height + crown * 0.55, z));
  b.shape("matte", OUTDOORS.leafLight, new THREE.IcosahedronGeometry(crown * 0.68, 1), new THREE.Matrix4().makeTranslation(x + crown * 0.55, height + crown * 0.2, z + crown * 0.3));
  b.shape("matte", OUTDOORS.leafLight, new THREE.IcosahedronGeometry(crown * 0.6, 1), new THREE.Matrix4().makeTranslation(x - crown * 0.5, height + crown * 0.3, z - crown * 0.35));
}

/** A tree with a trunk worth sharpening claws on. Returns where on it to do that. */
export function tree(b: Builder, x: number, z: number, height = 2.2, girth = 0.17): THREE.Vector3 {
  treeShape(b, x, z, height, girth, true);
  return new THREE.Vector3(x, 0.3, z);
}

/** A garden shed with a flat felt roof a cat can get onto. Its door is in its front, at +z. Returns the height of the roof. */
export function shed(b: Builder, x: number, z: number, yaw: number, width = 2.4, depth = 2.0, height = 1.95): number {
  b.at(x, 0, z, yaw);
  b.box("wood", OUTDOORS.shed, [0, height / 2, 0], [width, height, depth], { grain: "y" });
  b.box("matte", OUTDOORS.roof, [0, height + 0.05, 0], [width + 0.24, 0.1, depth + 0.24], { round: 0.01 });
  b.box("wood", 0x6f8a7c, [-0.3, 0.93, depth / 2 + 0.012], [0.78, 1.82, 0.024], { collide: false, round: 0.006, grain: "y" });
  b.box("metal", COLOURS.charcoal, [0.02, 0.95, depth / 2 + 0.03], [0.03, 0.1, 0.02], { collide: false });
  b.box("glass", 0xdff3ff, [0.72, 1.3, depth / 2 + 0.008], [0.5, 0.4, 0.012], { collide: false });
  b.box("wood", 0x6f8a7c, [0.72, 1.3, depth / 2 + 0.006], [0.58, 0.48, 0.01], { collide: false });
  return height + 0.1;
}

/** A bench for potting things up on: a top at `height`, a shelf under it. Its front is at +z. */
export function pottingBench(b: Builder, x: number, z: number, yaw: number, length = 1.6, height = 0.9, depth = 0.55): void {
  b.at(x, 0, z, yaw);
  b.box("wood", OUTDOORS.fence, [0, height - 0.02, 0], [length, 0.04, depth], { round: 0.006, grain: "x" });
  b.box("wood", OUTDOORS.fenceDark, [0, 0.28, 0], [length - 0.1, 0.03, depth - 0.08], { grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.box("wood", OUTDOORS.fenceDark, [fx * (length / 2 - 0.04), (height - 0.04) / 2, fz * (depth / 2 - 0.04)], [0.06, height - 0.04, 0.06], { collide: "obstacle", grain: "y" });
    }
  }
}

/** A water butt: a fat green barrel with a lid. */
export function waterButt(b: Builder, x: number, z: number, height = 1.0): void {
  b.at(x, 0, z, 0);
  b.cylinder("plastic", 0x3f6a4f, [0, height / 2, 0], 0.27, height, { radiusTop: 0.3, segments: 20, collide: "obstacle" });
  b.cylinder("plastic", 0x355a43, [0, height + 0.015, 0], 0.31, 0.03, { segments: 20, collide: "obstacle" });
}

/** A bed of dug earth with a board round it and things growing in it. */
export function flowerBed(b: Builder, min: Corner, max: Corner, seed = 1): void {
  b.at(0, 0, 0, 0);
  const top = 0.05;
  ground(b, "matte", OUTDOORS.soil, min, max, top);
  const blooms = [0xe9b93c, 0xd9573f, 0xf3efe7, 0xc98fd0, 0xe98a5a];
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  const count = Math.round(width * depth * 2.2);
  for (let index = 0; index < count; index += 1) {
    // Scattered, but the same every time.
    const u = Math.abs(Math.sin((index + seed) * 12.9898) * 43758.5453) % 1;
    const v = Math.abs(Math.sin((index + seed) * 78.233) * 12543.123) % 1;
    const tall = 0.18 + ((u * 7) % 1) * 0.3;
    const px = min[0] + 0.12 + u * (width - 0.24);
    const pz = min[1] + 0.12 + v * (depth - 0.24);
    b.cylinder("matte", OUTDOORS.leaf, [px, top + tall / 2, pz], 0.006, tall, { collide: false, segments: 5, shadow: false });
    matrix.makeScale(1, 0.55, 1).setPosition(px, top + tall, pz);
    b.shape("matte", blooms[index % blooms.length] as number, new THREE.IcosahedronGeometry(0.035 + v * 0.03, 0), matrix.clone());
    matrix.makeScale(1, 0.25, 1).setPosition(px + 0.02, top + tall * 0.4, pz);
    b.shape("matte", OUTDOORS.leafLight, new THREE.IcosahedronGeometry(0.06, 0), matrix.clone(), false);
  }
}

/** The sawn-off stump of a tree: something to stand a thing on. */
export function stump(b: Builder, x: number, z: number, height = 0.4, girth = 0.22): void {
  b.at(x, 0, z, 0);
  b.cylinder("wood", OUTDOORS.bark, [0, height / 2, 0], girth, height, { segments: 14 });
  b.cylinder("wood", 0xcdb089, [0, height + 0.002, 0], girth * 0.92, 0.004, { collide: false, segments: 14, shadow: false });
}

/** Two posts and a line between them along local x, with washing pegged out on the middle of it. */
export function washingLine(b: Builder, x: number, z: number, yaw: number, length: number, height = 1.9): void {
  b.at(x, 0, z, yaw);
  for (const side of [-1, 1]) b.cylinder("metal", COLOURS.steel, [(side * length) / 2, height / 2, 0], 0.025, height, { collide: "obstacle", segments: 10 });
  b.box("matte", 0xf3efe7, [0, height - 0.06, 0], [length, 0.008, 0.008], { collide: false, shadow: false });
  const washing: readonly (readonly [number, number, number, number])[] = [
    [-0.75, 0.5, 0.62, 0xf3efe7],
    [-0.15, 0.42, 0.5, COLOURS.blush],
    [0.4, 0.5, 0.7, COLOURS.sofa],
    [0.9, 0.24, 0.3, COLOURS.mustard],
  ];
  for (const [at, wide, drop, tint] of washing) {
    b.box("fabric", tint, [at, height - 0.07 - drop / 2, 0], [wide, drop, 0.012], { collide: false, round: 0.004, grain: "y" });
  }
}

/** A basket of clean washing: something soft to get into. The washing is the top of it, and a short hop up. */
export function washingBasket(b: Builder, x: number, z: number, yaw = 0): number {
  const width = 0.78;
  const depth = 0.56;
  const top = 0.2;
  b.at(x, 0, z, yaw);
  // The wicker is only to look at, as the rim of its own bed is: what a cat stands on is the washing.
  for (const [dx, dz, w, d] of [[0, -depth / 2, width, 0.03], [0, depth / 2, width, 0.03], [-width / 2, 0, 0.03, depth], [width / 2, 0, 0.03, depth]] as const) {
    b.box("wood", 0xd8c39a, [dx, 0.14, dz], [w + 0.03, 0.28, d + 0.03], { collide: false, round: 0.012, grain: "x" });
  }
  b.box("fabric", 0xf3efe7, [0, top / 2, 0], [width, top, depth], { round: 0.03 });
  matrix.makeScale(1, 0.22, 0.8).setPosition(0.14, top, -0.05);
  b.shape("fabric", COLOURS.blush, new THREE.IcosahedronGeometry(0.16, 1), matrix.clone());
  matrix.makeScale(0.9, 0.18, 1).setPosition(-0.16, top, 0.06);
  b.shape("fabric", COLOURS.sofa, new THREE.IcosahedronGeometry(0.15, 1), matrix.clone());
  return top;
}

/** A kettle barbecue on three legs, with its lid off. Hot, and no place to stand. */
export function barbecue(b: Builder, x: number, z: number): void {
  b.at(x, 0, z, 0);
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2;
    b.cylinder("metal", COLOURS.steel, [Math.sin(angle) * 0.2, 0.3, Math.cos(angle) * 0.2], 0.012, 0.6, { collide: false, segments: 6 });
  }
  b.cylinder("metal", COLOURS.black, [0, 0.72, 0], 0.16, 0.26, { radiusTop: 0.3, segments: 22, collide: "obstacle" });
  b.cylinder("glow", 0xd9603a, [0, 0.846, 0], 0.27, 0.004, { collide: false, segments: 22, shadow: false });
  b.cylinder("metal", COLOURS.steel, [0, 0.856, 0], 0.29, 0.006, { collide: false, segments: 22, shadow: false });
  // Tall enough that nothing takes it for somewhere to land.
  b.solid([0, 0.9, 0], [0.6, 0.6, 0.6], "obstacle");
}

/** A plain outdoor table: a slatted top on four legs. `width` runs along local x. */
export function gardenTable(b: Builder, x: number, z: number, yaw: number, width: number, depth: number, height: number, tint: number = OUTDOORS.fence): void {
  b.at(x, 0, z, yaw);
  b.box("wood", tint, [0, height - 0.02, 0], [width, 0.04, depth], { round: 0.008, grain: "x" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.box("wood", tint, [fx * (width / 2 - 0.06), (height - 0.04) / 2, fz * (depth / 2 - 0.06)], [0.05, height - 0.04, 0.05], { collide: "obstacle", grain: "y" });
    }
  }
}

/** A cool box with a white lid. */
export function coolBox(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("plastic", 0x3f78a8, [0, 0.15, 0], [0.5, 0.3, 0.34], { round: 0.02 });
  b.box("plastic", 0xf3efe7, [0, 0.33, 0], [0.52, 0.06, 0.36], { round: 0.02 });
  b.box("plastic", 0xf3efe7, [0, 0.39, 0], [0.3, 0.02, 0.03], { collide: false, round: 0.008 });
}

export interface FacadeOptions {
  /** Windows on the ground floor, as stretches along the wall: each has a sill a cat can sit on, on the side people look at. */
  readonly windows?: readonly (readonly [number, number])[];
  /** Doors, as where the middle of each is along the wall. They are shut. */
  readonly doors?: readonly number[];
  /** Which side of the wall is looked at: 1 the positive side, -1 the negative. */
  readonly face: 1 | -1;
  readonly tint?: number;
  /** How high the wall goes. Two floors, if left out. */
  readonly height?: number;
}

/**
 * The outside of a house, from the outside: a brick wall along one axis with
 * shut doors, windows with sills, and an upper floor nobody can get to. The
 * builder frame must be the world.
 */
export function facade(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, options: FacadeOptions): void {
  b.at(0, 0, 0, 0);
  const height = options.height ?? 5.2;
  const tint = options.tint ?? OUTDOORS.brick;
  const side = options.face;
  const thick = 0.3;
  const x = along === "x";
  const mid = (from + to) / 2;
  const length = to - from;
  /** A piece of it: `u` along the wall, `w` out from its face. */
  const piece = (kind: SurfaceKind, colour: number, u: number, y: number, w: number, su: number, sy: number, sw: number, collide: "ground" | "obstacle" | false = false): void => {
    const across = fixed + side * w;
    if (x) b.box(kind, colour, [u, y, across], [su, sy, sw], { collide, grain: "x", round: kind === "wood" ? 0.006 : 0 });
    else b.box(kind, colour, [across, y, u], [sw, sy, su], { collide, grain: "z", round: kind === "wood" ? 0.006 : 0 });
  };
  // The wall is one solid thing: it shuts out the light and the camera, and nothing stands on top of it.
  piece("plaster", tint, mid, height / 2, -thick / 2, length, height, thick, "ground");
  // And the rest of the house behind it, which is only there to be seen past the end of.
  piece("plaster", tint, mid, height / 2, -thick - 3, length, height, 6);
  piece("matte", OUTDOORS.roof, mid, height + 0.12, -thick / 2 - 2.9, length + 0.3, 0.24, thick + 6.5);
  for (const [a, c] of options.windows ?? []) {
    const centre = (a + c) / 2;
    const wide = c - a;
    for (const [bottom, top, sill] of [[1.0, 2.05, true], [3.3, 4.4, false]] as const) {
      const cy = (bottom + top) / 2;
      piece("wood", 0xf4f1ea, centre, cy, 0.012, wide + 0.1, top - bottom + 0.1, 0.03);
      piece("glow", 0x9fb6c8, centre, cy, 0.03, wide, top - bottom, 0.006);
      piece("wood", 0xf4f1ea, centre, cy, 0.036, 0.035, top - bottom, 0.012);
      // The sill: somewhere to sit and look in, for once.
      if (sill) piece("wood", 0xe9e2d4, centre, bottom - 0.02, 0.11, wide + 0.12, 0.04, 0.22, "ground");
    }
  }
  for (const centre of options.doors ?? []) {
    piece("wood", 0xf4f1ea, centre, 1.06, 0.012, 1.02, 2.12, 0.03);
    piece("wood", 0x3f6a5a, centre, 1.03, 0.03, 0.9, 2.02, 0.03);
    piece("metal", COLOURS.brass, centre + 0.34, 1.02, 0.055, 0.04, 0.12, 0.03);
    // The flap it came out of.
    piece("plastic", 0x2c2d31, centre - 0.2, 0.17, 0.05, 0.2, 0.22, 0.016);
    piece("matte", OUTDOORS.paving, centre, 0.03, 0.2, 1.1, 0.06, 0.4, "ground");
  }
}

/**
 * A parked car, nose towards +z: a bonnet and a boot to get up on, and a
 * roof above them. Solid all the way to the road, so that there is no
 * getting stuck underneath it.
 */
export function car(b: Builder, x: number, z: number, yaw: number, tint = 0x4f7b83): void {
  const width = 1.7;
  const length = 4.0;
  b.at(x, 0, z, yaw);
  b.box("metal", tint, [0, 0.52, 0], [width, 0.66, length], { round: 0.09, collide: false, grain: "z" });
  b.solid([0, 0.425, 0], [width, 0.85, length]);
  // The cabin: a roof on dark glass.
  b.box("ceramic", 0x1d2228, [0, 1.1, -0.15], [width - 0.16, 0.5, 1.95], { round: 0.1, collide: false });
  b.box("metal", tint, [0, 1.385, -0.15], [width - 0.2, 0.07, 1.7], { round: 0.03, collide: false, grain: "z" });
  b.solid([0, 1.135, -0.15], [width - 0.16, 0.57, 1.95]);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      matrix.makeRotationZ(Math.PI / 2).setPosition(side * (width / 2 - 0.08), 0.31, end * 1.3);
      b.shape("plastic", COLOURS.black, new THREE.CylinderGeometry(0.31, 0.31, 0.2, 20), matrix.clone());
      matrix.makeRotationZ(Math.PI / 2).setPosition(side * (width / 2 + 0.022), 0.31, end * 1.3);
      b.shape("metal", COLOURS.steel, new THREE.CylinderGeometry(0.17, 0.17, 0.012, 16), matrix.clone(), false);
    }
    b.box("glow", 0xfff1c9, [side * 0.6, 0.62, length / 2 + 0.002], [0.28, 0.1, 0.01], { collide: false, shadow: false });
    b.box("glow", 0xb3322a, [side * 0.62, 0.66, -length / 2 - 0.002], [0.26, 0.09, 0.01], { collide: false, shadow: false });
  }
  b.box("plastic", COLOURS.black, [0, 0.36, length / 2 + 0.004], [0.9, 0.16, 0.012], { collide: false, shadow: false });
}

/**
 * A removal van, cab towards -x and its back standing open at +x: a tail
 * lift to get up on, the floor of the load space above that, and inside it
 * packing cases and a heap of the blankets things are wrapped in. Returns
 * the height of the floor inside.
 */
export interface VanOptions {
  /** How high the floor of the load space is. */
  readonly floor?: number;
  /** False leaves off the tail lift, for a place that works its own (a `Mover`). */
  readonly lift?: boolean;
}

export function van(b: Builder, x: number, z: number, options: VanOptions = {}): number {
  const width = 2.2;
  const cargo = 4.5;
  const floor = options.floor ?? 0.95;
  const top = 2.95;
  const white = 0xeeeae0;
  b.at(x, 0, z, 0);
  // The cab.
  b.box("metal", white, [-cargo / 2 - 0.95, 1.0, 0], [1.9, 1.7, width - 0.1], { round: 0.14, collide: false });
  b.box("ceramic", 0x1d2228, [-cargo / 2 - 1.2, 1.5, 0], [1.3, 0.55, width - 0.06], { round: 0.08, collide: false });
  b.solid([-cargo / 2 - 0.95, 1.0, 0], [1.9, 2.0, width - 0.1]);
  // The load space: a floor, three walls and a roof, open at the back.
  b.box("metal", 0x8e9499, [0, floor - 0.03, 0], [cargo, 0.06, width], { collide: false });
  b.box("matte", 0x2c2d31, [0, 0.42, 0], [cargo - 0.3, 0.5, width - 0.5], { collide: false });
  b.solid([0, floor / 2, 0], [cargo, floor, width]);
  for (const side of [-1, 1]) b.box("metal", white, [0, (floor + top) / 2, side * (width / 2 - 0.03)], [cargo, top - floor, 0.06], { grain: "x" });
  b.box("metal", white, [-cargo / 2 + 0.03, (floor + top) / 2, 0], [0.06, top - floor, width], {});
  b.box("metal", white, [0, top + 0.03, 0], [cargo, 0.06, width], { collide: "obstacle" });
  b.box("matte", 0xd9573f, [0.3, 2.1, width / 2 + 0.002], [2.6, 0.5, 0.004], { collide: false, shadow: false });
  b.box("matte", 0xd9573f, [0.3, 2.1, -width / 2 - 0.002], [2.6, 0.5, 0.004], { collide: false, shadow: false });
  // The tail lift, let down half-way and left there.
  if (options.lift !== false) {
    b.box("metal", 0x8e9499, [cargo / 2 + 0.55, 0.45, 0], [1.1, 0.06, width - 0.2], { collide: false });
    b.solid([cargo / 2 + 0.55, 0.24, 0], [1.1, 0.48, width - 0.2]);
  }
  for (const side of [-1, 1]) {
    for (const end of [-cargo / 2 - 1.1, cargo / 2 - 0.9]) {
      matrix.makeRotationX(Math.PI / 2).setPosition(end, 0.36, side * (width / 2 - 0.12));
      b.shape("plastic", COLOURS.black, new THREE.CylinderGeometry(0.36, 0.36, 0.24, 20), matrix.clone());
    }
  }
  // What is in it so far.
  b.box("wood", 0xc9a06f, [-cargo / 2 + 0.5, floor + 0.3, -0.45], [0.8, 0.6, 0.9], { round: 0.01 });
  b.box("wood", 0xd8b889, [-cargo / 2 + 0.5, floor + 0.25, 0.55], [0.7, 0.5, 0.7], { round: 0.01 });
  b.box("wood", 0xd8b889, [-cargo / 2 + 0.45, floor + 0.82, -0.45], [0.55, 0.44, 0.6], { round: 0.01 });
  b.box("fabric", 0x8c98a4, [-0.4, floor + 0.07, 0.25], [1.5, 0.14, 1.2], { round: 0.06 });
  b.box("fabric", COLOURS.navy, [-0.55, floor + 0.17, 0.3], [1.0, 0.08, 0.9], { round: 0.035, collide: false });
  return floor;
}

/** A playground slide: steps up one end (-x), a platform, and the chute down the other. Returns the height of the platform. */
export function slide(b: Builder, x: number, z: number, yaw: number): number {
  const top = 1.2;
  b.at(x, 0, z, yaw);
  b.box("wood", OUTDOORS.fence, [0, top - 0.03, 0], [1.0, 0.06, 0.9], { round: 0.01 });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) b.cylinder("metal", 0xd9573f, [fx * 0.44, (top + 0.7) / 2, fz * 0.4], 0.03, top + 0.7, { collide: "obstacle", segments: 10 });
  }
  for (const fz of [-1, 1]) b.box("metal", 0xd9573f, [0, top + 0.66, fz * 0.4], [0.9, 0.05, 0.05], { collide: false, round: 0.02 });
  // Three steps, each one a stride for a child and a hop for a cat.
  for (let step = 0; step < 3; step += 1) {
    const height = (top / 4) * (step + 1);
    b.box("wood", OUTDOORS.fence, [-1.4 + step * 0.3, height - 0.025, 0], [0.3, 0.05, 0.7], { round: 0.008 });
  }
  for (const fz of [-1, 1]) {
    matrix.makeRotationZ(Math.atan2(top, 1.2)).setPosition(-1.1, top / 2, fz * 0.37);
    b.shape("metal", 0xd9573f, new THREE.BoxGeometry(1.75, 0.05, 0.04), matrix.clone());
  }
  // The chute. A slope that steep is nowhere to put a paw down, so it is something in the way and not ground.
  const run = 2.3;
  matrix.makeRotationZ(-Math.atan2(top - 0.12, run)).setPosition(0.5 + run / 2, (top + 0.12) / 2 - 0.02, 0);
  b.shape("metal", COLOURS.steel, new THREE.BoxGeometry(Math.hypot(run, top - 0.12), 0.03, 0.6), matrix.clone());
  for (const fz of [-1, 1]) {
    matrix.makeRotationZ(-Math.atan2(top - 0.12, run)).setPosition(0.5 + run / 2, (top + 0.12) / 2 + 0.06, fz * 0.3);
    b.shape("metal", 0xd9573f, new THREE.BoxGeometry(Math.hypot(run, top - 0.12), 0.16, 0.03), matrix.clone());
  }
  const yawNow = b.yaw;
  const at = b.toWorld([0, 0, 0]);
  b.physics.addStatic(
    { type: "hull", points: [[0.5, 0, -0.33], [0.5, 0, 0.33], [0.5, top + 0.08, -0.33], [0.5, top + 0.08, 0.33], [0.5 + run, 0, -0.33], [0.5 + run, 0, 0.33], [0.5 + run, 0.2, -0.33], [0.5 + run, 0.2, 0.33]] },
    at,
    yawNow,
    "obstacle",
  );
  return top;
}

/** A pair of swings on a frame. The bar runs along local x. Only the legs of it are in anybody's way. */
export function swings(b: Builder, x: number, z: number, yaw: number): void {
  const high = 2.1;
  const span = 2.6;
  b.at(x, 0, z, yaw);
  b.box("metal", 0x3f78a8, [0, high, 0], [span + 0.1, 0.07, 0.07], { collide: false, round: 0.03 });
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      matrix.makeRotationX(lean * 0.3).setPosition((side * span) / 2, high / 2, lean * 0.32);
      b.shape("metal", 0x3f78a8, new THREE.CylinderGeometry(0.03, 0.03, high * 1.05, 10), matrix.clone());
      b.solid([(side * span) / 2, 0.4, lean * 0.55], [0.08, 0.8, 0.1], "obstacle");
    }
  }
  for (const seat of [-0.6, 0.6]) {
    b.box("plastic", 0xd9573f, [seat, 0.5, 0], [0.44, 0.03, 0.18], { collide: false, round: 0.012 });
    for (const side of [-1, 1]) b.cylinder("metal", COLOURS.steel, [seat + side * 0.2, (high + 0.5) / 2, 0], 0.006, high - 0.5, { collide: false, segments: 5, shadow: false });
  }
}

/** A sandpit: a square of sand, all but level with what is round it, so that a ball will roll into it. */
export function sandpit(b: Builder, x: number, z: number, size = 2.4): void {
  b.at(0, 0, 0, 0);
  const half = size / 2;
  ground(b, "matte", OUTDOORS.sand, [x - half, z - half], [x + half, z + half], 0.012);
  // The boards round it are sunk to the top of the sand, and are only to look at.
  for (const [dx, dz, w, d] of [[0, -half, size + 0.16, 0.08], [0, half, size + 0.16, 0.08], [-half, 0, 0.08, size], [half, 0, 0.08, size]] as const) {
    b.box("wood", OUTDOORS.fenceDark, [x + dx, 0.008, z + dz], [w, 0.016, d], { collide: false, grain: w > d ? "x" : "z", shadow: false });
  }
}

/** A park bench, facing +z: a seat to get up on, and solid ends worth a cat's claws. */
export function parkBench(b: Builder, x: number, z: number, yaw: number, length = 1.7): void {
  b.at(x, 0, z, yaw);
  b.box("wood", OUTDOORS.fenceDark, [0, 0.43, 0.02], [length - 0.1, 0.05, 0.46], { round: 0.01, grain: "x" });
  b.box("wood", OUTDOORS.fenceDark, [0, 0.72, -0.24], [length - 0.1, 0.36, 0.05], { round: 0.01, collide: "obstacle", grain: "x" });
  for (const side of [-1, 1]) b.box("metal", COLOURS.charcoal, [side * (length / 2 - 0.03), 0.34, 0], [0.06, 0.68, 0.56], { round: 0.012, collide: "obstacle" });
}

/** Park railings along one axis: low, thin, and seen through. */
export function railing(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, height = 0.95): void {
  b.at(0, 0, 0, 0);
  const mid = (from + to) / 2;
  const length = to - from;
  const x = along === "x";
  for (const y of [0.12, height]) {
    if (x) b.box("metal", COLOURS.charcoal, [mid, y, fixed], [length, 0.04, 0.04], { collide: false });
    else b.box("metal", COLOURS.charcoal, [fixed, y, mid], [0.04, 0.04, length], { collide: false });
  }
  const bars = Math.max(2, Math.round(length / 0.16));
  for (let index = 0; index <= bars; index += 1) {
    const u = from + (length * index) / bars;
    if (x) b.box("metal", COLOURS.charcoal, [u, height / 2 + 0.06, fixed], [0.016, height - 0.1, 0.016], { collide: false, shadow: index % 2 === 0 });
    else b.box("metal", COLOURS.charcoal, [fixed, height / 2 + 0.06, u], [0.016, height - 0.1, 0.016], { collide: false, shadow: index % 2 === 0 });
  }
  if (x) b.solid([mid, height / 2, fixed], [length, height, 0.05], "obstacle");
  else b.solid([fixed, height / 2, mid], [0.05, height, length], "obstacle");
}

/** A street lamp. */
export function lampPost(b: Builder, x: number, z: number): void {
  b.at(x, 0, z, 0);
  b.cylinder("metal", COLOURS.charcoal, [0, 2.1, 0], 0.045, 4.2, { collide: "obstacle", segments: 10 });
  b.box("metal", COLOURS.charcoal, [0, 4.2, 0.25], [0.12, 0.08, 0.6], { collide: false, round: 0.03 });
  b.box("glow", 0xfff1c9, [0, 4.15, 0.4], [0.1, 0.02, 0.26], { collide: false, shadow: false });
}
