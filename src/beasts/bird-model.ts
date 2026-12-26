import * as THREE from "three";
import { clamp01, hash3, lerp, smoothstep } from "../core/math";
import { buildBody, mergeBodies, type BodyPart } from "../creature/body-builder";
import { SkeletonBuilder, type CreatureDefinition } from "../creature/definition";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { Ellipsoid, Loft, type V3 } from "../creature/sdf";
import { eyeGeometry, facing, horny, lidGeometry, lidded, wet } from "./beast-model";
import type { BirdPlan, WingPlan } from "./birds";
import { Pelt, type Worn } from "./pelt";
import type { Station } from "./plan";

/**
 * A bird as it is drawn: a downy body, and on it wings and a tail made of
 * feathers laid one over the next. There are two of each wing, one shut
 * against the bird's side and one open, and only the one that is wanted shows:
 * a wing that really folded up would be thirty bones that nobody would see.
 */

const Part = { Body: 0, Neck: 1, Head: 2 } as const;

interface Stock {
  readonly definition: CreatureDefinition;
  readonly pelt: Pelt;
  readonly shut: readonly THREE.BufferGeometry[];
  readonly inner: readonly THREE.BufferGeometry[];
  readonly outer: readonly THREE.BufferGeometry[];
  readonly tail: THREE.BufferGeometry | null;
  readonly leg: THREE.BufferGeometry;
  readonly bill: THREE.BufferGeometry;
  readonly eye: THREE.BufferGeometry;
  readonly lid: THREE.BufferGeometry;
}

const feathery = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
const stocked = new Map<string, Stock>();

/** How far along the open wing the wrist is. */
export const WRIST = 0.42;

export class BirdModel {
  readonly group = new THREE.Group();
  readonly body: THREE.Bone;
  readonly neck: THREE.Bone;
  readonly head: THREE.Bone;
  /** The shut wings, and the open ones: left then right, each hinged at the shoulder, with a hand hinged at the wrist. */
  readonly shut: readonly THREE.Object3D[];
  readonly arms: readonly THREE.Object3D[];
  readonly hands: readonly THREE.Object3D[];
  readonly legs: readonly THREE.Object3D[];
  readonly tail: THREE.Object3D;
  private readonly lids: THREE.Object3D[] = [];
  private readonly worn: Worn;

  constructor(readonly plan: BirdPlan) {
    const stock = stocked.get(plan.name) ?? grow(plan);
    stocked.set(plan.name, stock);
    const skeleton = new CreatureSkeleton(stock.definition);
    this.body = skeleton.bone("body");
    this.neck = skeleton.bone("neck");
    this.head = skeleton.bone("head");
    this.group.add(skeleton.root);
    this.worn = stock.pelt.wear(skeleton.skeleton, this.group);
    // Measured with the bird a unit long, like everything about it, and then made the size it is.
    this.group.scale.setScalar(plan.long);

    const hang = (bone: THREE.Bone, object: THREE.Object3D, at: V3): THREE.Object3D => {
      const rest = skeleton.rest(bone.name);
      object.position.set(at[0] - rest.x, at[1] - rest.y, at[2] - rest.z);
      bone.add(object);
      return object;
    };
    const solid = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    hang(this.head, solid(stock.bill, horny), [0, plan.bill.at[0], plan.bill.at[1]]);
    for (const side of [1, -1]) {
      const socket = new THREE.Group();
      socket.add(new THREE.Mesh(stock.eye, wet));
      const lid = new THREE.Mesh(stock.lid, lidded);
      this.lids.push(lid);
      socket.add(lid);
      socket.quaternion.copy(facing(side * 0.95, 0.12, 0.3));
      hang(this.head, socket, [plan.eye.at[0] * side, plan.eye.at[1], plan.eye.at[2]]);
    }
    this.blink(0);
    this.tail = new THREE.Group();
    if (stock.tail && plan.tail) {
      this.tail.add(solid(stock.tail, feathery));
      hang(this.body, this.tail, [0, plan.tail.at[0], plan.tail.at[1]]);
      this.tail.rotation.x = plan.tail.tilt;
    }
    const wing = plan.wing;
    this.shut = wing ? stock.shut.map((geometry) => hang(this.body, solid(geometry, feathery), [0, 0, 0])) : [];
    const hands: THREE.Object3D[] = [];
    this.arms = wing ? stock.inner.map((geometry, index) => {
      const side = index === 0 ? 1 : -1;
      const arm = new THREE.Group();
      arm.add(solid(geometry, feathery));
      const hand = solid(stock.outer[index] as THREE.BufferGeometry, feathery);
      hand.position.x = side * wing.span * WRIST;
      hands.push(hand);
      arm.add(hand);
      return hang(this.body, arm, [wing.shoulder[0] * 0.75 * side, wing.shoulder[1], wing.shoulder[2]]);
    }) : [];
    this.hands = hands;
    this.legs = [1, -1].map((side) => {
      const leg = new THREE.Group();
      leg.add(solid(stock.leg, horny));
      leg.position.set(plan.leg.x * side, plan.leg.hip[0], plan.leg.hip[1]);
      this.group.add(leg);
      return leg;
    });
  }

  setFur(amount: number): void {
    this.worn.setFur(amount);
  }

  blink(shut: number): void {
    for (const lid of this.lids) lid.rotation.x = lerp(-1.1, 0.75, shut);
  }
}

function grow(plan: BirdPlan): Stock {
  const skeleton = new SkeletonBuilder();
  const neckRoot = plan.neck[0] as Station;
  const neckTop = plan.neck[plan.neck.length - 1] as Station;
  const body = skeleton.bone("body", null, [0, (plan.trunk[2] as Station)[0], 0]);
  const neck = skeleton.bone("neck", "body", [0, neckRoot[0], neckRoot[1]]);
  const head = skeleton.bone("head", "neck", [0, neckTop[0], neckTop[1]]);
  const loft = (row: readonly Station[]): Loft => new Loft(row.map(([y, z, w, h]) => ({ at: [0, y, z] as V3, radii: [w, h] as const })), [1, 0, 0], 0.9);
  const trunk = loft(plan.trunk);
  const long = Math.hypot(neckTop[0] - neckRoot[0], neckTop[1] - neckRoot[1]);
  const share = (y: number, z: number): number => clamp01(((y - neckRoot[0]) * (neckTop[0] - neckRoot[0]) + (z - neckRoot[1]) * (neckTop[1] - neckRoot[1])) / long ** 2);
  const eye = plan.eye;
  const common = { fur: plan.down, lean: 0.86, falloff: 0.06, relax: 0.8 };
  const parts: BodyPart[] = [
    { name: "trunk", shape: trunk, k: 0, bind: body, region: Part.Body, ...common },
    {
      name: "neck", shape: loft(plan.neck), k: 0.1, region: Part.Neck, ...common, fur: plan.down * 0.8,
      bind: (_x, y, z, out) => {
        const t = share(y, z);
        const [a, b, c] = out;
        if (!a || !b || !c) return 0;
        a.bone = body;
        a.weight = 1 - smoothstep(0, 0.45, t);
        c.bone = head;
        c.weight = smoothstep(0.6, 1, t);
        b.bone = neck;
        b.weight = Math.max(0, 1 - a.weight - c.weight);
        return 3;
      },
    },
    { name: "head", shape: new Ellipsoid([0, ...plan.head.at], plan.head.size), k: 0.035, bind: head, region: Part.Head, ...common, fur: plan.down * 0.55, falloff: 0.03, relax: 0 },
    // The feathered part of each leg.
    ...[1, -1].map((side): BodyPart => ({ name: "thigh", shape: Ellipsoid.along([plan.leg.x * side, plan.leg.hip[0] + 0.05, plan.leg.hip[1] + 0.02], [plan.leg.x * side, lerp(plan.leg.hip[0], plan.leg.heel[0], 0.35), lerp(plan.leg.hip[1], plan.leg.heel[1], 0.35)], [0.034, 0.042], [1, 0, 0], 1.2), k: 0.05, bind: body, region: Part.Body, ...common })),
  ];
  // The rim of the eye, bare.
  for (const side of [1, -1]) parts.push({ name: "socket", shape: new Ellipsoid([eye.at[0] * side * 1.12, eye.at[1], eye.at[2]], [eye.size * 0.9, eye.size, eye.size]), subtract: true, k: eye.size * 0.4, region: Part.Head, fur: 0 });
  const spot = { x: 0, y: 0, z: 0, up: 0, ahead: 0, head: 0, neck: 0 };
  const rim = new THREE.Color(eye.rim ?? 0x1c1612);
  const mesh = buildBody({
    parts, boneCount: 3, regionCount: 3, cell: 0.017, smoothing: 1, relaxReach: 0.05,
    coat: (sample, out) => {
      spot.x = sample.x;
      spot.y = sample.y;
      spot.z = sample.z;
      spot.up = sample.ny;
      spot.ahead = sample.nz;
      spot.head = sample.regions[Part.Head] as number;
      spot.neck = sample.regions[Part.Neck] as number;
      out.r = out.g = out.b = 0;
      plan.paint(spot, out);
      const away = Math.hypot(Math.abs(sample.x) - eye.at[0], sample.y - eye.at[1], sample.z - eye.at[2]) / eye.size;
      const bare = smoothstep(1.7, 1.3, away);
      out.r = lerp(out.r, rim.r, bare);
      out.g = lerp(out.g, rim.g, bare);
      out.b = lerp(out.b, rim.b, bare);
      out.furScale = smoothstep(1.4, 2.6, away) * smoothstep(0.01, 0.05, Math.hypot(sample.x, sample.y - plan.bill.at[0], sample.z - plan.bill.at[1] - 0.01));
    },
  });
  const definition: CreatureDefinition = { bones: skeleton.bones, muscles: [], softMasses: [], parts, boneCount: 3, regionCount: 3 };
  const eyes = { at: eye.at, look: [1, 0, 0] as V3, size: eye.size, iris: eye.iris, pupil: "round" as const, rim: eye.rim };
  const wing = plan.wing;
  return {
    definition,
    // The hairs' own sizes are in metres and the bird is a unit long, so they are told how big it will be.
    pelt: new Pelt(mergeBodies(mesh, []), 3, { shells: 9, strand: 1.5 / plan.long }),
    shut: wing ? [1, -1].map((side) => shutWing(wing, trunk, side)) : [],
    inner: wing ? [1, -1].map((side) => openWing(wing, side, false)) : [],
    outer: wing ? [1, -1].map((side) => openWing(wing, side, true)) : [],
    tail: plan.tail ? tailFan(plan.tail) : null,
    leg: legGeometry(plan.leg),
    bill: billGeometry(plan.bill),
    eye: eyeGeometry(eyes),
    lid: lidGeometry(eyes),
  };
}

/** Collects feathers into one piece. A feather is a leaf a few points long, `place` says where each of them is. */
class Feathers {
  private readonly positions: number[] = [];
  private readonly colours: number[] = [];
  private readonly indices: number[] = [];
  private readonly point = new THREE.Vector3();
  private readonly colour = new THREE.Color();

  /** `along` runs 0..1 from root to tip and `across` -1..1; `wide` is taken off by the feather's own outline before `place` is asked. */
  add(place: (along: number, across: number, out: THREE.Vector3) => void, tint: (along: number, across: number, out: THREE.Color) => void, rows = 5, blunt = 0.75): void {
    const first = this.positions.length / 3;
    const ways = [-1, -0.5, 0, 0.5, 1];
    for (let row = 0; row <= rows; row += 1) {
      const t = row / rows;
      const outline = (0.55 + 0.45 * smoothstep(0, 0.35, t)) * Math.sqrt(Math.max(0, 1 - Math.pow(smoothstep(blunt, 1.0001, t), 2)));
      for (const s of ways) {
        place(t, s * outline, this.point);
        this.positions.push(this.point.x, this.point.y, this.point.z);
        tint(t, s, this.colour);
        this.colours.push(this.colour.r, this.colour.g, this.colour.b);
      }
    }
    for (let row = 0; row < rows; row += 1) for (let step = 0; step < 4; step += 1) {
      const a = first + row * 5 + step;
      this.indices.push(a, a + 1, a + 6, a, a + 6, a + 5);
    }
  }

  /** `out` is the way the show side of the feathers looks. */
  build(out: THREE.Vector3): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const normal = geometry.getAttribute("normal");
    let sum = 0;
    for (let index = 0; index < normal.count; index += 1) sum += normal.getX(index) * out.x + normal.getY(index) * out.y + normal.getZ(index) * out.z;
    if (sum < 0) {
      const flipped: number[] = [];
      for (let at = 0; at < this.indices.length; at += 3) flipped.push(this.indices[at] as number, this.indices[at + 2] as number, this.indices[at + 1] as number);
      geometry.setIndex(flipped);
      geometry.computeVertexNormals();
    }
    return geometry;
  }
}

const base = new THREE.Color();
const rimmed = new THREE.Color();

/** The colour of one feather: its own, a shade off its neighbour's, dark along the quill and pale at the edge. */
function feather(hex: number, edge: number, seed: number, pale: number): (along: number, across: number, out: THREE.Color) => void {
  const own = 0.9 + 0.2 * hash3(seed, 3, 7, 2);
  return (along, across, out) => {
    base.setHex(hex).multiplyScalar(own * (0.8 + 0.2 * smoothstep(0, 0.4, along)) * (1 - 0.18 * smoothstep(0.35, 0, Math.abs(across))));
    rimmed.setHex(edge);
    out.copy(base).lerp(rimmed, pale * Math.max(smoothstep(0.6, 1, Math.abs(across)), smoothstep(0.82, 1, along)));
  };
}

/** A wing shut against the bird's side, following the shape of the body under it. */
function shutWing(plan: WingPlan, trunk: Loft, side: number): THREE.BufferGeometry {
  const feathers = new Feathers();
  const [sx, sy, sz] = plan.shoulder;
  const { length, depth } = plan;
  // `u` runs from the shoulder back to the tip and `v` from the top edge down: where that is, `off` clear of the body.
  const lie = (u: number, v: number, off: number, out: THREE.Vector3): void => {
    const z = sz + 0.02 - u * length;
    const drop = depth * (1 - Math.pow(clamp01(u), 2.2) * 0.72) * Math.sqrt(clamp01(0.35 + u * 4));
    const y = sy + 0.035 - u * length * 0.13 - v * drop - Math.pow(clamp01(u * 1.2), 2) * 0.02;
    let x = 0;
    let step = 0.12;
    // Outwards until it is clear of the body, and then back and forth to the skin.
    for (let turn = 0; turn < 14; turn += 1) {
      const inside = trunk.distance(x, y, z) < off;
      if (turn < 3 && inside) x += step;
      else {
        step *= 0.5;
        x += inside ? step : -step;
      }
    }
    const tip = lerp(sx * 0.5, 0.012, smoothstep(0.5, 1, u));
    out.set(Math.max(x, tip + off * 0.6) * side, y, z);
  };
  let seed = side + 5;
  // Laid from the bottom up, each row over the ends of the one behind it.
  for (let index = 0; index < 7; index += 1) {
    const t = index / 6;
    feathers.add((a, s, out) => lie(lerp(0.42, 0.62 + 0.38 * (1 - t * 0.55), a) + 0.0, 0.62 - t * 0.35 + s * 0.13 * (1 - 0.4 * a), 0.004 + 0.0022 * index, out), feather(plan.prime, plan.edge, (seed += 1), 0.25), 6, 0.7);
  }
  for (let index = 0; index < 9; index += 1) {
    const t = index / 8;
    const patched = plan.patch !== undefined && t < 0.55;
    const plain = feather(plan.second, plan.edge, (seed += 1), 0.6);
    const inPatch = feather(patched ? plan.patch as number : plan.second, plan.edge, seed, 0.1);
    feathers.add((a, s, out) => lie(lerp(0.26, 0.68 - t * 0.04, a), 0.97 - t * 0.9 + s * 0.1, 0.016 + 0.0016 * index + 0.004 * a, out), (a, s, out) => {
      (patched && a > 0.55 && a < 0.92 ? inPatch : plain)(a, s, out);
      if (plan.bars !== undefined && a > 0.62 && a < 0.8) out.lerp(rimmed.setHex(plan.bars), 0.9);
    }, 8, 0.8);
  }
  for (const [row, count, from, to, off] of [[0, 8, 0.12, 0.46, 0.03], [1, 8, 0.03, 0.31, 0.036], [2, 7, -0.03, 0.18, 0.041]] as const) {
    for (let index = 0; index < count; index += 1) {
      const v = 0.95 - ((index + (row % 2) * 0.5) / count) * 0.95;
      const tinted = feather(plan.covert, plan.edge, (seed += 1), 0.55);
      feathers.add((a, s, out) => lie(Math.max(-0.03, lerp(from, to, a)), v + s * 0.1, off + 0.0008 * index + 0.003 * a - 0.02 * smoothstep(0.25, 0, a) * (row === 2 ? 1 : 0), out), (a, s, out) => {
        tinted(a, s, out);
        if (plan.bars !== undefined && row === 0 && a > 0.72 && a < 0.93) out.lerp(rimmed.setHex(plan.bars), 0.85);
      }, 5, 0.6);
    }
  }
  return feathers.build(new THREE.Vector3(side, 0.2, 0));
}

/** Half of an open wing: the arm, from the shoulder to the wrist, or the hand from there to the tip. Its hinge is at the origin. */
function openWing(plan: WingPlan, side: number, hand: boolean): THREE.BufferGeometry {
  const feathers = new Feathers();
  const { span, chord, point } = plan;
  const reach = span * (hand ? 1 - WRIST : WRIST);
  let seed = hand ? 60 : 90;
  const up = new THREE.Vector3(0, 1, 0);
  const blade = (x: number, z: number, angle: number, long: number, wide: number, lift: number, hex: number, pale: number, blunt: number): void => {
    // The angle is from straight back round to straight out.
    const dx = Math.sin(angle);
    const dz = -Math.cos(angle);
    const tint = feather(hex, plan.edge, (seed += 1), pale);
    feathers.add((a, s, out) => {
      const along = a * long;
      out.set(side * (x + dx * along - dz * s * wide * 0.5), lift - 0.05 * chord * a * a - 0.012 * chord * s * (hand ? 1 : 0.6) + 0.02 * chord * (1 - s * s) - 0.1 * chord * (z < 0 ? 0 : 0), z + dz * along + dx * s * wide * 0.5);
    }, tint, 6, blunt);
  };
  if (hand) {
    const count = 10;
    for (let index = 0; index < count; index += 1) {
      const t = index / (count - 1);
      // From beside the arm, pointing back, out to the front edge, pointing very nearly along the wing.
      const angle = lerp(lerp(0.12, 0.7, point), lerp(1.25, 1.42, point), Math.pow(t, 0.9));
      const long = lerp(chord * 0.98, reach * 0.86, smoothstep(0, lerp(0.75, 1, point), t)) * (1 - (1 - point) * 0.16 * smoothstep(0.8, 1, t));
      blade(t * reach * 0.24, lerp(-0.02, 0.05, t) * chord, angle, long, chord * lerp(0.26, lerp(0.17, 0.2, point), t), 0.002 * index, plan.prime, 0.15, lerp(0.86, 0.55, t));
    }
  } else {
    const count = 11;
    for (let index = 0; index < count; index += 1) {
      const t = index / (count - 1);
      blade(reach * lerp(0.0, 1.02, t), 0, lerp(-0.12, 0.12, t), chord * lerp(0.82, 0.98, smoothstep(0, 0.5, t)), (reach / count) * 2.1, 0.0015 * index, plan.patch !== undefined && t > 0.35 ? plan.patch : plan.second, 0.5, 0.86);
    }
  }
  // The small feathers over the roots of the long ones, in two rows, and the rounded edge in front.
  for (const [row, count, back, long] of [[0, 9, 0.02, 0.5], [1, 10, 0.12, 0.34], [2, 10, 0.17, 0.2]] as const) {
    for (let index = 0; index < count; index += 1) {
      const t = (index + 0.3 * row) / (count - 1);
      const taper = hand ? 1 - 0.72 * t : 1;
      blade(reach * t * (hand ? 0.72 : 1.02), (hand ? lerp(back, 0.06, t) : back) * chord, hand ? lerp(0.15, 1.15, t) : lerp(-0.08, 0.12, t), chord * long * taper, (reach / count) * 2.1 * (hand ? lerp(1, 0.6, t) : 1), 0.02 * chord + 0.012 * chord * row + 0.0008 * index, hand && t > 0.6 ? plan.prime : plan.covert, 0.5, 0.65);
    }
  }
  const front = feather(plan.covert, plan.edge, seed, 0);
  feathers.add((a, s, out) => {
    const taper = hand ? 1 - 0.75 * a : 1;
    const turn = s * 2.4;
    out.set(side * reach * a * (hand ? 0.7 : 1.02), Math.cos(turn) * 0.045 * chord * taper + 0.01 * chord, (0.17 * (hand ? lerp(1, 0.55, a) : 1) + Math.sin(turn) * 0.04 * taper) * chord);
  }, front, 6, 0.95);
  return feathers.build(up);
}

function tailFan(plan: NonNullable<BirdPlan["tail"]>): THREE.BufferGeometry {
  const feathers = new Feathers();
  for (let index = 0; index < plan.count; index += 1) {
    const s = (index / (plan.count - 1)) * 2 - 1;
    const spread = s * (plan.wide / plan.length) * 1.1;
    const long = plan.length * (1 - 0.08 * s * s);
    const plain = feather(plan.colour, plan.colour, index + 20, 0.2);
    // The middle ones lie on top.
    const lift = 0.0022 * plan.count * (1 - Math.abs(s));
    feathers.add((a, across, out) => {
      const z = -a * long + 0.03;
      out.set(Math.sin(spread) * (0.03 + a * long) + across * plan.wide * 0.26 * (0.6 + 0.4 * a), lift - Math.abs(s) * plan.wide * 0.18, z);
    }, (a, across, out) => {
      plain(a, across, out);
      out.lerp(rimmed.setHex(plan.end), smoothstep(0.66, 0.74, a));
    }, 6, 0.86);
  }
  return feathers.build(new THREE.Vector3(0, 1, 0));
}

/** Tubes through a few points, for shins and toes. */
function tube(points: readonly V3[], thick: readonly number[], positions: number[], indices: number[], round = 7): void {
  const first = positions.length / 3;
  const at = new THREE.Vector3();
  const lie = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  points.forEach((point, index) => {
    const before = points[Math.max(0, index - 1)] as V3;
    const after = points[Math.min(points.length - 1, index + 1)] as V3;
    lie.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
    u.set(1, 0, 0).addScaledVector(lie, -lie.x);
    if (u.lengthSq() < 0.05) u.set(0, 1, 0).addScaledVector(lie, -lie.y);
    u.normalize();
    v.crossVectors(lie, u);
    for (let step = 0; step < round; step += 1) {
      const a = (step / round) * Math.PI * 2;
      at.fromArray(point).addScaledVector(u, Math.cos(a) * (thick[index] as number)).addScaledVector(v, Math.sin(a) * (thick[index] as number));
      positions.push(at.x, at.y, at.z);
    }
  });
  for (let ring = 0; ring < points.length - 1; ring += 1) for (let step = 0; step < round; step += 1) {
    const a = first + ring * round + step;
    const b = first + ring * round + ((step + 1) % round);
    indices.push(a, b, b + round, a, b + round, a + round);
  }
}

/** A leg from the hip, which is the origin, down to the toes. */
function legGeometry(plan: BirdPlan["leg"]): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const [hy, hz] = plan.hip;
  const [ay, az] = plan.heel;
  const r = plan.thick;
  const foot: V3 = [0, r * 0.9 - hy, 0.012 - hz];
  tube([[0, 0, 0], [0, ay - hy, az - hz], [0, lerp(ay, 0, 0.5) - hy, lerp(az, 0.012, 0.5) - hz], foot], [r * 1.5, r * 1.15, r * 0.85, r], positions, indices);
  const tips: V3[] = [];
  for (const angle of [-0.55, 0, 0.55, Math.PI]) {
    const long = plan.toe * (angle === 0 ? 1.12 : angle > 3 ? 0.55 : 1);
    const tip = (t: number, y: number): V3 => [Math.sin(angle) * long * t, y - hy, 0.012 - hz + Math.cos(angle) * long * t];
    if (angle < 3) tips.push(tip(0.92, r * 0.3));
    tube([tip(0, r * 0.9), tip(0.5, r * 0.75), tip(0.86, r * 0.6), tip(1.08, r * 0.15)], [r * 0.8, r * 0.7, r * 0.55, r * 0.08], positions, indices, 6);
  }
  if (plan.webbed) for (const [a, b] of [[0, 1], [1, 2]] as const) {
    const first = positions.length / 3;
    const p = tips[a] as V3;
    const q = tips[b] as V3;
    positions.push(0, r * 0.7 - hy, 0.012 - hz, ...p, (p[0] + q[0]) * 0.46, p[1], lerp((p[2] + q[2]) / 2, 0.012 - hz, 0.12), ...q);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3, first, first + 2, first + 1, first, first + 3, first + 2);
  }
  return finish(positions, indices, () => plan.colour);
}

/** A bill, from the face, which is the origin, forwards. */
function billGeometry(plan: BirdPlan["bill"]): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const rings = 14;
  const round = 14;
  const { length, wide, deep, shape } = plan;
  for (const upper of [true, false]) {
    const first = positions.length / 3;
    const long = upper ? length : length * (shape === "hook" ? 0.72 : 0.94);
    for (let ring = 0; ring <= rings; ring += 1) {
      const t = ring / rings;
      const hook = shape === "hook" && upper ? deep * (plan.hook ?? 0.5) * (0.35 * t * t + 0.65 * Math.pow(smoothstep(0.5, 1, t), 1.5)) : 0;
      const w = wide * (shape === "flat" ? (1 + 0.18 * smoothstep(0.3, 0.8, t)) * Math.sqrt(Math.max(0.0001, 1 - Math.pow(t, 7))) : Math.pow(1 - t, shape === "hook" ? 0.62 : 0.85) + 0.02);
      const h = deep * (shape === "flat" ? lerp(1, 0.3, smoothstep(0, 0.7, t)) * Math.sqrt(Math.max(0.0001, 1 - Math.pow(t, 9))) : Math.pow(1 - t, shape === "hook" ? 0.55 : 0.85) + 0.02);
      for (let step = 0; step < round; step += 1) {
        const a = (step / round) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        // Each half is round on the outside and flat where it meets the other.
        const y = upper ? (s > 0 ? s * h : s * h * 0.12) : (s < 0 ? s * h * 0.62 : s * h * 0.1) - deep * 0.06;
        positions.push(c * w * (upper ? 1 : 0.86), y - hook, t * long - 0.012);
      }
    }
    for (let ring = 0; ring < rings; ring += 1) for (let step = 0; step < round; step += 1) {
      const a = first + ring * round + step;
      const b = first + ring * round + ((step + 1) % round);
      indices.push(a, b, b + round, a, b + round, a + round);
    }
  }
  return finish(positions, indices, (z) => (z > length * 0.72 && plan.tip !== undefined ? plan.tip : plan.colour));
}

function finish(positions: number[], indices: number[], hex: (z: number) => number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const colours: number[] = [];
  for (let at = 0; at < positions.length; at += 3) {
    base.setHex(hex(positions[at + 2] as number));
    colours.push(base.r, base.g, base.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}
