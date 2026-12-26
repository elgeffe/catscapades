import * as THREE from "three";
import type { Builder } from "./builder";
import { farHouse } from "./buildings";
import { COLOURS } from "./furniture";
import type { GrassSpec } from "./greenery";
import { broadTree, clipped, fir, planting } from "./plants";
import type { SurfaceKind } from "./surfaces";

export { facade, farHouse, type FacadeOptions } from "./buildings";
export { car, van, type VanOptions } from "./vehicles";
export { bush, fir } from "./plants";
export { rock, stones } from "./rocks";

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
  grass: 0x7a9f4e,
  grassFar: 0x84a45c,
  paving: 0xcfc6b4,
  pavement: 0xb9b6ae,
  tarmac: 0x4a4b50,
  brick: 0xb27a64,
  brickDark: 0x966352,
  render: 0xe9e1d0,
  fence: 0xb8a283,
  fenceDark: 0x96806a,
  soil: 0x5b4433,
  sand: 0xe3cf9a,
  bark: 0x6b5140,
  leaf: 0x5d8450,
  leafLight: 0x6a935a,
  hedge: 0x5f8a48,
  roof: 0x5a5560,
  shed: 0x7f9a8c,
} as const;

type Corner = readonly [number, number];
const matrix = new THREE.Matrix4();

/*
 * Whatever here is described by where it is in the place, and not by a spot and a heading, says so to the
 * builder first: the frame the last piece of furniture was built in is still set when the next thing is asked for.
 */

/** What grows on a lawn, unless told otherwise. */
const LAWN = { height: 0.042, density: 430, dry: 0xa8a85e, flowers: 0.8 } as const;

/** A stretch of ground between two corners, with its top at `top`. Turf has grass on it. */
export function ground(b: Builder, kind: SurfaceKind, tint: number, min: Corner, max: Corner, top = 0, grass: Partial<GrassSpec> = {}): void {
  b.at(0, 0, 0, 0);
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  b.box(kind, tint, [(min[0] + max[0]) / 2, top - 0.1, (min[1] + max[1]) / 2], [width, 0.2, depth], { grain: width > depth ? "x" : "z" });
  if (kind === "turf") b.grass({ min, max, top, tint, ...LAWN, ...grass });
}

/** A line of stones set along the edge of something, all but flush with it, for show. */
export function kerb(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, wide = 0.14, tint: number = 0xc6c1b6): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const many = Math.max(1, Math.round((to - from) / 0.9));
  const each = (to - from) / many;
  for (let index = 0; index < many; index += 1) {
    const u = from + each * (index + 0.5);
    const shade = new THREE.Color(tint).multiplyScalar(0.92 + 0.12 * Math.abs(Math.sin(index * 7.3 + fixed))).getHex();
    b.box("stucco", shade, along === "x" ? [u, -0.03, fixed] : [fixed, -0.03, u], along === "x" ? [each - 0.012, 0.072, wide] : [wide, 0.072, each - 0.012], { collide: false, shadow: false, round: 0.006 });
  }
}

/**
 * What is seen past the edge of the place: rough ground, and trees and a
 * house or two a long way off. None of it is solid, and none of it can be
 * got to.
 */
export function beyond(b: Builder, min: Corner, max: Corner, look: "gardens" | "forest" | "none" = "gardens", clear: (x: number, z: number) => boolean = () => true): void {
  if (!b.visual) return;
  const margin = 46;
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[1] + max[1]) / 2;
  b.at(0, 0, 0, 0);
  b.box("turf", OUTDOORS.grassFar, [cx, -0.16, cz], [max[0] - min[0] + margin * 2, 0.04, max[1] - min[1] + margin * 2], { collide: false, shadow: false });
  if (look === "none") return;
  if (look === "forest") {
    // Firs, in rows that get closer together as they get further off.
    for (let index = 0; index < 74; index += 1) {
      const angle = index * 2.39996;
      const out = 4.5 + (index % 5) * 4.6 + ((index * 37) % 11) * 0.35;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      // Round the outside of the place, whatever shape it is.
      const reach = Math.min((max[0] - min[0]) / 2 / Math.max(1e-3, Math.abs(c)), (max[1] - min[1]) / 2 / Math.max(1e-3, Math.abs(s))) + out;
      if (!clear(cx + c * reach, cz + s * reach)) continue;
      fir(b, cx + c * reach, cz + s * reach, -0.15, 6 + ((index * 53) % 17) * 0.34, 1.5 + ((index * 29) % 7) * 0.12, false, { leaf: index % 3 ? 0x4f7446 : 0x5d7f4a });
    }
    return;
  }
  const far: readonly (readonly [number, number, number])[] = [
    [min[0] - 6, min[1] - 5, 2.6],
    [cx - 3, min[1] - 8, 3.1],
    [cx + 5, min[1] - 6, 2.4],
    [max[0] + 6, min[1] - 4, 2.8],
    [max[0] + 7, cz - 2, 2.5],
    [min[0] - 7, cz + 1, 2.7],
    [min[0] - 11, min[1] - 12, 3.2],
    [cx + 1, min[1] - 15, 2.9],
    [max[0] + 13, min[1] - 10, 3.3],
    [max[0] + 12, cz + 5, 2.8],
    [min[0] - 13, cz - 6, 3.0],
  ];
  far.forEach(([x, z, height], index) => broadTree(b, x, z, height, 0.17 + (index % 3) * 0.02, false, { leaf: [0x6f9a4c, 0x5f8a4a, 0x86a052][index % 3] as number }));
  // The backs of the houses in the next road.
  for (const [x, z, w, tint, kind] of [
    [cx - 11, min[1] - 21, 8, OUTDOORS.brick, "brick"],
    [cx + 1, min[1] - 23, 9, OUTDOORS.render, "stucco"],
    [cx + 13, min[1] - 20, 8, OUTDOORS.brickDark, "brick"],
    [min[0] - 20, cz - 5, 7, OUTDOORS.render, "stucco"],
    [max[0] + 20, cz - 1, 7, OUTDOORS.brick, "brick"],
  ] as const) farHouse(b, x, z, w, 5.2, 7, tint, { kind });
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
  if (x) b.solid([mid, height / 2, fixed], [length, height, 0.05], "obstacle");
  else b.solid([fixed, height / 2, mid], [0.05, height, length], "obstacle");
  if (!b.visual) return;
  const put = (kind: SurfaceKind, colour: number, u: number, y: number, w: number, su: number, sy: number, sw: number, grain: "x" | "y" | "z"): void => {
    b.box(kind, colour, x ? [u, y, fixed + w] : [fixed + w, y, u], x ? [su, sy, sw] : [sw, sy, su], { collide: false, grain });
  };
  // Boards, no two quite the same height or colour, each lapped over the next.
  const boards = Math.max(1, Math.round(length / 0.125));
  const each = length / boards;
  for (let index = 0; index < boards; index += 1) {
    const chance = Math.abs(Math.sin(index * 12.9898 + fixed * 3.1) * 43758.5453) % 1;
    const tall = height - 0.012 - chance * 0.024;
    const shade = new THREE.Color(tint).multiplyScalar(0.84 + chance * 0.26).offsetHSL((chance - 0.5) * 0.012, (chance - 0.5) * 0.07, 0).getHex();
    put("wood", shade, from + each * (index + 0.5), tall / 2 + 0.02, index % 2 ? 0.009 : -0.009, each + 0.014, tall - 0.02, 0.016, "y");
  }
  const posts = Math.max(1, Math.round(length / 1.8));
  for (let index = 0; index <= posts; index += 1) {
    const u = from + (length * index) / posts;
    put("wood", OUTDOORS.fenceDark, u, (height + 0.08) / 2, 0, 0.09, height + 0.08, 0.09, "y");
    put("wood", 0x9d8162, u, height + 0.09, 0, 0.12, 0.025, 0.12, "x");
  }
  for (const y of [0.3, height - 0.25]) for (const w of [-0.03, 0.03]) put("wood", OUTDOORS.fenceDark, mid, y, w, length, 0.07, 0.03, x ? "x" : "z");
  // The board along the bottom that keeps the rest of it out of the wet.
  put("wood", 0x75604a, mid, 0.07, 0, length, 0.14, 0.05, x ? "x" : "z");
}

/** A clipped hedge along one axis. Nothing gets through it or stands on it. */
export function hedge(b: Builder, along: "x" | "z", fixed: number, from: number, to: number, height = 1.1, thick = 0.5): void {
  b.at(0, 0, 0, 0);
  const mid = (from + to) / 2;
  const length = to - from;
  if (along === "x") {
    b.solid([mid, height / 2, fixed], [length, height, thick], "obstacle");
    clipped(b, [from, 0, fixed - thick / 2], [to, height, fixed + thick / 2], OUTDOORS.hedge);
  } else {
    b.solid([fixed, height / 2, mid], [thick, height, length], "obstacle");
    clipped(b, [fixed - thick / 2, 0, from], [fixed + thick / 2, height, to], OUTDOORS.hedge);
  }
}

/** A low brick wall with a coping on it, wide enough to walk along. Runs along local x. Returns the height of its top. */
export function lowWall(b: Builder, x: number, z: number, yaw: number, length: number, height = 0.5, width = 0.36): number {
  b.at(x, 0, z, yaw);
  b.box("brick", OUTDOORS.brick, [0, (height - 0.04) / 2, 0], [length, height - 0.04, width - 0.06], { collide: false, grain: "x" });
  // The coping, in lengths with a joint between.
  const slabs = Math.max(1, Math.round(length / 0.62));
  const each = (length + 0.04) / slabs;
  for (let index = 0; index < slabs; index += 1) {
    const shade = new THREE.Color(OUTDOORS.paving).multiplyScalar(0.9 + 0.14 * Math.abs(Math.sin(index * 5.7 + x))).getHex();
    b.box("stucco", shade, [-(length + 0.04) / 2 + each * (index + 0.5), height - 0.02, 0], [each - 0.008, 0.04, width], { collide: false, round: 0.01, grain: "x" });
  }
  // One solid thing to stand on and bump into, the size of the coping.
  b.solid([0, height / 2, 0], [length + 0.04, height, width]);
  return height;
}

/** A tree with a trunk worth sharpening claws on. Returns where on it to do that. */
export function tree(b: Builder, x: number, z: number, height = 2.2, girth = 0.17, leaf?: number): THREE.Vector3 {
  b.at(0, 0, 0, 0);
  b.post([x, height / 2, z], girth, height);
  broadTree(b, x, z, height, girth, true, leaf === undefined ? {} : { leaf });
  return new THREE.Vector3(x, 0.3, z);
}

/** A fir, with the same trunk to it as any other tree. */
export function pine(b: Builder, x: number, z: number, height = 2.2, girth = 0.17, ground = 0): THREE.Vector3 {
  b.at(0, 0, 0, 0);
  b.post([x, ground + height / 2, z], girth, height);
  fir(b, x, z, ground, height * 2.3, 1.15 + height * 0.16, true, { leaf: Math.abs(Math.sin(x * 3 + z)) > 0.5 ? 0x55794a : 0x4c7050 });
  return new THREE.Vector3(x, 0.3, z);
}

/** A garden shed with a flat felt roof a cat can get onto. Its door is in its front, at +z. Returns the height of the roof. */
export function shed(b: Builder, x: number, z: number, yaw: number, width = 2.4, depth = 2.0, height = 1.95): number {
  b.at(x, 0, z, yaw);
  b.box("boards", OUTDOORS.shed, [0, height / 2, 0], [width, height, depth], { grain: "y" });
  b.box("felt", 0x7d787e, [0, height + 0.05, 0], [width + 0.24, 0.1, depth + 0.24], { round: 0.01 });
  if (!b.visual) return height + 0.1;
  const trim = 0xdfe3d6;
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) b.box("wood", trim, [fx * (width / 2), height / 2, fz * (depth / 2)], [0.09, height, 0.09], { collide: false, grain: "y" });
  // The edge of the roof, turned down and nailed.
  for (const side of [-1, 1]) {
    b.box("wood", trim, [0, height + 0.02, side * (depth / 2 + 0.118)], [width + 0.25, 0.12, 0.02], { collide: false, grain: "x" });
    b.box("wood", trim, [side * (width / 2 + 0.118), height + 0.02, 0], [0.02, 0.12, depth + 0.25], { collide: false, grain: "z" });
  }
  const front = depth / 2;
  b.box("boards", 0x6f8a7c, [-0.3, 0.93, front + 0.012], [0.78, 1.82, 0.024], { collide: false, round: 0.006, grain: "y" });
  for (const y of [0.3, 0.95, 1.6]) b.box("wood", 0x64806f, [-0.3, y, front + 0.032], [0.74, 0.1, 0.018], { collide: false, grain: "x" });
  for (const y of [0.3, 1.6]) b.box("metal", COLOURS.charcoal, [-0.56, y, front + 0.045], [0.24, 0.035, 0.008], { collide: false, shadow: false });
  b.box("metal", COLOURS.charcoal, [0.02, 0.95, front + 0.05], [0.03, 0.12, 0.025], { collide: false, round: 0.008 });
  b.box("matte", 0x2a2c2a, [0.72, 1.3, front + 0.002], [0.5, 0.4, 0.006], { collide: false, shadow: false });
  b.box("pane", 0x9fb6b0, [0.72, 1.3, front + 0.012], [0.5, 0.4, 0.004], { collide: false });
  for (const [dx, dy, w, h] of [[0, 0.22, 0.6, 0.05], [0, -0.22, 0.6, 0.05], [-0.275, 0, 0.05, 0.48], [0.275, 0, 0.05, 0.48], [0, 0, 0.025, 0.42], [0, 0, 0.52, 0.025]] as const) {
    b.box("wood", trim, [0.72 + dx, 1.3 + dy, front + 0.018], [w, h, 0.03], { collide: false, grain: w > h ? "x" : "y" });
  }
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
  b.cylinder("plastic", 0x3f6a4f, [0, height / 2, 0], 0.27, height, { radiusTop: 0.3, segments: 28, collide: "obstacle" });
  for (const up of [0.18, 0.5, 0.82]) b.cylinder("plastic", 0x38604a, [0, height * up, 0], 0.288 + up * 0.02, 0.035, { segments: 28, collide: false });
  b.cylinder("metal", COLOURS.brass, [0, height * 0.16, 0.31], 0.018, 0.05, { segments: 8, collide: false });
  b.cylinder("plastic", 0x355a43, [0, height + 0.015, 0], 0.31, 0.03, { segments: 20, collide: "obstacle" });
}

/** A bed of dug earth with a board round it and things growing in it. */
export function flowerBed(b: Builder, min: Corner, max: Corner, seed = 1): void {
  const top = 0.05;
  ground(b, "soil", OUTDOORS.soil, min, max, top);
  if (!b.visual) return;
  // Bricks on edge round it, to keep the lawn out.
  for (const [along, fixed, from, to] of [["x", min[1], min[0], max[0]], ["x", max[1], min[0], max[0]], ["z", min[0], min[1], max[1]], ["z", max[0], min[1], max[1]]] as const) {
    const many = Math.round((to - from) / 0.115);
    for (let index = 0; index < many; index += 1) {
      const u = from + ((to - from) * (index + 0.5)) / many;
      const lift = Math.abs(Math.sin(index * 9.7 + fixed)) * 0.01;
      const shade = new THREE.Color(OUTDOORS.brick).multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(index * 5.1 + fixed * 3))).getHex();
      b.box("stucco", shade, along === "x" ? [u, 0.03 + lift, fixed] : [fixed, 0.03 + lift, u], along === "x" ? [0.1, 0.09, 0.07] : [0.07, 0.09, 0.1], { collide: false, round: 0.008 });
    }
  }
  planting(b, min, max, top, seed);
}

/** The sawn-off stump of a tree: something to stand a thing on. */
export function stump(b: Builder, x: number, z: number, height = 0.4, girth = 0.22): void {
  b.at(x, 0, z, 0);
  b.cylinder("bark", 0x7a6350, [0, height / 2, 0], girth, height, { segments: 20, radiusTop: girth * 0.97 });
  b.cylinder("wood", 0xcdb089, [0, height + 0.002, 0], girth * 0.9, 0.004, { collide: false, segments: 20, shadow: false });
  for (const ring of [0.72, 0.5, 0.3, 0.12]) b.shape("matte", 0xa8895f, new THREE.RingGeometry(girth * ring - 0.003, girth * ring, 24), new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, height + 0.0045, 0), false);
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
  ground(b, "sand", OUTDOORS.sand, [x - half, z - half], [x + half, z + half], 0.012);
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
