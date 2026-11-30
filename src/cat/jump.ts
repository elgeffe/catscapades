import * as THREE from "three";
import { angleDelta, clamp, clamp01, lerp, smoothstep } from "../core/math";
import { LEG_IDS, type LegId } from "./anatomy";
import type { Cat } from "./cat";
import type { GroundSample } from "./environment";

/**
 * Jumping.
 *
 * A cat looks before it leaps, and so does this one: `plan` reads the ground
 * ahead and finds somewhere to land — a ledge above, a surface below, the far
 * side of a gap or of something low enough to clear, a narrow shelf it has to
 * land along, or failing all of those a hop along the floor — and `begin`
 * commits to an arc that ends there. `planPounce` is the same thing with a
 * victim: the arc ends with both forepaws on it.
 *
 * The leap itself has the four beats of the real thing:
 *
 *  1. crouch  — hips sink and the hind legs load;
 *  2. thrust  — the forepaws leave first, the body pitches up along the line
 *               of flight and the hind legs drive to full stretch;
 *  3. flight  — the centre of the body is in free fall. Pitch follows the
 *               velocity, forelegs reach for the landing, hind legs trail and
 *               then fold under;
 *  4. landing — forepaws touch first and take the weight; the hindquarters
 *               swing down and in behind them.
 *
 * The arc is planned, so the cat lands where the player was shown it would,
 * but only the centre of the body is on rails: every joint is still solved
 * by the rig, and the landing hands its momentum to the springs in the
 * locomotion and to the soft tissue.
 */

const GRAVITY = 9.81;
/** How far up a cat this size can get from a standing start. */
export const MAX_JUMP_UP = 1.35;
export const MAX_JUMP_DOWN = 2.4;

export type JumpKind = "up" | "down" | "over" | "hop" | "pounce";
/** The nearest and the furthest a cat will spring at something on the floor, measured from its chest, metres. */
export const POUNCE_RANGE = [0.28, 1.3] as const;
/**
 * How far off the line it means to go a cat will still spring at something,
 * radians: when it is being steered that way, and when it has been left to
 * choose for itself and need only turn its head to see what is there.
 */
export const POUNCE_CONE = { steered: 0.62, free: 0.95 } as const;
/** How low a pounce finishes: crouched over the catch. */
const POUNCE_CROUCH = 0.62;
/** How close together the forepaws come down in a pounce, as a share of how far apart they stand. */
const POUNCE_PAWS = 0.5;
/** How far out in front of where they would stand the forepaws come down in a pounce: it lands reaching. */
const POUNCE_REACH = 0.07;

export interface JumpTarget {
  /** Ground point the middle of the body ends up over. */
  readonly point: THREE.Vector3;
  /** Heading the cat lands with (a narrow ledge is landed along, not across). */
  yaw: number;
  kind: JumpKind;
  /** Height of the tallest thing between here and there. */
  clearY: number;
  /**
   * Extra height the arc needs to get there without touching anything.
   * Less than none where a jump as high as was asked for would hit the ceiling.
   */
  boost: number;
  /** How low the cat finishes: 0 on its feet .. 1 belly to the floor. */
  crouch: number;
}

export function createJumpTarget(): JumpTarget {
  return { point: new THREE.Vector3(), yaw: 0, kind: "hop", clearY: 0, boost: 0, crouch: 0 };
}

export function copyJumpTarget(from: JumpTarget, to: JumpTarget): JumpTarget {
  to.point.copy(from.point);
  to.yaw = from.yaw;
  to.kind = from.kind;
  to.clearY = from.clearY;
  to.boost = from.boost;
  to.crouch = from.crouch;
  return to;
}

type Phase = "idle" | "crouch" | "thrust" | "flight" | "land";

type Key = readonly [time: number, x: number, y: number, z: number, flex: number, droop: number];

// Paw goals in the air, relative to the girdle joint in the body's frame
// (x is mirrored for the right side): time, offset, wrist/hock flex, toe droop.
const FRONT_KEYS: readonly Key[] = [
  [0.0, 0.032, -0.15, 0.03, 0.6, 0.6],
  [0.18, 0.03, -0.115, 0.075, 1.0, 0.8],
  [0.5, 0.03, -0.12, 0.085, 0.9, 0.7],
  [0.82, 0.032, -0.17, 0.11, 0.15, 0.2],
  [1.0, 0.034, -0.185, 0.1, 0.0, 0.0],
];
const HIND_KEYS: readonly Key[] = [
  [0.0, 0.036, -0.2, -0.06, 0.0, 0.3],
  [0.14, 0.036, -0.18, -0.15, 0.0, 0.9],
  [0.38, 0.038, -0.165, -0.14, 0.1, 0.9],
  [0.74, 0.046, -0.135, -0.012, 0.6, 0.5],
  [1.0, 0.044, -0.145, 0.02, 0.45, 0.4],
];

const SCAN_START = 0.12;
const SCAN_STEP = 0.04;
const SCAN_COUNT = 54;
/** Height difference between neighbouring samples that counts as an edge rather than a step. */
const EDGE = 0.13;
const SAME = 0.05;
const BOOSTS = [0, 0.14, 0.3] as const;
/** How much higher a jump held to full power goes than one tapped, metres. */
const POWER_LIFT = 0.1;
/** Sideways offsets of the lines `plan` looks along, metres; straight ahead first. */
const SHIFTS = [0, 0.1, -0.1, 0.2, -0.2] as const;

interface Candidate {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: JumpKind;
  clearY: number;
  distance: number;
}

const heights = new Float32Array(SCAN_COUNT);
const candidates: Candidate[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, kind: "hop" as JumpKind, clearY: 0, distance: 0 }));
const order: Candidate[] = [];
const sample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const planOrigin = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const bodyRotation = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

function sampleKeys(keys: readonly Key[], time: number, out: { x: number; y: number; z: number; flex: number; droop: number }): void {
  let index = 0;
  while (index < keys.length - 2 && time > (keys[index + 1] as Key)[0]) index += 1;
  const a = keys[index] as Key;
  const b = keys[index + 1] as Key;
  const t = smoothstep(a[0], b[0], time);
  out.x = lerp(a[1], b[1], t);
  out.y = lerp(a[2], b[2], t);
  out.z = lerp(a[3], b[3], t);
  out.flex = lerp(a[4], b[4], t);
  out.droop = lerp(a[5], b[5], t);
}

export class CatJump {
  phase: Phase = "idle";
  /** Where the jump in progress (or the last one) is going. */
  readonly target = createJumpTarget();
  /** Called as the hind paws leave the ground. */
  onTakeoff: (() => void) | null = null;
  /** Called when the forepaws land, with the downward speed at touchdown in m/s. */
  onTouchdown: ((impact: number) => void) | null = null;
  /** Ground speed to carry out of the landing (set this while airborne to run on). */
  exitSpeed = 0;
  /** Where the forepaws come down, half-way between the two of them. */
  readonly paws = new THREE.Vector3();

  private time = 0;
  /** How far the floor runs on unbroken straight ahead, from the last look. */
  private level = 0;
  private crouchTime = 0.2;
  private thrustTime = 0.09;
  private flightTime = 0.4;
  private landTime = 0.2;
  private yaw0 = 0;
  private yaw1 = 0;
  private yaw2 = 0;
  private pitchStart = 0;
  private pitchCrouch = 0;
  private pitchTakeoff = 0;
  private pitchLand = 0;
  private launchSpeed = 0;
  private horizontalSpeed = 0;
  private horizontalEase = 1;
  private impact = 0;
  private bodyLength = 0.22;
  private gather = 1;
  private readonly startChest = new THREE.Vector3();
  private readonly startPelvis = new THREE.Vector3();
  private readonly crouchChest = new THREE.Vector3();
  private readonly crouchPelvis = new THREE.Vector3();
  private readonly takeoffChest = new THREE.Vector3();
  private readonly takeoffPelvis = new THREE.Vector3();
  private readonly centre0 = new THREE.Vector3();
  private readonly centre1 = new THREE.Vector3();
  private readonly landChest = new THREE.Vector3();
  private readonly landPelvis = new THREE.Vector3();
  private readonly standChest = new THREE.Vector3();
  private readonly standPelvis = new THREE.Vector3();
  private readonly lookPoint = new THREE.Vector3();
  private readonly footFrom: Record<LegId, THREE.Vector3>;
  private readonly footStart: Record<LegId, THREE.Vector3>;
  private readonly footLand: Record<LegId, THREE.Vector3>;
  private readonly footLandNormal: Record<LegId, THREE.Vector3>;
  private readonly footAir: Record<LegId, THREE.Vector3>;
  private readonly key = { x: 0, y: 0, z: 0, flex: 0, droop: 0 };
  private readonly tailPose = { lift: 0, curl: 0, sway: 0, hook: 0 };

  constructor(private readonly cat: Cat) {
    const make = (): Record<LegId, THREE.Vector3> => ({
      FL: new THREE.Vector3(),
      FR: new THREE.Vector3(),
      HL: new THREE.Vector3(),
      HR: new THREE.Vector3(),
    });
    this.footFrom = make();
    this.footStart = make();
    this.footLand = make();
    this.footLandNormal = make();
    this.footAir = make();
  }

  get active(): boolean {
    return this.phase !== "idle";
  }

  /** True from take-off until the forepaws touch down. */
  get airborne(): boolean {
    return this.phase === "flight";
  }

  /** Seconds the cat will spend in the air on the jump as planned. */
  get airTime(): number {
    return this.flightTime;
  }

  // ---- looking ------------------------------------------------------------------------

  /**
   * Looks for somewhere to jump to in the direction `yaw`. `power` (0..1)
   * lengthens a hop along the floor and raises the arc. A `fleeing` cat
   * will not consider anywhere higher than it is, and takes the lowest
   * landing going. Returns false if there is nowhere to go (or a jump is
   * already under way).
   */
  plan(yaw: number, power: number, out: JumpTarget, fleeing = false): boolean {
    if (this.active) return false;
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const environment = cat.environment;
    const origin = locomotion.centre(planOrigin);
    const base = origin.y;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const half = locomotion.restLength / 2;
    const speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    out.crouch = 0;
    if (fleeing) {
      if (this.scan(origin, yaw, 0, power, speed, true, out, "any")) return true;
    } else {
      // Somewhere higher first: along the line the cat is looking, and then along lines a little
      // to either side of it. A shelf that is nearly straight ahead is what was meant, and a cat
      // would not miss it by a whisker; still less jump down past it. Failing that, whatever
      // else lies dead ahead.
      for (const shift of SHIFTS) {
        if (this.scan(origin, yaw, shift, power, speed, false, out, "up")) return true;
      }
      if (this.scan(origin, yaw, 0, power, speed, false, out, "rest")) return true;
    }

    // ---- nothing to jump onto: a hop along the floor, as far as there is floor -------
    const wanted = clamp(0.45 + speed * 0.3 + power * 0.7, 0.45, 1.6);
    va.set(origin.x, base + 0.2, origin.z);
    vb.set(origin.x + dx * (wanted + half + 0.1), base + 0.2, origin.z + dz * (wanted + half + 0.1));
    const open = environment.sweep(va, vb, 0.07) * (wanted + half + 0.1) - half - 0.1;
    const length = Math.max(0, Math.min(wanted, this.level - half - 0.06, open));
    out.point.set(origin.x + dx * length, base, origin.z + dz * length);
    out.yaw = yaw;
    out.kind = "hop";
    out.clearY = base;
    return this.fit(out, power);
  }

  /**
   * Looks at something small on the floor ahead and plans a spring that puts
   * both forepaws on it. `yaw` is the way the cat means to go; the pounce is
   * only on if `prey` is within `cone` of that, within reach, and on the same
   * floor as the cat with a clear arc to it.
   */
  planPounce(prey: THREE.Vector3, yaw: number, out: JumpTarget, cone: number = POUNCE_CONE.steered): boolean {
    if (this.active) return false;
    const locomotion = this.cat.locomotion;
    const environment = this.cat.environment;
    const origin = locomotion.centre(planOrigin);
    const half = locomotion.restLength / 2;
    const dx = prey.x - origin.x;
    const dz = prey.z - origin.z;
    const distance = Math.hypot(dx, dz);
    if (distance - half < POUNCE_RANGE[0] || distance - half > POUNCE_RANGE[1]) return false;
    const towards = Math.atan2(dx, dz);
    if (Math.abs(angleDelta(yaw, towards)) > cone) return false;
    // It has to be on the floor the cat is on, give or take a rug, and not up in the air over it.
    if (!environment.sampleGround(prey.x, prey.z, prey.y + 0.05, prey.y - 0.3, sample)) return false;
    const floor = sample.y;
    if (Math.abs(floor - origin.y) > EDGE || prey.y - floor > 0.2) return false;
    const fx = dx / distance;
    const fz = dz / distance;
    // The forepaws go on it, at full reach, so the body comes down that much short of it.
    const short = half + locomotion.feet.FL.homeZ + POUNCE_REACH;
    out.point.set(prey.x - fx * short, floor, prey.z - fz * short);
    // There has to be floor for the hindquarters too.
    if (!environment.sampleGround(out.point.x - fx * half, out.point.z - fz * half, floor + 0.12, floor - 0.12, sample)) return false;
    out.yaw = towards;
    out.kind = "pounce";
    out.clearY = Math.max(origin.y, floor);
    out.crouch = POUNCE_CROUCH;
    return this.fit(out, 0);
  }

  /**
   * Reads the ground along one line and tries to land on what it finds.
   * `shift` moves the line sideways (to the left, metres). `want` says what
   * is worth having this time: only somewhere higher, anything but, or
   * whatever there is.
   */
  private scan(origin: THREE.Vector3, yaw: number, shift: number, power: number, speed: number, fleeing: boolean, out: JumpTarget, want: "up" | "rest" | "any"): boolean {
    const locomotion = this.cat.locomotion;
    const environment = this.cat.environment;
    const base = origin.y;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const half = locomotion.restLength / 2;
    const top = base + MAX_JUMP_UP + 0.01;
    const bottom = base - MAX_JUMP_DOWN;
    const startX = origin.x + dz * shift;
    const startZ = origin.z - dx * shift;
    // A cat with something over it (a table top, the next shelf up a cat tree) cannot get onto
    // that from where it is, and what it can get to is whatever lies under it. Looking down from
    // above, the thing overhead is all there is to see, and a cat that goes by that has nowhere
    // to jump to at all. So wherever the ground seems to be as high as what is over the cat, it
    // looks again from under that.
    const room = environment.headroom(origin.x, base + 0.02, origin.z, MAX_JUMP_UP + 0.01);
    const under = room < MAX_JUMP_UP ? base + 0.02 + room : Number.NaN;
    // Height of the ground `distance` ahead and `lateral` to the left of the line, or NaN.
    const heightAt = (distance: number, lateral = 0): number => {
      const x = startX + dx * distance + dz * lateral;
      const z = startZ + dz * distance - dx * lateral;
      let found = environment.sampleGround(x, z, top, bottom, sample) ? sample.y : Number.NaN;
      if (!Number.isNaN(under) && !(found < under - 0.02) && environment.sampleGround(x, z, under - 0.02, bottom, sample)) found = sample.y;
      return found;
    };

    for (let index = 0; index < SCAN_COUNT; index += 1) heights[index] = heightAt(SCAN_START + index * SCAN_STEP);

    // ---- every place the ground changes level is somewhere a cat might land ----------
    let count = 0;
    let previous = base;
    let clear = base;
    let level = 0;
    let unbroken = true;
    for (let index = 0; index < SCAN_COUNT && count < candidates.length; index += 1) {
      const h = heights[index] as number;
      const distance = SCAN_START + index * SCAN_STEP;
      const before = previous;
      previous = h;
      if (Number.isNaN(h)) {
        unbroken = false;
        continue;
      }
      const edge = Number.isNaN(before) || Math.abs(h - before) > EDGE;
      if (!edge) {
        if (unbroken) level = distance;
        clear = Math.max(clear, h);
        continue;
      }
      unbroken = false;
      const passed = clear;
      clear = Math.max(clear, h);
      const rise = h - base;
      const kind: JumpKind = rise > EDGE ? "up" : rise < -EDGE ? "down" : "over";
      if (want === "up" ? kind !== "up" : want === "rest" && kind === "up") continue;
      let reachable: boolean;
      if (kind === "up") reachable = rise <= MAX_JUMP_UP && distance <= lerp(1.5, 0.9, rise / MAX_JUMP_UP) + speed * 0.12;
      else if (kind === "down") reachable = distance <= 0.85 + speed * 0.2;
      else reachable = distance <= 1.25 + speed * 0.15;
      // Nothing much taller than both ends can be cleared on the way.
      if (passed - Math.max(base, h) > 0.75) reachable = false;
      if (!reachable) continue;

      // How deep is the surface? Pin both of its edges down to a centimetre. A step that could
      // be walked up or down is no end to it: the foot of a cat tree is not all there is to
      // land on when the floor carries on beyond it.
      let run = 1;
      while (index + run < SCAN_COUNT && Math.abs((heights[index + run] as number) - (heights[index + run - 1] as number)) <= EDGE) run += 1;
      const last = heights[index + run - 1] as number;
      let near = distance;
      let outside = distance - SCAN_STEP;
      for (let pass = 0; pass < 2; pass += 1) {
        const middle = (near + outside) / 2;
        if (Math.abs(heightAt(middle) - h) <= SAME) near = middle;
        else outside = middle;
      }
      let far = distance + (run - 1) * SCAN_STEP;
      if (index + run < SCAN_COUNT) {
        outside = far + SCAN_STEP;
        for (let pass = 0; pass < 2; pass += 1) {
          const middle = (far + outside) / 2;
          if (Math.abs(heightAt(middle) - last) <= EDGE) far = middle;
          else outside = middle;
        }
      } else {
        far += 0.5;
      }
      const depth = far - near;
      const inset = kind === "down" ? 0.14 + clamp(-rise * 0.1, 0, 0.14) : kind === "over" ? 0.1 : 0.05;
      const candidate = candidates[count] as Candidate;
      candidate.kind = kind;
      candidate.clearY = passed;
      candidate.distance = distance;
      candidate.y = h;
      if (depth >= inset + half * 2 + 0.09) {
        // Room to land facing the way it jumped.
        const along = near + inset + half + 0.04;
        candidate.x = startX + dx * along;
        candidate.z = startZ + dz * along;
        candidate.yaw = yaw;
        // Where it comes down may be a step up or down from the edge of the thing.
        const there = heightAt(along);
        if (!Number.isNaN(there)) candidate.y = there;
        count += 1;
        continue;
      }
      if (depth < 0.1) continue;
      // A narrow ledge: land along it, wherever there is a body length of it.
      const middle = (near + far) / 2;
      const extent = (sign: number): number => {
        let reach = 0;
        for (let step = 1; step <= 12; step += 1) {
          if (Math.abs(heightAt(middle, sign * step * 0.05) - h) > SAME) break;
          reach = step * 0.05;
        }
        return reach;
      };
      const left = extent(1);
      const right = extent(-1);
      const need = half + 0.07;
      if (left + right < need * 2) continue;
      const slide = left < need ? left - need : right < need ? need - right : 0;
      const faceLeft = Math.abs(left - right) > 0.1 ? left > right : angleDelta(yaw, locomotion.yaw) >= 0;
      candidate.x = startX + dx * middle + dz * slide;
      candidate.z = startZ + dz * middle - dx * slide;
      candidate.yaw = yaw + (faceLeft ? Math.PI / 2 : -Math.PI / 2);
      count += 1;
    }

    // ---- choose: up before anything else, nearest first; otherwise lose the least height
    order.length = 0;
    for (let index = 0; index < count; index += 1) {
      const candidate = candidates[index] as Candidate;
      // A cat getting out of the way wants the floor, not a higher shelf.
      if (!fleeing || candidate.kind !== "up") order.push(candidate);
    }
    order.sort((a, b) => {
      if (fleeing) return Math.abs(a.y - b.y) > 0.02 ? a.y - b.y : a.distance - b.distance;
      const upA = a.kind === "up" ? 0 : 1;
      const upB = b.kind === "up" ? 0 : 1;
      if (upA !== upB) return upA - upB;
      if (upA === 0) return a.distance - b.distance;
      return Math.abs(b.y - a.y) > 0.02 ? b.y - a.y : a.distance - b.distance;
    });
    if (shift === 0) this.level = level;
    for (const candidate of order) {
      out.point.set(candidate.x, candidate.y, candidate.z);
      out.yaw = candidate.yaw;
      out.kind = candidate.kind;
      out.clearY = candidate.clearY;
      if (this.fit(out, power)) return true;
    }
    return false;
  }

  /** Finds the lowest arc to `target` that touches nothing. */
  private fit(target: JumpTarget, power: number): boolean {
    for (const boost of BOOSTS) {
      target.boost = boost;
      this.solve(target, power);
      if (this.arcClear()) return true;
    }
    // Nothing as high as was asked for fits. Under a low ceiling the way out is a flatter jump than a held
    // button calls for: a cat that got on top of the cupboards has to be able to get down again.
    if (power > 0) {
      target.boost = -power * POWER_LIFT;
      this.solve(target, power);
      if (this.arcClear()) return true;
    }
    return false;
  }

  private arcClear(): boolean {
    const environment = this.cat.environment;
    const radius = 0.055;
    this.cat.centre(va);
    if (environment.sweep(va, this.centre0, radius) < 1) return false;
    va.copy(this.centre0);
    const steps = 8;
    for (let index = 1; index <= steps; index += 1) {
      this.arcPoint(index / steps, vb);
      if (environment.sweep(va, vb, radius) < 1) return false;
      va.copy(vb);
    }
    return true;
  }

  /** Centre of the body at flight time `s` (0..1). */
  private arcPoint(s: number, out: THREE.Vector3): THREE.Vector3 {
    const t = s * this.flightTime;
    const along = Math.pow(s, this.horizontalEase);
    return out.set(
      lerp(this.centre0.x, this.centre1.x, along),
      this.centre0.y + this.launchSpeed * t - 0.5 * GRAVITY * t * t,
      lerp(this.centre0.z, this.centre1.z, along),
    );
  }

  // ---- leaping ------------------------------------------------------------------------

  /** Commits to a jump. `power` (0..1) deepens the crouch and raises the arc. */
  begin(target: JumpTarget, power = 0): void {
    if (this.active) return;
    const cat = this.cat;
    const locomotion = cat.locomotion;
    copyJumpTarget(target, this.target);
    this.solve(this.target, power);
    this.exitSpeed = 0;
    this.time = 0;
    this.phase = "crouch";
    locomotion.suspended = true;
    for (const id of LEG_IDS) locomotion.feet[id].held = false;
  }

  /** Works out every key pose of the jump from where the cat is now. */
  private solve(target: JumpTarget, power: number): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const environment = cat.environment;
    const pose = cat.rig.pose;
    const length = locomotion.restLength;
    const half = length / 2;
    this.bodyLength = length;
    const speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    const running = clamp01(speed / 2.6);

    this.startChest.copy(pose.chestPosition);
    this.startPelvis.copy(pose.pelvisPosition);
    for (const id of LEG_IDS) {
      const foot = locomotion.feet[id];
      this.footFrom[id].copy(pose.legs[id].position);
      // A paw caught in the air finishes its step before the cat pushes off it.
      this.footStart[id].copy(foot.planted ? foot.position : foot.landing);
    }
    this.yaw0 = locomotion.yaw;
    const from = cat.centre(va);
    const toX = target.point.x - from.x;
    const toZ = target.point.z - from.z;
    this.yaw1 = Math.hypot(toX, toZ) > 0.08 ? Math.atan2(toX, toZ) : this.yaw0;
    // Never spin more than a quarter turn in the crouch: the hind paws are planted.
    this.yaw1 = this.yaw0 + clamp(angleDelta(this.yaw0, this.yaw1), -0.9, 0.9);
    this.yaw2 = this.yaw1 + angleDelta(this.yaw1, target.yaw);
    const fx = Math.sin(this.yaw1);
    const fz = Math.cos(this.yaw1);
    const lx = Math.sin(this.yaw2);
    const lz = Math.cos(this.yaw2);
    this.pitchStart = Math.atan2(
      (this.startChest.y - locomotion.chestHeight) - (this.startPelvis.y - locomotion.pelvisHeight),
      length,
    );

    // ---- where it ends -------------------------------------------------------------
    const frontGround = va.set(target.point.x + lx * half, target.point.y, target.point.z + lz * half);
    const rearGround = vb.set(target.point.x - lx * half, target.point.y, target.point.z - lz * half);
    for (const ground of [frontGround, rearGround]) {
      if (environment.sampleGround(ground.x, ground.z, target.point.y + 0.12, target.point.y - 0.12, sample)) ground.y = sample.y;
    }
    const pounce = target.kind === "pounce";
    // The same carriage the locomotion will hold it at when it takes over again.
    const carriage = 1 - 0.3 * clamp01(target.crouch);
    this.standChest.set(frontGround.x, frontGround.y + locomotion.chestHeight * carriage, frontGround.z);
    this.standPelvis.set(rearGround.x, rearGround.y + locomotion.pelvisHeight * carriage, rearGround.z);
    for (const id of LEG_IDS) {
      const foot = locomotion.feet[id];
      const ground = foot.front ? frontGround : rearGround;
      const land = this.footLand[id];
      // Pouncing, the forepaws come down side by side on the one spot, out in front.
      const across = foot.homeX * (pounce && foot.front ? POUNCE_PAWS : 1);
      const along = foot.homeZ + (pounce && foot.front ? POUNCE_REACH : 0);
      land.set(ground.x + lz * across + lx * along, ground.y, ground.z - lx * across + lz * along);
      this.footLandNormal[id].set(0, 1, 0);
      if (environment.sampleGround(land.x, land.z, ground.y + 0.1, ground.y - 0.1, sample)) {
        land.y = sample.y;
        this.footLandNormal[id].copy(sample.normal);
      }
    }
    this.paws.addVectors(this.footLand.FL, this.footLand.FR).multiplyScalar(0.5);

    // ---- take-off ------------------------------------------------------------------
    const hindX = (this.footStart.HL.x + this.footStart.HR.x) / 2;
    const hindY = (this.footStart.HL.y + this.footStart.HR.y) / 2;
    const hindZ = (this.footStart.HL.z + this.footStart.HR.z) / 2;
    const rise = target.point.y - hindY;
    const up = rise > EDGE;
    const down = rise < -EDGE;
    const obstacle = Math.max(0, target.clearY - Math.max(hindY, target.point.y));

    // Touchdown: forepaws on their marks, chest sunk onto them, hindquarters still in the air.
    // A pounce comes down on its forepaws from above, rump in the air.
    this.pitchLand = up ? lerp(0.26, 0.4, clamp01(rise / 0.8)) : down ? lerp(-0.25, -0.5, clamp01(-rise)) : pounce ? -0.4 : -0.18;
    // Landing high, the body arrives bunched up: there is no room behind for the hindquarters.
    this.gather = up ? lerp(0.94, 0.8, clamp01(rise / 0.8)) : 1;
    this.landChest.copy(this.standChest);
    this.landChest.y -= pounce ? 0.012 : 0.03;
    this.landPelvis.set(
      this.landChest.x - lx * Math.cos(this.pitchLand) * length * this.gather,
      this.landChest.y - Math.sin(this.pitchLand) * length * this.gather,
      this.landChest.z - lz * Math.cos(this.pitchLand) * length * this.gather,
    );
    this.centre1.addVectors(this.landChest, this.landPelvis).multiplyScalar(0.5);

    // Guess the launch from the straight line, then place the take-off pose on it.
    const estimateRun = Math.hypot(this.centre1.x - (hindX + fx * half), this.centre1.z - (hindZ + fz * half));
    const steep = clamp(Math.atan2(Math.max(rise, 0) + obstacle + 0.12 + estimateRun * 0.22, Math.max(estimateRun, 0.05)), 0.25, 1.35);
    this.pitchTakeoff = down && obstacle < 0.05 ? 0.05 : steep * 0.85;
    const legAngle = lerp(steep, Math.PI / 2, 0.45) - running * 0.25;
    // The hind legs leave the ground all but straight.
    const extension = this.cat.rig.legReach.HL * 0.955;
    this.takeoffPelvis.set(
      hindX + fx * Math.cos(legAngle) * extension,
      hindY + 0.016 + Math.sin(legAngle) * extension,
      hindZ + fz * Math.cos(legAngle) * extension,
    );
    this.takeoffChest.set(
      this.takeoffPelvis.x + fx * Math.cos(this.pitchTakeoff) * length,
      this.takeoffPelvis.y + Math.sin(this.pitchTakeoff) * length,
      this.takeoffPelvis.z + fz * Math.cos(this.pitchTakeoff) * length,
    );
    this.centre0.addVectors(this.takeoffChest, this.takeoffPelvis).multiplyScalar(0.5);

    // ---- flight: free fall between the two centres ----------------------------------
    const flightRun = Math.hypot(this.centre1.x - this.centre0.x, this.centre1.z - this.centre0.z);
    const clearance = (up ? 0.045 : 0.05) + flightRun * (up ? 0.09 : down ? 0.05 : pounce ? 0.15 : 0.16) + power * POWER_LIFT + target.boost;
    const over = obstacle > 0.02 ? target.clearY + 0.2 : -Infinity;
    const apex = Math.max(this.centre0.y, this.centre1.y, over) + clearance;
    const timeUp = Math.sqrt((2 * (apex - this.centre0.y)) / GRAVITY);
    const timeDown = Math.sqrt((2 * (apex - this.centre1.y)) / GRAVITY);
    this.flightTime = timeUp + timeDown;
    this.launchSpeed = GRAVITY * timeUp;
    this.horizontalSpeed = flightRun / this.flightTime;
    this.impact = GRAVITY * timeDown;
    // Jumping up, a cat goes up and then over; jumping down, out and then down.
    const slope = (this.centre1.y - this.centre0.y) / Math.max(flightRun, 0.05);
    this.horizontalEase = slope > 0 ? 1 + clamp(slope - 0.3, 0, 1.6) * 0.55 : 1 / (1 + clamp(-slope - 0.3, 0, 1.6) * 0.35);

    // ---- crouch ---------------------------------------------------------------------
    const effort = clamp01((Math.max(rise, 0) / MAX_JUMP_UP) * 0.8 + flightRun * 0.25 + power * 0.4);
    this.pitchCrouch = up ? lerp(0.12, 0.4, effort) : down ? -0.25 : 0.02;
    const sink = lerp(0.045, 0.085, effort) * (1 - 0.4 * running);
    this.crouchPelvis.set(hindX + fx * 0.012, hindY + locomotion.pelvisHeight - sink, hindZ + fz * 0.012);
    const crouchLength = length * 0.95;
    this.crouchChest.set(
      this.crouchPelvis.x + fx * Math.cos(this.pitchCrouch) * crouchLength,
      this.crouchPelvis.y + (locomotion.chestHeight - locomotion.pelvisHeight) + Math.sin(this.pitchCrouch) * crouchLength,
      this.crouchPelvis.z + fz * Math.cos(this.pitchCrouch) * crouchLength,
    );
    // Reaching over an edge: chest forward and down, hips still high.
    if (down) this.crouchPelvis.y += sink * 0.6;

    // A running cat does not stop to think about it.
    this.crouchTime = lerp(0.13, 0.26, effort) * lerp(1, 0.3, running);
    this.thrustTime = lerp(0.075, 0.11, effort);
    this.landTime = lerp(0.17, 0.26, clamp01(this.impact / 4));
    if (pounce) this.lookPoint.copy(this.paws);
    else this.lookPoint.set(target.point.x + lx * half, target.point.y + 0.05, target.point.z + lz * half);
  }

  /** Abandons a jump that has not left the ground yet. */
  cancel(): void {
    if (this.phase !== "crouch") return;
    this.phase = "idle";
    this.cat.tailOverride = null;
    this.cat.locomotion.suspended = false;
    this.cat.locomotion.adopt(0);
  }

  /** Advances the jump and writes the pose. Call between locomotion and the rig solve. */
  update(dt: number): void {
    if (this.phase === "idle") return;
    const cat = this.cat;
    this.time += dt;
    if (this.phase === "crouch" && this.time >= this.crouchTime) {
      this.time -= this.crouchTime;
      this.phase = "thrust";
    }
    if (this.phase === "thrust" && this.time >= this.thrustTime) {
      this.time -= this.thrustTime;
      this.phase = "flight";
      this.snapshotAir();
      cat.tailFloor = -1000;
      this.onTakeoff?.();
    }
    if (this.phase === "flight" && this.time >= this.flightTime) {
      this.time -= this.flightTime;
      this.phase = "land";
      this.snapshotAir();
      cat.tailFloor = this.target.point.y;
      cat.flesh.kick(va.set(0, -this.impact * 0.22, 0));
      this.onTouchdown?.(this.impact);
    }
    if (this.phase === "land" && this.time >= this.landTime) {
      this.finish();
      return;
    }
    const tail = this.tailPose;
    cat.tailOverride = tail;
    switch (this.phase) {
      case "crouch":
        // Tail low and still, like a spring being wound.
        tail.lift = 0.05;
        tail.curl = 0.15;
        tail.hook = 0.25;
        tail.sway = 0;
        this.poseCrouch(this.time / this.crouchTime);
        break;
      case "thrust":
        tail.lift = -0.1;
        tail.curl = 0.05;
        tail.hook = 0.1;
        this.poseThrust(this.time / this.thrustTime);
        break;
      case "flight": {
        // The tail streams out behind and then swings up to check the rotation.
        const s = this.time / this.flightTime;
        tail.lift = lerp(0.1, 0.75, smoothstep(0.3, 1, s));
        tail.curl = lerp(0.05, 0.3, s);
        tail.hook = 0.15;
        this.poseFlight(s);
        break;
      }
      case "land":
        tail.lift = 0.8;
        tail.curl = 0.35;
        tail.hook = 0.5;
        this.poseLand(this.time / this.landTime);
        break;
      default:
        break;
    }
  }

  // ---- phases -------------------------------------------------------------------------

  private poseCrouch(u: number): void {
    const pose = this.cat.rig.pose;
    const e = u * u * (3 - 2 * u);
    pose.chestPosition.lerpVectors(this.startChest, this.crouchChest, e);
    pose.pelvisPosition.lerpVectors(this.startPelvis, this.crouchPelvis, e);
    this.orient(lerp(this.pitchStart, this.pitchCrouch, e), lerp(this.yaw0, this.yaw1, e * 0.6), lerp(0, 0.25, e), 0);
    // Paws that were in mid-step come down first.
    const settle = smoothstep(0, 0.45, u);
    for (const id of LEG_IDS) {
      const target = this.plant(id, this.footStart[id], UP, this.yaw0);
      if (settle < 1) {
        target.position.lerpVectors(this.footFrom[id], this.footStart[id], settle);
        target.position.y += Math.sin(Math.PI * settle) * 0.01;
      }
    }
    this.head(lerp(0.2, 1, e));
  }

  private poseThrust(u: number): void {
    const pose = this.cat.rig.pose;
    // The chest goes first; the hips follow as the hind legs straighten.
    pose.chestPosition.lerpVectors(this.crouchChest, this.takeoffChest, Math.pow(u, 1.5));
    pose.pelvisPosition.lerpVectors(this.crouchPelvis, this.takeoffPelvis, Math.pow(u, 2.3));
    const pitch = lerp(this.pitchCrouch, this.pitchTakeoff, u);
    const yaw = lerp(lerp(this.yaw0, this.yaw1, 0.6), this.yaw1, u);
    this.orient(pitch, yaw, lerp(0.25, -0.25, u), 0);
    this.plant("HL", this.footStart.HL, UP, this.yaw0);
    this.plant("HR", this.footStart.HR, UP, this.yaw0);
    const lift = smoothstep(0.15, 0.9, u);
    for (const id of ["FL", "FR"] as const) {
      const air = this.airGoal(id, FRONT_KEYS, 0, pose.chestPosition, vc);
      const target = pose.legs[id];
      target.position.lerpVectors(this.footStart[id], air, lift);
      target.normal.copy(UP).applyQuaternion(bodyRotation).lerp(UP, 1 - lift).normalize();
      target.yaw = yaw;
      target.flex = this.key.flex * lift;
      target.droop = this.key.droop * lift;
      target.heel = 0;
    }
    this.head(1);
  }

  private poseFlight(s: number): void {
    const pose = this.cat.rig.pose;
    const centre = this.arcPoint(s, va);
    const t = s * this.flightTime;

    // Pitch: along the launch, then along the velocity, then set up for the landing.
    const vy = this.launchSpeed - GRAVITY * t;
    const follow = clamp(Math.atan2(vy, Math.max(this.horizontalSpeed, 0.35)), -1.2, 1.3) * 0.8;
    let pitch = lerp(this.pitchTakeoff, follow, smoothstep(0, 0.35, s));
    pitch = lerp(pitch, this.pitchLand, smoothstep(0.5, 1, s));
    // Any turn happens in the middle of the air, when nothing is touching anything.
    const yaw = this.yaw1 + (this.yaw2 - this.yaw1) * smoothstep(0.2, 0.9, s);
    // Stretched at full flight, gathering again before the landing.
    const stretch = (1 + 0.05 * Math.sin(Math.PI * s)) * lerp(1, this.gather, smoothstep(0.55, 1, s));
    const half = (this.bodyLength * stretch) / 2;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const reach = Math.cos(pitch) * half;
    const lift = Math.sin(pitch) * half;
    pose.chestPosition.set(centre.x + fx * reach, centre.y + lift, centre.z + fz * reach);
    pose.pelvisPosition.set(centre.x - fx * reach, centre.y - lift, centre.z - fz * reach);
    const arch = lerp(-0.25, 0.15, s) + (1 - this.gather) * 1.6 * smoothstep(0.55, 1, s);
    this.orient(pitch, yaw, arch, Math.sin(Math.PI * s) * (this.yaw2 - this.yaw1) * 0.12);

    const arriving = smoothstep(0.72, 1, s);
    for (const id of ["FL", "FR"] as const) {
      const air = this.airGoal(id, FRONT_KEYS, s, pose.chestPosition, vc);
      const target = pose.legs[id];
      target.position.lerpVectors(air, this.footLand[id], arriving);
      target.normal.copy(UP).applyQuaternion(bodyRotation).lerp(this.footLandNormal[id], arriving).normalize();
      target.yaw = yaw;
      target.flex = this.key.flex * (1 - arriving);
      target.droop = this.key.droop * (1 - arriving);
      target.heel = 0;
    }
    const leaving = smoothstep(0, 0.1, s);
    for (const id of ["HL", "HR"] as const) {
      const air = this.airGoal(id, HIND_KEYS, s, pose.pelvisPosition, vc);
      const target = pose.legs[id];
      target.position.lerpVectors(this.footAir[id], air, leaving);
      target.normal.copy(UP).applyQuaternion(bodyRotation);
      target.yaw = yaw;
      target.flex = this.key.flex * leaving;
      target.droop = this.key.droop * leaving;
      target.heel = 0;
    }
    this.head(1 - smoothstep(0.8, 1, s) * 0.5);
  }

  private poseLand(u: number): void {
    const pose = this.cat.rig.pose;
    const e = u * u * (3 - 2 * u);
    // The forequarters sink under the impact and recover; the hindquarters arrive.
    const dip = Math.sin(Math.PI * Math.pow(u, 0.7)) * clamp(this.impact * 0.011, 0.01, 0.045);
    pose.chestPosition.lerpVectors(this.landChest, this.standChest, e);
    pose.chestPosition.y -= dip;
    pose.pelvisPosition.lerpVectors(this.landPelvis, this.standPelvis, e);
    // Hips come down a touch before they come forward.
    pose.pelvisPosition.y -= Math.sin(Math.PI * u) * 0.02;
    this.orient(lerp(this.pitchLand, 0, e), this.yaw2, lerp(0.15 + (1 - this.gather) * 1.6, 0, e), 0);
    for (const id of ["FL", "FR"] as const) this.plant(id, this.footLand[id], this.footLandNormal[id], this.yaw2);
    const arriving = smoothstep(0, 0.8, u);
    for (const id of ["HL", "HR"] as const) {
      const air = this.airGoal(id, HIND_KEYS, 1, pose.pelvisPosition, vc);
      const land = this.footLand[id];
      // Coming up onto a ledge, the paws have to come over its edge, not through it.
      air.y = Math.max(air.y, land.y + 0.012);
      const target = pose.legs[id];
      target.position.lerpVectors(air, land, arriving);
      target.position.y += Math.sin(Math.PI * arriving) * 0.015;
      target.normal.copy(UP).applyQuaternion(bodyRotation).lerp(this.footLandNormal[id], arriving).normalize();
      target.yaw = this.yaw2;
      target.flex = this.key.flex * (1 - arriving);
      target.droop = this.key.droop * (1 - arriving);
      target.heel = 0;
    }
    this.head(0.5 * (1 - e));
  }

  private finish(): void {
    const cat = this.cat;
    const pose = cat.rig.pose;
    pose.chestPosition.copy(this.standChest);
    pose.pelvisPosition.copy(this.standPelvis);
    this.orient(0, this.yaw2, 0, 0);
    for (const id of LEG_IDS) this.plant(id, this.footLand[id], this.footLandNormal[id], this.yaw2);
    this.phase = "idle";
    cat.tailOverride = null;
    cat.tailFloor = null;
    const locomotion = cat.locomotion;
    locomotion.suspended = false;
    locomotion.adopt(this.exitSpeed);
    // Hand what is left of the landing to the springs: the body dips and recovers.
    locomotion.setVerticalVelocity(-this.impact * 0.1, -this.impact * 0.22);
    cat.flesh.kick(va.set(0, -this.impact * 0.3, 0));
  }

  // ---- helpers ------------------------------------------------------------------------

  private orient(pitch: number, yaw: number, spineFlex: number, roll: number): void {
    const pose = this.cat.rig.pose;
    bodyRotation.setFromEuler(euler.set(-pitch, yaw, roll));
    // Positive flex arches the back (pelvis tucked under, chest tipped down).
    pose.pelvisRotation.setFromEuler(euler.set(-(pitch + spineFlex), yaw, roll));
    pose.chestRotation.setFromEuler(euler.set(-(pitch - spineFlex * 0.5), yaw, roll * 0.6));
  }

  private plant(id: LegId, position: THREE.Vector3, normal: THREE.Vector3, yaw: number): { position: THREE.Vector3 } {
    const target = this.cat.rig.pose.legs[id];
    target.position.copy(position);
    target.normal.copy(normal);
    target.yaw = yaw;
    target.flex = 0;
    target.droop = 0;
    target.heel = 0;
    return target;
  }

  /** Where a paw is held in the air at flight time `s`, in world space. Leaves flex/droop in `this.key`. */
  private airGoal(id: LegId, keys: readonly Key[], s: number, joint: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    sampleKeys(keys, s, this.key);
    const side = id[1] === "L" ? 1 : -1;
    return out.set(this.key.x * side, this.key.y, this.key.z).applyQuaternion(bodyRotation).add(joint);
  }

  private snapshotAir(): void {
    const pose = this.cat.rig.pose;
    for (const id of LEG_IDS) this.footAir[id].copy(pose.legs[id].position);
  }

  private head(attention: number): void {
    const cat = this.cat;
    const pose = cat.rig.pose;
    const rest = cat.locomotion.headRest;
    // Carry the head on the chest, eyes on the landing.
    va.copy(rest).applyQuaternion(pose.chestRotation).add(pose.chestPosition);
    pose.headPosition.copy(va);
    const dx = this.lookPoint.x - va.x;
    const dy = this.lookPoint.y - va.y;
    const dz = this.lookPoint.z - va.z;
    const chestYaw = cat.heading;
    const yaw = chestYaw + clamp(angleDelta(chestYaw, Math.atan2(dx, dz)), -0.8, 0.8) * attention;
    const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.8, 0.9) * attention;
    pose.headRotation.setFromEuler(euler.set(-pitch, yaw, 0));
  }
}
