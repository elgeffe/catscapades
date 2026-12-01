import type { Builder } from "./builder";
import { COLOURS } from "./furniture";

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
  const each = (width + 0.3) / stripes;
  for (let index = 0; index < stripes; index += 1) {
    b.box("fabric", index % 2 === 0 ? tint : CITY.cloth, [-(width + 0.3) / 2 + each * (index + 0.5), CANOPY, over], [each, 0.03, reach], { collide: false, grain: "z" });
  }
  b.box("fabric", tint, [0, CANOPY - 0.09, over + reach / 2], [width + 0.3, 0.18, 0.02], { collide: false });
  b.solid([0, CANOPY, over], [width + 0.3, 0.05, reach], "obstacle");
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      b.cylinder("metal", CITY.iron, [fx * (width / 2 + 0.08), CANOPY / 2, over + fz * (reach / 2 - 0.08)], 0.02, CANOPY, { collide: fz > 0 ? "obstacle" : false, segments: 8 });
    }
  }
  return STALL_TOP;
}

/** A wooden crate, full to a little below the brim with something soft to lie on. Returns how high that is. */
export function crate(b: Builder, x: number, z: number, yaw: number, width: number, depth: number, height: number, fill: number, tint: number = CITY.crate): number {
  b.at(x, 0, z, yaw);
  const top = height - 0.07;
  b.box("wood", tint, [0, top / 2, 0], [width, top, depth], { grain: "x" });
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
  b.box("wood", tint, [0, height / 2, 0], [size, height, size], { round: 0.008, grain: "x" });
  for (const side of [-1, 1]) b.box("wood", CITY.crateDark, [0, height / 2, side * (size / 2 + 0.004)], [size, 0.08, 0.01], { collide: false, grain: "x" });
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
  b.box("metal", CITY.iron, [cx, height - 0.025, cz], [width, 0.05, depth], {});
  if (!rail) return;
  const alongZ = rail.startsWith("x");
  const at = rail === "x-" ? min[0] : rail === "x+" ? max[0] : rail === "z-" ? min[1] : max[1];
  for (const y of [height + 0.45, height + 0.9]) {
    if (alongZ) b.box("metal", CITY.iron, [at, y, cz], [0.03, 0.03, depth], { collide: false });
    else b.box("metal", CITY.iron, [cx, y, at], [width, 0.03, 0.03], { collide: false });
  }
}

/** A sack of something, flat on the ground: somewhere soft that is not in anybody's way. */
export function sack(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("fabric", 0xc9b48a, [0, 0.02, 0], [0.7, 0.04, 0.5], { round: 0.018 });
}

/** A board on two legs with the day's dishes chalked on it. */
export function menuBoard(b: Builder, x: number, z: number, yaw: number): void {
  b.at(x, 0, z, yaw);
  b.box("wood", COLOURS.walnut, [0, 0.5, 0], [0.5, 1.0, 0.06], { collide: "obstacle", round: 0.008 });
  b.box("matte", 0x2a2f2c, [0, 0.55, 0.032], [0.42, 0.78, 0.004], { collide: false, shadow: false });
  for (const [y, wide] of [[0.82, 0.3], [0.68, 0.22], [0.58, 0.26], [0.48, 0.18], [0.38, 0.24]] as const) {
    b.box("matte", 0xe9e4d6, [-0.19 + wide / 2 + 0.02, y, 0.035], [wide, 0.018, 0.002], { collide: false, shadow: false });
  }
}
