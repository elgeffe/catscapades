import * as THREE from "three";
import { clamp01, damp, lerp, Random, smoothstep } from "../core/math";
import type { LegId } from "./anatomy";
import type { Cat } from "./cat";
import type { Posture } from "./controller";
import type { GroundSample } from "./environment";
import { BOW_REACH } from "./locomotion";
import type { LegTarget } from "./rig";

/**
 * What the cat does with itself when nobody is asking anything of it.
 *
 * Left alone it sits down, washes, yawns, settles onto its chest and goes to
 * sleep; after a good sleep it wakes, yawns, gets up, stretches, and starts
 * again. None of this is played back. Each act is a handful of numbers that
 * change over time (how far the jaw is open, how low the chest is, where a
 * paw is wanted) and the rig and the locomotion make a cat of them, the same
 * as for everything else it does. Anything asked of the cat from outside
 * drops whatever is going on.
 *
 * This class only decides and describes. The controller owns the body: it
 * calls `update` once a frame and then puts what it finds here to use.
 */

export type LeisureAct = "none" | "yawn" | "wash" | "stretch";

/** Seconds left alone before the cat sits down, lies down, and shuts its eyes. */
const SIT_AFTER = 9;
const LIE_AFTER = 26;
const SLEEP_AFTER = 38;

const YAWN_LENGTH = 2.7;

/** A stretch: paws out and chest down, held, then up and forward off the paws. Seconds from its start. */
const STRETCH_DOWN = 1.15;
const STRETCH_UP_FROM = 2.55;
const STRETCH_UP_TO = 3.75;
const STRETCH_LENGTH = 4.1;

/** A wash: paw up to the mouth, some licks, some wipes down the face with it, and down again. Seconds. */
const WASH_LIFT = 0.5;
const LICK_LENGTH = 0.52;
const LICKS = 4;
const WIPE_LENGTH = 0.95;
const WIPES = 3;
const WASH_LOWER = 0.45;
const WASH_LENGTH = WASH_LIFT + LICKS * LICK_LENGTH + WIPES * WIPE_LENGTH + WASH_LOWER;
/** How long a paw takes to get back to the floor when a wash is cut short. */
const PAW_RETURN = 0.2;
/** Where a sleeping head ends up: nose down by this many radians, and this far down and forward, metres. */
const SLUMBER_PITCH = 0.2;
const SLUMBER_DROP = 0.064;
const SLUMBER_FORWARD = 0.022;

const UP = new THREE.Vector3(0, 1, 0);
const sample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();

export class CatLeisure {
  /** Seconds the cat has been left to itself. */
  clock = 0;
  act: LeisureAct = "none";
  /** Seconds into the act. */
  time = 0;
  /** True once the cat has shut its eyes for a sleep. */
  asleep = false;
  /** Set while somebody is making a fuss of it. It will sit and settle as ever, but it does not start washing under a hand. */
  pampered = false;
  /** 0 .. 1 as sleep takes hold and the head sinks. */
  slumber = 0;

  // ---- what the act wants of the body this frame; nothing, when there is no act ----
  /** Jaw: 0 shut .. 1 wide. */
  mouth = 0;
  /** Eyelids: 0 .. 1 shut, on top of sleeping and blinking. */
  eyes = 0;
  /** 0 .. 1 as the face is pulled taut by a yawn: ears back, whiskers forward. */
  taut = 0;
  /** 0 .. 1 as a long breath is drawn in and held. */
  deepBreath = 0;
  /** Where the head is carried, on top of where it would be: an offset in the chest's heading frame, metres. */
  readonly headOffset = new THREE.Vector3();
  /** Radians, nose up. */
  headPitch = 0;
  /** Radians, nose to the cat's left. */
  headYaw = 0;
  /** Radians, right ear down. */
  headRoll = 0;
  /** 0 .. 1 bowing down at the front, for the locomotion. */
  bow = 0;
  /** Speed to walk straight ahead at, m/s: coming up out of a bow, the body goes forward over the paws. */
  advance = 0;
  /** True while the tail should be carried high. */
  tailUp = false;
  /** The paw the cat is washing with, or was and is putting down; null if all its paws are its legs' own. */
  paw: LegId | null = null;

  private readonly random: Random;
  /** When, on the clock, the cat will next wash, yawn and wake. */
  private washAt = 0;
  private yawnAt = 0;
  private wakeAt = 0;
  private washed = false;
  private yawned = false;
  /** Waking of its own accord: 0 not, 1 has opened its eyes, 2 has yawned and is getting up. */
  private waking = 0;
  private washSide: 1 | -1 = 1;
  private reach = 0;
  private readonly pawGoal = new THREE.Vector3();
  private readonly pawFrom = new THREE.Vector3();
  private pawFlex = 0;
  private pawDroop = 0;
  private pawReturn = 0;
  private wantPitch = 0;
  private wantYaw = 0;
  private wantRoll = 0;
  private readonly wantOffset = new THREE.Vector3();

  constructor(private readonly cat: Cat, seed = 7) {
    this.random = new Random(seed);
    this.plan(false);
  }

  /** Sets when things will happen in the spell of idleness that starts now. */
  private plan(rested: boolean): void {
    this.washAt = SIT_AFTER + 3.2 + this.random.range(0, 1.6);
    this.yawnAt = SIT_AFTER + 11.2 + this.random.range(0, 2.4);
    this.wakeAt = SLEEP_AFTER + 30 + this.random.range(0, 16);
    this.washed = false;
    // A cat that has just slept and yawned does not yawn again before its next sleep.
    this.yawned = rested;
    this.waking = 0;
  }

  /** Starts an act now, whatever the clock says. */
  begin(act: Exclude<LeisureAct, "none">): void {
    this.end();
    this.act = act;
    this.time = 0;
    if (act === "wash") {
      this.washSide = this.washSide === 1 ? -1 : 1;
      this.paw = this.washSide === 1 ? "FL" : "FR";
      const foot = this.cat.locomotion.feet[this.paw];
      foot.held = true;
      this.pawFrom.copy(foot.position);
      this.pawGoal.copy(foot.position);
      this.pawReturn = 0;
    }
  }

  /** Stops whatever act is going on. A lifted paw is put down over the next moments, not dropped. */
  private end(): void {
    if (this.act === "wash" && this.paw) {
      this.pawFrom.copy(this.pawGoal);
      this.pawReturn = PAW_RETURN;
    }
    this.act = "none";
    this.time = 0;
  }

  /**
   * Moves the cat's own time on by `dt`. `free` says whether the cat has been
   * left to itself this frame; `own` whether the posture it is in was its own
   * idea. `sat` and `lain` are how far into sitting and lying it has got, 0..1.
   * Returns the posture it would like to be in.
   */
  update(dt: number, free: boolean, posture: Posture, own: boolean, sat: number, lain: number): Posture {
    let wanted = posture;
    if (!free) {
      if (this.act !== "none") this.end();
      this.clock = 0;
      this.asleep = false;
      if (this.washed || this.yawned || this.waking > 0) this.plan(false);
    } else {
      this.clock += dt;
      if (this.act === "none") wanted = this.decide(posture, own, sat);
    }

    // ---- the act ------------------------------------------------------------------
    let mouth = 0;
    let eyes = 0;
    let taut = 0;
    let deep = 0;
    let bow = 0;
    this.wantPitch = 0;
    this.wantYaw = 0;
    this.wantRoll = 0;
    this.wantOffset.set(0, 0, 0);
    this.tailUp = false;
    if (this.act === "yawn") {
      this.time += dt;
      const t = this.time / YAWN_LENGTH;
      const open = smoothstep(0.03, 0.42, t) * (1 - smoothstep(0.68, 0.98, t));
      mouth = open;
      eyes = smoothstep(0.12, 0.36, t) * (1 - smoothstep(0.74, 1, t));
      taut = open;
      deep = smoothstep(0, 0.38, t) * (1 - smoothstep(0.6, 0.78, t));
      // The head goes up and back as the jaw goes down.
      this.wantPitch = open * 0.4;
      this.wantOffset.set(0, open * 0.012, -open * 0.012);
      if (t >= 1) this.end();
    } else if (this.act === "stretch") {
      // Not until it is on its feet; and not at all if there is nowhere to put its paws.
      const upright = 1 - clamp01((sat + lain) * 3);
      if (upright > 0.9) {
        if (this.time === 0 && !this.roomToBow()) this.stretched();
        else {
          this.time += dt;
          const t = this.time;
          bow = smoothstep(0, STRETCH_DOWN, t) * (1 - smoothstep(STRETCH_UP_FROM, STRETCH_UP_TO, t));
          const low = smoothstep(0.3, 1, bow);
          // Chin up and out over the paws, eyes narrowed, and the breath held at the bottom.
          this.wantPitch = low * 0.38;
          this.wantOffset.set(0, low * 0.03, low * 0.012);
          eyes = low * 0.55;
          deep = smoothstep(0.5, STRETCH_UP_FROM, t) * (1 - smoothstep(STRETCH_UP_FROM, STRETCH_UP_TO, t)) * 0.7;
          this.tailUp = t < STRETCH_UP_TO;
          if (t >= STRETCH_LENGTH) this.stretched();
        }
      }
    } else if (this.act === "wash") {
      if (posture !== "sit") this.end();
      else {
        this.time += dt;
        ({ mouth, eyes } = this.wash(this.time));
        if (this.time >= WASH_LENGTH) this.end();
      }
    }

    // Asleep, the head sinks by degrees until the chin is down on the paws.
    this.slumber = damp(this.slumber, this.asleep ? 1 : 0, this.asleep ? 0.45 : 2.2, dt);
    this.wantPitch -= this.slumber * SLUMBER_PITCH;
    this.wantOffset.y -= this.slumber * SLUMBER_DROP;
    this.wantOffset.z += this.slumber * SLUMBER_FORWARD;

    // A bow lets the paws go out first, and brings the body forward over them as it ends.
    const reach = BOW_REACH * smoothstep(0, 0.35, bow);
    this.advance = dt > 0 && this.act === "stretch" ? Math.max(0, (this.reach - reach) / dt) : 0;
    this.reach = reach;
    this.bow = this.act === "stretch" ? bow : damp(this.bow, 0, 5, dt);

    // Nothing here jumps, even when an act is dropped half-way.
    this.mouth = mouth;
    this.eyes = damp(this.eyes, eyes, 14, dt);
    this.taut = damp(this.taut, taut, 10, dt);
    this.deepBreath = damp(this.deepBreath, deep, 8, dt);
    this.headPitch = damp(this.headPitch, this.wantPitch, 10, dt);
    this.headYaw = damp(this.headYaw, this.wantYaw, 10, dt);
    this.headRoll = damp(this.headRoll, this.wantRoll, 10, dt);
    this.headOffset.lerp(this.wantOffset, 1 - Math.exp(-10 * dt));
    return wanted;
  }

  /** The stretch is over, or there was no room for one. */
  private stretched(): void {
    const woke = this.waking > 0;
    this.end();
    if (woke) {
      // Round again: it will sit, wash, and sleep some more.
      this.clock = SIT_AFTER - 1.8;
      this.plan(true);
    }
  }

  /** With no act going on: is it time for one, or for a change of posture? */
  private decide(posture: Posture, own: boolean, sat: number): Posture {
    const clock = this.clock;
    if (posture === "stand") {
      this.asleep = false;
      return clock > SIT_AFTER ? "sit" : posture;
    }
    if (posture === "sit") {
      this.asleep = false;
      if (!this.washed && clock > this.washAt && sat > 0.97 && !this.pampered) {
        this.washed = true;
        this.begin("wash");
      } else if (!this.yawned && clock > this.yawnAt) {
        this.yawned = true;
        this.begin("yawn");
      } else if (own && clock > LIE_AFTER) return "lie";
      return posture;
    }
    // Lying down.
    if (own && clock > this.wakeAt) {
      // Slept enough: eyes open, a yawn, then up for a stretch.
      this.asleep = false;
      if (this.waking === 0) this.waking = 1;
      else if (this.waking === 1 && clock > this.wakeAt + 1.4) {
        this.waking = 2;
        this.begin("yawn");
      } else if (this.waking === 2) {
        this.begin("stretch");
        return "stand";
      }
      return posture;
    }
    if (!this.yawned && clock > this.yawnAt && clock < SLEEP_AFTER - YAWN_LENGTH) {
      this.yawned = true;
      this.begin("yawn");
    }
    this.asleep = clock > SLEEP_AFTER;
    return posture;
  }

  /** Gives a lifted paw straight back to its leg: something else is about to pose the whole cat. */
  dropPaw(): void {
    if (!this.paw) return;
    this.cat.locomotion.feet[this.paw].held = false;
    this.paw = null;
    this.pawReturn = 0;
  }

  /** Is there floor ahead for the forepaws to walk out onto, and nothing in the way of them? */
  private roomToBow(): boolean {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const yaw = locomotion.yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const ground = locomotion.frontPoint.y;
    for (const id of ["FL", "FR"] as const) {
      const foot = locomotion.feet[id];
      const x = foot.position.x + fx * (BOW_REACH + 0.03);
      const z = foot.position.z + fz * (BOW_REACH + 0.03);
      if (!cat.environment.sampleGround(x, z, ground + 0.03, ground - 0.03, sample)) return false;
    }
    va.copy(locomotion.chest);
    vb.copy(va).addScaledVector(vc.set(fx, 0, fz), BOW_REACH + 0.16);
    return cat.environment.sweep(va, vb, 0.05) >= 1;
  }

  /**
   * Washing. The paw comes up under the chin and is licked, the head nodding
   * down along it; then it is drawn down over the face from behind the ear to
   * the mouth, a few times, the head turning into it; then it goes down again.
   * Sets where the head wants to be and returns what the face is doing.
   */
  private wash(t: number): { mouth: number; eyes: number } {
    const side = this.washSide;
    const licking = WASH_LIFT + LICKS * LICK_LENGTH;
    const wiping = licking + WIPES * WIPE_LENGTH;
    // How far the head has come down and round to the paw.
    const down = smoothstep(0, WASH_LIFT, t) * (1 - smoothstep(wiping, WASH_LENGTH, t));
    let nod = 0;
    let mouth = 0;
    let eyes = 0.3;
    let turn = 0.14;
    let tilt = 0.08;
    let lower = 0;
    if (t >= WASH_LIFT && t < licking) {
      // One lick: down along the paw with the tongue, and back up for the next.
      const lick = ((t - WASH_LIFT) / LICK_LENGTH) % 1;
      nod = Math.sin(Math.PI * smoothstep(0, 1, lick));
      mouth = 0.2 + 0.18 * nod;
    } else if (t >= licking && t < wiping) {
      const wipe = ((t - licking) / WIPE_LENGTH) % 1;
      // The head comes down and leans into the paw as the paw is drawn over the face.
      const lean = smoothstep(0, 0.3, wipe) * (1 - smoothstep(0.62, 0.9, wipe));
      turn = lerp(0.14, 0.34, lean);
      tilt = lerp(0.08, 0.42, lean);
      lower = lean;
      eyes = lerp(0.3, 1, smoothstep(0.08, 0.3, wipe) * (1 - smoothstep(0.66, 0.9, wipe)));
      // A lick of the paw between strokes.
      mouth = 0.24 * (smoothstep(0.86, 0.95, wipe) + 1 - smoothstep(0.03, 0.12, wipe));
    }
    this.wantPitch = down * (-0.5 - 0.13 * nod - 0.2 * lower);
    this.wantYaw = down * turn * side;
    this.wantRoll = -down * tilt * side;
    this.wantOffset.set(down * 0.008 * side, down * (-0.03 - 0.008 * nod - 0.018 * lower), down * 0.008);
    return { mouth: mouth * down, eyes: eyes * down };
  }

  /**
   * Writes the goal of a paw this class has taken from the locomotion. Call
   * after the locomotion has posed the body and before the rig is solved.
   */
  posePaws(dt: number): void {
    const id = this.paw;
    if (!id) return;
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const pose = cat.rig.pose;
    const foot = locomotion.feet[id];
    const target: LegTarget = pose.legs[id];
    const side = id === "FL" ? 1 : -1;

    if (this.act !== "wash") {
      // Putting it down again.
      this.pawReturn -= dt;
      const e = smoothstep(0, 1, 1 - clamp01(this.pawReturn / PAW_RETURN));
      this.pawGoal.lerpVectors(this.pawFrom, foot.position, e);
      this.pawGoal.y += Math.sin(Math.PI * e) * 0.012;
      this.pawFlex = lerp(this.pawFlex, 0, e);
      this.pawDroop = lerp(this.pawDroop, 0, e);
      if (this.pawReturn <= 0) {
        foot.held = false;
        this.paw = null;
      }
    } else {
      const t = this.time;
      const licking = WASH_LIFT + LICKS * LICK_LENGTH;
      const wiping = licking + WIPES * WIPE_LENGTH;
      // Under the chin, where the tongue can get at it.
      const lickPoint = this.headPoint(va, side * 0.004, -0.05, 0.08);
      if (t < WASH_LIFT) {
        const e = smoothstep(0, WASH_LIFT, t);
        this.pawGoal.lerpVectors(this.pawFrom, lickPoint, e);
        this.pawGoal.y += Math.sin(Math.PI * e) * 0.02;
        this.pawFlex = e * 0.95;
        this.pawDroop = e * 0.85;
      } else if (t < licking) {
        this.pawGoal.copy(lickPoint);
        this.pawFlex = 0.95;
        this.pawDroop = 0.85;
      } else if (t < wiping) {
        const wipe = ((t - licking) / WIPE_LENGTH) % 1;
        // Out and up beside the head to above the eye, then down over the eye and the cheek to the mouth.
        const top = this.headPoint(vb, side * 0.054, 0.016, 0.028);
        const cheek = this.headPoint(vc, side * 0.05, -0.02, 0.07);
        if (wipe < 0.3) {
          const e = smoothstep(0, 0.3, wipe);
          this.pawGoal.lerpVectors(lickPoint, top, e);
          // Round the outside of the face on the way up, not through it.
          this.pawGoal.addScaledVector(this.sideways(vb, side), Math.sin(Math.PI * e) * 0.018);
        } else if (wipe < 0.62) {
          this.pawGoal.lerpVectors(top, cheek, smoothstep(0.3, 0.62, wipe));
        } else {
          // And round the muzzle to the mouth.
          const e = smoothstep(0.62, 0.86, wipe);
          this.pawGoal.lerpVectors(cheek, lickPoint, e);
          this.pawGoal.addScaledVector(this.forwards(vb), Math.sin(Math.PI * e) * 0.012);
        }
        this.pawFlex = 0.95;
        this.pawDroop = 0.85;
      } else {
        const e = smoothstep(wiping, WASH_LENGTH, t);
        this.pawGoal.lerpVectors(lickPoint, foot.position, e);
        this.pawGoal.y += Math.sin(Math.PI * e) * 0.015;
        this.pawFlex = 0.95 * (1 - e);
        this.pawDroop = 0.85 * (1 - e);
      }
    }
    target.position.copy(this.pawGoal);
    target.normal.copy(UP);
    target.yaw = locomotion.yaw;
    target.flex = this.pawFlex;
    target.droop = this.pawDroop;
    target.heel = 0;
  }

  /** A point given in the head's own frame (x to its left, y up, z out along the nose), in the world. */
  private headPoint(out: THREE.Vector3, x: number, y: number, z: number): THREE.Vector3 {
    const pose = this.cat.rig.pose;
    return out.set(x, y, z).applyQuaternion(pose.headRotation).add(pose.headPosition);
  }

  /** The direction out to one side of the head. */
  private sideways(out: THREE.Vector3, side: number): THREE.Vector3 {
    return out.set(side, 0, 0).applyQuaternion(this.cat.rig.pose.headRotation);
  }

  /** The direction the nose points. */
  private forwards(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 1).applyQuaternion(this.cat.rig.pose.headRotation);
  }
}
