import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp, hash3, lerp, smoothstep } from "../core/math";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildBeast, LEGS, type BeastBody } from "./body";
import type { BeastPlan, EyePlan } from "./plan";
import { Pelt, type Worn } from "./pelt";
import { tortoiseShell } from "./shell";

/**
 * An animal as it is drawn: the skin and fur grown by `body.ts`, eyes that
 * catch the light, a wet nose, and whatever else its kind has: horns, claws,
 * prickles, a shell. One body is grown for each kind and colour and every
 * animal of that kind wears it, on bones of its own.
 */

interface Stock {
  readonly body: BeastBody;
  readonly pelt: Pelt;
}

const stocked = new Map<string, Stock>();

function stock(key: string, make: () => BeastPlan): Stock {
  const had = stocked.get(key);
  if (had) return had;
  const body = buildBeast(make());
  const made = { body, pelt: new Pelt(body.mesh, body.boneCount, body.plan) };
  stocked.set(key, made);
  return made;
}

export const wet = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 });
export const horny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
const damp = new THREE.MeshStandardMaterial({ roughness: 0.38 });
export const lidded = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });

export class BeastModel {
  /** Stood at the animal's feet and turned the way it faces. */
  readonly group = new THREE.Group();
  readonly skeleton: CreatureSkeleton<BeastBody>;
  readonly plan: BeastPlan;
  private readonly worn: Worn;
  private readonly lids: THREE.Object3D[] = [];
  private readonly own: Stock;

  /** `key` names the kind and the colour: two animals with the same one share a body. */
  constructor(key: string, make: () => BeastPlan) {
    const own = stock(key, make);
    this.own = own;
    const plan = own.body.plan;
    this.plan = plan;
    this.skeleton = new CreatureSkeleton(own.body);
    this.group.add(this.skeleton.root);
    this.worn = own.pelt.wear(this.skeleton.skeleton, this.group);
    this.furnish(plan);
  }

  /** How much of the fur is drawn, 0..1: less of it on a slow machine. */
  setFur(amount: number): void {
    this.worn.setFur(amount);
  }

  /** The skin under the fur. */
  get skin(): THREE.SkinnedMesh {
    return this.worn.skin;
  }

  /** Shuts the eyes: 0 is open, 1 is shut. */
  blink(shut: number): void {
    // The iris is three quarters as wide as the eye, and the lid comes so far down over it.
    const open = -Math.asin(0.76 - 1.52 * (this.plan.eye.lid ?? 0.2));
    for (const lid of this.lids) lid.rotation.x = lerp(open, 0.62, shut);
  }

  private attach(bone: string, object: THREE.Object3D, x = 0, y = 0, z = 0): void {
    const rest = this.skeleton.rest(bone);
    object.position.set(x - rest.x, y - rest.y, z - rest.z);
    this.skeleton.bone(bone).add(object);
  }

  private furnish(plan: BeastPlan): void {
    const eye = plan.eye;
    const eyeball = cached(`eye:${plan.name}`, () => eyeGeometry(eye));
    const lid = cached(`lid:${plan.name}`, () => lidGeometry(eye));
    for (const side of [-1, 1]) {
      const socket = new THREE.Group();
      socket.add(new THREE.Mesh(eyeball, wet));
      const upper = new THREE.Mesh(lid, lidded);
      upper.receiveShadow = true;
      const lower = new THREE.Mesh(lid, lidded);
      lower.scale.y = -1;
      lower.rotation.x = 0.66;
      socket.add(upper, lower);
      this.lids.push(upper);
      this.attach("head", socket, eye.at[0] * side, eye.at[1], eye.at[2]);
      socket.quaternion.copy(facing(eye.look[0] * side, eye.look[1], eye.look[2]));
    }
    this.blink(0);
    if (plan.nose) {
      const { at, size, colour } = plan.nose;
      const mesh = new THREE.Mesh(cached("nose", noseGeometry), tinted(damp, colour));
      mesh.scale.setScalar(size);
      mesh.castShadow = true;
      this.attach("head", mesh, 0, at[0], at[1]);
    }
    if (plan.horns) {
      const { at, length, thick, colour } = plan.horns;
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(cached(`horn:${plan.name}:${side}`, () => hornGeometry(length, thick, colour, side)), horny);
        horn.castShadow = true;
        horn.receiveShadow = true;
        this.attach("head", horn, at[0] * side, at[1], at[2]);
      }
    }
    if (plan.claws) {
      const { length, colour } = plan.claws;
      for (const name of LEGS) {
        const leg = name[0] === "F" ? plan.front : plan.hind;
        const long = name[0] === "F" ? length : length * 0.6;
        const claws = new THREE.Mesh(cached(`claw:${plan.name}:${name[0]}`, () => clawGeometry(leg.size, long, colour)), horny);
        this.attach(`${name}.toe`, claws, (leg.out ?? leg.x) * (name[1] === "L" ? 1 : -1), 0, leg.joints[3][1]);
      }
    }
    if (plan.extra === "tufts" && plan.ear) {
      const { at, up, length } = plan.ear;
      for (const side of [-1, 1]) {
        const lie = new THREE.Vector3(up[0] * side, up[1], up[2]).normalize();
        const tuft = new THREE.Mesh(cached("tuft", tuftGeometry), horny);
        tuft.scale.setScalar(length * 0.55);
        tuft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lie);
        this.attach(side > 0 ? "ear.L" : "ear.R", tuft, at[0] * side + lie.x * length * 0.93, at[1] + lie.y * length * 0.93, at[2] + lie.z * length * 0.93);
      }
    }
    if (plan.extra === "shell") {
      const shell = new THREE.Mesh(cached("shell", tortoiseShell), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
      shell.castShadow = true;
      shell.receiveShadow = true;
      this.attach("spine", shell);
    }
    if (plan.extra === "spines") this.prickle();
  }

  /** A hedgehog's prickles: one wherever the skin of its back is, lying back and a little every way. */
  private prickle(): void {
    const mesh = this.own.body.mesh;
    const quill = cached("quill", quillGeometry);
    const places: THREE.Matrix4[] = [];
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const upright = new THREE.Vector3(0, 1, 0);
    const every = Math.max(1, Math.round(mesh.vertexCount / 9000));
    for (let index = 0; index < mesh.vertexCount; index += every) {
      point.fromArray(mesh.positions, index * 3);
      normal.fromArray(mesh.normals, index * 3);
      // Down to a skirt along its sides, and forward to a fringe over the brow.
      if (point.y < 0.036 + smoothstep(0.02, 0.08, point.z) * 0.02 || point.z > 0.083 || normal.y < -0.4) continue;
      const a = hash3(index, 1, 1, 5) - 0.5;
      const b = hash3(index, 2, 1, 5) - 0.5;
      normal.x += a * 0.75;
      normal.y += 0.12;
      normal.z += b * 0.75 - 0.42;
      turn.setFromUnitVectors(upright, normal.normalize());
      const long = 0.85 + 0.35 * hash3(index, 3, 1, 5);
      places.push(new THREE.Matrix4().compose(point.clone(), turn, scale.set(1, long, 1)));
    }
    const spines = new THREE.InstancedMesh(quill, horny, places.length);
    places.forEach((matrix, index) => spines.setMatrixAt(index, matrix));
    spines.castShadow = true;
    spines.receiveShadow = true;
    this.attach("spine", spines);
  }
}

const shapes = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let shape = shapes.get(key);
  if (!shape) shapes.set(key, (shape = make()));
  return shape;
}

const tints = new Map<number, THREE.MeshStandardMaterial>();
function tinted(base: THREE.MeshStandardMaterial, colour: number): THREE.MeshStandardMaterial {
  let material = tints.get(colour);
  if (!material) {
    material = base.clone();
    material.color.setHex(colour);
    tints.set(colour, material);
  }
  return material;
}

/** Turned so that +z looks along the direction given and +y is as nearly up as it can be. */
export function facing(x: number, y: number, z: number): THREE.Quaternion {
  const forward = new THREE.Vector3(x, y, z).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(forward).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(forward, right), forward));
}

export function paint(geometry: THREE.BufferGeometry, tone: (x: number, y: number, z: number, out: THREE.Color) => void): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  const colour = new THREE.Color();
  for (let index = 0; index < position.count; index += 1) {
    tone(position.getX(index), position.getY(index), position.getZ(index), colour);
    colour.toArray(colours, index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** An eye, looking along +z: dark round the edge of the iris, bright low down in it, and a pupil of the right shape. */
export function eyeGeometry(plan: EyePlan): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(1, 40, 28);
  ball.rotateX(Math.PI / 2);
  const iris = new THREE.Color(plan.iris);
  const dark = new THREE.Color(0x050403);
  paint(ball, (x, y, z, out) => {
    const away = z > 0 ? Math.hypot(x, y) : 1;
    const inPupil = plan.pupil === "round" ? away / 0.46
      : plan.pupil === "slit" ? Math.hypot(x / 0.2, y / 0.62)
        : Math.hypot(x / 0.62, y / 0.24);
    out.copy(iris).multiplyScalar(0.75 + 0.55 * smoothstep(0.3, -0.7, y));
    out.lerp(dark, smoothstep(0.76, 0.9, away) * 0.92);
    out.lerp(dark, smoothstep(1.12, 0.92, inPupil));
  });
  ball.scale(plan.size, plan.size, plan.size);
  return ball;
}

/** The upper lid: a cap over the eye, that comes down when it blinks. */
export function lidGeometry(plan: EyePlan): THREE.BufferGeometry {
  const lid = new THREE.SphereGeometry(plan.size * 1.07, 20, 8, 0, Math.PI, 0, Math.PI * 0.5);
  const colour = new THREE.Color(plan.rim ?? 0x1c1612);
  paint(lid, (_x, _y, _z, out) => out.copy(colour));
  return lid;
}

/** A nose about one unit across: broad at the top, narrow at the bottom, with a nostril curling out either side. */
function noseGeometry(): THREE.BufferGeometry {
  const nose = new THREE.SphereGeometry(1, 24, 18);
  const position = nose.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    let x = position.getX(index);
    let y = position.getY(index);
    let z = position.getZ(index);
    const wide = 1 + 0.22 * smoothstep(-0.8, 0.5, y);
    const hole = Math.hypot((Math.abs(x) - 0.48) / 0.26, (y + 0.08) / 0.2);
    if (z > 0) z -= 0.34 * smoothstep(1.2, 0.3, hole) + 0.08 * smoothstep(0.12, 0, Math.abs(x)) * smoothstep(0.3, -0.3, y);
    x *= wide;
    y *= 0.76;
    z *= 0.62;
    position.setXYZ(index, x, y, z);
  }
  nose.computeVertexNormals();
  return nose;
}

/** A goat's horn: up, back and out in one sweep, ringed all the way and thinner to the tip. */
function hornGeometry(length: number, thick: number, hex: number, side: number): THREE.BufferGeometry {
  const rings = 56;
  const round = 12;
  const positions: number[] = [];
  const indices: number[] = [];
  const centre = new THREE.Vector3(0, -length * 0.05, 0);
  const across = new THREE.Vector3(1, 0, 0);
  const lie = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const angle = 0.12 + t * 1.75;
    lie.set(side * (0.12 + 0.3 * t), Math.cos(angle), -Math.sin(angle)).normalize();
    if (ring > 0) centre.addScaledVector(lie, length / rings);
    out.crossVectors(lie, across).normalize();
    const side2 = new THREE.Vector3().crossVectors(out, lie).normalize();
    const radius = thick * Math.pow(1 - t, 0.72) * (1 + 0.09 * Math.sin(t * 62) * (1 - t)) + 0.0006;
    for (let step = 0; step < round; step += 1) {
      const a = (step / round) * Math.PI * 2;
      const p = centre.clone().addScaledVector(side2, Math.cos(a) * radius * 0.78).addScaledVector(out, Math.sin(a) * radius * 1.25);
      positions.push(p.x, p.y, p.z);
    }
  }
  for (let ring = 0; ring < rings; ring += 1) for (let step = 0; step < round; step += 1) {
    const a = ring * round + step;
    const b = ring * round + ((step + 1) % round);
    indices.push(a, b, b + round, a, b + round, a + round);
  }
  const horn = new THREE.BufferGeometry();
  horn.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  horn.setIndex(indices);
  outward(horn, rings, round);
  const base = new THREE.Color(hex);
  const count = horn.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  const tone = new THREE.Color();
  for (let index = 0; index < count; index += 1) {
    const t = Math.floor(index / round) / rings;
    tone.copy(base).multiplyScalar(0.8 + 0.35 * Math.sin(t * 62) * (1 - t) - 0.35 * smoothstep(0.7, 1, t));
    tone.toArray(colours, index * 3);
  }
  horn.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return horn;
}

/** Normals for a tube, turned the right way out whichever way round it was made. */
function outward(tube: THREE.BufferGeometry, rings: number, round: number): void {
  tube.computeVertexNormals();
  const p = tube.getAttribute("position");
  const n = tube.getAttribute("normal");
  const a = (rings >> 1) * round;
  const b = a + round / 2;
  const dot = (p.getX(a) - p.getX(b)) * n.getX(a) + (p.getY(a) - p.getY(b)) * n.getY(a) + (p.getZ(a) - p.getZ(b)) * n.getZ(a);
  if (dot >= 0) return;
  const index = tube.getIndex() as THREE.BufferAttribute;
  for (let at = 0; at < index.count; at += 3) {
    const swap = index.getX(at + 1);
    index.setX(at + 1, index.getX(at + 2));
    index.setX(at + 2, swap);
  }
  tube.computeVertexNormals();
}

/** Four claws on the front of a foot, about the knuckle, which is at the ground's height. */
function clawGeometry(size: readonly [number, number, number], length: number, hex: number): THREE.BufferGeometry {
  const [w, h, l] = size;
  const claws: THREE.BufferGeometry[] = [];
  for (let index = 0; index < 4; index += 1) {
    const across = (index - 1.5) / 1.5;
    const claw = new THREE.ConeGeometry(Math.min(w * 0.13, length * 0.22), length, 7, 4);
    const position = claw.getAttribute("position");
    // Curved down towards the point.
    for (let at = 0; at < position.count; at += 1) {
      const t = position.getY(at) / length + 0.5;
      position.setZ(at, position.getZ(at) - t * t * length * 0.3);
    }
    claw.rotateX(Math.PI / 2 + 0.12);
    claw.translate(across * w * 0.72, h * 0.85, l * (1.0 - Math.abs(across) * 0.14) + length * 0.42);
    claw.computeVertexNormals();
    claws.push(claw);
  }
  const all = mergeGeometries(claws) as THREE.BufferGeometry;
  const colour = new THREE.Color(hex);
  return paint(all, (_x, _y, _z, out) => out.copy(colour));
}

/** The black tuft on a lynx's ear: a few stiff hairs, a unit long. */
function tuftGeometry(): THREE.BufferGeometry {
  const hairs: THREE.BufferGeometry[] = [];
  for (let index = 0; index < 9; index += 1) {
    const hair = new THREE.ConeGeometry(0.035, 1 - 0.05 * index, 4);
    hair.translate(0, 0.45, 0);
    hair.rotateZ((hash3(index, 1, 2, 3) - 0.5) * 0.4);
    hair.rotateX((hash3(index, 2, 2, 3) - 0.5) * 0.4);
    hairs.push(hair);
  }
  const colour = new THREE.Color(0x17120f);
  return paint(mergeGeometries(hairs) as THREE.BufferGeometry, (_x, _y, _z, out) => out.copy(colour));
}

/** One prickle, standing up from its root: dark, then a cream band, then a dark point. */
function quillGeometry(): THREE.BufferGeometry {
  const quill = new THREE.CylinderGeometry(0.00012, 0.00085, 0.021, 4, 4, true);
  quill.translate(0, 0.0095, 0);
  const dark = new THREE.Color(0x3a2a1c);
  const cream = new THREE.Color(0xd9c49a);
  return paint(quill, (_x, y, _z, out) => {
    const t = clamp(y / 0.02, 0, 1);
    out.copy(dark).lerp(cream, smoothstep(0.35, 0.55, t) * smoothstep(1.02, 0.78, t));
  });
}
