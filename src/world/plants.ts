import * as THREE from "three";
import { Random } from "../core/math";
import type { Builder } from "./builder";
import type { LeafKind, Sprig } from "./greenery";

/**
 * Trees, hedges, bushes and flowers.
 *
 * What there is to bump into or climb is a trunk or a box, the same as it
 * always was. The rest is for show: boughs, a dark heart to the crown so
 * that the sky does not come straight through it, and leaves (`greenery.ts`)
 * all over the outside.
 */

type Corner = readonly [number, number];
const matrix = new THREE.Matrix4();

/** A limb: a tapering tube along a bent line. */
export function limb(points: readonly THREE.Vector3[], from: number, to: number, sides = 9, steps = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points as THREE.Vector3[]);
  const tube = new THREE.TubeGeometry(curve, steps, 1, sides, false);
  const at = tube.getAttribute("position");
  const uv = tube.getAttribute("uv");
  const long = curve.getLength();
  const middle = new THREE.Vector3();
  const here = new THREE.Vector3();
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    curve.getPointAt(t, middle);
    const girth = from + (to - from) * t;
    for (let side = 0; side <= sides; side += 1) {
      const index = step * (sides + 1) + side;
      here.fromBufferAttribute(at, index).sub(middle).multiplyScalar(girth * (1 + 0.07 * Math.sin(side * 2.1 + step * 0.7))).add(middle);
      at.setXYZ(index, here.x, here.y, here.z);
      // Bark runs the way the limb does: once round for every eighty centimetres, and no less than once.
      uv.setXY(index, (t * long) / 0.8, (side / sides) * Math.max(1, Math.round((from * 6.28) / 0.8)));
    }
  }
  tube.computeVertexNormals();
  return tube;
}

interface Clump {
  readonly at: THREE.Vector3;
  readonly radius: number;
}

/** Leaves all over the outside of some round clumps that run into each other, and a dark heart inside each. */
function crown(b: Builder, random: Random, clumps: readonly Clump[], kind: LeafKind, tint: number, size: number, each: number, heart: number): void {
  const middle = new THREE.Vector3();
  for (const clump of clumps) middle.addScaledVector(clump.at, 1 / clumps.length);
  let low = Infinity;
  let high = -Infinity;
  for (const clump of clumps) {
    low = Math.min(low, clump.at.y - clump.radius);
    high = Math.max(high, clump.at.y + clump.radius);
  }
  const sprigs: Sprig[] = [];
  const way = new THREE.Vector3();
  for (const clump of clumps) {
    const count = Math.round(((clump.radius * clump.radius) / (size * size)) * each);
    for (let index = 0; index < count; index += 1) {
      const y = 1 - (2 * (index + 0.5)) / count;
      const across = Math.sqrt(1 - y * y);
      const angle = index * 2.39996 + random.next() * 0.6;
      way.set(Math.cos(angle) * across, y, Math.sin(angle) * across);
      const at = clump.at.clone().addScaledVector(way, clump.radius * random.range(0.74, 1.06));
      // Buried in the next clump it would never be seen.
      if (clumps.some((other) => other !== clump && at.distanceTo(other.at) < other.radius * 0.7)) continue;
      const out = at.clone().sub(middle).normalize().multiplyScalar(0.55).addScaledVector(way, 0.65).normalize();
      const up = (at.y - low) / (high - low);
      sprigs.push({ kind, at, out, size: size * random.range(0.8, 1.25), tint, light: Math.min(1, Math.max(0, 0.18 + up * 0.72 + way.y * 0.18 + random.signed() * 0.1)) });
    }
    matrix.makeScale(1, 0.92, 1).setPosition(clump.at);
    b.shape("matte", heart, new THREE.IcosahedronGeometry(clump.radius * 0.6, 2), matrix.clone());
  }
  b.leaves(sprigs);
}

export interface TreeLook {
  readonly bark?: number;
  readonly leaf?: number;
  readonly heart?: number;
}

/** A broad-leaved tree: a trunk that leans a little, boughs, and a crown of several clumps. In the world's frame. */
export function broadTree(b: Builder, x: number, z: number, height: number, girth: number, near: boolean, look: TreeLook = {}): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const random = new Random(Math.round(x * 131 + z * 977 + 5000));
  const bark = look.bark ?? 0x7a6350;
  const leaf = look.leaf ?? 0x6f9a4c;
  const spread = girth * 8.5;
  const lean = random.signed() * girth * 0.5;
  const top = height + spread * 0.45;
  b.shape("bark", bark, limb([
    new THREE.Vector3(x, -0.05, z),
    new THREE.Vector3(x + lean * 0.2, height * 0.35, z),
    new THREE.Vector3(x - lean * 0.2, height * 0.75, z + lean * 0.2),
    new THREE.Vector3(x + lean, top, z + lean * 0.4),
  ], girth * 1.04, girth * 0.4, near ? 16 : 7, near ? 14 : 5), new THREE.Matrix4());
  // Roots, where it goes into the ground.
  if (near) {
    for (let index = 0; index < 6; index += 1) {
      const angle = index * 1.05 + random.next() * 0.5;
      const far = girth * random.range(1.7, 2.4);
      b.shape("bark", bark, limb([
        new THREE.Vector3(x + Math.cos(angle) * girth * 0.4, girth * 1.5, z + Math.sin(angle) * girth * 0.4),
        new THREE.Vector3(x + Math.cos(angle) * girth * 1.0, girth * 0.35, z + Math.sin(angle) * girth * 1.0),
        new THREE.Vector3(x + Math.cos(angle) * far, -girth * 0.3, z + Math.sin(angle) * far),
      ], girth * 0.42, girth * 0.16, 7, 6), new THREE.Matrix4());
    }
  }
  const clumps: Clump[] = [{ at: new THREE.Vector3(x + lean, height + spread * 0.68, z + lean * 0.4), radius: spread * 0.72 }];
  const boughs = near ? 7 : 5;
  for (let index = 0; index < boughs; index += 1) {
    const angle = (index / boughs) * Math.PI * 2 + random.next() * 0.5;
    const far = spread * random.range(0.5, 0.78);
    const from = height * random.range(0.8, 0.97);
    const end = new THREE.Vector3(x + Math.cos(angle) * far, height + spread * random.range(0.12, 0.62), z + Math.sin(angle) * far);
    b.shape("bark", bark, limb([
      new THREE.Vector3(x, from, z),
      new THREE.Vector3(x + Math.cos(angle) * far * 0.45, from + (end.y - from) * 0.35, z + Math.sin(angle) * far * 0.45),
      end,
    ], girth * 0.45, girth * 0.1, near ? 8 : 5, near ? 7 : 4), new THREE.Matrix4());
    clumps.push({ at: end, radius: spread * random.range(0.38, 0.54) });
  }
  crown(b, random, clumps, "broad", leaf, near ? spread * 0.17 + 0.05 : spread * 0.3, near ? 21 : 15, look.heart ?? 0x46603a);
}

/** A fir: a straight stem and tiers of drooping branches, wide at the bottom. In the world's frame. */
export function fir(b: Builder, x: number, z: number, ground: number, height: number, spread: number, near: boolean, look: TreeLook = {}): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const random = new Random(Math.round(x * 211 + z * 733 + 9000));
  const girth = height * 0.022 + 0.03;
  b.shape("bark", look.bark ?? 0x6a5444, limb([new THREE.Vector3(x, ground - 0.1, z), new THREE.Vector3(x + random.signed() * 0.05, ground + height * 0.5, z), new THREE.Vector3(x, ground + height * 0.95, z)], girth, 0.008, near ? 12 : 6, near ? 10 : 4), new THREE.Matrix4());
  // High enough on the ones that are among things for a cat, and whoever is watching it, to go in underneath.
  const bare = near ? Math.max(1.15, height * 0.2) : height * 0.08;
  // The dark inside of it.
  const inside = new THREE.ConeGeometry(spread * 0.5, height * 0.8, 9, 1, true);
  b.shape("matte", look.heart ?? 0x24341f, inside, matrix.makeTranslation(x, ground + bare + height * 0.42, z).clone());
  const tiers = Math.round((height - bare) / (near ? 0.2 : 0.4));
  const sprigs: Sprig[] = [];
  const tint = look.leaf ?? 0x4f7446;
  for (let tier = 0; tier < tiers; tier += 1) {
    const up = tier / tiers;
    const y = ground + bare + (height - bare) * up;
    const reach = spread * (1 - up) ** 0.85 * random.range(0.86, 1.1) + 0.06;
    const size = near ? 0.46 : 0.85;
    const around = Math.max(4, Math.round((reach * 6.28) / (size * 0.42)));
    const turn = random.next() * 6;
    for (let index = 0; index < around; index += 1) {
      const angle = turn + (index / around) * Math.PI * 2 + random.signed() * 0.12;
      const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      for (let along = reach - size * 0.3; along > spread * 0.12; along -= size * 0.62) {
        const at = new THREE.Vector3(x + out.x * along, y - along * 0.24 + random.signed() * 0.05, z + out.z * along);
        const lit = new THREE.Vector3(out.x * 0.75, 0.62, out.z * 0.75).normalize();
        sprigs.push({ kind: "needle", at, out: lit, size: size * random.range(0.85, 1.15), tint, light: Math.min(1, 0.2 + 0.55 * (along / reach) + 0.25 * up + random.signed() * 0.08) });
      }
    }
  }
  b.leaves(sprigs);
}

/** Leaves over the faces of a box, as a clipped hedge has them, with a dark box inside. In the world's frame. */
export function clipped(b: Builder, min: readonly [number, number, number], max: readonly [number, number, number], tint: number, size = 0.17, thick = 135): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const random = new Random(Math.round(min[0] * 87 + min[2] * 501 + 3000));
  const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] as const;
  const span = [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as const;
  const inset = 0.07;
  b.box("turf", 0x456035, mid, [span[0] - inset, span[1] - inset, span[2] - inset], { collide: false, round: 0.05 });
  const sprigs: Sprig[] = [];
  const tall = span[1];
  for (const [axis, side] of [[0, -1], [0, 1], [2, -1], [2, 1], [1, 1]] as const) {
    const [p, q] = axis === 0 ? [2, 1] : axis === 2 ? [0, 1] : [0, 2];
    const count = Math.round((span[p] as number) * (span[q] as number) * thick);
    for (let index = 0; index < count; index += 1) {
      const at: [number, number, number] = [mid[0], mid[1], mid[2]];
      at[p] = min[p]! + random.next() * (span[p] as number);
      at[q] = min[q]! + random.next() * (span[q] as number);
      at[axis] = (side > 0 ? (max[axis] as number) : (min[axis] as number)) - side * random.range(0.0, 0.06);
      const out = new THREE.Vector3((at[0] - mid[0]) / span[0], ((at[1] - mid[1]) / span[1]) * 0.8 + 0.1, (at[2] - mid[2]) / span[2]).multiplyScalar(0.7);
      out.setComponent(axis, out.getComponent(axis) + side);
      const up = (at[1] - min[1]) / tall;
      sprigs.push({ kind: "small", at: new THREE.Vector3(...at), out: out.normalize(), size: size * random.range(0.75, 1.35), tint, light: Math.min(1, 0.22 + up * 0.62 + (axis === 1 ? 0.15 : 0) + random.signed() * 0.1) });
    }
  }
  b.leaves(sprigs);
}

/** A round bush, or a low plant: leaves over a squashed ball stood on the ground. In the world's frame. */
export function bush(b: Builder, x: number, y: number, z: number, radius: number, height: number, tint: number, kind: LeafKind = "small", size = 0.14): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const random = new Random(Math.round(x * 379 + z * 811 + 7000));
  const sprigs: Sprig[] = [];
  const count = Math.max(10, Math.round((radius * (radius + height) * 6.5) / (size * size)));
  for (let index = 0; index < count; index += 1) {
    const up = (index + 0.5) / count;
    const across = Math.sqrt(1 - up * up);
    const angle = index * 2.39996;
    const wobble = random.range(0.78, 1.08) * (1 + 0.14 * Math.sin(angle * 3 + x * 5));
    const out = new THREE.Vector3(Math.cos(angle) * across, up * 0.9 + 0.1, Math.sin(angle) * across).normalize();
    sprigs.push({ kind, at: new THREE.Vector3(x + Math.cos(angle) * across * radius * wobble, y + up * height * wobble, z + Math.sin(angle) * across * radius * wobble), out, size: size * random.range(0.8, 1.25), tint, light: Math.min(1, 0.2 + up * 0.75 + random.signed() * 0.1) });
  }
  if (radius > 0.12) b.shape("matte", 0x48623a, new THREE.IcosahedronGeometry(1, 1), matrix.makeScale(radius * 0.8, height * 0.82, radius * 0.8).setPosition(x, y, z).clone());
  b.leaves(sprigs);
}

/** The head of a flower, facing up, about a unit across: petals in one or two rounds, and an eye. */
function bloom(b: Builder, at: THREE.Matrix4, petals: number, tint: number, eye: number, cup: number): void {
  const points: number[] = [];
  for (const [round, reach] of [[0, 0.5], [0.5, 0.36]] as const) {
    for (let petal = 0; petal < petals; petal += 1) {
      const angle = ((petal + round) / petals) * Math.PI * 2;
      const half = (Math.PI / petals) * 1.12;
      const lift = cup * (round ? 1.5 : 1);
      const corner = (a: number, far: number, up: number): readonly [number, number, number] => [Math.cos(a) * far, up, Math.sin(a) * far];
      const root = corner(angle, 0.05, round * 0.06);
      const left = corner(angle - half, reach * 0.72, lift * 0.6 + round * 0.08);
      const tip = corner(angle, reach, lift + round * 0.08);
      const right = corner(angle + half, reach * 0.72, lift * 0.6 + round * 0.08);
      points.push(...root, ...tip, ...left, ...root, ...right, ...tip);
      // And the back of it.
      points.push(...root, ...left, ...tip, ...root, ...tip, ...right);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  b.shape("matte", tint, geometry, at);
  b.shape("matte", eye, new THREE.SphereGeometry(0.12, 7, 5), at.clone().multiply(new THREE.Matrix4().makeScale(1, 0.6, 1).setPosition(0, 0.05, 0)), false);
}

const BLOOMS = [
  { tint: 0xe9b93c, eye: 0x8a5a2a, petals: 9, cup: 0.02, size: 0.085, tall: 0.42 },
  { tint: 0xd9473f, eye: 0x2c1a14, petals: 5, cup: 0.24, size: 0.075, tall: 0.34 },
  { tint: 0xf6f2ea, eye: 0xe3a72a, petals: 11, cup: 0.0, size: 0.07, tall: 0.38 },
  { tint: 0xb78ad6, eye: 0xe3c04a, petals: 7, cup: 0.1, size: 0.06, tall: 0.3 },
  { tint: 0xe98aa0, eye: 0x9a3a4a, petals: 6, cup: 0.3, size: 0.09, tall: 0.46 },
  { tint: 0xe98a4a, eye: 0x7a3a1a, petals: 8, cup: 0.06, size: 0.07, tall: 0.26 },
] as const;

/** One flower on its stem, with a leaf or two. In the world's frame. */
export function flower(b: Builder, random: Random, x: number, y: number, z: number, kind: number, scale = 1): void {
  if (!b.visual) return;
  const look = BLOOMS[kind % BLOOMS.length] as (typeof BLOOMS)[number];
  const tall = look.tall * random.range(0.75, 1.2) * scale;
  const lean = new THREE.Vector3(random.signed() * 0.18, 1, random.signed() * 0.18).normalize();
  const top = new THREE.Vector3(x, y, z).addScaledVector(lean, tall);
  b.shape("matte", 0x5f8a45, limb([new THREE.Vector3(x, y, z), new THREE.Vector3(x + lean.x * tall * 0.2, y + tall * 0.5, z + lean.z * tall * 0.2), top], 0.0045, 0.003, 4, 3), new THREE.Matrix4(), false);
  const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean.clone().add(new THREE.Vector3(random.signed() * 0.5, 0, random.signed() * 0.5)).normalize());
  const size = look.size * random.range(0.85, 1.25) * scale;
  bloom(b, new THREE.Matrix4().compose(top, tilt, new THREE.Vector3(size, size, size)), look.petals, look.tint, look.eye, look.cup);
}

/** Things growing in a bed: drifts of flowers of a kind, with leafy plants between them. */
export function planting(b: Builder, min: Corner, max: Corner, top: number, seed = 1): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  const random = new Random(seed * 7919 + 13);
  const width = max[0] - min[0];
  const depth = max[1] - min[1];
  const drifts = Math.max(2, Math.round(width * depth * 1.6));
  const greens = [0x6a9a4a, 0x7fa85a, 0x5a8a56, 0x86a06a] as const;
  for (let drift = 0; drift < drifts; drift += 1) {
    const cx = min[0] + 0.15 + random.next() * Math.max(0.01, width - 0.3);
    const cz = min[1] + 0.15 + random.next() * Math.max(0.01, depth - 0.3);
    const kind = Math.floor(random.next() * BLOOMS.length);
    const many = 4 + Math.floor(random.next() * 5);
    for (let index = 0; index < many; index += 1) {
      const x = Math.min(max[0] - 0.07, Math.max(min[0] + 0.07, cx + random.signed() * 0.26));
      const z = Math.min(max[1] - 0.07, Math.max(min[1] + 0.07, cz + random.signed() * 0.26));
      flower(b, random, x, top, z, kind);
    }
    bush(b, cx, top, cz, random.range(0.14, 0.24), random.range(0.12, 0.24), greens[drift % greens.length] as number, "small", 0.1);
  }
}
