import type * as THREE from "three";
import type { BodyAttributes } from "./body-builder";
import { underFurShade } from "./fur";

/**
 * Reads the colour of a creature's skin off its built body, at whatever
 * point of the skin is nearest a place.
 *
 * It is for things that are not grown with the skin but have to pass for it
 * where they meet it, such as the gum on a tooth.
 */

/** The colour the skin is drawn in nearest a place in rest space. */
export type SkinColor = (x: number, y: number, z: number, out: THREE.Color) => void;

/**
 * Looks colours up on the skin within `reach` of `centre`. Under fur the
 * skin is as dark as its shader draws it, given how dark it is at the root
 * of the coat.
 */
export function skinColorNear(body: BodyAttributes, centre: readonly [number, number, number], reach: number, rootShade: number): SkinColor {
  const { positions, colors, fur, indices } = body;
  const within = (vertex: number): boolean => {
    const dx = (positions[vertex * 3] as number) - centre[0];
    const dy = (positions[vertex * 3 + 1] as number) - centre[1];
    const dz = (positions[vertex * 3 + 2] as number) - centre[2];
    return dx * dx + dy * dy + dz * dz < reach * reach;
  };
  const near: number[] = [];
  for (let index = 0; index < indices.length; index += 3) {
    const a = indices[index] as number;
    const b = indices[index + 1] as number;
    const c = indices[index + 2] as number;
    if (within(a) && within(b) && within(c)) near.push(a, b, c);
  }
  const shares: [number, number, number] = [0, 0, 0];
  return (x, y, z, out) => {
    let least = Infinity;
    let va = 0;
    let vb = 0;
    let vc = 0;
    let wa = 1;
    let wb = 0;
    let wc = 0;
    for (let index = 0; index < near.length; index += 3) {
      const a = near[index] as number;
      const b = near[index + 1] as number;
      const c = near[index + 2] as number;
      const distance = nearestOnTriangle(positions, a, b, c, x, y, z, shares);
      if (distance >= least) continue;
      least = distance;
      va = a;
      vb = b;
      vc = c;
      [wa, wb, wc] = shares;
    }
    if (least === Infinity) {
      out.setRGB(0, 0, 0);
      return;
    }
    const length = wa * (fur[va * 4 + 3] as number) + wb * (fur[vb * 4 + 3] as number) + wc * (fur[vc * 4 + 3] as number);
    const shade = underFurShade(length, rootShade);
    out.setRGB(
      shade * (wa * (colors[va * 3] as number) + wb * (colors[vb * 3] as number) + wc * (colors[vc * 3] as number)),
      shade * (wa * (colors[va * 3 + 1] as number) + wb * (colors[vb * 3 + 1] as number) + wc * (colors[vc * 3 + 1] as number)),
      shade * (wa * (colors[va * 3 + 2] as number) + wb * (colors[vb * 3 + 2] as number) + wc * (colors[vc * 3 + 2] as number)),
    );
  };
}

/**
 * The point of a triangle nearest a place, given as the share each corner
 * has in it. Returns the square of how far off that point is.
 */
export function nearestOnTriangle(
  positions: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
  x: number,
  y: number,
  z: number,
  out: [number, number, number],
): number {
  const ax = positions[a * 3] as number;
  const ay = positions[a * 3 + 1] as number;
  const az = positions[a * 3 + 2] as number;
  const abx = (positions[b * 3] as number) - ax;
  const aby = (positions[b * 3 + 1] as number) - ay;
  const abz = (positions[b * 3 + 2] as number) - az;
  const acx = (positions[c * 3] as number) - ax;
  const acy = (positions[c * 3 + 1] as number) - ay;
  const acz = (positions[c * 3 + 2] as number) - az;
  const apx = x - ax;
  const apy = y - ay;
  const apz = z - az;
  // The place is nearest one of the corners, or one of the edges, or the
  // face: `v` and `w` are how far along the two edges from the first corner.
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let v: number;
  let w: number;
  if (d1 <= 0 && d2 <= 0) {
    v = 0;
    w = 0;
  } else {
    const bpx = apx - abx;
    const bpy = apy - aby;
    const bpz = apz - abz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = apx - acx;
    const cpy = apy - acy;
    const cpz = apz - acz;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2;
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) {
      v = 1;
      w = 0;
    } else if (d6 >= 0 && d5 <= d6) {
      v = 0;
      w = 1;
    } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      v = d1 / (d1 - d3);
      w = 0;
    } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      v = 0;
      w = d2 / (d2 - d6);
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const sum = va + vb + vc;
      v = vb / sum;
      w = vc / sum;
    }
  }
  out[0] = 1 - v - w;
  out[1] = v;
  out[2] = w;
  const dx = apx - abx * v - acx * w;
  const dy = apy - aby * v - acy * w;
  const dz = apz - abz * v - acz * w;
  return dx * dx + dy * dy + dz * dz;
}
