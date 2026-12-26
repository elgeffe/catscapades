import * as THREE from "three";
import { clamp, clamp01, damp, drift, lerp, smoothstep, wrap01 } from "../core/math";
import { LEGS, legJoint, TAIL_BONES, type LegName } from "./body";
import type { BeastModel } from "./beast-model";
import type { LegPlan } from "./plan";

/**
 * Moves an animal's bones. It is told once a frame how fast the animal is
 * going and what it has its mind on, and works out the rest: which foot is
 * down, where the knees go, how far the head is up.
 *
 * Feet come first. Each one is planted while it is down and carried forward
 * while it is up, and the legs are bent to reach them, so that nothing skates.
 * Everything is worked out from the side, in the plane the leg swings in,
 * which is all that an animal walking about needs.
 */

export interface BeastMood {
  /** Metres a second over the ground, and how fast it goes when it is in no hurry. */
  readonly speed: number;
  readonly pace: number;
  /** 0..1: it has seen something. */
  readonly alert: number;
  readonly blinking: boolean;
  /** 0..1 on its feet: a dog on a rope says when it is up. Left out, the rig decides. */
  readonly stood?: number;
  readonly barking?: boolean;
  /** 0..1 as it leans on a rope. */
  readonly strain?: number;
  readonly carrying?: boolean;
}

/** When in the stride each foot goes down, for a walk, a trot, and a gallop; and how much of the stride it stays there. */
const WALK: Record<LegName, number> = { HL: 0, FL: 0.24, HR: 0.5, FR: 0.74 };
const TROT: Record<LegName, number> = { HL: 0, FL: 0.5, HR: 0.5, FR: 0 };
const BOUND: Record<LegName, number> = { HL: 0, FL: 0.46, HR: 0.07, FR: 0.56 };

const GRAVITY = 9.81;

interface Point {
  y: number;
  z: number;
}

const turned = (a: number, y: number, z: number, out: Point): Point => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  out.y = y * c - z * s;
  out.z = y * s + z * c;
  return out;
};

class LegRig {
  readonly bones: readonly THREE.Bone[];
  readonly fore: boolean;
  readonly side: number;
  /** Lengths and rest angles of the three sticks, the angle being that of the stick below its joint. */
  private readonly upper: number;
  private readonly lower: number;
  private readonly restUpper: number;
  private readonly restLower: number;
  private readonly bend: number;
  readonly rest: readonly (readonly [number, number])[];
  phase = 0;

  constructor(readonly name: LegName, readonly plan: LegPlan, model: BeastModel) {
    this.fore = name[0] === "F";
    this.side = name[1] === "L" ? 1 : -1;
    this.bones = ["upper", "lower", "foot", "toe"].map((part) => model.skeleton.bone(`${name}.${part}`));
    this.rest = [0, 1, 2, 3].map((index) => {
      const joint = legJoint(plan, index as 0 | 1 | 2 | 3, this.side);
      return [joint[1], joint[2]] as const;
    });
    const [a, b, c] = this.rest as [readonly [number, number], readonly [number, number], readonly [number, number]];
    this.upper = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.lower = Math.hypot(c[0] - b[0], c[1] - b[1]);
    this.restUpper = Math.atan2(b[1] - a[1], -(b[0] - a[0]));
    this.restLower = Math.atan2(c[1] - b[1], -(c[0] - b[0]));
    // Which side of the line from top to bottom the joint in the middle is on.
    this.bend = Math.sign((b[1] - a[1]) * -(c[0] - a[0]) - -(b[0] - a[0]) * (c[1] - a[1])) || 1;
  }

  /**
   * Bends the leg so that its knuckles are at `knuckle`, with the bone above
   * them turned by `foot` from how it stands at rest and the toes by `toe`.
   * `hip` is where the top of the leg has got to and `parent` how far what it
   * hangs from is turned.
   */
  reach(hip: Point, parent: number, knuckle: Point, foot: number, toe: number, splay: number): void {
    const [, , c, d] = this.rest as readonly (readonly [number, number])[];
    const heel = turned(foot, (c as readonly [number, number])[0] - (d as readonly [number, number])[0], (c as readonly [number, number])[1] - (d as readonly [number, number])[1], scratch);
    const y = knuckle.y + heel.y - hip.y;
    const z = knuckle.z + heel.z - hip.z;
    const far = clamp(Math.hypot(y, z), Math.abs(this.upper - this.lower) * 1.02 + 1e-4, (this.upper + this.lower) * 0.999);
    const line = Math.atan2(z, -y);
    const open = Math.acos(clamp((this.upper ** 2 + far ** 2 - this.lower ** 2) / (2 * this.upper * far), -1, 1));
    const upper = line + this.bend * open;
    const ky = -Math.cos(upper) * this.upper;
    const kz = Math.sin(upper) * this.upper;
    const lower = Math.atan2(Math.sin(line) * far - kz, -(-Math.cos(line) * far - ky));
    // A stick's angle grows as its end swings forward, which is a turn the other way about x.
    const turnUpper = -(upper - this.restUpper);
    const turnLower = -(lower - this.restLower);
    const [first, second, third, fourth] = this.bones as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone];
    first.rotation.set(turnUpper - parent, 0, splay * this.side);
    second.rotation.x = turnLower - turnUpper;
    third.rotation.x = foot - turnLower;
    fourth.rotation.x = toe - foot;
  }
}

const scratch: Point = { y: 0, z: 0 };
const top: Point = { y: 0, z: 0 };
const knuckle: Point = { y: 0, z: 0 };
const sum: Point = { y: 0, z: 0 };

export class BeastRig {
  private readonly legs: LegRig[];
  private readonly pelvis: THREE.Bone;
  private readonly spine: THREE.Bone;
  private readonly chest: THREE.Bone;
  private readonly neck: THREE.Bone;
  private readonly neck2: THREE.Bone;
  private readonly head: THREE.Bone;
  private readonly ears: readonly THREE.Bone[];
  private readonly tail: readonly THREE.Bone[];
  private readonly tall: number;
  /** How far the chest and the rump each have to come down for it to be lying or sitting on the ground. */
  private readonly chestDrop: number;
  private readonly rumpDrop: number;
  /** How steeply the tail hangs when it is stood up. */
  private readonly slope: number;
  private time = 0;
  private stride = 0;
  private moving = 0;
  private quick = 0;
  private still = 0;
  private lie = 0;
  private sit = 0;
  private rear = 0;
  private alert = 0;
  private feeding = 0;
  private shut = 0;
  private readonly seed: number;

  constructor(private readonly model: BeastModel, seed = 0) {
    const plan = model.plan;
    const skeleton = model.skeleton;
    this.legs = LEGS.map((name) => new LegRig(name, name[0] === "F" ? plan.front : plan.hind, model));
    this.pelvis = skeleton.bone("pelvis");
    this.spine = skeleton.bone("spine");
    this.chest = skeleton.bone("chest");
    this.neck = skeleton.bone("neck");
    this.neck2 = skeleton.bone("neck2");
    this.head = skeleton.bone("head");
    this.ears = [skeleton.bone("ear.L"), skeleton.bone("ear.R")];
    this.tail = Array.from({ length: TAIL_BONES }, (_, index) => skeleton.bone(`tail${index}`));
    this.tall = (plan.front.joints[0][0] + plan.hind.joints[0][0]) / 2;
    let belly = Infinity;
    let rump = Infinity;
    for (const [y, z, , high] of plan.trunk) {
      if (z > 0) belly = Math.min(belly, y - high);
      else if (z < plan.hind.joints[0][1] * 0.6) rump = Math.min(rump, y - high);
    }
    this.chestDrop = Math.max(0, belly - plan.hair.body * 0.3);
    this.rumpDrop = Math.max(0, rump - plan.hair.body * 0.3);
    const root = plan.tail[0] as readonly number[];
    const end = plan.tail[Math.min(plan.tail.length - 1, 3)] as readonly number[];
    this.slope = Math.max(0, Math.atan2((root[0] as number) - (end[0] as number), (root[1] as number) - (end[1] as number)));
    this.seed = seed;
    this.time = seed * 3.7;
    this.still = 4 + (seed % 5);
  }

  /** Where its mouth is, in the animal's own space: whatever it carries is carried there. */
  mouth(out: THREE.Vector3): THREE.Vector3 {
    const nose = this.model.plan.muzzle[this.model.plan.muzzle.length - 1] as readonly number[];
    const rest = this.model.skeleton.rest("head");
    out.set(0, (nose[0] as number) - (nose[3] as number) * 1.2 - rest.y, (nose[1] as number) * 0.985 - rest.z);
    return this.model.group.worldToLocal(this.head.localToWorld(out));
  }

  update(mood: BeastMood, dt: number): void {
    const plan = this.model.plan;
    const motion = plan.motion;
    this.time += dt;
    const time = this.time;
    const speed = mood.speed;
    const going = speed > 0.02 ? 1 : 0;
    this.moving = damp(this.moving, going, going ? 9 : 6, dt);
    this.still = speed > 0.03 || mood.alert > 0.4 ? 0 : this.still + dt;
    this.alert = damp(this.alert, mood.alert, 6, dt);

    // ---- what it is doing with itself while it is not going anywhere -------
    const settled = mood.stood === undefined ? smoothstep(2.5, 3, this.still) : 1 - mood.stood;
    const down = mood.stood !== undefined ? "lie" : motion.rest;
    this.lie = damp(this.lie, down === "lie" ? settled : 0, 3.2, dt);
    this.sit = damp(this.sit, down === "sit" ? settled : 0, 3.2, dt);
    this.rear = damp(this.rear, motion.upright ? smoothstep(0.35, 0.8, mood.alert) * (1 - this.moving) : 0, 5, dt);
    const lying = smoothstep(0, 1, this.lie);
    const sitting = smoothstep(0, 1, this.sit);
    const rearing = smoothstep(0, 1, this.rear);
    const upOn = 1 - Math.max(lying, sitting, rearing);

    // ---- the stride --------------------------------------------------------
    const froude = speed / Math.sqrt(GRAVITY * this.tall);
    this.quick = damp(this.quick, motion.gait === "hop" ? 2 : motion.gait === "plod" ? 0 : smoothstep(0.42, 0.6, froude) + smoothstep(1.15, 1.45, froude), 6, dt);
    const hop = motion.gait === "hop";
    const cadence = 0.25 * Math.sqrt(GRAVITY / this.tall) * (1 + 0.55 * Math.min(3, froude)) * (hop ? 0.62 : motion.gait === "plod" ? 0.8 : 1);
    this.stride = wrap01(this.stride + cadence * dt * this.moving);
    const trot = clamp01(this.quick);
    const run = clamp01(this.quick - 1);
    const duty = lerp(lerp(0.64, 0.48, trot), hop ? 0.36 : 0.32, run);
    const step = Math.min((speed / cadence) * duty, this.tall * (hop ? 1.1 : 1.25));

    // ---- the body ----------------------------------------------------------
    const s = this.stride * Math.PI * 2;
    const flight = run * this.moving;
    let rise = this.tall * (0.012 * Math.cos(s * 2) * (1 - run) * this.moving);
    // In a bound it goes up off its hind legs, over, and down on its front ones.
    rise += flight * this.tall * (hop ? 0.42 : 0.1) * Math.max(0, Math.sin(s - (hop ? 1.5 : 0.9)));
    let pitch = flight * (hop ? 0.2 : 0.12) * Math.sin(s + 2.2);
    const flex = flight * (hop ? 0.18 : 0.24) * Math.sin(s + 0.4);
    const breath = Math.sin(time * (1.7 + 3 * this.moving)) * 0.5 + 0.5;

    const rest = this.model.skeleton;
    const pelvisRest = rest.rest("pelvis");
    const chestRest = rest.rest("chest");
    const spineRest = rest.rest("spine");
    const long = chestRest.z - pelvisRest.z;
    const low = Math.max(lying * this.rumpDrop, sitting * this.rumpDrop * 1.02, rearing * this.rumpDrop * 0.7);
    // Lying, both ends are down; sat, only the one.
    pitch += lying * -Math.atan2(this.rumpDrop - this.chestDrop, long);
    pitch += sitting * -Math.asin(clamp((this.rumpDrop * 0.92) / long, 0, 0.85));
    pitch += rearing * -1.15;
    pitch -= (mood.strain ?? 0) * 0.16;
    this.pelvis.position.set(0, pelvisRest.y + rise - low, pelvisRest.z + sitting * long * 0.16 - rearing * long * 0.1);
    const sway = Math.sin(s) * this.moving * (1 - run);
    const curl = lying * 0.0 + sitting * 0.12;
    this.pelvis.rotation.set(pitch + curl - flex, sway * 0.05, sway * 0.035);
    this.spine.rotation.set(-curl + flex, -sway * 0.05 + drift(time * 0.15, this.seed) * 0.05 * (1 - this.moving), -sway * 0.02);
    this.chest.rotation.set(flex * 0.8, -sway * 0.04, -sway * 0.03);
    this.spine.scale.set(1 + 0.012 * breath, 1 + 0.01 * breath, 1);
    const a0 = pitch + curl - flex;
    const a1 = pitch;
    const a2 = pitch + flex * 0.8;

    // ---- the legs ----------------------------------------------------------
    for (const leg of this.legs) {
      const name = leg.name;
      const first = lerp(lerp(WALK[name], nearest(TROT[name], WALK[name]), trot), nearest(BOUND[name], TROT[name]), run);
      const t = wrap01(this.stride - first);
      const [, , , ground] = leg.rest as readonly (readonly [number, number])[];
      const [hipRest] = leg.rest as readonly (readonly [number, number])[];
      const g = ground as readonly [number, number];
      const h = hipRest as readonly [number, number];
      // Where the top of the leg has got to, by way of the bones it hangs from.
      top.y = this.pelvis.position.y;
      top.z = this.pelvis.position.z;
      if (leg.fore) {
        turned(a0, spineRest.y - pelvisRest.y, spineRest.z - pelvisRest.z, sum);
        top.y += sum.y;
        top.z += sum.z;
        turned(a1, chestRest.y - spineRest.y, chestRest.z - spineRest.z, sum);
        top.y += sum.y;
        top.z += sum.z;
        turned(a2, h[0] - chestRest.y, h[1] - chestRest.z, sum);
      } else turned(a0, h[0] - pelvisRest.y, h[1] - pelvisRest.z, sum);
      top.y += sum.y;
      top.z += sum.z;

      const hoofed = leg.plan.foot === "hoof";
      let lift = 0;
      let forward: number;
      let foot = 0;
      let toe = 0;
      if (t < duty) {
        const u = t / duty;
        forward = lerp(0.5, -0.5, u) * step;
        // It rolls up on to its toes as it is left behind.
        const roll = smoothstep(0.55, 1, u);
        foot = roll * (leg.fore ? 0.35 : 0.3);
        lift = roll * g[0] * 0.8;
        toe = roll * 0.25;
      } else {
        const u = (t - duty) / (1 - duty);
        forward = lerp(-0.5, 0.5, smoothstep(0, 1, u)) * step;
        const up = Math.sin(Math.PI * Math.pow(u, 0.8));
        lift = up * this.tall * lerp(hoofed ? 0.06 : 0.1, 0.2, clamp01(froude)) + (1 - u) * g[0] * 0.8;
        // A front foot folds back under the wrist on the way through, and a hind one trails.
        foot = up * (leg.fore ? (hoofed ? 0.75 : 1.05) : 0.12) + (1 - u) * 0.3 * (1 - up);
        toe = foot * 1.25;
      }
      // One that goes in hops pushes off from under itself and leaves its hind feet behind it.
      if (hop && !leg.fore) forward -= step * 0.45;
      knuckle.y = g[0] + lift * this.moving + rise * run * 0.9;
      knuckle.z = g[1] + forward * this.moving;
      foot *= this.moving;
      toe *= this.moving;
      let splay = 0;

      // Down on the ground: the forelegs laid out in front, or stood under it; the hind legs folded, on their heels.
      const c = leg.rest[2] as readonly [number, number];
      const cannon = Math.hypot(c[0] - g[0], c[1] - g[1]);
      const stands = Math.atan2(c[1] - g[1], c[0] - g[0]);
      if (leg.fore) {
        const laid = -(Math.PI / 2 + 0.03) - stands;
        const thick = leg.plan.thick[2];
        const forearm = Math.hypot(c[0] - (leg.rest[1] as readonly number[])[0]!, c[1] - (leg.rest[1] as readonly number[])[1]!);
        knuckle.y = lerp(knuckle.y, Math.max(g[0], thick), lying);
        knuckle.z = lerp(knuckle.z, top.z + forearm * 0.8 + cannon, lying);
        foot = lerp(foot, laid, lying);
        toe = lerp(toe, 0, lying);
        knuckle.z = lerp(knuckle.z, top.z - (h[1] - g[1]) * 0.4, sitting);
        // Up on end, its hands hang in front of its chest.
        knuckle.y = lerp(knuckle.y, top.y - this.tall * 0.42, rearing);
        knuckle.z = lerp(knuckle.z, top.z + this.tall * 0.34, rearing);
        foot = lerp(foot, 0.5, rearing);
        toe = lerp(toe, 1.3, rearing);
      } else {
        const flat = lying + sitting + rearing * 0.9;
        const laid = Math.PI / 2 - 0.05 + stands;
        knuckle.y = lerp(knuckle.y, Math.max(g[0], leg.plan.thick[2] * 0.9), clamp01(flat));
        knuckle.z = lerp(knuckle.z, top.z + cannon * 0.62 + this.tall * 0.12, clamp01(flat));
        foot = lerp(foot, -laid, clamp01(flat));
        toe = lerp(toe, 0, clamp01(flat));
        splay = 0.22 * clamp01(lying + sitting);
      }
      leg.reach(top, leg.fore ? a2 : a0, knuckle, foot, toe, splay);
    }

    // ---- the head ----------------------------------------------------------
    // It feeds, or noses about, for a while, and then has a look round.
    const mind = drift(time * 0.09, this.seed + 7);
    const wants = mood.carrying || mood.barking ? 0 : (1 - this.alert) * (1 - this.moving * 0.9) * Math.max(0, 1 - lying - sitting) * smoothstep(-0.25, 0.05, mind);
    this.feeding = damp(this.feeding, wants, 2.2, dt);
    const nibble = this.feeding * Math.sin(time * 5.5) * 0.03;
    const down2 = this.feeding * motion.graze;
    const bob = Math.sin(s * 2 + 0.6) * 0.035 * this.moving * (1 - run);
    const bark = mood.barking ? Math.max(0, Math.sin(time * 11)) : 0;
    const up = this.alert * 0.22 + bark * 0.3 + lying * 0.12;
    const look = (1 - this.feeding) * (1 - this.moving * 0.8) * (drift(time * 0.32, this.seed + 3) * (0.75 - 0.5 * this.alert));
    const nod = (1 - this.feeding) * drift(time * 0.27, this.seed + 5) * 0.1 * (1 - this.moving);
    // The neck undoes what the back does, so that the head stays level, and then goes where it is wanted.
    const lean = down2 * 0.62 - up - a2 * 0.55 + bob;
    this.neck.rotation.set(lean, look * 0.35, 0);
    this.neck2.rotation.set(down2 * 0.38 - a2 * 0.25, look * 0.3, 0);
    this.head.rotation.set(-down2 * 0.42 + nibble + nod + up * 0.8 - a2 * 0.2 - bob - bark * 0.35, look * 0.4, drift(time * 0.21, this.seed + 9) * 0.08 * (1 - this.moving));

    this.ears.forEach((ear, index) => {
      const side = index === 0 ? 1 : -1;
      const flick = Math.pow(Math.max(0, Math.sin(time * 0.9 + index * 2.1 + this.seed)), 60) * 0.5;
      const swing = Math.sin(s * 2 - 0.8) * 0.12 * this.moving * ((plan.ear?.fold ?? 0) > 1 ? 1 : 0.2);
      ear.rotation.set(-0.12 * this.alert + swing + 0.25 * run * this.moving, side * (0.25 * (1 - this.alert) * drift(time * 0.4, index + this.seed) + flick), side * -(flick * 0.5));
    });

    // ---- the tail ----------------------------------------------------------
    const lifted = (motion.tailUp ?? 0) * Math.max(this.moving * 0.8, this.alert, mood.strain ?? 0) * (1 - lying * 0.8);
    const wag = (motion.wag ?? 0.08) * (mood.barking ? 1.4 : 0.35 + 0.65 * this.moving) * upOnly(upOn);
    this.tail.forEach((bone, index) => {
      const late = index * 0.55;
      const beat = Math.sin(time * (mood.barking ? 19 : 5 + 3 * this.moving) - late) * wag;
      // Whatever the back is doing the tail hangs as it did; on the ground it is laid along it, and curls round.
      const settle = index === 0 ? -a0 + Math.max(lying, sitting, rearing) * this.slope : index === 1 ? Math.max(lying, sitting) * this.slope * -0.25 : 0;
      bone.rotation.set(lifted * (index < 2 ? 0.5 : 0.15) + settle, beat * (0.6 + 0.3 * index) + (lying + sitting) * 0.32, 0);
    });

    // ---- the eyes ----------------------------------------------------------
    const beat = wrap01(time * 0.21 + drift(time * 0.05, this.seed) * 0.3);
    const blinks = beat < 0.025 ? Math.sin((beat / 0.025) * Math.PI) : 0;
    this.shut = damp(this.shut, mood.blinking ? 1 : 0, 7, dt);
    this.model.blink(Math.max(this.shut, blinks));
  }
}

/** Asleep or sat down, a tail is only half in it. */
const upOnly = (up: number): number => 0.3 + 0.7 * up;

/** The same moment in the stride, written as near as can be to another, so that going between the two never goes the long way round. */
function nearest(phase: number, to: number): number {
  let best = phase;
  for (const turn of [-1, 1]) if (Math.abs(phase + turn - to) < Math.abs(best - to)) best = phase + turn;
  return best;
}
