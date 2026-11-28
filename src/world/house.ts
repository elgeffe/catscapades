import * as THREE from "three";
import type { Builder } from "./builder";

/**
 * Walls, floors, ceilings, doorways and windows.
 *
 * Walls run along one axis and are described by where they start and stop
 * and what holes they have in them; the pieces around each hole are worked
 * out here. Each face of a wall takes the colour of the room it looks into.
 */

export const WALL_HEIGHT = 2.6;
export const WALL_THICKNESS = 0.14;
const SKIRTING = 0.09;
const TRIM = 0xf4f1ea;

export interface Opening {
  /** Start and end along the wall. */
  readonly from: number;
  readonly to: number;
  /** Bottom of the hole above the floor (0 for a doorway). */
  readonly bottom: number;
  readonly top: number;
  /** Windows get glass, a frame and a sill; doorways get a frame. */
  readonly kind: "door" | "window";
  /** How far a window's sill reaches into the room on the positive side (negative: the other side). */
  readonly sill?: number;
}

export interface WallSpec {
  /** "x": the wall runs along x at a fixed z. "z": along z at a fixed x. */
  readonly along: "x" | "z";
  readonly fixed: number;
  readonly from: number;
  readonly to: number;
  /** Colour of the face on the negative side (south for an "x" wall, west for a "z" wall). */
  readonly tintNegative: number;
  /** Colour of the face on the positive side. */
  readonly tintPositive: number;
  readonly openings?: readonly Opening[];
}

export function door(from: number, to: number): Opening {
  return { from, to, bottom: 0, top: 2.06, kind: "door" };
}

export function window(from: number, to: number, bottom: number, top: number, sill = 0.16): Opening {
  return { from, to, bottom, top, kind: "window", sill };
}

/** Builds a wall with its skirting, door frames, window frames, glass and sills. The builder frame must be the world. */
export function buildWall(b: Builder, wall: WallSpec): void {
  const openings = [...(wall.openings ?? [])].sort((p, q) => p.from - q.from);
  const half = WALL_THICKNESS / 2;
  const x = wall.along === "x";

  /** A slab of wall from `a` to `c` along the run and `y0` to `y1` up it. */
  const slab = (a: number, c: number, y0: number, y1: number): void => {
    if (c - a < 1e-4 || y1 - y0 < 1e-4) return;
    const mid = (a + c) / 2;
    const length = c - a;
    const cy = (y0 + y1) / 2;
    const height = y1 - y0;
    for (const side of [-1, 1] as const) {
      const tint = side < 0 ? wall.tintNegative : wall.tintPositive;
      const offset = wall.fixed + side * half * 0.5;
      if (x) b.box("plaster", tint, [mid, cy, offset], [length, height, half], { grain: "x" });
      else b.box("plaster", tint, [offset, cy, mid], [half, height, length], { grain: "z" });
      if (y0 < 0.001) {
        // Skirting board.
        const out = wall.fixed + side * (half + 0.006);
        if (x) b.box("matte", TRIM, [mid, SKIRTING / 2, out], [length, SKIRTING, 0.012], { collide: false, shadow: false });
        else b.box("matte", TRIM, [out, SKIRTING / 2, mid], [0.012, SKIRTING, length], { collide: false, shadow: false });
      }
    }
  };

  let cursor = wall.from;
  for (const opening of openings) {
    slab(cursor, opening.from, 0, WALL_HEIGHT);
    slab(opening.from, opening.to, 0, opening.bottom);
    slab(opening.from, opening.to, opening.top, WALL_HEIGHT);
    cursor = opening.to;

    const mid = (opening.from + opening.to) / 2;
    const width = opening.to - opening.from;
    const height = opening.top - opening.bottom;
    const cy = (opening.bottom + opening.top) / 2;
    const depth = WALL_THICKNESS + 0.03;
    const frame = 0.05;
    /** A piece of trim: `u` along the wall, `w` through it. */
    const trim = (u: number, y: number, su: number, sy: number, sw: number, w = 0): void => {
      if (x) b.box("matte", TRIM, [u, y, wall.fixed + w], [su, sy, sw], { collide: false });
      else b.box("matte", TRIM, [wall.fixed + w, y, u], [sw, sy, su], { collide: false });
    };
    trim(opening.from + frame / 2, cy, frame, height, depth);
    trim(opening.to - frame / 2, cy, frame, height, depth);
    trim(mid, opening.top - frame / 2, width, frame, depth);
    if (opening.kind === "window") {
      trim(mid, opening.bottom + frame / 2, width, frame, depth);
      // Glazing bars and the pane itself.
      trim(mid, cy, 0.03, height, 0.04);
      trim(mid, cy, width, 0.03, 0.04);
      if (x) b.box("glass", 0xdff3ff, [mid, cy, wall.fixed], [width, height, 0.012], { collide: "obstacle" });
      else b.box("glass", 0xdff3ff, [wall.fixed, cy, mid], [0.012, height, width], { collide: "obstacle" });
      // The sill: somewhere to sit and watch the birds.
      const reach = opening.sill ?? 0.16;
      const sillDepth = Math.abs(reach) + half;
      const centre = wall.fixed + Math.sign(reach) * (sillDepth / 2);
      if (x) b.box("wood", 0xe9e2d4, [mid, opening.bottom - 0.02, centre], [width + 0.08, 0.04, sillDepth], { round: 0.008, grain: "x" });
      else b.box("wood", 0xe9e2d4, [centre, opening.bottom - 0.02, mid], [sillDepth, 0.04, width + 0.08], { round: 0.008, grain: "z" });
    }
  }
  slab(cursor, wall.to, 0, WALL_HEIGHT);
}

export interface FloorSpec {
  readonly kind: "planks" | "tile" | "pile";
  readonly tint: number;
  readonly min: readonly [number, number];
  readonly max: readonly [number, number];
  readonly grain?: "x" | "z";
}

export function buildFloor(b: Builder, floor: FloorSpec): void {
  const width = floor.max[0] - floor.min[0];
  const depth = floor.max[1] - floor.min[1];
  b.box(floor.kind, floor.tint, [(floor.min[0] + floor.max[0]) / 2, -0.06, (floor.min[1] + floor.max[1]) / 2], [width, 0.12, depth], {
    grain: floor.grain ?? (width > depth ? "x" : "z"),
  });
}

export function buildCeiling(b: Builder, min: readonly [number, number], max: readonly [number, number]): void {
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  b.box("plaster", 0xfbf8f1, [(min[0] + max[0]) / 2, WALL_HEIGHT + 0.06, (min[1] + max[1]) / 2], [width, 0.12, depth], { collide: "obstacle" });
}

/** The world outside the windows: lawn, a hedge and a fence, far enough away to give some parallax. */
export function buildOutside(b: Builder, min: readonly [number, number], max: readonly [number, number]): void {
  const margin = 14;
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[1] + max[1]) / 2;
  b.box("matte", 0x7f9b62, [cx, -0.14, cz], [max[0] - min[0] + margin * 2, 0.04, max[1] - min[1] + margin * 2], { collide: false, shadow: false });
  const hedge = 0x4f7046;
  const fence = 0xb9a78c;
  b.box("matte", hedge, [cx, 0.6, min[1] - 4.2], [max[0] - min[0] + 10, 1.3, 0.9], { collide: false, round: 0.2 });
  b.box("matte", hedge, [min[0] - 4.6, 0.6, cz], [0.9, 1.3, max[1] - min[1] + 10], { collide: false, round: 0.2 });
  b.box("matte", fence, [cx, 0.85, max[1] + 5], [max[0] - min[0] + 12, 1.7, 0.08], { collide: false });
  b.box("matte", fence, [max[0] + 5, 0.85, cz], [0.08, 1.7, max[1] - min[1] + 12], { collide: false });
  // A couple of trees: trunks and blobby crowns.
  const tree = (x: number, z: number, height: number): void => {
    b.cylinder("matte", 0x6b5140, [x, height / 2, z], 0.14, height, { collide: false, segments: 8 });
    const crown = new THREE.IcosahedronGeometry(1.25, 1);
    b.shape("matte", 0x5d8450, crown, new THREE.Matrix4().makeTranslation(x, height + 0.7, z));
    b.shape("matte", 0x6a935a, new THREE.IcosahedronGeometry(0.85, 1), new THREE.Matrix4().makeTranslation(x + 0.7, height + 0.2, z + 0.4));
  };
  tree(min[0] - 2.6, min[1] - 2.8, 2.2);
  tree(cx + 1.4, min[1] - 3.3, 2.6);
  tree(max[0] + 2.8, cz + 1.2, 2.4);
  tree(cx - 2.2, max[1] + 3.4, 2.5);
}
