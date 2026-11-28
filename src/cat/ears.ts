import * as THREE from "three";
import { smoothstep } from "../core/math";
import type { BodyAttributes } from "../creature/body-builder";
import { computeNormals } from "../creature/surface-nets";
import type { CatAnatomy } from "./anatomy";
import type { CatCoat } from "./coat";

/**
 * Ear shells.
 *
 * A pinna is a 2 mm sheet, far thinner than the body's sample grid, so the
 * ears are lofted directly: a cupped, lens-sectioned leaf rooted inside the
 * skull. They share the body's vertex layout and are merged into it, so they
 * are skinned by the same skeleton and grow fur from the same shells.
 */

const ROWS = 16;
const RING = 20;

export function buildEar(anatomy: CatAnatomy, coat: CatCoat, side: 1 | -1): BodyAttributes {
  const s = side > 0 ? "L" : "R";
  const base = new THREE.Vector3().fromArray(anatomy.landmarks.earBase[s]);
  const tip = new THREE.Vector3().fromArray(anatomy.landmarks.earTip[s]);
  const height = base.distanceTo(tip);
  const up = tip.clone().sub(base).normalize();
  // The bowl faces forwards and a little outwards.
  const facing = new THREE.Vector3(0.52 * side, 0.02, 0.85);
  facing.addScaledVector(up, -facing.dot(up)).normalize();
  const across = new THREE.Vector3().crossVectors(up, facing).normalize();

  const baseWidth = height * 0.98;
  const fluff = anatomy.build.fluff;
  const headBone = anatomy.boneIndex.get("head") as number;
  const earBone = anatomy.boneIndex.get(`ear.${s}`) as number;
  const tipBone = anatomy.boneIndex.get(`earTip.${s}`) as number;

  const vertexCount = (ROWS + 1) * RING;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const fur = new Float32Array(vertexCount * 4);
  const skinIndex0 = new Uint16Array(vertexCount * 4);
  const skinWeight0 = new Float32Array(vertexCount * 4);
  const skinIndex1 = new Uint16Array(vertexCount * 4);
  const skinWeight1 = new Float32Array(vertexCount * 4);
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const frontFlags = new Uint8Array(vertexCount);
  const hairAmount = new Float32Array(vertexCount);

  for (let row = 0; row <= ROWS; row += 1) {
    // Start below the skin so the root is buried in the skull.
    const v = -0.16 + (1.16 * row) / ROWS;
    const vc = Math.max(0, v);
    // A triangle with slightly convex sides and a rounded tip.
    const width = baseWidth * Math.sqrt(Math.max(0, 1 - Math.pow(vc, 1.45))) * (1 - 0.38 * vc) * (v < 0 ? 1 + v * 0.6 : 1);
    const cup = height * 0.2 * Math.pow(1 - vc, 0.75);
    const lean = -height * 0.07 * vc * vc;
    const thickness = (0.0034 - 0.0018 * vc) * (0.8 + 0.2 * fluff);
    // The medial edge stands nearly upright while the outer edge slants in.
    const skew = -side * baseWidth * 0.11 * vc;
    for (let ring = 0; ring < RING; ring += 1) {
      const theta = (ring / RING) * Math.PI * 2;
      const u = 0.5 + 0.5 * Math.cos(theta);
      const faceSign = Math.sin(theta);
      const offset = (u - 0.5) * width + skew;
      const bowl = -cup * (1 - (2 * u - 1) * (2 * u - 1)) + lean;
      point.copy(base)
        .addScaledVector(up, v * height)
        .addScaledVector(across, offset)
        .addScaledVector(facing, bowl + faceSign * thickness * 0.5);
      const index = row * RING + ring;
      positions[index * 3] = point.x;
      positions[index * 3 + 1] = point.y;
      positions[index * 3 + 2] = point.z;

      const front = faceSign > 0.15;
      frontFlags[index] = front ? 1 : 0;
      // `u` runs lateral-to-medial on the left ear; flip so 0 is always medial.
      const medialU = side > 0 ? 1 - u : u;
      const hair = coat.earColor(medialU, vc, front, side, color);
      hairAmount[index] = hair;
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;

      const tipWeight = smoothstep(0.38, 0.95, v);
      const headWeight = 1 - smoothstep(-0.02, 0.22, v);
      const earWeight = Math.max(0, 1 - tipWeight - headWeight);
      skinIndex0[index * 4] = headBone;
      skinIndex0[index * 4 + 1] = earBone;
      skinIndex0[index * 4 + 2] = tipBone;
      skinWeight0[index * 4] = headWeight;
      skinWeight0[index * 4 + 1] = earWeight;
      skinWeight0[index * 4 + 2] = tipWeight;
    }
  }

  const indices: number[] = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let ring = 0; ring < RING; ring += 1) {
      const a = row * RING + ring;
      const b = row * RING + ((ring + 1) % RING);
      const c = (row + 1) * RING + ((ring + 1) % RING);
      const d = (row + 1) * RING + ring;
      indices.push(a, b, c, a, c, d);
    }
  }
  let indexArray = new Uint32Array(indices);
  let normals = computeNormals(positions, indexArray);
  // Make sure the concave face really is the one looking along `facing`.
  const probe = (ROWS >> 1) * RING + (RING >> 2);
  const probeDot = (normals[probe * 3] as number) * facing.x + (normals[probe * 3 + 1] as number) * facing.y
    + (normals[probe * 3 + 2] as number) * facing.z;
  if (probeDot < 0) {
    for (let index = 0; index < indices.length; index += 3) {
      const swap = indices[index + 1] as number;
      indices[index + 1] = indices[index + 2] as number;
      indices[index + 2] = swap;
    }
    indexArray = new Uint32Array(indices);
    normals = computeNormals(positions, indexArray);
  }

  for (let index = 0; index < vertexCount; index += 1) {
    const row = Math.floor(index / RING);
    const v = -0.16 + (1.16 * row) / ROWS;
    const nx = normals[index * 3] as number;
    const ny = normals[index * 3 + 1] as number;
    const nz = normals[index * 3 + 2] as number;
    // Hair lies towards the tip.
    const lean = 0.62;
    let dx = nx * (1 - lean) + up.x * lean;
    let dy = ny * (1 - lean) + up.y * lean;
    let dz = nz * (1 - lean) + up.z * lean;
    const length = Math.hypot(dx, dy, dz) || 1;
    dx /= length;
    dy /= length;
    dz /= length;
    fur[index * 4] = dx;
    fur[index * 4 + 1] = dy;
    fur[index * 4 + 2] = dz;
    const rooted = 1 - smoothstep(-0.02, 0.2, v);
    const shell = frontFlags[index] ? (hairAmount[index] as number) * 0.0065 : 0.0034;
    fur[index * 4 + 3] = (shell * (1 - rooted) + 0.0075 * rooted) * fluff;
  }

  return { positions, normals, indices: indexArray, vertexCount, skinIndex0, skinWeight0, skinIndex1, skinWeight1, colors, fur };
}
