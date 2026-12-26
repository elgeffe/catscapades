import * as THREE from "three";
import type { Builder } from "./builder";
import { COLOURS } from "./furniture";
import { sign } from "./signs";

/**
 * What stands in a town: market stalls, crates, café tables, the iron
 * landings of a fire escape. Like the furniture and the garden things, each
 * piece is described in its own frame with its origin on the ground under
 * its middle, and whatever is solid is a collider as well as a mesh.
 */

export const CITY = {
  cobble: 0x8f8a82,
  cobbleDark: 0x7a756e,
  stone: 0xb7afa1,
  stucco: 0xd9c9a8,
  shutter: 0x4f6f7c,
  crate: 0xb89a6a,
  crateDark: 0x93774d,
  iron: 0x33363b,
  cloth: 0xefe6d2,
  red: 0xb5483a,
  blue: 0x3f6f8f,
  green: 0x4f7f5a,
  yellow: 0xd8a23f,
  card: 0xc4a074,
} as const;

/** How high a stall's table is, and how high the canopy over it. */
export const STALL_TOP = 0.82;
export const CANOPY = 2.15;

/**
 * A market stall: a table with a cloth to the ground, and a striped canopy
 * over it on four poles. Whoever keeps it stands behind, at -z; the street
 * is at +z, and the canopy reaches out over it a little. The table is solid
 * to the ground: there is no getting stuck under it. Returns the height of
 * the table.
 */
export function stall(b: Builder, x: number, z: number, yaw: number, width: number, tint: number, depth = 0.9): number {
  b.at(x, 0, z, yaw);
  b.box("wood", CITY.crate, [0, STALL_TOP - 0.02, 0], [width, 0.04, depth], { collide: false, round: 0.006, grain: "x" });
  b.box("fabric", CITY.cloth, [0, (STALL_TOP - 0.04) / 2, depth / 2 - 0.012], [width - 0.02, STALL_TOP - 0.04, 0.02], { collide: false });
  for (const side of [-1, 1]) b.box("fabric", CITY.cloth, [side * (width / 2 - 0.012), (STALL_TOP - 0.04) / 2, 0], [0.02, STALL_TOP - 0.04, depth - 0.02], { collide: false });
  b.solid([0, STALL_TOP / 2, 0], [width, STALL_TOP, depth]);
  // The canopy: one solid sheet that keeps the sky off, in stripes.
  const reach = depth + 1.7;
  const over = 0.1;
  const stripes = Math.max(3, Math.round((width + 0.3) / 0.3));
  if (b.visual) {
    canopy(b, width + 0.3, over - reach / 2, over + reach / 2, CANOPY + 0.012, stripes, tint);
    // The front of the table: the cloth hangs in folds, with a stripe along the bottom of it.
    for (let fold = 0; fold < width / 0.16; fold += 1) b.cylinder("fabric", CITY.cloth, [-width / 2 + 0.08 + fold * 0.16, (STALL_TOP - 0.05) / 2, depth / 2 - 0.012], 0.03, STALL_TOP - 0.05, { collide: false, segments: 8, radiusTop: 0.014 });
    b.box("fabric", tint, [0, 0.1, depth / 2 + 0.018], [width - 0.02, 0.07, 0.008], { collide: false, shadow: false });
    // Boxes and a crate of empties under the back of it.
    b.box("boards", CITY.crateDark, [-width * 0.28, 0.16, -depth / 2 - 0.2], [0.5, 0.32, 0.34], { collide: false, grain: "x" });
    // Bulbs on a wire along the front.
    for (let bulb = 0; bulb < 6; bulb += 1) {
      const u = -width / 2 + (width * (bulb + 0.5)) / 6;
      b.shape("glow", 0xffe2a0, new THREE.SphereGeometry(0.024, 8, 6), new THREE.Matrix4().makeTranslation(u, CANOPY - 0.24 + 0.03 * Math.abs(bulb - 2.5), over + reach / 2 - 0.1), false);
    }
  }
  b.solid([0, CANOPY, over], [width + 0.3, 0.05, reach], "obstacle");
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.cylinder("metal", CITY.iron, [fx * (width / 2 + 0.08), CANOPY / 2, over + fz * (reach / 2 - 0.08)], 0.02, CANOPY, { collide: fz > 0 ? "obstacle" : false, segments: 8 });
    }
  }
  return STALL_TOP;
}

/**
 * A sheet of striped cloth stretched between four poles, `wide` along local x
 * and from `back` to `front` along z: it sags between them, and hangs down
 * along the front in scallops.
 */
export function canopy(b: Builder, wide: number, back: number, front: number, y: number, stripes: number, tint: number, other: number = CITY.cloth): void {
  if (!b.visual) return;
  const across = stripes * 4;
  const deep = 8;
  const sag = (u: number, v: number): number => -0.055 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.03 * Math.sin(Math.PI * v);
  const strips: number[][] = [[], []];
  const uvs: number[][] = [[], []];
  const quad = (into: 0 | 1, corners: readonly (readonly [number, number, number])[]): void => {
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const corner = corners[index] as readonly [number, number, number];
      (strips[into] as number[]).push(...corner);
      (uvs[into] as number[]).push(corner[0] / 0.3, (corner[2] + corner[1]) / 0.3);
    }
  };
  const point = (i: number, j: number, drop = 0): readonly [number, number, number] => {
    const u = i / across;
    const v = j / deep;
    return [(u - 0.5) * wide, y + sag(u, v) - drop, back + (front - back) * v];
  };
  for (let i = 0; i < across; i += 1) {
    const into = (Math.floor(i / 4) % 2) as 0 | 1;
    for (let j = 0; j < deep; j += 1) {
      quad(into, [point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)]);
      quad(into, [point(i, j, 0.004), point(i + 1, j, 0.004), point(i + 1, j + 1, 0.004), point(i, j + 1, 0.004)]);
    }
    // The front edge, longest in the middle of each stripe.
    const hang = (k: number): number => 0.1 + 0.075 * Math.sin((Math.PI * (k % 4 === 0 && k > i ? 4 : k % 4)) / 4);
    const a = point(i, deep);
    const c = point(i + 1, deep);
    const low = [a[0], a[1] - hang(i), a[2] + 0.012] as const;
    const lowEnd = [c[0], c[1] - hang(i + 1), c[2] + 0.012] as const;
    quad(into, [a, low, lowEnd, c]);
    quad(into, [[a[0], a[1], a[2] - 0.004], [c[0], c[1], c[2] - 0.004], [lowEnd[0], lowEnd[1], lowEnd[2] - 0.004], [low[0], low[1], low[2] - 0.004]]);
  }
  for (const into of [0, 1] as const) {
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute("position", new THREE.Float32BufferAttribute(strips[into] as number[], 3));
    cloth.setAttribute("uv", new THREE.Float32BufferAttribute(uvs[into] as number[], 2));
    cloth.computeVertexNormals();
    b.shape("fabric", into === 0 ? tint : other, cloth, new THREE.Matrix4());
  }
}

/** A wooden crate, full to a little below the brim with something soft to lie on. Returns how high that is. */
export function crate(b: Builder, x: number, z: number, yaw: number, width: number, depth: number, height: number, fill: number, tint: number = CITY.crate): number {
  b.at(x, 0, z, yaw);
  const top = height - 0.07;
  b.box("boards", tint, [0, top / 2, 0], [width, top, depth], { grain: "x" });
  b.box("pile", fill, [0, top - 0.005, 0], [width - 0.06, 0.03, depth - 0.06], { collide: false, round: 0.012 });
  // The slats that stand above what is in it are only there to be seen: nothing snags on them.
  for (const side of [-1, 1]) {
    b.box("wood", CITY.crateDark, [0, height - 0.04, side * (depth / 2 - 0.012)], [width, 0.07, 0.024], { collide: false, grain: "x" });
    b.box("wood", CITY.crateDark, [side * (width / 2 - 0.012), height - 0.04, 0], [0.024, 0.07, depth], { collide: false, grain: "z" });
  }
  return top + 0.01;
}

/** A shut packing crate: something to get up on. */
export function packingCrate(b: Builder, x: number, z: number, yaw: number, size: number, height: number, tint: number = CITY.crate): number {
  b.at(x, 0, z, yaw);
  b.solid([0, height / 2, 0], [size, height, size]);
  if (!b.visual) return height;
  // Slats with gaps to see the dark through, corner posts, and a lid of boards.
  b.box("matte", 0x3a2f24, [0, height / 2, 0], [size - 0.05, height - 0.02, size - 0.05], { collide: false });
  const rows = Math.max(2, Math.round(height / 0.13));
  const each = height / rows;
  for (let row = 0; row < rows; row += 1) {
    const shade = new THREE.Color(tint).multiplyScalar(0.86 + 0.24 * Math.abs(Math.sin(row * 4.1 + x * 3 + z))).getHex();
    for (const side of [-1, 1]) {
      b.box("wood", shade, [0, each * (row + 0.5), side * (size / 2 - 0.008)], [size - 0.01, each - 0.016, 0.016], { collide: false, grain: "x", round: 0.003 });
      b.box("wood", shade, [side * (size / 2 - 0.008), each * (row + 0.5), 0], [0.016, each - 0.016, size - 0.01], { collide: false, grain: "z", round: 0.003 });
    }
  }
  const planks = Math.max(3, Math.round(size / 0.13));
  for (let plank = 0; plank < planks; plank += 1) b.box("wood", new THREE.Color(tint).multiplyScalar(0.9 + 0.2 * Math.abs(Math.sin(plank * 3.3 + z))).getHex(), [-size / 2 + (size * (plank + 0.5)) / planks, height - 0.009, 0], [size / planks - 0.01, 0.018, size], { collide: false, grain: "z", round: 0.003 });
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) {
    b.box("wood", CITY.crateDark, [fx * (size / 2 - 0.03), height / 2 - 0.01, fz * (size / 2 + 0.006)], [0.06, height - 0.02, 0.012], { collide: false, grain: "y" });
    b.box("wood", CITY.crateDark, [fx * (size / 2 + 0.006), height / 2 - 0.01, fz * (size / 2 - 0.03)], [0.012, height - 0.02, 0.06], { collide: false, grain: "y" });
  }
  return height;
}

/** A cardboard box with its flaps open, the right size. Nothing about it is solid but its floor. */
export function openBox(b: Builder, x: number, z: number, yaw: number, width = 0.5, depth = 0.4, height = 0.24): void {
  b.at(x, 0, z, yaw);
  b.box("matte", CITY.card, [0, 0.008, 0], [width, 0.016, depth], {});
  for (const side of [-1, 1]) {
    b.box("matte", CITY.card, [0, height / 2, side * (depth / 2)], [width, height, 0.008], { collide: false });
    b.box("matte", CITY.card, [side * (width / 2), height / 2, 0], [0.008, height, depth], { collide: false });
    b.box("matte", 0xb48f63, [side * (width / 2 + 0.07), height - 0.03, 0], [0.15, 0.006, depth], { collide: false });
  }
}

/** A round café table on one leg. Returns the height of its top. */
export function cafeTable(b: Builder, x: number, z: number, height = 0.72, radius = 0.36): number {
  b.at(x, 0, z, 0);
  b.cylinder("metal", 0xe9e4d6, [0, height - 0.015, 0], radius, 0.03, { segments: 24 });
  b.cylinder("metal", CITY.iron, [0, (height - 0.03) / 2, 0], 0.03, height - 0.03, { collide: "obstacle", segments: 10 });
  b.cylinder("metal", CITY.iron, [0, 0.012, 0], radius * 0.6, 0.024, { collide: false, segments: 16 });
  return height;
}

/** A café chair, facing +z. Its seat is 0.45 up. */
export function cafeChair(b: Builder, x: number, z: number, yaw: number, tint: number = CITY.green): void {
  b.at(x, 0, z, yaw);
  b.box("metal", tint, [0, 0.44, 0], [0.4, 0.03, 0.4], { round: 0.01 });
  b.box("metal", tint, [0, 0.72, -0.19], [0.38, 0.3, 0.025], { round: 0.01, collide: "obstacle" });
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) b.cylinder("metal", CITY.iron, [fx * 0.17, 0.21, fz * 0.17], 0.012, 0.42, { collide: false, segments: 6 });
  }
}

/**
 * One landing of a fire escape: an iron grating at `height`, between two
 * corners, with a rail along the side away from the wall for show.
 */
export function landing(b: Builder, min: readonly [number, number], max: readonly [number, number], height: number, rail: "x-" | "x+" | "z-" | "z+" | null = null): void {
  b.at(0, 0, 0, 0);
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[1] + max[1]) / 2;
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  if (!b.visual) b.box("metal", CITY.iron, [cx, height - 0.025, cz], [width, 0.05, depth], {});
  else {
    b.solid([cx, height - 0.025, cz], [width, 0.05, depth]);
    // A grating: a frame, and bars across it with the ground showing through.
    for (const side of [-1, 1]) {
      b.box("metal", CITY.iron, [cx + side * (width / 2 - 0.02), height - 0.03, cz], [0.04, 0.06, depth], { collide: false });
      b.box("metal", CITY.iron, [cx, height - 0.03, cz + side * (depth / 2 - 0.02)], [width, 0.06, 0.04], { collide: false });
    }
    const bars = Math.round(depth / 0.05);
    for (let bar = 1; bar < bars; bar += 1) b.box("metal", 0x44484d, [cx, height - 0.014, cz - depth / 2 + (depth * bar) / bars], [width, 0.028, 0.012], { collide: false });
    for (const side of [-0.25, 0.25]) b.box("metal", CITY.iron, [cx + side * width, height - 0.03, cz], [0.02, 0.03, depth], { collide: false });
  }
  if (!rail) return;
  const alongZ = rail.startsWith("x");
  const at = rail === "x-" ? min[0] : rail === "x+" ? max[0] : rail === "z-" ? min[1] : max[1];
  for (const y of [height + 0.45, height + 0.9]) {
    if (alongZ) b.box("metal", CITY.iron, [at, y, cz], [0.03, 0.03, depth], { collide: false });
    else b.box("metal", CITY.iron, [cx, y, at], [width, 0.03, 0.03], { collide: false });
  }
  const long = alongZ ? depth : width;
  const uprights = Math.round(long / 0.16);
  for (let post = 0; post <= uprights; post += 1) {
    const u = (alongZ ? min[1] : min[0]) + (long * post) / uprights;
    b.box("metal", CITY.iron, alongZ ? [at, height + 0.45, u] : [u, height + 0.45, at], [0.012, 0.9, 0.012], { collide: false });
  }
}

/** A sack of something, flat on the ground: somewhere soft that is not in anybody's way. */
export function sack(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("fabric", 0xc9b48a, [0, 0.02, 0], [0.7, 0.04, 0.5], { round: 0.018 });
  b.box("fabric", 0xb8a276, [-0.31, 0.03, 0], [0.09, 0.05, 0.5], { collide: false, round: 0.02 });
}

/** A board on two legs with the day's dishes chalked on it. */
export function menuBoard(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.walnut, [0, 0.5, 0], [0.5, 1.0, 0.06], { collide: "obstacle", round: 0.008 });
  b.box("matte", 0x2a2f2c, [0, 0.55, 0.032], [0.42, 0.78, 0.004], { collide: false, shadow: false });
  sign(b, "Today\nonion soup\nbread & butter\nsardines\n(not for cats)", [0, 0.55, 0.036], 0.4, 0.7, { paper: 0x2a2f2c, ink: 0xe9e4d6, font: "hand", bold: false });
}
