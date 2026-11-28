import * as THREE from "three";
import { Random } from "../core/math";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import type { CatAnatomy } from "./anatomy";

/**
 * Whiskers: tapered filaments rooted in the whisker pads and brows.
 *
 * Each is a cantilever. The root is rigid with the head; the rest bends with
 * a single shared sway vector (head-local, set by the soft-tissue simulation)
 * scaled by the square of the distance along the hair, so a head shake makes
 * the tips trail and spring back.
 */

const SEGMENTS = 7;
const SIDES = 3;

export class CatWhiskers {
  readonly mesh: THREE.Mesh;
  /** Head-local tip displacement in metres for a whisker of unit length. */
  readonly sway = new THREE.Vector3();
  /** 0 relaxed along the cheeks, 1 fanned forward (curious / hunting). */
  private fan = { value: 0 };

  constructor(skeleton: CreatureSkeleton, anatomy: CatAnatomy) {
    const random = new Random(41);
    const positions: number[] = [];
    const along: number[] = [];
    const tangents: number[] = [];
    const sides: number[] = [];
    const indices: number[] = [];
    const headRest = skeleton.rest("head");

    const addWhisker = (root: THREE.Vector3, direction: THREE.Vector3, length: number, droop: number, side: number): void => {
      const start = positions.length / 3;
      const dir = direction.clone().normalize();
      // Any vector perpendicular to the hair, to build its tiny cross-section.
      const perpA = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      const perpB = new THREE.Vector3().crossVectors(dir, perpA);
      for (let segment = 0; segment <= SEGMENTS; segment += 1) {
        const t = segment / SEGMENTS;
        const radius = 0.00042 * (1 - t * 0.86);
        // Natural curve: sweeping back and sagging towards the tip.
        const centre = root.clone()
          .addScaledVector(dir, length * t)
          .add(new THREE.Vector3(0, -droop * length * t * t, -0.16 * length * t * t));
        for (let corner = 0; corner < SIDES; corner += 1) {
          const angle = (corner / SIDES) * Math.PI * 2;
          const p = centre.clone()
            .addScaledVector(perpA, Math.cos(angle) * radius)
            .addScaledVector(perpB, Math.sin(angle) * radius);
          positions.push(p.x, p.y, p.z);
          along.push(t * length);
          tangents.push(dir.x, dir.y, dir.z);
          sides.push(side);
        }
      }
      for (let segment = 0; segment < SEGMENTS; segment += 1) {
        for (let corner = 0; corner < SIDES; corner += 1) {
          const a = start + segment * SIDES + corner;
          const b = start + segment * SIDES + ((corner + 1) % SIDES);
          const c = a + SIDES;
          const d = b + SIDES;
          indices.push(a, b, d, a, d, c);
        }
      }
    };

    for (const side of [1, -1]) {
      const key = side > 0 ? "L" : "R";
      const pad = new THREE.Vector3().fromArray(anatomy.landmarks.whiskerRoot[key]).sub(headRest);
      // Four rows of three on each whisker pad.
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 3; column += 1) {
          const root = pad.clone().add(new THREE.Vector3(
            side * (column * 0.0034 + random.range(-0.0008, 0.0008)),
            0.0052 - row * 0.0036 + random.range(-0.0006, 0.0006),
            -column * 0.0046,
          ));
          const direction = new THREE.Vector3(
            side * 1,
            0.22 - row * 0.17 + random.range(-0.05, 0.05),
            0.16 - column * 0.1 + random.range(-0.05, 0.05),
          );
          addWhisker(root, direction, 0.05 + column * 0.012 + random.range(-0.006, 0.008), 0.1 + row * 0.03, side);
        }
      }
      // Brow whiskers above each eye.
      const eye = new THREE.Vector3().fromArray(anatomy.landmarks.eye[key]).sub(headRest);
      for (let index = 0; index < 3; index += 1) {
        const root = eye.clone().add(new THREE.Vector3(side * (0.002 + index * 0.004), 0.0155, 0.004 - index * 0.002));
        addWhisker(root, new THREE.Vector3(side * (0.35 + index * 0.22), 1, 0.28), 0.03 + random.range(-0.004, 0.006), -0.04, side);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("whiskerAlong", new THREE.Float32BufferAttribute(along, 1));
    geometry.setAttribute("whiskerTangent", new THREE.Float32BufferAttribute(tangents, 3));
    geometry.setAttribute("whiskerSide", new THREE.Float32BufferAttribute(sides, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: 0xf7f3ea,
      roughness: 0.5,
      emissive: 0x8a857c,
      emissiveIntensity: 0.6,
    });
    const swayUniform = { value: this.sway };
    const fanUniform = this.fan;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.whiskerSway = swayUniform;
      shader.uniforms.whiskerFan = fanUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
attribute float whiskerAlong;
attribute vec3 whiskerTangent;
attribute float whiskerSide;
uniform vec3 whiskerSway;
uniform float whiskerFan;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
	float whiskerBend = whiskerAlong * whiskerAlong * 260.0;
	transformed += whiskerSway * whiskerBend;
	// Fanning swings every hair forward about its root.
	transformed += vec3( -whiskerSide * 0.35, 0.0, 1.0 ) * ( whiskerAlong * whiskerFan * 0.55 );`);
    };
    material.customProgramCacheKey = () => "cat-whiskers";

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = "whiskers";
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    skeleton.bone("head").add(this.mesh);
  }

  setFan(value: number): void {
    this.fan.value = value;
  }
}
