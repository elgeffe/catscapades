import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from "../core/math";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildHumanAnatomy, SIDES, type HumanAnatomy, type Side } from "./human-anatomy";
import type { HumanModel } from "./human-model";
import { HumanPose, HumanRig } from "./human-rig";

/**
 * How the human moves: walking, standing about, sitting, crouching and what
 * the hands are doing. It knows nothing about the flat or the cat; the brain
 * (human.ts) tells it where to be and what to act out.
 */

/** What the hands are doing. */
export type Gesture =
  | "swing" // hanging, swinging with the walk
  | "hips" // hands on hips
  | "up" // thrown up in alarm
  | "shoo" // flapping at something low down
  | "dismay" // hands to the head
  | "back" // clasped behind the back
  | "read" // holding something up to look at
  | "work" // busy at a worktop
  | "type" // both hands at `reach`
  | "reach" // right hand to `reach`
  | "point" // right hand held out in front, turned towards `reach`
  | "warn" // right hand up with a finger going from side to side
  | "hold" // right hand carrying something
  | "lap" // resting on the knees
  | "stroke" // one hand laid flat on something at `reach`, the other out of the way
  | "sting" // that hand snatched back and shaken, because something has bitten it
  | "aside" // both hands down beside them, because there is somebody on their lap
  | "pat" // right hand patting their knee, to say that there is room on it
  | "flail"; // windmilling

export interface Seat {
  /** Where the hips go: x, z, and the height of the seat. */
  readonly position: THREE.Vector3;
  readonly yaw: number;
  /** How far they lean back into it, radians, beyond sitting up straight. */
  readonly recline?: number;
  /** How far out in front of the hips the feet rest, metres, if not tucked under a chair's worth. */
  readonly legs?: number;
}

const TAU = Math.PI * 2;
/** How far out in front of the hips the feet rest on an upright chair, metres. */
const SEAT_LEGS = 0.44;
/** How fast a warning finger goes from side to side, radians a second. */
const WAG_RATE = 8.5;
/** How fast a hand pats a knee: half a turn of this is one pat. */
const PAT_RATE = 9.5;
/** How the ankle moves as the foot rocks over the heel at the start of a step and the toes at the end, metres. */
const HEEL_BACK = 0.024;
const HEEL_UP = 0.019;
const TOE_FORWARD = 0.067;
const TOE_UP = 0.055;
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const forward = new THREE.Vector3();
const left = new THREE.Vector3();

export class HumanBody {
  readonly anatomy: HumanAnatomy;
  readonly skeleton: CreatureSkeleton;
  readonly rig: HumanRig;
  /** Where their feet are. */
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** Forward speed, m/s. Whoever steers sets this and moves `position`. */
  speed = 0;
  /** Sit here; null to stand. */
  seat: Seat | null = null;
  /** 0 standing .. 1 squatting on the heels. */
  crouch = 0;
  gesture: Gesture = "swing";
  /** The point `type` and `reach` go for, `point` points at and `stroke` lays a palm on, in the world. */
  readonly reach = new THREE.Vector3();
  /** For `stroke`: which hand, and the way what it is laid on faces there. */
  handed: Side = "R";
  readonly reachNormal = new THREE.Vector3(0, 1, 0);
  /** Something to look at, or null to look where they are going. */
  lookAt: THREE.Vector3 | null = null;
  /** Set to 1 to trip; it wears off by itself. */
  stumble = 0;
  /** Seconds alive. */
  time = 0;
  /** 0 standing .. 1 seated. */
  sitting = 0;
  /** 0 .. 1 as `crouch` is reached. */
  crouching = 0;

  private phase = 0;
  private previousYaw = 0;
  private turning = 0;
  private readonly lastSeat = { position: new THREE.Vector3(), yaw: 0, recline: 0, legs: SEAT_LEGS };
  private readonly walk = new HumanPose();
  private readonly sit = new HumanPose();
  private readonly squat = new HumanPose();
  /** Where each wrist is being held, relative to the shoulders. */
  private readonly hand: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(0.235, -0.5, 0), R: new THREE.Vector3(-0.235, -0.5, 0) };
  private elbowOut = 0.3;
  private elbowDown = 0;
  private readonly palmFlat: Record<Side, number> = { L: 0, R: 0 };
  private headYaw = 0;
  private headPitch = 0;
  private readonly shoulderDrop: number;
  private readonly shoulderWidth: number;

  constructor(model?: HumanModel) {
    this.anatomy = model ? model.anatomy : buildHumanAnatomy();
    this.skeleton = model ? model.skeleton : new CreatureSkeleton(this.anatomy);
    this.rig = new HumanRig(this.skeleton, this.anatomy);
    const marks = this.anatomy.landmarks;
    this.shoulderDrop = marks.shoulder.L[1] - marks.pelvis[1];
    this.shoulderWidth = marks.shoulder.L[0];
    this.update(0);
  }

  /** Puts them somewhere, standing. */
  place(position: THREE.Vector3, yaw: number): void {
    this.position.copy(position);
    this.yaw = yaw;
    this.previousYaw = yaw;
    this.speed = 0;
    this.seat = null;
    this.sitting = 0;
    this.crouching = 0;
    this.update(0);
  }

  /** The palm of a hand, in the world. */
  palm(side: Side, out: THREE.Vector3): THREE.Vector3 {
    const marks = this.anatomy.landmarks;
    out.set(marks.palm[side][0] - marks.wrist[side][0], marks.palm[side][1] - marks.wrist[side][1], marks.palm[side][2] - marks.wrist[side][2]);
    return out.applyQuaternion(this.rig.handRotation[side]).add(this.rig.wrist[side]);
  }

  /** Between the eyes, in the world. */
  eyes(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0.095, 0.09).applyQuaternion(this.rig.headRotation).add(this.rig.headPosition);
  }

  /** Just above the head, for a speech bubble. */
  crown(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0.34, 0).add(this.rig.headPosition);
  }

  update(dt: number): void {
    this.time += dt;
    const marks = this.anatomy.landmarks;
    const speed = Math.abs(this.speed);
    const moving = smoothstep(0.05, 0.55, speed);
    const hurry = smoothstep(1.3, 2.4, speed);
    const stride = clamp(0.5 + 0.5 * speed, 0.6, 1.7);
    const turnRate = dt > 0 ? angleDelta(this.previousYaw, this.yaw) / dt : 0;
    this.previousYaw = this.yaw;
    // Shuffle the feet round when turning on the spot.
    this.turning = damp(this.turning, moving < 0.2 && this.sitting < 0.1 ? clamp01(Math.abs(turnRate) / 1.5) : 0, 8, dt);
    this.phase = (this.phase + (speed * dt) / stride + this.turning * dt * 1.5) % 1;
    this.sitting = damp(this.sitting, this.seat ? 1 : 0, this.seat ? 3.4 : 4.2, dt);
    if (this.seat) {
      this.lastSeat.position.copy(this.seat.position);
      this.lastSeat.yaw = this.seat.yaw;
      this.lastSeat.recline = this.seat.recline ?? 0;
      this.lastSeat.legs = this.seat.legs ?? SEAT_LEGS;
    }
    this.crouching = damp(this.crouching, this.crouch, 5, dt);
    this.stumble = Math.max(0, this.stumble - dt * 1.3);

    forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    left.set(forward.z, 0, -forward.x);

    // ---- on their feet ----------------------------------------------------------------
    const walk = this.walk;
    const phase = this.phase;
    const duty = lerp(0.62, 0.48, hurry);
    const half = (stride * duty) / 2;
    const sway = Math.sin(TAU * (phase - 0.06));
    const idleShift = Math.sin(this.time * 0.55) * 0.012 * (1 - moving);
    const bounce = Math.cos(TAU * 2 * (phase - 0.31));
    // A straight leg is only so long: the hips must sink at each heel strike by what the stride demands.
    const legLength = marks.thigh + marks.shin;
    const strike = Math.max(0, half - HEEL_BACK);
    const sink = Math.max(0, legLength - Math.sqrt(Math.max(0.05, legLength * legLength - strike * strike)) - HEEL_UP) + 0.006;
    walk.yaw = this.yaw + sway * 0.07 * moving;
    walk.pelvis.copy(this.position);
    walk.pelvis.y += marks.standing - 0.005 - moving * (sink * (1 - bounce) * 0.5 + hurry * 0.02);
    walk.pelvis.addScaledVector(left, sway * 0.02 * moving + idleShift);
    walk.pitch = 0.015 + 0.03 * moving + hurry * 0.1;
    walk.roll = sway * 0.035 * moving;
    walk.twist = -sway * 0.16 * moving;
    walk.bend = 0.03 + Math.sin(this.time * 1.3) * 0.008 + hurry * 0.08;
    walk.side = -sway * 0.02 * moving - idleShift * 1.2;
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const cycle = (phase + (s === "L" ? 0 : 0.5)) % 1;
      const foot = walk.feet[s];
      let along: number;
      let lift: number;
      let pitch: number;
      if (cycle < duty) {
        // On the ground: down on the heel, flat, then up onto the ball of the foot. The
        // ankle rides those rockers, which is what lets a leg of fixed length take a long step.
        const t = cycle / duty;
        const heel = 1 - smoothstep(0, 0.2, t);
        const push = smoothstep(0.66, 1, t);
        along = lerp(half, -half, t) - heel * HEEL_BACK + push * TOE_FORWARD;
        lift = heel * HEEL_UP + push * TOE_UP;
        pitch = -0.28 * heel + push * 0.55;
      } else {
        const t = (cycle - duty) / (1 - duty);
        const eased = t * t * (3 - 2 * t);
        along = lerp(-half + TOE_FORWARD, half - HEEL_BACK, eased);
        lift = lerp(TOE_UP, HEEL_UP, t) + Math.sin(Math.PI * t) * (0.05 + hurry * 0.07);
        pitch = lerp(0.55, -0.28, eased);
      }
      // A turning shuffle lifts the feet without taking them anywhere.
      const shuffle = this.turning * (1 - moving);
      const stepLift = cycle >= duty ? Math.sin(Math.PI * ((cycle - duty) / (1 - duty))) * 0.035 : 0;
      foot.position
        .copy(this.position)
        .addScaledVector(left, sign * lerp(0.098, 0.074, moving))
        .addScaledVector(forward, along * moving);
      foot.position.y += marks.ankle.L[1] + lift * moving + stepLift * shuffle;
      foot.pitch = pitch * moving;
      foot.yaw = sign * 0.14;
    }

    // ---- sitting ----------------------------------------------------------------------
    const pose = this.rig.pose;
    pose.copy(walk);
    if (this.sitting > 0.001) {
      const seat = this.lastSeat;
      const sit = this.sit;
      const seatForward = va.set(Math.sin(seat.yaw), 0, Math.cos(seat.yaw));
      const seatLeft = vb.set(seatForward.z, 0, -seatForward.x);
      sit.yaw = seat.yaw;
      sit.pelvis.set(seat.position.x, seat.position.y + 0.095, seat.position.z);
      sit.pitch = -0.1 - seat.recline;
      sit.roll = 0;
      sit.twist = 0;
      sit.side = 0;
      sit.bend = 0.16 + Math.sin(this.time * 1.3) * 0.008;
      for (const s of SIDES) {
        const sign = s === "L" ? 1 : -1;
        const foot = sit.feet[s];
        foot.position.copy(sit.pelvis).addScaledVector(seatForward, seat.legs).addScaledVector(seatLeft, sign * 0.105);
        foot.position.y = this.position.y + marks.ankle.L[1];
        foot.pitch = 0;
        foot.yaw = sign * 0.1;
      }
      const t = this.sitting * this.sitting * (3 - 2 * this.sitting);
      pose.blend(sit, t);
    }

    // ---- crouching --------------------------------------------------------------------
    if (this.crouching > 0.001) {
      const squat = this.squat;
      squat.copy(walk);
      const depth = this.crouching;
      squat.pelvis.copy(this.position).addScaledVector(forward, -0.16);
      squat.pelvis.y += 0.47;
      squat.pitch = 0.42;
      squat.bend = 0.5;
      squat.roll = 0;
      squat.twist = 0;
      for (const s of SIDES) {
        const sign = s === "L" ? 1 : -1;
        const foot = squat.feet[s];
        foot.position.copy(this.position).addScaledVector(left, sign * 0.13).addScaledVector(forward, s === "L" ? 0.06 : -0.02);
        foot.position.y += marks.ankle.L[1];
        foot.pitch = 0;
        foot.yaw = sign * 0.3;
      }
      pose.blend(squat, depth * depth * (3 - 2 * depth) * (1 - this.sitting));
    }

    // ---- knocked off balance ------------------------------------------------------------
    if (this.stumble > 0) {
      const s = Math.sin(Math.PI * clamp01(this.stumble));
      pose.pitch += s * 0.5;
      pose.bend += s * 0.3;
      pose.pelvis.y -= s * 0.07;
      pose.pelvis.addScaledVector(forward, s * 0.12);
      pose.roll += Math.sin(this.time * 17) * 0.08 * s;
    }

    // ---- hands --------------------------------------------------------------------------
    const lean = pose.pitch + pose.bend * 0.75;
    const heading = pose.yaw;
    forward.set(Math.sin(heading), 0, Math.cos(heading));
    left.set(forward.z, 0, -forward.x);
    const shoulders = va.copy(pose.pelvis).addScaledVector(forward, Math.sin(lean) * this.shoulderDrop);
    shoulders.y += Math.cos(lean) * this.shoulderDrop;
    const gesture = this.stumble > 0.15 ? "flail" : this.gesture;
    const time = this.time;
    let elbowOut = 0.3;
    let elbowDown = 0;
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const want = vb;
      let world = false;
      let flat = false;
      switch (gesture) {
        case "hips":
          want.set(sign * 0.205, -0.4, 0.03);
          elbowOut = 1;
          break;
        case "up":
          want.set(sign * 0.27, 0.12, 0.2);
          elbowOut = 0.8;
          break;
        case "shoo":
          want.set(sign * 0.13, -0.3 + Math.sin(time * 15 + sign) * 0.07, 0.42);
          elbowOut = 0.5;
          break;
        case "dismay":
          want.set(sign * 0.115, 0.2, 0.1);
          elbowOut = 1;
          break;
        case "back":
          want.set(sign * 0.07, -0.43, -0.17);
          elbowOut = 0.7;
          break;
        case "read":
          want.set(sign * 0.1, -0.2, 0.3);
          break;
        case "work":
          want.set(sign * (0.12 + Math.sin(time * 2.3 + sign) * 0.04), -0.36 + Math.sin(time * 4.6 + sign * 2) * 0.025, 0.31);
          elbowOut = 0.4;
          break;
        case "lap":
          want.set(sign * 0.11, -0.43, 0.3);
          break;
        case "stroke":
          if (s === this.handed) {
            // Palm down on it, wherever it is and whichever way it faces.
            const from = vc.copy(shoulders).addScaledVector(left, sign * this.shoulderWidth);
            this.rig.layHand(s, this.reach, vd.copy(this.reachNormal).negate(), from, want);
            world = true;
            flat = true;
          } else if (this.sitting > 0.5) {
            // The other one out of the way, on the cushion beside them.
            want.set(sign * 0.27, -0.5, 0.1);
          } else want.set(sign * 0.22, -0.45, 0.08);
          elbowOut = 0.6;
          break;
        case "sting":
          if (s === this.handed) {
            // Up in front of the chest, out of harm's way, and shaken as if that would help.
            want.set(sign * (0.13 + Math.sin(time * 27 + 1) * 0.022), -0.1 + Math.sin(time * 31) * 0.04, 0.27);
          } else if (this.sitting > 0.5) want.set(sign * 0.27, -0.5, 0.1);
          else want.set(sign * 0.22, -0.45, 0.08);
          elbowOut = 0.55;
          break;
        case "aside":
          if (this.sitting > 0.5) want.set(sign * 0.27, -0.5, 0.1);
          else want.set(sign * 0.22, -0.45, 0.08);
          elbowOut = 0.6;
          break;
        case "pat":
          // Up off the knee and down on it again, three times a second: the other one stays where it was.
          want.set(sign * 0.11, -0.43 + (s === "R" ? Math.abs(Math.sin(time * PAT_RATE)) * 0.07 : 0), 0.3);
          break;
        case "flail":
          want.set(sign * 0.44, -0.02 + Math.sin(time * 23 + sign * 1.5) * 0.12, 0.22);
          elbowOut = 1;
          break;
        case "hold":
          if (s === "R") want.set(-0.17, -0.33, 0.25);
          else want.set(0.235, -0.5, 0.02);
          break;
        case "type":
          want.copy(this.reach).addScaledVector(left, sign * 0.085);
          want.y += Math.sin(time * 21 + sign * 2.1) * 0.006;
          world = true;
          break;
        case "reach":
          if (s === "R") {
            want.copy(this.reach);
            world = true;
          } else if (this.sitting > 0.5) want.set(0.11, -0.43, 0.3);
          else want.set(0.22, -0.45, 0.08);
          break;
        case "point":
          if (s === "R") {
            // Held up in front of the chest, and following whatever it is pointed at with the wrist more than the arm.
            want.copy(this.reach).sub(shoulders);
            const x = want.dot(left);
            const z = Math.max(0.25, want.dot(forward));
            const follow = 0.1 / Math.max(0.3, Math.hypot(x, want.y, z));
            want.set(-0.16 + x * follow, -0.13 + want.y * follow, 0.31 + z * follow);
          } else if (this.sitting > 0.5) want.set(0.11, -0.43, 0.3);
          else want.set(0.22, -0.45, 0.08);
          break;
        case "warn":
          if (s === "R") {
            // Up in front of the shoulder, forearm standing, and going from side to side: not fast, because they mean it.
            want.set(-0.26 + Math.sin(time * WAG_RATE) * 0.06, 0.06, 0.26);
          } else if (this.sitting > 0.5) want.set(0.11, -0.43, 0.3);
          else want.set(0.205, -0.4, 0.03);
          // The elbow hangs under the hand, or the arm reads as wiping a nose on a sleeve.
          elbowOut = 0.1;
          elbowDown = 1;
          break;
        default: {
          // Opposite arm to leg.
          const swing = Math.sin(TAU * (phase - 0.25)) * sign * (0.42 + hurry * 0.35) * moving;
          const reachDown = 0.5 - Math.max(0, swing) * 0.07 - hurry * 0.1;
          want.set(sign * 0.235, -Math.cos(swing) * reachDown, Math.sin(swing) * reachDown + 0.015);
          break;
        }
      }
      if (world) {
        // Into shoulder space, so that a change of gesture blends from wherever the hand was.
        want.sub(shoulders);
        const x = want.dot(left);
        const z = want.dot(forward);
        want.set(x, want.y, z);
      }
      const hand = this.hand[s];
      // A hand that is on something keeps up with it: anything slower and it trails behind what it is stroking.
      const rate = 1 - Math.exp(-(gesture === "swing" ? 16 : flat || gesture === "sting" || gesture === "pat" ? 28 : 10) * dt);
      hand.lerp(want, dt > 0 ? rate : 1);
      pose.hands[s].copy(shoulders).addScaledVector(left, hand.x).addScaledVector(forward, hand.z);
      pose.hands[s].y += hand.y;
      this.palmFlat[s] = damp(this.palmFlat[s], flat ? 1 : 0, 9, dt);
      pose.palmFlat[s] = this.palmFlat[s];
    }
    this.elbowOut = damp(this.elbowOut, elbowOut, 8, dt);
    pose.elbowOut = this.elbowOut;
    this.elbowDown = damp(this.elbowDown, elbowDown, 8, dt);
    pose.elbowDown = this.elbowDown;

    // ---- head -----------------------------------------------------------------------------
    // `wantPitch` is where the eyes point in the world; the neck makes up for whatever the back is doing.
    let wantYaw = clamp(turnRate * 0.12, -0.4, 0.4);
    let wantPitch = 0.04;
    if (this.lookAt) {
      const eyes = this.rig.headPosition;
      const dx = this.lookAt.x - eyes.x;
      const dz = this.lookAt.z - eyes.z;
      const dy = this.lookAt.y - (eyes.y + 0.09);
      wantYaw = clamp(angleDelta(pose.yaw + pose.twist, Math.atan2(dx, dz)), -1.25, 1.25);
      wantPitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 1.0);
    }
    this.headYaw = damp(this.headYaw, wantYaw, 7, dt);
    this.headPitch = damp(this.headPitch, wantPitch, 7, dt);
    pose.headYaw = this.headYaw;
    pose.headPitch = clamp(this.headPitch - (pose.pitch + pose.bend) * 0.9, -0.7, 0.8);
    pose.headRoll = 0;

    this.rig.solve();
  }
}
