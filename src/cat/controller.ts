import * as THREE from "three";
import { angleDelta, clamp01, damp, lerp, smoothstep } from "../core/math";
import type { LegId } from "./anatomy";
import type { Cat } from "./cat";
import { CatJump, createJumpTarget, type JumpTarget } from "./jump";
import { CatLeisure, type LeisureAct } from "./leisure";
import type { Foot } from "./locomotion";

/**
 * What the cat does, as opposed to how it moves.
 *
 * The controller takes a handful of intentions each frame — go that way,
 * jump, bat at that, pick that up, sit — and turns them into goals for the
 * locomotion, the jump planner and individual paws. Nothing here knows about
 * keyboards or about the physics scene: whoever drives it (the player, a
 * test, one day an AI) fills in a `CatCommand`, and the world is reached only
 * through the callbacks in `CatSenses`.
 *
 * What the cat does when nobody is asking anything of it is decided in
 * `leisure.ts`; the controller puts those wishes to use along with the rest.
 */

export interface CatCommand {
  /** Where to go, in the world's ground plane; length 0..1. */
  moveX: number;
  moveZ: number;
  sprint: boolean;
  sneak: boolean;
  /** Held to take aim, released to leap. */
  jump: boolean;
  /** True on the frame the button went down. */
  swipe: boolean;
  grab: boolean;
  meow: boolean;
  sit: boolean;
  /** Held. */
  scratch: boolean;
}

export function createCommand(): CatCommand {
  return { moveX: 0, moveZ: 0, sprint: false, sneak: false, jump: false, swipe: false, grab: false, meow: false, sit: false, scratch: false };
}

/** How the cat finds out about the world, and how the world finds out about the cat. */
export interface CatSenses {
  /** Something worth batting near `from`; fill `out` with where it is. */
  swipeTarget?(from: THREE.Vector3, forward: THREE.Vector3, out: THREE.Vector3): boolean;
  /** The cat's mouth has closed at `mouth`: take hold of whatever is there. Return true if something was. */
  bite?(mouth: THREE.Vector3): boolean;
  /** The cat has let go of what it was carrying. */
  release?(velocity: THREE.Vector3): void;
  onMeow?(loudness: number): void;
  onSwipe?(paw: LegId): void;
  onTakeoff?(): void;
  onLanding?(impact: number): void;
  onFootfall?(foot: Foot, impact: number): void;
  /** One rake of the claws. */
  onScratch?(point: THREE.Vector3): void;
  onPosture?(posture: Posture): void;
  /** Something has given the cat a fright. */
  onStartle?(): void;
  /** The cat has started on something of its own: a yawn, a wash, a stretch. */
  onLeisure?(act: Exclude<LeisureAct, "none">): void;
}

export type Posture = "stand" | "sit" | "lie";

export const SPEED = { sneak: 0.45, walk: 0.85, trot: 1.9, run: 3.7 } as const;

/** How far ahead of its chest a standing cat can bat something, metres along the ground. */
const SWIPE_REACH = 0.23;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const forward = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** Directions to try when bolting, as turns away from dead ahead; the first that works wins. */
const FLIGHT_OFFSETS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6] as const;

type SwipePhase = "none" | "lift" | "strike" | "hold" | "return";

export class CatController {
  readonly jump: CatJump;
  /** Where the cat would land if it jumped now; only meaningful while `aiming`. */
  readonly aim: JumpTarget = createJumpTarget();
  aiming = false;
  aimValid = false;
  /** 0..1 as the jump button is held. */
  power = 0;
  posture: Posture = "stand";
  /** True while something is held in the mouth. */
  carrying = false;
  /** Something the cat finds interesting; it will watch it. Set by the game, or left null. */
  interest: THREE.Vector3 | null = null;
  /** Something the mouth could pick up; a bite goes for it. Set by the game, or left null. */
  reachFor: THREE.Vector3 | null = null;
  /** Seconds since the player last asked for anything. */
  idle = 0;
  /** True while claws are out on something. */
  scratching = false;
  /** Paw doing the batting, or null. */
  swipePaw: LegId | null = null;
  /** True while the swiping paw is moving fast enough to hit things. */
  striking = false;
  /** Set to let the cat please itself when left alone: sit, wash, yawn, doze off, stretch. */
  autoRest = true;
  /** What it does then. */
  readonly leisure: CatLeisure;
  /** Seconds of fright left. While it lasts the cat bolts, whatever the player wants. */
  spooked = 0;
  /** Extra velocity for this frame, m/s: something is shouldering the cat aside. Cleared once used. */
  readonly push = new THREE.Vector3();
  /** Seconds of eating left: head down, jaw going. */
  eating = 0;

  private holdTime = 0;
  private jumpWasHeld = false;
  private aimYaw = 0;
  private swipePhase: SwipePhase = "none";
  private swipeTime = 0;
  private swipeSide: 1 | -1 = 1;
  /** Seconds left to get within reach of something before swiping at it anyway. */
  private approach = 0;
  private readonly approachPoint = new THREE.Vector3();
  private readonly swipeFrom = new THREE.Vector3();
  private readonly swipeCock = new THREE.Vector3();
  private readonly swipeHit = new THREE.Vector3();
  private readonly swipeThrough = new THREE.Vector3();
  private readonly lookPoint = new THREE.Vector3();
  private meowTime = -1;
  private meowLength = 0.5;
  private dipTime = -1;
  private readonly dipPoint = new THREE.Vector3();
  private bitten = false;
  private scratchClock = 0;
  private scratchSurface = 0;
  private lastStroke = 0;
  private sitValue = 0;
  private lieValue = 0;
  private autoPosture = false;
  /** Eyelids, 0..1, as the cat drops off or wakes. */
  private sleepLid = 0;
  /** The last thing the cat was up to that the world was told about. */
  private toldOf: LeisureAct = "none";
  private readonly eatPoint = new THREE.Vector3();
  private eatClock = 0;
  private readonly spookFrom = new THREE.Vector3();
  private spookYaw = 0;
  private spookLeap = false;
  private readonly spookCommand: CatCommand = createCommand();
  private readonly mouthLocal = new THREE.Vector3();
  private readonly headBone: THREE.Bone;

  constructor(readonly cat: Cat, readonly senses: CatSenses = {}) {
    this.jump = new CatJump(cat);
    this.leisure = new CatLeisure(cat);
    this.jump.onTakeoff = () => this.senses.onTakeoff?.();
    this.jump.onTouchdown = (impact) => this.senses.onLanding?.(impact);
    cat.onFootfall = (foot, impact) => this.senses.onFootfall?.(foot, impact);
    this.headBone = cat.skeleton.bone("head");
    const mouth = cat.anatomy.landmarks.mouth;
    this.mouthLocal.set(mouth[0], mouth[1], mouth[2]).sub(cat.skeleton.rest("head"));
  }

  /** Where the teeth are, in the world. */
  mouth(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.mouthLocal).applyMatrix4(this.headBone.matrixWorld);
  }

  /** Orientation of the head, in the world. */
  headRotation(out: THREE.Quaternion): THREE.Quaternion {
    return out.copy(this.cat.rig.pose.headRotation);
  }

  /** True when the cat is doing something that movement should not interrupt. */
  get busy(): boolean {
    return this.jump.active || this.swipePhase !== "none" || this.dipTime >= 0 || this.approach > 0;
  }

  /** Asks the cat to drop what it is carrying. */
  drop(): void {
    if (!this.carrying) return;
    this.carrying = false;
    const locomotion = this.cat.locomotion;
    va.copy(locomotion.velocity).multiplyScalar(0.8);
    va.x += Math.sin(locomotion.yaw) * 0.5;
    va.z += Math.cos(locomotion.yaw) * 0.5;
    va.y = 0.4;
    this.senses.release?.(va);
  }

  /** Puts the cat's head down at `point` to eat for a while. Walking off ends it. */
  eat(point: THREE.Vector3, seconds: number): void {
    this.setPosture("stand");
    this.idle = 0;
    this.eating = seconds;
    this.eatClock = 0;
    this.eatPoint.copy(point);
  }

  /** Frightens the cat: it drops what it has and runs from the given spot. */
  startle(fromX: number, fromZ: number): void {
    if (this.spooked > 0) return;
    this.spooked = 1.15;
    this.eating = 0;
    this.spookFrom.set(fromX, 0, fromZ);
    this.drop();
    this.setPosture("stand");
    this.aiming = false;
    this.approach = 0;
    this.pickFlight();
    this.senses.onStartle?.();
  }

  /** Chooses which way to bolt: away from the fright if there is a way out there, otherwise the nearest way out to that. */
  private pickFlight(): void {
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
    const dx = chest.x - this.spookFrom.x;
    const dz = chest.z - this.spookFrom.z;
    const away = Math.hypot(dx, dz) < 1e-3 ? locomotion.yaw : Math.atan2(dx, dz);
    // Up on something, the way out is down; on the floor it is wherever there is room to run.
    const raised = locomotion.frontPoint.y > 0.25;
    this.spookYaw = away;
    this.spookLeap = false;
    for (const offset of FLIGHT_OFFSETS) {
      const yaw = away + offset;
      if (raised) {
        if (!this.jump.plan(yaw, 0.2, this.aim, true) || this.aim.kind !== "down") continue;
        this.spookLeap = true;
      } else {
        va.copy(chest);
        vb.set(chest.x + Math.sin(yaw) * 1.1, chest.y, chest.z + Math.cos(yaw) * 1.1);
        if (this.cat.environment.sweep(va, vb, 0.06) < 0.98) continue;
      }
      this.spookYaw = yaw;
      return;
    }
  }

  update(dt: number, command: CatCommand): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const jump = this.jump;
    if (this.spooked > 0) {
      // Flight takes over: away from whatever it was, flat out.
      this.spooked -= dt;
      const flee = this.spookCommand;
      flee.moveX = Math.sin(this.spookYaw);
      flee.moveZ = Math.cos(this.spookYaw);
      flee.sprint = true;
      command = flee;
    }
    cat.mood.annoyed = damp(cat.mood.annoyed, this.spooked > 0 ? 1 : 0, this.spooked > 0 ? 25 : 1.1, dt);
    const moveLength = Math.min(1, Math.hypot(command.moveX, command.moveZ));
    const wantsMove = moveLength > 0.12;
    const acting = wantsMove || command.jump || command.swipe || command.grab || command.meow || command.sit || command.scratch;
    this.idle = acting || jump.active || this.eating > 0 ? 0 : this.idle + dt;

    // ---- left to itself, the cat finds things to do -----------------------------------
    const leisure = this.leisure;
    const free = this.autoRest && !acting && !jump.active && this.spooked <= 0 && this.eating <= 0 && !this.carrying
      && this.swipePhase === "none" && this.dipTime < 0 && this.approach <= 0 && !this.scratching && this.meowTime < 0
      && this.push.lengthSq() < 1e-4;
    const restIn = leisure.update(dt, free, this.posture, this.autoPosture, this.sitValue, this.lieValue);
    if (leisure.act !== this.toldOf) {
      this.toldOf = leisure.act;
      if (leisure.act !== "none") this.senses.onLeisure?.(leisure.act);
    }
    locomotion.bow = leisure.bow;
    cat.deepBreath = leisure.deepBreath;
    cat.taut = leisure.taut;
    this.sleepLid = damp(this.sleepLid, leisure.asleep ? 1 : 0, 1.5, dt);
    cat.eyesClosed = Math.max(this.sleepLid, leisure.eyes);

    // ---- in the air: nothing to decide but how to come out of it -------------------
    if (jump.active) {
      leisure.dropPaw();
      this.aiming = false;
      this.jumpWasHeld = command.jump;
      if (jump.airborne) {
        const along = wantsMove ? Math.cos(angleDelta(Math.atan2(command.moveX, command.moveZ), jump.target.yaw)) : 0;
        jump.exitSpeed = along > 0.5 ? moveLength * (command.sprint ? SPEED.run : SPEED.trot) : 0;
      }
      cat.mood.hunting = damp(cat.mood.hunting, 0.6, 6, dt);
      this.updateVoice(dt);
      cat.update(dt, () => jump.update(dt));
      return;
    }

    // ---- posture ----------------------------------------------------------------------
    if (command.sit) {
      // Told to get up from lying down, with nowhere to be: time for a stretch.
      const stretch = this.autoRest && this.posture === "lie";
      this.setPosture(this.posture === "stand" ? "sit" : this.posture === "sit" ? "lie" : "stand");
      this.autoPosture = false;
      if (stretch) leisure.begin("stretch");
    }
    if (this.posture !== "stand" && (wantsMove || command.jump || command.scratch)) this.setPosture("stand");
    if (free && restIn !== this.posture) {
      // Left alone, a cat sits; left alone for longer, it settles down for a nap, and gets up from it when it likes.
      this.setPosture(restIn);
      this.autoPosture = true;
    }
    this.sitValue = damp(this.sitValue, this.posture === "sit" ? 1 : 0, this.posture === "sit" ? 3.2 : 7, dt);
    this.lieValue = damp(this.lieValue, this.posture === "lie" ? 1 : 0, this.posture === "lie" ? 2.6 : 6, dt);
    locomotion.sit = this.sitValue;
    locomotion.lie = this.lieValue;
    const upright = 1 - clamp01((this.sitValue + this.lieValue) * 3);

    // ---- taking aim -------------------------------------------------------------------
    const pressed = command.jump && !this.jumpWasHeld;
    const released = !command.jump && this.jumpWasHeld;
    this.jumpWasHeld = command.jump;
    const speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    const moveYaw = wantsMove ? Math.atan2(command.moveX, command.moveZ) : locomotion.yaw;
    let leaping = false;
    if (this.spooked > 0 && (locomotion.atLedge || this.spookLeap) && this.swipePhase === "none") {
      // Up on something with nowhere to run: off it goes, as soon as it has turned to face the drop.
      if (Math.abs(angleDelta(locomotion.yaw, moveYaw)) < 1.1 && jump.plan(moveYaw, 0.2, this.aim, true) && this.aim.kind !== "hop") {
        jump.begin(this.aim, 0.2);
        this.spookLeap = false;
        leaping = true;
      }
    } else if (pressed && speed > 1.4 && this.swipePhase === "none") {
      // At a run there is no stopping to think: go.
      if (jump.plan(locomotion.yaw, 0.2, this.aim)) {
        jump.begin(this.aim, 0.2);
        leaping = true;
      }
    } else if (command.jump && this.swipePhase === "none" && this.dipTime < 0) {
      if (!this.aiming) {
        this.aiming = true;
        this.holdTime = 0;
      }
      this.holdTime += dt;
      this.aimYaw = moveYaw;
      this.power = smoothstep(0.25, 1.1, this.holdTime);
      this.aimValid = jump.plan(this.aimYaw, this.power, this.aim);
    } else if (released && this.aiming) {
      this.aiming = false;
      // A tap aims and leaps in one.
      if (this.holdTime < 0.1) this.aimValid = jump.plan(this.aimYaw, 0, this.aim);
      const turned = Math.abs(angleDelta(locomotion.yaw, this.aimYaw));
      if (this.aimValid && turned < 1.0) {
        jump.begin(this.aim, this.power);
        leaping = true;
      }
      this.power = 0;
    } else if (!command.jump) {
      this.aiming = false;
      this.power = 0;
    }
    if (leaping) {
      this.scratching = false;
      this.approach = 0;
      this.endSwipe();
      locomotion.hipSway = 0;
      locomotion.rearUp = 0;
      cat.update(dt, () => jump.update(dt));
      return;
    }

    // ---- moving -----------------------------------------------------------------------
    const pace = command.sprint ? SPEED.run : command.sneak ? SPEED.sneak : moveLength > 0.62 ? SPEED.trot : SPEED.walk;
    let wantSpeed = wantsMove ? pace * (moveLength > 0.62 ? 1 : moveLength / 0.62) : 0;
    let wantYaw = moveYaw;
    let crouch = command.sneak ? 0.75 : 0;
    let hunting = command.sneak ? 0.7 : 0;
    locomotion.hipSway = 0;
    if (this.aiming) {
      // Gather, look where it is going, and wiggle.
      const misaligned = angleDelta(locomotion.yaw, this.aimYaw);
      wantSpeed = Math.abs(misaligned) > 0.3 ? 0.5 : 0;
      wantYaw = this.aimYaw;
      crouch = Math.max(crouch, lerp(0.35, 0.85, smoothstep(0, 0.35, this.holdTime)));
      hunting = 1;
      const wiggle = smoothstep(0.3, 0.7, this.holdTime) * (wantSpeed > 0 ? 0.3 : 1);
      locomotion.hipSway = Math.sin(this.holdTime * 23) * 0.0075 * wiggle;
    }
    // ---- a paw: close the distance first if the thing is just out of reach -----------------
    if (command.swipe && this.swipePhase === "none" && this.approach <= 0 && !this.scratching && this.posture !== "lie" && this.dipTime < 0 && !this.aiming) {
      forward.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
      const chest = locomotion.chest;
      if (
        this.senses.swipeTarget?.(chest, forward, this.approachPoint)
        && Math.hypot(this.approachPoint.x - chest.x, this.approachPoint.z - chest.z) > SWIPE_REACH
      ) {
        this.approach = 0.8;
        if (this.posture !== "stand") this.setPosture("stand");
      } else {
        this.beginSwipe();
      }
    }
    if (this.approach > 0) {
      this.approach -= dt;
      const chest = locomotion.chest;
      const dx = this.approachPoint.x - chest.x;
      const dz = this.approachPoint.z - chest.z;
      if (Math.hypot(dx, dz) <= SWIPE_REACH || this.approach <= 0) {
        this.approach = 0;
        this.beginSwipe();
      } else {
        wantYaw = Math.atan2(dx, dz);
        wantSpeed = 0.5;
        hunting = Math.max(hunting, 0.5);
      }
    }
    if (leisure.advance > 0) {
      // Coming up out of a bow, the body goes forward over the paws.
      wantSpeed = Math.max(wantSpeed, leisure.advance);
      wantYaw = locomotion.yaw;
    }
    wantSpeed *= upright;
    if (this.swipePhase !== "none" || this.dipTime >= 0 || leisure.paw) wantSpeed = Math.min(wantSpeed, 0.3);
    locomotion.desiredVelocity.set(Math.sin(wantYaw) * wantSpeed, 0, Math.cos(wantYaw) * wantSpeed);
    if (this.push.lengthSq() > 1e-4) {
      if (this.posture !== "stand") this.setPosture("stand");
      locomotion.desiredVelocity.x += this.push.x * upright;
      locomotion.desiredVelocity.z += this.push.z * upright;
      this.push.set(0, 0, 0);
    }
    locomotion.crouch = damp(locomotion.crouch, crouch, 9, dt);

    // ---- claws ------------------------------------------------------------------------
    const canScratch = command.scratch && !wantsMove && this.posture === "stand" && this.swipePhase === "none" && speed < 0.3;
    if (canScratch && !this.scratching) {
      this.scratching = true;
      this.scratchClock = 0;
      this.lastStroke = 0;
      // Is there something upright in front to scratch, or only the floor?
      forward.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
      va.copy(locomotion.chest);
      va.y = locomotion.frontPoint.y + 0.24;
      vb.copy(va).addScaledVector(forward, 0.34);
      const clear = cat.environment.sweep(va, vb, 0.03);
      this.scratchSurface = clear < 1 ? clear * 0.34 + 0.03 : 0;
    } else if (!canScratch && this.scratching) {
      this.scratching = false;
      this.releasePaw("FL");
      this.releasePaw("FR");
    }
    locomotion.rearUp = damp(locomotion.rearUp, this.scratching && this.scratchSurface > 0 ? 1 : 0, 6, dt);
    if (this.scratching) this.scratchClock += dt;

    this.advanceSwipe(dt);

    // ---- the mouth --------------------------------------------------------------------
    if (command.grab && this.dipTime < 0 && this.swipePhase === "none" && this.eating <= 0) {
      if (this.carrying) this.drop();
      else {
        // Dip the head to whatever is in front and see what the teeth find.
        this.dipTime = 0;
        this.bitten = false;
        this.dipPoint.copy(this.mouth(va));
        this.dipPoint.y = Math.max(locomotion.frontPoint.y + 0.02, this.dipPoint.y - 0.11);
        this.dipPoint.x += Math.sin(locomotion.yaw) * 0.04;
        this.dipPoint.z += Math.cos(locomotion.yaw) * 0.04;
        const wanted = this.reachFor ?? this.interest;
        if (wanted && wanted.distanceTo(this.dipPoint) < 0.34) this.dipPoint.copy(wanted);
      }
    }
    let dip = 0;
    if (this.eating > 0) {
      if (wantsMove || command.jump || command.swipe || command.sit || this.posture !== "stand") this.eating = 0;
      else {
        this.eating -= dt;
        this.eatClock += dt;
        // Down in the bowl, bobbing as it crunches.
        dip = smoothstep(0, 0.3, this.eatClock) * (0.86 + Math.sin(this.eatClock * 8.5) * 0.09) * smoothstep(0, 0.25, this.eating);
      }
    }
    if (this.dipTime >= 0) {
      this.dipTime += dt;
      dip = Math.max(dip, Math.sin(Math.PI * clamp01(this.dipTime / 0.42)));
      if (!this.bitten && this.dipTime >= 0.2) {
        this.bitten = true;
        if (this.senses.bite?.(this.mouth(va))) this.carrying = true;
      }
      if (this.dipTime >= 0.42) this.dipTime = -1;
    }
    if (command.meow && this.meowTime < 0) {
      this.meowTime = 0;
      this.meowLength = this.carrying ? 0.3 : 0.55;
      this.senses.onMeow?.(this.carrying ? 0.4 : 1);
    }
    this.updateVoice(dt);

    // ---- attention --------------------------------------------------------------------
    const mood = cat.mood;
    mood.hunting = damp(mood.hunting, hunting, 5, dt);
    mood.alert = damp(mood.alert, clamp01(0.35 + (this.interest ? 0.4 : 0) + speed * 0.1 + (this.aiming ? 0.4 : 0) - this.lieValue * 0.5), 3, dt);
    mood.smug = damp(mood.smug, this.carrying ? 0.8 : this.posture === "sit" ? 0.35 : 0, 2, dt);
    if (this.aiming && this.aimValid) {
      this.lookPoint.copy(this.aim.point);
      this.lookPoint.y += 0.05;
      locomotion.lookAt = this.lookPoint;
    } else if (this.eating > 0) {
      locomotion.lookAt = this.eatPoint;
    } else if (this.dipTime >= 0) {
      locomotion.lookAt = this.dipPoint;
    } else if (this.swipePhase !== "none") {
      locomotion.lookAt = this.swipeHit;
    } else if (this.interest && speed < 2.2 && leisure.act === "none" && !leisure.asleep) {
      locomotion.lookAt = this.interest;
    } else {
      locomotion.lookAt = null;
    }
    // Head carriage: down for a bite, up for a meow or to carry a prize.
    const meow = this.meowTime >= 0 ? Math.sin(Math.PI * clamp01(this.meowTime / this.meowLength)) : 0;
    locomotion.headOffset.set(0, -dip * 0.1 + meow * 0.012 + (this.carrying ? 0.012 : 0), dip * 0.035 + meow * 0.01).add(leisure.headOffset);
    locomotion.headPitch = -dip * 0.55 + meow * 0.3 + (this.carrying ? 0.12 : 0) + leisure.headPitch;
    locomotion.headYaw = leisure.headYaw;
    locomotion.headRoll = leisure.headRoll;
    if (leisure.tailUp) {
      cat.tailOverride = STRETCH_TAIL;
    } else if (this.posture === "sit") {
      cat.tailOverride = SIT_TAIL;
    } else if (this.posture === "lie") {
      cat.tailOverride = LIE_TAIL;
    } else if (cat.tailOverride === SIT_TAIL || cat.tailOverride === LIE_TAIL || cat.tailOverride === STRETCH_TAIL) {
      cat.tailOverride = null;
    }

    cat.update(dt, () => this.posePaws(dt));
  }

  private setPosture(posture: Posture): void {
    if (posture === this.posture) return;
    this.posture = posture;
    this.autoPosture = false;
    this.senses.onPosture?.(posture);
  }

  private updateVoice(dt: number): void {
    const cat = this.cat;
    let open = this.carrying ? 0.32 : 0;
    if (this.meowTime >= 0) {
      this.meowTime += dt;
      const t = clamp01(this.meowTime / this.meowLength);
      open = Math.max(open, Math.sin(Math.PI * Math.pow(t, 0.7)) * 0.85);
      if (t >= 1) this.meowTime = -1;
    }
    if (this.dipTime >= 0) open = Math.max(open, Math.sin(Math.PI * clamp01(this.dipTime / 0.3)) * 0.6);
    if (this.eating > 0) open = Math.max(open, 0.12 + Math.max(0, Math.sin(this.eatClock * 17)) * 0.3);
    open = Math.max(open, this.leisure.mouth);
    cat.mouthOpen = damp(cat.mouthOpen, open, 30, dt);
  }

  // ---- batting --------------------------------------------------------------------------

  private beginSwipe(): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const yaw = locomotion.yaw;
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    const chest = locomotion.chest;
    const ground = locomotion.frontPoint.y;
    let aimed = false;
    if (this.senses.swipeTarget?.(chest, forward, this.swipeHit)) {
      aimed = true;
      // Left of the heading is (fz, -fx).
      const lateral = (this.swipeHit.x - chest.x) * forward.z - (this.swipeHit.z - chest.z) * forward.x;
      this.swipeSide = lateral >= 0 ? 1 : -1;
    } else {
      this.swipeSide = this.swipeSide === 1 ? -1 : 1;
    }
    const paw: LegId = this.swipeSide === 1 ? "FL" : "FR";
    const foot = locomotion.feet[paw];
    if (!foot.planted) {
      // That paw is in the air: use the other.
      this.swipeSide = this.swipeSide === 1 ? -1 : 1;
    }
    const chosen: LegId = this.swipeSide === 1 ? "FL" : "FR";
    const shoulder = cat.rig.legRoot(chosen, va);
    if (!aimed) {
      this.swipeHit.copy(shoulder).addScaledVector(forward, 0.17);
      this.swipeHit.y = ground + 0.07;
    }
    // Keep the blow inside the paw's reach, and above the floor.
    vb.subVectors(this.swipeHit, shoulder);
    const reach = cat.rig.legReach[chosen] * 0.93;
    if (vb.length() > reach) this.swipeHit.copy(shoulder).addScaledVector(vb.normalize(), reach);
    this.swipeHit.y = Math.max(this.swipeHit.y, ground + 0.025);
    // Through the target and a little way beyond, pushing it away from the cat.
    vb.set(this.swipeHit.x - chest.x, 0, this.swipeHit.z - chest.z).normalize();
    this.swipeThrough.copy(this.swipeHit).addScaledVector(vb, 0.07);
    vc.subVectors(this.swipeThrough, shoulder);
    if (vc.length() > reach * 1.04) this.swipeThrough.copy(shoulder).addScaledVector(vc.normalize(), reach * 1.04);
    this.swipeThrough.y = this.swipeHit.y;
    this.swipePaw = chosen;
    this.swipePhase = "lift";
    this.swipeTime = 0;
    this.swipeFrom.copy(locomotion.feet[chosen].position);
    locomotion.feet[chosen].held = true;
    this.senses.onSwipe?.(chosen);
  }

  private advanceSwipe(dt: number): void {
    if (this.swipePhase === "none") {
      this.striking = false;
      return;
    }
    this.swipeTime += dt;
    const durations: Record<Exclude<SwipePhase, "none">, number> = { lift: 0.1, strike: 0.075, hold: 0.05, return: 0.17 };
    const length = durations[this.swipePhase];
    if (this.swipeTime >= length) {
      this.swipeTime -= length;
      if (this.swipePhase === "lift") this.swipePhase = "strike";
      else if (this.swipePhase === "strike") this.swipePhase = "hold";
      else if (this.swipePhase === "hold") this.swipePhase = "return";
      else {
        this.endSwipe();
        return;
      }
    }
    this.striking = this.swipePhase === "strike" || this.swipePhase === "hold";
  }

  private endSwipe(): void {
    if (this.swipePaw) this.releasePaw(this.swipePaw);
    this.swipePaw = null;
    this.swipePhase = "none";
    this.striking = false;
  }

  private releasePaw(id: LegId): void {
    this.cat.locomotion.feet[id].held = false;
  }

  /** Writes the goals for any paw the controller has taken from the locomotion. Runs just before the rig is solved. */
  private posePaws(dt: number): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const pose = cat.rig.pose;
    const yaw = locomotion.yaw;
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));

    if (this.swipePaw && this.swipePhase !== "none") {
      const id = this.swipePaw;
      const target = pose.legs[id];
      const shoulder = cat.rig.legRoot(id, va);
      // Cocked: paw drawn up beside the chest.
      this.swipeCock.copy(shoulder).addScaledVector(forward, 0.05);
      this.swipeCock.x += forward.z * this.swipeSide * 0.02;
      this.swipeCock.z -= forward.x * this.swipeSide * 0.02;
      this.swipeCock.y = lerp(shoulder.y - 0.085, this.swipeHit.y + 0.03, 0.35);
      const durations = { lift: 0.1, strike: 0.075, hold: 0.05, return: 0.17 } as const;
      const t = clamp01(this.swipeTime / durations[this.swipePhase as keyof typeof durations]);
      let flex = 0;
      let droop = 0;
      switch (this.swipePhase) {
        case "lift": {
          const e = t * t * (3 - 2 * t);
          target.position.lerpVectors(this.swipeFrom, this.swipeCock, e);
          target.position.y += Math.sin(Math.PI * e) * 0.015;
          flex = e * 0.9;
          droop = e * 0.7;
          break;
        }
        case "strike": {
          // Accelerating all the way: the paw is moving fastest when it arrives.
          const e = t * t;
          target.position.lerpVectors(this.swipeCock, this.swipeThrough, e);
          flex = lerp(0.9, 0.05, e);
          droop = lerp(0.7, 0, e);
          break;
        }
        case "hold":
          target.position.copy(this.swipeThrough);
          break;
        default: {
          const e = t * t * (3 - 2 * t);
          const foot = locomotion.feet[id];
          target.position.lerpVectors(this.swipeThrough, foot.position, e);
          target.position.y += Math.sin(Math.PI * e) * 0.03;
          flex = Math.sin(Math.PI * e) * 0.6;
          droop = Math.sin(Math.PI * e) * 0.6;
          break;
        }
      }
      target.normal.copy(UP);
      target.yaw = yaw;
      target.flex = flex;
      target.droop = droop;
      target.heel = 0;
    }

    if (this.scratching) {
      const ground = locomotion.frontPoint.y;
      const onWall = this.scratchSurface > 0;
      for (const id of ["FL", "FR"] as const) {
        const foot = locomotion.feet[id];
        foot.held = true;
        const side = id === "FL" ? 1 : -1;
        const target = pose.legs[id];
        // Each paw reaches up, digs in and drags down; the two alternate.
        const cycle = (this.scratchClock * 2.3 + (side > 0 ? 0 : 0.5)) % 1;
        const reaching = cycle < 0.3;
        const stroke = reaching ? smoothstep(0, 0.3, cycle) : 1 - smoothstep(0.3, 1, cycle);
        const settle = smoothstep(0, 0.25, this.scratchClock);
        if (onWall) {
          const shoulder = cat.rig.legRoot(id, va);
          vb.copy(shoulder).addScaledVector(forward, Math.max(0.04, this.scratchSurface - 0.035));
          vb.x += forward.z * side * 0.012;
          vb.z -= forward.x * side * 0.012;
          vb.y = ground + lerp(0.2, 0.33, stroke);
          // Lift off the surface on the way up, press in on the way down.
          if (reaching) vb.addScaledVector(forward, -0.02 * Math.sin(Math.PI * (cycle / 0.3)));
          target.position.lerpVectors(foot.position, vb, settle);
          target.normal.copy(forward).multiplyScalar(-1).lerp(UP, 0.25).normalize();
          target.flex = 0.15;
          target.droop = reaching ? 0.1 : 0.9;
        } else {
          // Kneading the floor.
          vb.copy(foot.position).addScaledVector(forward, lerp(0.03, -0.02, stroke));
          vb.y = foot.position.y + (reaching ? Math.sin(Math.PI * (cycle / 0.3)) * 0.035 : 0);
          target.position.lerpVectors(foot.position, vb, settle);
          target.normal.copy(UP);
          target.flex = reaching ? 0.5 : 0;
          target.droop = reaching ? 0.6 : 0;
        }
        target.yaw = yaw;
        target.heel = 0;
        if (side > 0) {
          const strokeNumber = Math.floor(this.scratchClock * 2.3 * 2);
          if (strokeNumber !== this.lastStroke) {
            this.lastStroke = strokeNumber;
            this.senses.onScratch?.(vc.copy(target.position));
          }
        }
      }
    }

    this.leisure.posePaws(dt);
  }
}

/** Tail wrapped round the body. */
const SIT_TAIL = { lift: -0.05, curl: 0.5, sway: 0.95, hook: 0.7 };
/** Tail laid flat on the floor and curled round beside the haunch. */
const LIE_TAIL = { lift: -0.2, curl: 0, sway: 2.3, hook: 0.2 };
/** Tail up and over, as it goes in a stretch. */
const STRETCH_TAIL = { lift: 0.85, curl: 0.3, sway: 0, hook: 0.55 };
