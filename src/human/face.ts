import * as THREE from "three";
import { smoothstep } from "../core/math";

/**
 * The parts of a face that move, or that shine: eyes, lids, brows and lips.
 * The face they are set in is part of the head.
 */

/** Half as wide as a real eye again: this is a picture of somebody and not a photograph. */
export const EYE = 0.0162;

const colour = new THREE.Color();
const other = new THREE.Color();

function paint(geometry: THREE.BufferGeometry, tone: (x: number, y: number, z: number, out: THREE.Color) => void): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    tone(position.getX(index), position.getY(index), position.getZ(index), colour);
    colour.toArray(colours, index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}

const wet = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });

export function eyeball(iris: number): THREE.Mesh {
  const ball = new THREE.SphereGeometry(1, 40, 30);
  ball.rotateX(Math.PI / 2);
  paint(ball, (x, y, z, out) => {
    const away = z > 0 ? Math.hypot(x, y) : 1;
    // White, and a little pink into the corners.
    out.setHex(0xece6de).lerp(other.setHex(0xd9a898), 0.5 * smoothstep(0.55, 0.95, Math.abs(x)));
    // In the shade of the lid along the top.
    out.multiplyScalar(1 - 0.45 * smoothstep(0.1, 0.6, y));
    const inside = smoothstep(0.57, 0.52, away);
    other.setHex(iris).multiplyScalar((0.7 + 0.75 * smoothstep(0.3, -0.45, y)) * (1 - 0.6 * smoothstep(0.42, 0.55, away)));
    out.lerp(other, inside);
    out.lerp(other.setHex(0x070505), smoothstep(0.275, 0.235, away));
  });
  ball.scale(EYE, EYE, EYE);
  const mesh = new THREE.Mesh(ball, wet);
  return mesh;
}

/** A quarter of a shell over the front of the eye: skin, with the lashes along the edge of it. Turned over it is the lower lid. */
export function eyelid(skin: THREE.Color, lashes: number): THREE.Mesh {
  const lid = new THREE.SphereGeometry(EYE * 1.07, 28, 12, 0, Math.PI, 0, Math.PI / 2);
  paint(lid, (_x, y, _z, out) => {
    out.copy(skin).multiplyScalar(0.93);
    out.lerp(other.setHex(0x1d1411), lashes * smoothstep(0.16, 0.05, y / EYE));
  });
  return new THREE.Mesh(lid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
}

/** An eyebrow for the left eye: thick by the nose, arched, and thin at the outside. */
export function eyebrow(hair: THREE.Color, heavy: number): THREE.Mesh {
  const long = 0.036;
  const positions: number[] = [];
  const indices: number[] = [];
  const rings = 14;
  const round = 8;
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const x = (t - 0.45) * long;
    const y = 0.0052 * Math.sin(Math.PI * Math.pow(t, 0.75)) - 0.001;
    const z = -0.011 * t * t;
    const high = heavy * 0.0036 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.16)), 0.6) * (1 - 0.55 * t) + 0.0003;
    for (let step = 0; step < round; step += 1) {
      const a = (step / round) * Math.PI * 2;
      positions.push(x, y + Math.cos(a) * high, z + Math.sin(a) * 0.0022);
    }
  }
  for (let ring = 0; ring < rings; ring += 1) for (let step = 0; step < round; step += 1) {
    const a = ring * round + step;
    const b = ring * round + ((step + 1) % round);
    indices.push(a, a + round, b, b, a + round, b + round);
  }
  const brow = new THREE.BufferGeometry();
  brow.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  brow.setIndex(indices);
  brow.computeVertexNormals();
  return new THREE.Mesh(brow, new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9, side: THREE.DoubleSide }));
}

/**
 * A mouth shut: an upper lip with a bow to it, a fuller lower one, and the
 * dark line between, all following the curve of the face. There is a second
 * shape to blend towards in which the corners are turned up into a smile;
 * blending the other way turns them down. `front` is where the face is under them.
 */
export function lipGeometry(lips: THREE.Color, front: (x: number, y: number) => number): THREE.BufferGeometry {
  const half = 0.0205;
  const rise = 0.0095;
  const along = 26;
  const round = 8;
  const positions: number[] = [];
  const smiling: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const dark = new THREE.Color(0x2a1412);
  for (const part of ["upper", "lower", "line"] as const) {
    const first = positions.length / 3;
    for (let step = 0; step <= along; step += 1) {
      const u = (step / along) * 2 - 1;
      const taper = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.75);
      const bow = part === "upper" ? 0.0011 * (Math.exp(-(((Math.abs(u) - 0.22) / 0.16) ** 2)) - 0.9 * Math.exp(-((u / 0.09) ** 2))) : 0;
      const high = part === "upper" ? 0.0025 * taper + bow * 0.5 : part === "lower" ? 0.0033 * taper : 0.00075 * taper;
      const middle = part === "upper" ? high * 0.8 + bow * 0.5 : part === "lower" ? -high * 0.85 : 0;
      const deep = part === "line" ? 0.0026 * taper : (part === "upper" ? 0.0028 : 0.0034) * taper;
      const x = u * half;
      const lift = rise * (u * u - 0.3);
      const set = part === "line" ? 0.0002 : -0.0004;
      const back = front(x, middle) + set;
      const smile = front(x * 1.08, middle + lift) + set;
      for (let turn = 0; turn < round; turn += 1) {
        const a = (turn / round) * Math.PI * 2;
        const y = middle + Math.cos(a) * high;
        const out = Math.sin(a) * deep;
        positions.push(x, y, back + out);
        // Corners up, and the middle down by less: the mouth as a whole does not climb the face.
        smiling.push(x * 1.08, y * (1 - 0.18 * (1 - u * u)) + lift, smile + out);
        colour.copy(part === "line" ? dark : lips);
        if (part !== "line") colour.multiplyScalar(part === "upper" ? 0.86 : 1.04);
        colours.push(colour.r, colour.g, colour.b);
      }
    }
    for (let step = 0; step < along; step += 1) for (let turn = 0; turn < round; turn += 1) {
      const a = first + step * round + turn;
      const b = first + step * round + ((turn + 1) % round);
      indices.push(a, a + round, b, b, a + round, b + round);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(smiling, 3)];
  return geometry;
}
