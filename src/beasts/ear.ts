import * as THREE from "three";
import { clamp01, lerp, smoothstep } from "../core/math";
import type { BodyAttributes } from "../creature/body-builder";
import { computeNormals } from "../creature/surface-nets";
import type { EarPlan } from "./plan";

/**
 * An ear: a cupped leaf with two sides to it, rooted in the skull. It is far
 * thinner than anything the skin could be grown at, so it is laid out directly
 * and then joined to the rest, fur and all. One that folds is bent over a
 * crease part of the way up, which is all the difference there is between a
 * terrier's ear and a fox's.
 */

const ROWS = 14;
const RING = 16;

export function buildBeastEar(plan: EarPlan, side: 1 | -1, bones: ReadonlyMap<string, number>): BodyAttributes {
  const root = new THREE.Vector3(plan.at[0] * side, plan.at[1], plan.at[2]);
  const up = new THREE.Vector3(plan.up[0] * side, plan.up[1], plan.up[2]).normalize();
  const facing = new THREE.Vector3(plan.facing[0] * side, plan.facing[1], plan.facing[2]);
  facing.addScaledVector(up, -facing.dot(up)).normalize();
  const across = new THREE.Vector3().crossVectors(up, facing).normalize();
  const count = (ROWS + 1) * RING;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const fur = new Float32Array(count * 4);
  const skinIndex0 = new Uint16Array(count * 4);
  const skinWeight0 = new Float32Array(count * 4);
  const inside = new THREE.Color(plan.inside);
  const outside = new THREE.Color(plan.outside);
  const tip = plan.tip === undefined ? null : new THREE.Color(plan.tip);
  const head = bones.get("head") as number;
  const ear = bones.get(side > 0 ? "ear.L" : "ear.R") as number;
  const middle = root.clone();
  const direction = up.clone();
  const front = facing.clone();
  const point = new THREE.Vector3();
  const colour = new THREE.Color();
  const lies: THREE.Vector3[] = [];
  const fold = plan.fold ?? 0;
  for (let row = 0; row <= ROWS; row += 1) {
    const v = -0.14 + (1.14 * row) / ROWS;
    const along = clamp01(v);
    // The bend is spread over the middle third, so that it is a fold in skin and not in paper.
    const angle = fold * smoothstep(0.18, 0.62, along);
    direction.copy(up).multiplyScalar(Math.cos(angle)).addScaledVector(facing, Math.sin(angle));
    front.copy(facing).multiplyScalar(Math.cos(angle)).addScaledVector(up, -Math.sin(angle));
    if (row === 0) middle.addScaledVector(up, v * plan.length);
    else middle.addScaledVector(direction, (1.14 / ROWS) * plan.length);
    lies.push(direction.clone());
    const pointed = Math.sqrt(Math.max(0, 1 - Math.pow(along, 1.5))) * (1 - 0.35 * along);
    const oval = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(along * 1.35 - 0.35), 2.4))) * (0.75 + 0.25 * smoothstep(0, 0.4, along));
    const wide = plan.width * lerp(pointed, oval, plan.round) * (v < 0 ? 1 + v : 1);
    const cup = plan.width * 0.26 * Math.pow(1 - along, 0.6) * (1 - 0.6 * smoothstep(0.2, 0.7, fold * along));
    const thick = plan.width * lerp(0.075, 0.03, along);
    for (let ring = 0; ring < RING; ring += 1) {
      const theta = (ring / RING) * Math.PI * 2;
      const u = Math.cos(theta);
      const face = Math.sin(theta);
      const index = row * RING + ring;
      point.copy(middle).addScaledVector(across, u * wide * 0.5).addScaledVector(front, -cup * (1 - u * u) + face * thick * 0.5);
      point.toArray(positions, index * 3);
      const inner = face > 0.12;
      colour.copy(inner ? inside : outside);
      // Paler hair stands along the edge of the bowl and closes over the bottom of it.
      if (inner) colour.lerp(outside, 0.35 * smoothstep(0.75, 1, Math.abs(u)));
      if (tip) colour.lerp(tip, smoothstep(0.72, 0.9, along) * (plan.round > 0.8 ? smoothstep(0.9, 1, along) : 1));
      colour.toArray(colors, index * 3);
      const stays = 1 - smoothstep(-0.05, 0.2, v);
      skinIndex0[index * 4] = head;
      skinIndex0[index * 4 + 1] = ear;
      skinWeight0[index * 4] = stays;
      skinWeight0[index * 4 + 1] = 1 - stays;
      fur[index * 4 + 3] = (plan.fur ?? 0) * (inner ? 0.35 + 1.1 * smoothstep(0.6, 0.95, Math.abs(u)) * (1 - along) : 1);
    }
  }
  const indices = new Uint32Array(ROWS * RING * 6);
  let n = 0;
  for (let row = 0; row < ROWS; row += 1) for (let ring = 0; ring < RING; ring += 1) {
    const a = row * RING + ring;
    const b = row * RING + ((ring + 1) % RING);
    // `across` turns with neither side, so the corners go round the same way on both.
    indices.set([a, b, b + RING, a, b + RING, a + RING], n);
    n += 6;
  }
  let normals = computeNormals(positions, indices);
  const probe = (ROWS >> 1) * RING + RING / 4;
  const away = new THREE.Vector3().fromArray(normals, probe * 3);
  const back = new THREE.Vector3().fromArray(positions, probe * 3).sub(new THREE.Vector3().fromArray(positions, (probe + RING / 2) * 3));
  if (away.dot(back) < 0) {
    for (let index = 0; index < indices.length; index += 3) {
      const swap = indices[index + 1] as number;
      indices[index + 1] = indices[index + 2] as number;
      indices[index + 2] = swap;
    }
    normals = computeNormals(positions, indices);
  }
  for (let index = 0; index < count; index += 1) {
    const lie = lies[Math.floor(index / RING)] as THREE.Vector3;
    point.fromArray(normals, index * 3).multiplyScalar(0.45).addScaledVector(lie, 0.55).normalize();
    fur[index * 4] = point.x;
    fur[index * 4 + 1] = point.y;
    fur[index * 4 + 2] = point.z;
  }
  return { positions, normals, indices, vertexCount: count, skinIndex0, skinWeight0, skinIndex1: new Uint16Array(count * 4), skinWeight1: new Float32Array(count * 4), colors, fur };
}
