import * as THREE from "three";
import { fbm3, smoothstep } from "../core/math";

/**
 * A tortoise's shell. It is a dome cut up into plates, five down the middle,
 * four either side and a border of small ones round the rim, and each plate
 * is a low hill with a ring round it for every year. Which plate a point is
 * on is simply which plate's middle it is nearest to.
 */

const WIDE = 0.108;
const LONG = 0.142;
const HIGH = 0.098;

interface Plate {
  readonly x: number;
  readonly z: number;
  readonly rim: boolean;
}

function plates(): Plate[] {
  const list: Plate[] = [];
  // In the round: x and z from -1 to 1 across the shell as seen from above.
  for (let index = 0; index < 5; index += 1) list.push({ x: 0, z: -0.72 + index * 0.36, rim: false });
  for (let index = 0; index < 4; index += 1) for (const side of [-1, 1]) list.push({ x: side * 0.56, z: (-0.54 + index * 0.36) * 1.05, rim: false });
  for (let index = 0; index < 24; index += 1) {
    const a = ((index + 0.5) / 24) * Math.PI * 2;
    list.push({ x: Math.sin(a) * 1.0, z: Math.cos(a) * 1.0, rim: true });
  }
  return list;
}

export function tortoiseShell(): THREE.BufferGeometry {
  const all = plates();
  const rings = 96;
  const round = 144;
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const amber = new THREE.Color(0xb08a45);
  const dark = new THREE.Color(0x2e2417);
  const colour = new THREE.Color();
  const place = (r: number, a: number): void => {
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    let first = Infinity;
    let second = Infinity;
    for (const plate of all) {
      // The border plates are small, so they are only near when they are very near.
      const d = Math.hypot(x - plate.x, (z - plate.z) * 1.05) + (plate.rim ? 0.33 : 0);
      if (d < first) {
        second = first;
        first = d;
      } else if (d < second) second = d;
    }
    const edge = second - first;
    const groove = smoothstep(0.045, 0, edge);
    const hill = smoothstep(0, 0.3, edge);
    const year = 0.5 + 0.5 * Math.sin(edge * 58);
    const arch = Math.sqrt(Math.max(0, 1 - Math.pow(r, 2.6)));
    // The rim flares out a little over the legs.
    const flare = 1 + 0.05 * smoothstep(0.86, 1, r);
    const lift = 0.0052 * hill + 0.0005 * year * (1 - hill * 0.6) - 0.0022 * groove;
    // Cut away in front to let the head out, and a little behind.
    const y = 0.042 + 0.026 * smoothstep(0.6, 1, z) * smoothstep(0.45, 0.1, Math.abs(x)) + HIGH * arch * (1 - 0.08 * z) + lift * (0.5 + 0.5 * arch);
    const out = 1 + lift * 5 * r;
    positions.push(x * WIDE * flare * out, y, z * LONG * flare * out - 0.004);
    colour.copy(amber).lerp(dark, 0.88 * smoothstep(0.24, 0.05, edge) + 0.1);
    colour.lerp(dark, 0.22 * smoothstep(0.5, 0.65, fbm3(x * 9, z * 9, 1, 3, 8)));
    colour.multiplyScalar(0.86 + 0.2 * year);
    colours.push(colour.r, colour.g, colour.b);
  };
  for (let ring = 0; ring <= rings; ring += 1) for (let step = 0; step < round; step += 1) place(Math.pow(ring / rings, 0.8), (step / round) * Math.PI * 2);
  // Turned under at the rim, and closed underneath by the plate it walks on.
  for (const [r, y, tone] of [[0.97, 0.034, 0.6], [0.8, 0.026, 0.9], [0, 0.024, 1]] as const) {
    for (let step = 0; step < round; step += 1) {
      const a = (step / round) * Math.PI * 2;
      positions.push(Math.sin(a) * r * WIDE, y, Math.cos(a) * r * LONG - 0.004);
      colour.copy(amber).multiplyScalar(0.7 * tone);
      colours.push(colour.r, colour.g, colour.b);
    }
  }
  const total = rings + 3;
  for (let ring = 0; ring < total; ring += 1) for (let step = 0; step < round; step += 1) {
    const a = ring * round + step;
    const b = ring * round + ((step + 1) % round);
    indices.push(a, a + round, b + round, a, b + round, b);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  shell.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  return shell;
}
