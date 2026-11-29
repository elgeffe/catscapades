import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from "../core/math";
import type { LegId } from "./anatomy";
import type { Cat } from "./cat";
import { CatJump, copyJumpTarget, createJumpTarget, POUNCE_CONE, type JumpTarget } from "./jump";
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
  /** The same button, for as long as it is kept down: a paw laid on something and left there pushes it along. */
  paw: boolean;
  grab: boolean;
  meow: boolean;
  sit: boolean;
  /** Held. */
  scratch: boolean;
}

export function createCommand(): CatCommand {
  return { moveX: 0, moveZ: 0, sprint: false, sneak: false, jump: false, swipe: false, paw: false, grab: false, meow: false, sit: false, scratch: false };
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
  /**
   * Something within reach that a paw could be laid against and pushed
   * along. Fill in `out`; return false if there is nothing of the kind.
   */
  nudgeTarget?(out: NudgeTarget): boolean;
  /** A paw that has been laid on something has begun to push it. */
  onNudge?(paw: LegId): void;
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
  /**
   * The cat has sprung, and both forepaws have come down together at `paws`.
   * Return true if there is something under them worth eating.
   */
  onPounce?(paws: THREE.Vector3): boolean;
  /** The cat's teeth have started going at something it cannot get at. */
  onChatter?(): void;
}

export type Posture = "stand" | "sit" | "lie";

/** What a paw needs to know to push something along: filled in by whoever knows about things. */
export interface NudgeTarget {
  /** The middle of the thing. */
  readonly centre: THREE.Vector3;
  /** How far from its middle its side is, on the side the paw comes at it from. */
  radius: number;
  /** How high up it the paw is laid, how high what it stands on is, and how high its top is: all in the world. */
  height: number;
  floor: number;
  top: number;
  /** Which way it is to go: level, and of unit length. */
  readonly direction: THREE.Vector3;
}

export function createNudgeTarget(): NudgeTarget {
  return { centre: new THREE.Vector3(), radius: 0.04, height: 0, floor: 0, top: 0, direction: new THREE.Vector3(0, 0, 1) };
}

export const SPEED = { sneak: 0.45, walk: 0.85, trot: 1.9, run: 3.7 } as const;

/** How far ahead of its chest a standing cat can bat something, metres along the ground. */
export const SWIPE_REACH = 0.23;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const leapFrom = new THREE.Vector3();
const vc = new THREE.Vector3();
const forward = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** Directions to try when bolting, as turns away from dead ahead; the first that works wins. */
const FLIGHT_OFFSETS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6] as const;

/**
 * What a paw that has been sent out is doing. A tap is a blow: up, through
 * and back. If the button is still down when the paw is up, it is not a blow
 * that is wanted: the paw goes out to the thing and is laid on it (`nudge`).
 */
type SwipePhase = "none" | "lift" | "strike" | "hold" | "return" | "nudge";
/**
 * The slow push, a stage at a time: shuffle up behind the thing, put a paw
 * out to it, leave it lying there a moment, and push.
 */
type NudgePhase = "step" | "reach" | "rest" | "push";
/** How long each part of a blow takes, seconds. */
const SWIPE_TIMES = { lift: 0.1, strike: 0.075, hold: 0.05, return: 0.17 } as const;
/**
 * How far in front of its knuckles a paw comes, metres. Whatever stands in
 * for the paw when it has to be solid is a ball of this size about them.
 */
export const PAW_SIZE = 0.03;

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
  /**
   * Something small and alive. The cat watches it before anything else,
   * springs on it if it can and chatters at it if it cannot. Set by the game,
   * or left null.
   */
  prey: THREE.Vector3 | null = null;
  /** False while the prey is in the air, where it can be watched but not sprung on. */
  preySitting = true;
  /**
   * Set while the prey is of the kind no cat can take its eyes off. Left to
   * itself the cat gets up for it, turns to keep it in front of its nose, and
   * does not wash or doze off while it is about.
   */
  enthralled = false;
  /** Something to spring on for the fun of it, when there is no prey to be had. Set by the game, or left null. */
  toy: THREE.Vector3 | null = null;
  /** What the leap being aimed is at, when it is at something: the prey or the toy. */
  quarry: THREE.Vector3 | null = null;
  private quarryKind: "prey" | "toy" | null = null;
  /**
   * How long the jump button has been held for something that is no longer
   * there to be sprung on (see `quarryLost`), seconds. Something that has only
   * hopped a little way off is back within reach before this has got far.
   */
  quarryLostFor = 0;
  /** Seconds left of holding down whatever has just been sprung on. */
  pinning = 0;
  /** True while the teeth are chattering. */
  chattering = false;
  /** Seconds since the player last asked for anything. */
  idle = 0;
  /** True while claws are out on something. */
  scratching = false;
  /** Paw doing the batting, or null. */
  swipePaw: LegId | null = null;
  /** True while the swiping paw is moving fast enough to hit things. */
  striking = false;
  /** How many pushes it has given things with a paw laid on them, ever. */
  nudges = 0;
  /**
   * Somebody whose eye is worth catching while it is being a nuisance: where
   * their face is. Set by the game, or left null.
   */
  audience: THREE.Vector3 | null = null;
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
  /** True while the player is pushing the cat some way or other. */
  private steering = false;
  private aimYaw = 0;
  /** What this hold of the button has had to spring on, if anything, and how it was being aimed when it last did. */
  private stalking: "prey" | "toy" | null = null;
  private stalkedYaw = 0;
  private stalkedSteered = false;
  /** Seconds the prey has been round behind a cat that nobody is steering, and whether it is turning to find it again. */
  private behindTime = 0;
  private turningToPrey = false;
  /** 0..1 as the cat gathers itself to spring. */
  private coilValue = 0;
  /** Seconds the hips have been wiggling, and where in the wiggle they are. */
  private wiggleTime = 0;
  private wigglePhase = 0;
  /** The side the hips were last swung to: 1 left, -1 right, 0 not yet. */
  private wiggleSide = 0;
  private readonly pinPoint = new THREE.Vector3();
  private readonly spareAim: JumpTarget = createJumpTarget();
  private readonly promptAim: JumpTarget = createJumpTarget();
  /** True from catching something to the end of eating it. */
  private snack = false;
  /** How far the head has been brought round to get the mouth to what is under the paws, in the body's frame. */
  private readonly snackReach = new THREE.Vector3();
  /** Seconds the cat has sat watching something it cannot reach, and how its chattering is going. */
  private watchTime = 0;
  private chatterTime = -1;
  private chatterCount = 0;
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
  /** Whether the blow has something to land on, and whether the button that sent it is still down. */
  private swipeAimed = false;
  private pawHeld = false;
  /** True for a blow struck from wherever the paw had got to on its way to being laid on something, and where that was. */
  private flicking = false;
  private readonly flickFrom = new THREE.Vector3();
  private nudgePhase: NudgePhase = "reach";
  /** Seconds into the stage in hand, how long it lasts if it has a length, and how long the whole business has been going on. */
  private nudgeTime = 0;
  private nudgeLength = 0;
  private nudgeClock = 0;
  /** How many pushes this laying-on of the paw has come to. */
  private nudgePushes = 0;
  private readonly nudgeAim = createNudgeTarget();
  /**
   * The paw's knuckles: where they were when they set off on this stage,
   * where they are going, and where they have got to. Then how far the sole
   * has been turned to the thing (0..1), and how the wrist is folded.
   */
  private readonly nudgeFrom = new THREE.Vector3();
  private readonly nudgeTo = new THREE.Vector3();
  private readonly nudgePoint = new THREE.Vector3();
  /** Where the thing was when the last push began. */
  private readonly nudgeMark = new THREE.Vector3();
  private nudgeLaid = 0;
  private nudgeFlex = 0;
  private nudgeDroop = 0;
  private nudgeFlexFrom = 0;
  private nudgeDroopFrom = 0;
  /** Whether it has got to where it means to push from, and what the stage in hand asks of the legs: how fast, which way, and which way to end up facing. */
  private nudgeArrived = false;
  private nudgeSpeed = 0;
  private nudgeYaw = 0;
  private nudgeFace: number | null = null;
  private readonly nudgeTail = { lift: 0.5, curl: 0.45, sway: 0, hook: 0.9 };
  /** How far above its pad a paw's knuckles are, metres. */
  private readonly knuckle: number;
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
    this.jump.onTouchdown = (impact) => {
      this.senses.onLanding?.(impact);
      if (this.jump.target.kind !== "pounce") return;
      // Got it, or not: either way the paws stay on the spot for a moment.
      this.pinPoint.copy(this.jump.paws);
      this.pinning = PIN_TIME;
      // With its mouth full it can only hold what it has caught down.
      this.snack = (this.senses.onPounce?.(this.pinPoint) ?? false) && !this.carrying;
    };
    cat.onFootfall = (foot, impact) => this.senses.onFootfall?.(foot, impact);
    this.headBone = cat.skeleton.bone("head");
    const mouth = cat.anatomy.landmarks.mouth;
    this.mouthLocal.set(mouth[0], mouth[1], mouth[2]).sub(cat.skeleton.rest("head"));
    this.knuckle = cat.skeleton.rest("toesF.L").y;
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
    if (this.nudging) this.endNudge();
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
    this.steering = wantsMove;
    this.pawHeld = command.paw;
    const acting = wantsMove || command.jump || command.swipe || command.paw || command.grab || command.meow || command.sit || command.scratch;
    this.idle = acting || jump.active || this.eating > 0 ? 0 : this.idle + dt;

    // ---- left to itself, the cat finds things to do -----------------------------------
    const leisure = this.leisure;
    // With that about there is no question of a wash or a nap.
    const rapt = this.enthralled && this.prey !== null && this.prey.distanceToSquared(locomotion.chest) < WATCH_RANGE * WATCH_RANGE;
    const free = this.autoRest && !rapt && !acting && !jump.active && this.spooked <= 0 && this.eating <= 0 && !this.carrying
      && this.swipePhase === "none" && this.dipTime < 0 && this.approach <= 0 && !this.scratching && this.meowTime < 0
      && this.push.lengthSq() < 1e-4 && this.pinning <= 0;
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
      this.uncoil();
      this.jumpWasHeld = command.jump;
      if (jump.airborne) {
        const along = wantsMove ? Math.cos(angleDelta(Math.atan2(command.moveX, command.moveZ), jump.target.yaw)) : 0;
        jump.exitSpeed = along > 0.5 ? moveLength * (command.sprint ? SPEED.run : SPEED.trot) : 0;
      }
      // A pounce comes down into a crouch, and the locomotion has to be ready to hold it there.
      if (jump.target.kind === "pounce") locomotion.crouch = jump.target.crouch;
      cat.mood.hunting = damp(cat.mood.hunting, jump.target.kind === "pounce" ? 1 : 0.6, 6, dt);
      this.watchTime = 0;
      this.chatterTime = -1;
      this.chattering = false;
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
    } else if (rapt && this.autoPosture && this.posture !== "stand") {
      // It sat down of its own accord, and it gets up of its own accord for this.
      this.setPosture("stand");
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
      if (this.planLeap(locomotion.yaw, 0.2)) {
        jump.begin(this.aim, 0.2);
        leaping = true;
      }
    } else if (command.jump && this.swipePhase === "none" && this.dipTime < 0) {
      if (!this.aiming) {
        this.aiming = true;
        this.holdTime = 0;
        this.stalking = null;
      }
      this.holdTime += dt;
      this.aimYaw = moveYaw;
      this.power = smoothstep(0.25, 1.1, this.holdTime);
      this.aimValid = this.keepToQuarry(this.planLeap(this.aimYaw, this.power));
    } else if (released && this.aiming) {
      this.aiming = false;
      // A tap aims and leaps in one.
      if (this.holdTime < 0.1) this.aimValid = this.keepToQuarry(this.planLeap(this.aimYaw, 0));
      const turned = Math.abs(angleDelta(locomotion.yaw, this.aimValid && this.aim.kind === "pounce" ? this.aim.yaw : this.aimYaw));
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
      this.uncoil();
      locomotion.rearUp = 0;
      cat.update(dt, () => jump.update(dt));
      return;
    }

    // ---- moving -----------------------------------------------------------------------
    const pace = command.sprint ? SPEED.run : command.sneak ? SPEED.sneak : moveLength > 0.62 ? SPEED.trot : SPEED.walk;
    let wantSpeed = wantsMove ? pace * (moveLength > 0.62 ? 1 : moveLength / 0.62) : 0;
    let wantYaw = moveYaw;
    let faceTo: number | null = null;
    let crouch = command.sneak ? 0.75 : 0;
    let hunting = command.sneak ? 0.7 : 0;
    let coil = 0;
    if (this.aiming) {
      // Turn to face it, gather, and look where it is going. With something to spring on, that is
      // where it is; and when that has just got away, the cat keeps its nose to wherever it has gone.
      const lost = this.quarryLost;
      let facing = this.aimYaw;
      if (this.aimValid && this.aim.kind === "pounce") facing = this.aim.yaw;
      else if (lost && this.stalking === "prey" && this.prey) facing = Math.atan2(this.prey.x - locomotion.chest.x, this.prey.z - locomotion.chest.z);
      // On the spot, so that it ends up no nearer what it is aiming at and no further from it:
      // whatever was in reach when it began to turn still is when it has done.
      wantSpeed = 0;
      wantYaw = facing;
      faceTo = facing;
      crouch = Math.max(crouch, lerp(0.35, 0.85, smoothstep(0, 0.35, this.holdTime)));
      hunting = 1;
      // It gathers itself once it has come round, and not at all for something that is not there.
      if (Math.abs(angleDelta(locomotion.yaw, facing)) < SQUARE_ON && !lost) coil = smoothstep(0.12, 0.45, this.holdTime);
      this.behindTime = 0;
      this.turningToPrey = false;
    } else if (
      rapt && this.prey && !wantsMove && this.posture === "stand" && this.swipePhase === "none" && this.dipTime < 0 && this.approach <= 0
      && this.pinning <= 0 && this.eating <= 0 && !this.scratching && leisure.act === "none"
    ) {
      // Nobody is steering, and the thing has got round behind it: the cat comes round by itself to keep it in view.
      const px = this.prey.x - locomotion.chest.x;
      const pz = this.prey.z - locomotion.chest.z;
      const misaligned = Math.hypot(px, pz) > 0.25 ? angleDelta(locomotion.yaw, Math.atan2(px, pz)) : 0;
      const off = Math.abs(misaligned);
      this.behindTime = off > KEEP_IN_VIEW[1] ? this.behindTime + dt : 0;
      if (this.behindTime > KEEP_IN_VIEW_AFTER) this.turningToPrey = true;
      else if (off < KEEP_IN_VIEW[0]) this.turningToPrey = false;
      if (this.turningToPrey) {
        faceTo = locomotion.yaw + misaligned;
        hunting = Math.max(hunting, 0.6);
      }
    } else {
      this.behindTime = 0;
      this.turningToPrey = false;
    }
    this.coilValue = damp(this.coilValue, coil, coil > this.coilValue ? 8 : 12, dt);
    locomotion.coil = this.coilValue;
    this.wiggle(dt, coil > 0);
    // ---- having sprung: paws on it, eyes on it, and if there is anything there, down it goes ----
    if (this.pinning > 0 || this.snack) {
      if (acting) {
        this.pinning = 0;
        this.snack = false;
      } else {
        // Lower still to eat: the catch is on the floor.
        crouch = Math.max(crouch, this.eating > 0 ? 0.9 : jump.target.crouch);
        hunting = 1;
        if (this.pinning > 0) {
          this.pinning -= dt;
          if (this.pinning <= 0 && this.snack) this.eat(this.pinPoint, SNACK_TIME);
        } else if (this.eating <= 0) {
          this.snack = false;
        }
      }
      // The forepaws stay where they came down for as long as there is anything to keep them there.
      const pinned = this.pinning > 0 || this.snack;
      locomotion.feet.FL.held = pinned;
      locomotion.feet.FR.held = pinned;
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
    // ---- a paw laid on something, and no hurry about it ------------------------------------
    if (this.nudging) {
      this.advanceNudge(dt, wantsMove || command.jump || command.sit || command.scratch || command.grab);
      if (this.nudging) {
        // It goes nowhere but where the pushing takes it.
        wantSpeed = this.nudgePhase === "step" ? this.nudgeSpeed : 0;
        wantYaw = this.nudgeYaw;
        faceTo = this.nudgeFace;
        if (this.posture === "stand") crouch = Math.max(crouch, NUDGE_CROUCH);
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
    locomotion.faceTo = wantSpeed === 0 && upright > 0.9 ? faceTo : null;
    this.quarryLostFor = this.quarryLost ? this.quarryLostFor + dt : 0;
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
    // Something alive nearby has all of its attention.
    const prey = this.prey && leisure.act === "none" && !leisure.asleep && speed < 2.2
      && this.prey.distanceToSquared(locomotion.chest) < WATCH_RANGE * WATCH_RANGE ? this.prey : null;
    // (Unless it has a paw on something of somebody's: that is done with the whole of its mind, and its mouth shut.)
    const pawBusy = this.swipePhase !== "none";
    if (prey && !this.nudging) hunting = Math.max(hunting, 0.5);
    this.updateChatter(dt, prey, wantsMove || speed > 0.2 || this.aiming || this.eating > 0 || this.carrying || this.pinning > 0 || pawBusy || this.posture === "lie");
    mood.hunting = damp(mood.hunting, hunting, 5, dt);
    mood.alert = damp(mood.alert, clamp01(0.35 + (this.interest ? 0.4 : 0) + speed * 0.1 + (this.aiming ? 0.4 : 0) - this.lieValue * 0.5), 3, dt);
    mood.smug = damp(mood.smug, this.carrying ? 0.8 : this.nudging ? 0.9 : this.posture === "sit" ? 0.35 : 0, 2, dt);
    if (this.aiming && this.aimValid) {
      this.lookPoint.copy(this.aim.point);
      this.lookPoint.y += 0.05;
      locomotion.lookAt = this.lookPoint;
    } else if (this.eating > 0) {
      // A catch is too close under the nose to look at: the head just goes down to it.
      locomotion.lookAt = this.snack ? null : this.eatPoint;
    } else if (this.pinning > 0) {
      locomotion.lookAt = this.pinPoint;
    } else if (this.dipTime >= 0) {
      locomotion.lookAt = this.dipPoint;
    } else if (this.nudging) {
      // It watches its paw to the thing. After that it has eyes only for whoever is there to see it done.
      const watched = this.audience !== null && (this.nudgePhase === "rest" || this.nudgePhase === "push");
      locomotion.lookAt = watched ? this.audience : this.nudgeAim.centre;
    } else if (this.swipePhase !== "none") {
      locomotion.lookAt = this.swipeHit;
    } else if (prey) {
      locomotion.lookAt = prey;
    } else if (this.interest && speed < 2.2 && leisure.act === "none" && !leisure.asleep) {
      locomotion.lookAt = this.interest;
    } else {
      locomotion.lookAt = null;
    }
    // Head carriage: down for a bite, up for a meow or to carry a prize.
    const meow = this.meowTime >= 0 ? Math.sin(Math.PI * clamp01(this.meowTime / this.meowLength)) : 0;
    locomotion.headOffset.set(0, -dip * 0.1 + meow * 0.012 + (this.carrying ? 0.012 : 0), dip * 0.035 + meow * 0.01).add(leisure.headOffset);
    if (this.snack && this.eating > 0) {
      // What it caught is under its paws, not out in front in a bowl: the chin tucks in until the mouth is on it.
      const mouth = this.mouth(va);
      const ex = this.pinPoint.x - mouth.x;
      const ez = this.pinPoint.z - mouth.z;
      const sin = Math.sin(locomotion.yaw);
      const cos = Math.cos(locomotion.yaw);
      const gain = 1 - Math.exp(-10 * dt);
      const reach = this.snackReach;
      reach.x = clamp(reach.x + (ex * cos - ez * sin) * gain, -0.04, 0.04);
      reach.y = clamp(reach.y + (this.pinPoint.y + 0.014 - mouth.y) * gain, -0.12, 0.02);
      reach.z = clamp(reach.z + (ex * sin + ez * cos) * gain, -0.1, 0.03);
    } else {
      this.snackReach.multiplyScalar(Math.exp(-9 * dt));
    }
    locomotion.headOffset.add(this.snackReach);
    locomotion.headPitch = -dip * (this.snack ? 0.95 : 0.55) + meow * 0.3 + (this.carrying ? 0.12 : 0) + leisure.headPitch;
    locomotion.headYaw = leisure.headYaw;
    locomotion.headRoll = leisure.headRoll;
    if (leisure.tailUp) {
      cat.tailOverride = STRETCH_TAIL;
    } else if (this.nudging && this.posture === "stand") {
      // Up, hooked over, and going slowly from side to side: it is enjoying this.
      this.nudgeTail.sway = Math.sin(this.nudgeClock * NUDGE_SWISH) * 0.5;
      cat.tailOverride = this.nudgeTail;
    } else if (this.posture === "sit") {
      cat.tailOverride = SIT_TAIL;
    } else if (this.posture === "lie") {
      cat.tailOverride = LIE_TAIL;
    } else if (this.coilValue > 0.3) {
      cat.tailOverride = COIL_TAIL;
    } else if (
      cat.tailOverride === SIT_TAIL || cat.tailOverride === LIE_TAIL || cat.tailOverride === STRETCH_TAIL || cat.tailOverride === COIL_TAIL
      || cat.tailOverride === this.nudgeTail
    ) {
      cat.tailOverride = null;
    }

    cat.update(dt, () => this.posePaws(dt));
  }

  /**
   * Finds somewhere to leap to. Left to choose for itself, the cat goes for
   * prey before anything, and will turn a good way round for it. Steered at
   * somewhere it could get up on, it goes there unless the prey is sitting
   * right in the way. A toy is only ever for open floor.
   */
  private planLeap(yaw: number, power: number): boolean {
    const kind = this.chooseLeap(yaw, power, this.aim);
    this.quarry = kind === "prey" ? this.prey : kind === "toy" ? this.toy : null;
    this.quarryKind = kind === "prey" || kind === "toy" ? kind : null;
    return kind !== null;
  }

  /**
   * A spring that has been wound up for something is for that and nothing
   * else: if it gets away the cat does not make do with whatever patch of
   * floor or shelf it happens to be pointing at. Being steered somewhere new
   * is the player changing their mind, and is taken at its word.
   */
  private keepToQuarry(found: boolean): boolean {
    // Having been after a toy it may find prey to be after instead, but never the other way about.
    if (this.quarryKind && (this.quarryKind === "prey" || this.stalking !== "prey")) {
      this.stalking = this.quarryKind;
      this.stalkedYaw = this.aimYaw;
      this.stalkedSteered = this.steering;
      return found;
    }
    if (!this.stalking) return found;
    if (this.steering && (!this.stalkedSteered || Math.abs(angleDelta(this.stalkedYaw, this.aimYaw)) > CHANGE_OF_MIND)) {
      this.stalking = this.quarryKind;
      return found;
    }
    this.quarry = null;
    this.quarryKind = null;
    return false;
  }

  /** True while the jump button is still held for something that is no longer there to be sprung on. */
  get quarryLost(): boolean {
    return this.aiming && this.stalking !== null && this.quarry === null;
  }

  private chooseLeap(yaw: number, power: number, out: JumpTarget): "prey" | "toy" | "plain" | null {
    const jump = this.jump;
    const found = jump.plan(yaw, power, out);
    const open = !found || out.kind === "hop";
    const spare = this.spareAim;
    const steered = this.steering;
    const cone = steered ? POUNCE_CONE.steered : POUNCE_CONE.free;
    if (this.prey && this.preySitting && jump.planPounce(this.prey, yaw, spare, cone) && (open || !steered || this.inTheWay(spare, out, yaw))) {
      copyJumpTarget(spare, out);
      return "prey";
    }
    if (this.toy && open && jump.planPounce(this.toy, yaw, spare, cone)) {
      copyJumpTarget(spare, out);
      return "toy";
    }
    return found ? "plain" : null;
  }

  /** True if springing to `nearer` is as good as on the way to `further`: dead ahead, and not so far. */
  private inTheWay(nearer: JumpTarget, further: JumpTarget, yaw: number): boolean {
    if (Math.abs(angleDelta(yaw, nearer.yaw)) > IN_THE_WAY) return false;
    const from = this.cat.locomotion.centre(leapFrom);
    return Math.hypot(nearer.point.x - from.x, nearer.point.z - from.z) < Math.hypot(further.point.x - from.x, further.point.z - from.z);
  }

  /**
   * What the cat would spring on if the jump button were held now, facing the
   * way it is: its prey, a toy, or nothing. For telling the player; it
   * changes nothing.
   */
  wouldPounce(): "prey" | "toy" | null {
    const jump = this.jump;
    if (jump.active || this.pinning > 0 || this.eating > 0 || this.posture === "lie") return null;
    const yaw = this.cat.locomotion.yaw;
    // The cheap question first: most of the time there is nothing near enough to spring on.
    const cone = this.steering ? POUNCE_CONE.steered : POUNCE_CONE.free;
    const prey = this.prey !== null && this.preySitting && jump.planPounce(this.prey, yaw, this.spareAim, cone);
    if (!prey && !(this.toy && jump.planPounce(this.toy, yaw, this.spareAim, cone))) return null;
    const kind = this.chooseLeap(yaw, 0, this.promptAim);
    return kind === "plain" ? null : kind;
  }

  /**
   * A cat that can see prey and cannot get at it — a fly on the ceiling, a
   * bird beyond the glass — sits and chatters its teeth at it, in bursts.
   */
  private updateChatter(dt: number, prey: THREE.Vector3 | null, busy: boolean): void {
    const locomotion = this.cat.locomotion;
    const beyond = prey !== null && prey.y - locomotion.frontPoint.y > CHATTER_HEIGHT
      && prey.distanceToSquared(locomotion.chest) < CHATTER_RANGE * CHATTER_RANGE;
    if (!beyond || busy) {
      this.watchTime = 0;
      this.chatterTime = -1;
      this.chattering = false;
      return;
    }
    this.watchTime += dt;
    if (this.chatterTime >= 0) {
      this.chatterTime += dt;
      if (this.chatterTime >= CHATTER_LENGTH) {
        this.chatterTime = -1;
        // The next burst comes when it comes: never quite regular.
        this.watchTime = CHATTER_WAIT - lerp(CHATTER_GAP[0], CHATTER_GAP[1], (this.chatterCount * 0.618) % 1);
      }
    } else if (this.watchTime > CHATTER_WAIT) {
      this.chatterTime = 0;
      this.chatterCount += 1;
      this.senses.onChatter?.();
    }
    this.chattering = this.chatterTime >= 0;
  }

  /**
   * The wiggle before a spring. Once the hind paws are under it the cat swings
   * its hips from side to side, quicker and quicker, and treads whichever hind
   * paw the weight has just come off: it is feeling for purchase with each in
   * turn, and winding up the legs that will throw it.
   */
  private wiggle(dt: number, wound: boolean): void {
    const locomotion = this.cat.locomotion;
    const feet = locomotion.feet;
    if (!wound || this.coilValue < 0.85) {
      this.wiggleTime = 0;
      this.wiggleSide = 0;
      locomotion.hipSway = damp(locomotion.hipSway, 0, 20, dt);
      return;
    }
    if (this.wiggleTime <= 0) {
      // Not before both hind paws have been brought up and put down.
      for (const id of ["HL", "HR"] as const) {
        const foot = feet[id];
        if (!foot.planted || Math.hypot(foot.position.x - foot.home.x, foot.position.z - foot.home.z) > 0.034) return;
      }
      this.wigglePhase = 0;
    }
    this.wiggleTime += dt;
    const rate = lerp(WIGGLE_RATE[0], WIGGLE_RATE[1], smoothstep(0, 1.4, this.wiggleTime));
    this.wigglePhase += dt * rate * Math.PI * 2;
    const swing = Math.sin(this.wigglePhase);
    locomotion.hipSway = swing * WIGGLE_SWAY * smoothstep(0, 0.3, this.wiggleTime);
    const side = swing >= 0 ? 1 : -1;
    if (side !== this.wiggleSide) {
      this.wiggleSide = side;
      // Hips over the left paw: the right one comes up, and the other way about.
      locomotion.tread(side > 0 ? "HR" : "HL", 0.4 / rate, 0.013);
    }
  }

  /** Lets go of the coil and the wiggle at once: the cat has sprung, or been given something else to do. */
  private uncoil(): void {
    this.coilValue = 0;
    this.wiggleTime = 0;
    this.wiggleSide = 0;
    this.cat.locomotion.coil = 0;
    this.cat.locomotion.hipSway = 0;
  }

  /** True while the hips are going from side to side before a spring. */
  get wiggling(): boolean {
    return this.wiggleTime > 0;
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
    // Chattering: the jaw shivers open and shut, far faster than it does anything else.
    const chatter = this.chatterTime >= 0 ? 0.1 + 0.34 * Math.max(0, Math.sin(this.chatterTime * CHATTER_RATE * Math.PI * 2)) : 0;
    cat.mouthOpen = Math.max(damp(cat.mouthOpen, open, 30, dt), chatter);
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
    if (!aimed) {
      this.swipeHit.copy(cat.rig.legRoot(chosen, va)).addScaledVector(forward, 0.17);
      this.swipeHit.y = ground + 0.07;
    }
    this.aimBlow(chosen);
    this.swipeAimed = aimed;
    this.flicking = false;
    this.swipePaw = chosen;
    this.swipePhase = "lift";
    this.swipeTime = 0;
    this.swipeFrom.copy(locomotion.feet[chosen].position);
    locomotion.feet[chosen].held = true;
    this.senses.onSwipe?.(chosen);
  }

  /** Brings what `paw` is to hit (`swipeHit`) inside its reach, and works out where the blow carries on to. */
  private aimBlow(paw: LegId): void {
    const cat = this.cat;
    const chest = cat.locomotion.chest;
    const ground = cat.locomotion.frontPoint.y;
    const shoulder = cat.rig.legRoot(paw, va);
    // Keep the blow inside the paw's reach, and above the floor.
    vb.subVectors(this.swipeHit, shoulder);
    const reach = cat.rig.legReach[paw] * 0.93;
    if (vb.length() > reach) this.swipeHit.copy(shoulder).addScaledVector(vb.normalize(), reach);
    this.swipeHit.y = Math.max(this.swipeHit.y, ground + 0.025);
    // Through the target and a little way beyond, pushing it away from the cat.
    vb.set(this.swipeHit.x - chest.x, 0, this.swipeHit.z - chest.z).normalize();
    this.swipeThrough.copy(this.swipeHit).addScaledVector(vb, 0.07);
    vc.subVectors(this.swipeThrough, shoulder);
    if (vc.length() > reach * 1.04) this.swipeThrough.copy(shoulder).addScaledVector(vc.normalize(), reach * 1.04);
    this.swipeThrough.y = this.swipeHit.y;
  }

  private advanceSwipe(dt: number): void {
    // A paw that has been laid on something keeps its own time: see `advanceNudge`.
    if (this.swipePhase === "none" || this.swipePhase === "nudge") {
      this.striking = false;
      return;
    }
    this.swipeTime += dt;
    const length = SWIPE_TIMES[this.swipePhase];
    if (this.swipeTime >= length) {
      this.swipeTime -= length;
      if (this.swipePhase === "lift") {
        // The paw is up and the button is still down: it is to be laid on the thing, if that can be done.
        if (this.pawHeld && this.swipeAimed && this.beginNudge()) return;
        this.swipePhase = "strike";
      } else if (this.swipePhase === "strike") this.swipePhase = "hold";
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

  // ---- the slow push ----------------------------------------------------------------------

  /** True from a paw setting out to be laid on something until it is taken away again. */
  get nudging(): boolean {
    return this.swipePhase === "nudge";
  }

  /** The paw that is lying against something, and has to be solid to push it; or null. */
  get nudgePaw(): LegId | null {
    return this.nudging && (this.nudgePhase === "rest" || this.nudgePhase === "push") ? this.swipePaw : null;
  }

  /** True while the paw is moving the thing along. */
  get pushing(): boolean {
    return this.nudging && this.nudgePhase === "push";
  }

  /**
   * The paw that went up for a blow is to be laid on the thing instead.
   * Returns false, having done nothing, if there is nothing there that a paw
   * could push.
   */
  private beginNudge(): boolean {
    const id = this.swipePaw;
    const aim = this.nudgeAim;
    if (!id || !(this.senses.nudgeTarget?.(aim) ?? false)) return false;
    const locomotion = this.cat.locomotion;
    const target = this.cat.rig.pose.legs[id];
    this.swipePhase = "nudge";
    this.striking = false;
    this.nudgePushes = 0;
    this.nudgeClock = 0;
    this.nudgeTime = 0;
    this.nudgeLaid = 0;
    this.nudgeSpeed = 0;
    this.nudgeYaw = locomotion.yaw;
    this.nudgeFace = null;
    // Where the paw is now: up beside the chest, wrist folded.
    this.nudgePoint.copy(target.position).addScaledVector(target.normal, this.knuckle);
    this.nudgeFlex = target.flex;
    this.nudgeDroop = target.droop;
    if (this.nudgeRoom(id, this.nudgeContact(vb), this.nudgeDrop()) >= NUDGE_LEAST) {
      this.reachOut();
    } else {
      // Too far off to lay a paw on from here: down it goes again, and the cat shuffles up first.
      this.shuffleUp(id);
    }
    return true;
  }

  /** Sends the paw out to the thing from wherever it is. */
  private reachOut(): void {
    this.nudgePhase = "reach";
    this.nudgeTime = 0;
    this.nudgeFrom.copy(this.nudgePoint);
    this.nudgeFlexFrom = this.nudgeFlex;
    this.nudgeDroopFrom = this.nudgeDroop;
  }

  /** Gives the paw back to the legs for as long as it takes to get within reach of the thing again. */
  private shuffleUp(id: LegId): void {
    const locomotion = this.cat.locomotion;
    if (locomotion.feet[id].held) {
      const target = this.cat.rig.pose.legs[id];
      locomotion.bringHome(id, target.position, target.normal, NUDGE_HOME);
    }
    this.nudgePhase = "step";
    this.nudgeTime = 0;
    this.nudgeArrived = false;
    this.nudgeLaid = 0;
  }

  /** Where the knuckles of a paw go to lie against the near side of the thing. */
  private nudgeContact(out: THREE.Vector3): THREE.Vector3 {
    const aim = this.nudgeAim;
    out.copy(aim.centre).addScaledVector(aim.direction, -(aim.radius + PAW_SIZE + NUDGE_GAP));
    out.y = Math.max(aim.height, aim.floor + this.knuckle);
    return out;
  }

  /**
   * How much further the way the thing is to go a paw's knuckles could be
   * pushed from `point` before the leg ran out, metres. Negative if they
   * cannot get as far as `point` at all. `drop` is how much lower the
   * shoulder is going to be than it is now.
   */
  private nudgeRoom(id: LegId, point: THREE.Vector3, drop = 0): number {
    const direction = this.nudgeAim.direction;
    const shoulder = this.cat.rig.legRoot(id, vc);
    const reach = this.cat.rig.legReach[id] * NUDGE_REACH;
    const dx = point.x - shoulder.x;
    const dy = point.y - shoulder.y + drop;
    const dz = point.z - shoulder.z;
    const along = dx * direction.x + dz * direction.z;
    // What is left of the leg once it has gone as far up, down and sideways as the point is.
    const spare = reach * reach - (dx * dx + dy * dy + dz * dz) + along * along;
    return spare < 0 ? -1 : Math.sqrt(spare) - along;
  }

  /** How much further the shoulders have still to come down for the crouch it does this in, metres. */
  private nudgeDrop(): number {
    const locomotion = this.cat.locomotion;
    return this.posture === "stand" ? Math.max(0, NUDGE_CROUCH - locomotion.crouch) * locomotion.chestHeight * CROUCH_DEPTH : 0;
  }

  /**
   * The slow push, a frame at a time. The cat stands behind the thing, lays
   * a paw against the near side of it and lets it lie there. Then it pushes:
   * a little way, and stops; and, for as long as the button is down, a little
   * way more, shuffling up after the thing when it has got out of reach.
   * Nothing about it is sudden, and all the while it is looking at whoever is
   * there to see.
   */
  private advanceNudge(dt: number, interrupted: boolean): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const id = this.swipePaw;
    if (!id) {
      this.endSwipe();
      return;
    }
    const aim = this.nudgeAim;
    const foot = locomotion.feet[id];
    this.nudgeClock += dt;
    this.nudgeTime += dt;
    this.nudgeSpeed = 0;
    this.nudgeYaw = locomotion.yaw;
    this.nudgeFace = null;
    // In the middle of a push the paw goes where it was sent. At any other time it wants to know where the thing is now.
    if (interrupted || (this.nudgePhase !== "push" && !(this.senses.nudgeTarget?.(aim) ?? false))) {
      this.endNudge();
      return;
    }
    if (!this.pawHeld) {
      // Let go before it had pushed at all: it was a blow that was wanted, and a long time coming.
      if (this.nudgePushes === 0) this.flick(id);
      else this.endNudge();
      return;
    }
    const contact = this.nudgeContact(vb);
    switch (this.nudgePhase) {
      case "step": {
        if (this.posture !== "stand") this.setPosture("stand");
        // Where to stand: facing the way the thing is to go, with the shoulder a comfortable way behind the paw.
        const face = Math.atan2(aim.direction.x, aim.direction.z);
        const chest = locomotion.chest;
        const shoulder = cat.rig.legRoot(id, va);
        const sin = Math.sin(locomotion.yaw);
        const cos = Math.cos(locomotion.yaw);
        const sx = shoulder.x - chest.x;
        const sz = shoulder.z - chest.z;
        // The shoulder is so far to the side of the chest and so far ahead of it, and will be when the cat has turned.
        const aside = sx * cos - sz * sin;
        const ahead = sx * sin + sz * cos;
        // As far back as leaves the leg enough to push with: twice over, unless the thing is tall enough to get in the way of its chin.
        const down = shoulder.y - this.nudgeDrop() - contact.y;
        const reach = cat.rig.legReach[id] * NUDGE_REACH;
        const flat = Math.sqrt(Math.max(0, reach * reach - down * down));
        const strokes = aim.top - aim.floor > NUDGE_TALL ? 1 : 2;
        const back = Math.max(NUDGE_CLOSE, flat - strokes * NUDGE_STROKE - NUDGE_SPARE) + ahead;
        // The thing is to be in front of it, and rather to the side the paw is on.
        const across = aside * NUDGE_ASIDE;
        let dx = contact.x - aim.direction.x * back - aim.direction.z * across - chest.x;
        let dz = contact.z - aim.direction.z * back + aim.direction.x * across - chest.z;
        // Never backwards: a thing that is nearer than it need be is simply nearer.
        const along = dx * aim.direction.x + dz * aim.direction.z;
        if (along < 0) {
          dx -= aim.direction.x * along;
          dz -= aim.direction.z * along;
        }
        const distance = Math.hypot(dx, dz);
        if (!this.nudgeArrived && (distance < NUDGE_NEAR || this.nudgeTime > NUDGE_SHUFFLE)) this.nudgeArrived = true;
        if (!this.nudgeArrived) {
          this.nudgeSpeed = clamp(distance * 3.5, 0.1, 0.3);
          this.nudgeYaw = Math.atan2(dx, dz);
          break;
        }
        this.nudgeFace = face;
        const settled = locomotion.speed < 0.04 && Math.abs(angleDelta(locomotion.yaw, face)) < NUDGE_SQUARE && foot.planted;
        if (!settled && this.nudgeTime < NUDGE_SHUFFLE + NUDGE_SETTLE) break;
        if (!foot.planted || this.nudgeRoom(id, contact, this.nudgeDrop()) < NUDGE_LEAST) {
          // It cannot be got at from anywhere the cat can stand.
          this.endNudge();
          break;
        }
        foot.held = true;
        this.nudgePoint.copy(foot.position).addScaledVector(foot.normal, this.knuckle);
        this.nudgeFlex = 0;
        this.nudgeDroop = 0;
        this.reachOut();
        break;
      }
      case "reach": {
        const t = clamp01(this.nudgeTime / NUDGE_OUT);
        const e = t * t * (3 - 2 * t);
        // Up, over and down onto it; and if it is further off than the leg is long, as far towards it as the leg goes.
        const room = this.nudgeRoom(id, contact);
        if (room < 0) {
          const shoulder = cat.rig.legRoot(id, va);
          vc.subVectors(contact, shoulder).setLength(cat.rig.legReach[id] * NUDGE_REACH);
          contact.copy(shoulder).add(vc);
        }
        const rise = Math.sin(Math.PI * e);
        this.nudgePoint.lerpVectors(this.nudgeFrom, contact, e);
        this.nudgePoint.y += rise * NUDGE_ARC;
        this.nudgeLaid = e;
        this.nudgeFlex = lerp(this.nudgeFlexFrom, NUDGE_WRIST, e) + rise * 0.25;
        this.nudgeDroop = lerp(this.nudgeDroopFrom, 0, e) + rise * 0.2;
        if (t >= 1) {
          this.nudgePhase = "rest";
          this.nudgeTime = 0;
          this.nudgeLength = this.nudgePushes === 0 ? NUDGE_PAUSE[0] : NUDGE_PAUSE[1];
        }
        break;
      }
      case "rest": {
        const room = this.nudgeRoom(id, contact);
        if (room < NUDGE_LEAST) {
          // It has got away from the paw: after it.
          this.shuffleUp(id);
          break;
        }
        // The paw stays against it, wherever it has slid to.
        this.nudgePoint.lerp(contact, 1 - Math.exp(-NUDGE_FOLLOW * dt));
        this.nudgeLaid = 1;
        this.nudgeFlex = NUDGE_WRIST;
        this.nudgeDroop = 0;
        if (this.nudgeTime < this.nudgeLength) break;
        if (this.nudgePushes > 0 && va.subVectors(aim.centre, this.nudgeMark).dot(aim.direction) < NUDGE_STUCK) {
          // The last push got it nowhere: there is a wall behind it, or something as good. A cat knows when a thing will not go.
          this.endNudge();
          break;
        }
        this.nudgeMark.copy(aim.centre);
        // And now, slowly.
        const stroke = Math.min(NUDGE_STROKE, room);
        this.nudgePhase = "push";
        this.nudgeTime = 0;
        this.nudgeLength = stroke / NUDGE_SPEED;
        this.nudgeFrom.copy(this.nudgePoint);
        this.nudgeTo.copy(contact).addScaledVector(aim.direction, stroke);
        this.nudges += 1;
        this.nudgePushes += 1;
        this.senses.onNudge?.(id);
        break;
      }
      default: {
        const t = clamp01(this.nudgeTime / this.nudgeLength);
        // Slow to start and slow to stop.
        this.nudgePoint.lerpVectors(this.nudgeFrom, this.nudgeTo, t * t * (3 - 2 * t));
        if (t >= 1) {
          this.nudgePhase = "rest";
          this.nudgeTime = 0;
          this.nudgeLength = NUDGE_PAUSE[1];
        }
        break;
      }
    }
  }

  /** Takes the paw off the thing and puts it back on the floor. */
  private endNudge(): void {
    const id = this.swipePaw;
    if (id && this.cat.locomotion.feet[id].held) {
      const target = this.cat.rig.pose.legs[id];
      this.cat.locomotion.bringHome(id, target.position, target.normal, NUDGE_HOME);
    }
    this.swipePaw = null;
    this.swipePhase = "none";
    this.striking = false;
  }

  /**
   * The button was let go before the paw had pushed anything: what was wanted
   * was a blow, and the thing gets one from wherever the paw has got to.
   */
  private flick(id: LegId): void {
    const foot = this.cat.locomotion.feet[id];
    if (!foot.held) {
      // The paw is back on the floor while the cat shuffles up. Begin again from the beginning.
      this.swipePaw = null;
      this.swipePhase = "none";
      this.beginSwipe();
      return;
    }
    this.flickFrom.copy(this.cat.rig.pose.legs[id].position);
    this.flicking = true;
    this.swipeHit.copy(this.nudgeAim.centre);
    this.aimBlow(id);
    this.swipePhase = "strike";
    this.swipeTime = 0;
    this.striking = true;
  }

  /** Writes the goals for any paw the controller has taken from the locomotion. Runs just before the rig is solved. */
  private posePaws(dt: number): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const pose = cat.rig.pose;
    const yaw = locomotion.yaw;
    forward.set(Math.sin(yaw), 0, Math.cos(yaw));

    const phase = this.swipePhase;
    if (this.swipePaw && phase === "nudge") {
      // While the cat shuffles up, the paw is one of the four it is shuffling on.
      if (this.nudgePhase !== "step") {
        const target = pose.legs[this.swipePaw];
        const direction = this.nudgeAim.direction;
        const laid = this.nudgeLaid;
        // The sole is turned to the thing: pad against its side, toes up it.
        target.normal.copy(UP).addScaledVector(direction, -Math.tan(NUDGE_TILT * laid)).normalize();
        target.position.copy(this.nudgePoint).addScaledVector(target.normal, -this.knuckle);
        target.yaw = yaw + angleDelta(yaw, Math.atan2(direction.x, direction.z)) * laid;
        target.flex = this.nudgeFlex;
        target.droop = this.nudgeDroop;
        target.heel = 0;
      }
    } else if (this.swipePaw && phase !== "none" && phase !== "nudge") {
      const id = this.swipePaw;
      const target = pose.legs[id];
      const shoulder = cat.rig.legRoot(id, va);
      // Cocked: paw drawn up beside the chest.
      this.swipeCock.copy(shoulder).addScaledVector(forward, 0.05);
      this.swipeCock.x += forward.z * this.swipeSide * 0.02;
      this.swipeCock.z -= forward.x * this.swipeSide * 0.02;
      this.swipeCock.y = lerp(shoulder.y - 0.085, this.swipeHit.y + 0.03, 0.35);
      const t = clamp01(this.swipeTime / SWIPE_TIMES[phase]);
      let flex = 0;
      let droop = 0;
      switch (phase) {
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
          target.position.lerpVectors(this.flicking ? this.flickFrom : this.swipeCock, this.swipeThrough, e);
          flex = lerp(this.flicking ? NUDGE_WRIST : 0.9, 0.05, e);
          droop = this.flicking ? 0 : lerp(0.7, 0, e);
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

/**
 * The slow push. How long the paw takes to get out to the thing, seconds;
 * how high it is carried on the way, metres; and how long it lies there
 * before the first push, and between one push and the next.
 */
const NUDGE_OUT = 0.34;
const NUDGE_ARC = 0.022;
const NUDGE_PAUSE = [0.3, 0.45] as const;
/** How far one push takes the thing, metres, and how fast, m/s. */
const NUDGE_STROKE = 0.04;
const NUDGE_SPEED = 0.065;
/** The least it is worth putting a paw out to push, metres: with less leg than that left, the cat shuffles up first. */
const NUDGE_LEAST = 0.018;
/** A push that has got the thing less far than this, metres, has got it nowhere. */
const NUDGE_STUCK = 0.012;
/**
 * How far from the shoulder the knuckles can be put with the pad still
 * turned to the thing, as a share of the leg's length: measured, by trying
 * it. Then where it stands when it can choose: no nearer than this, metres,
 * with this much of the leg to spare; and how high a thing has to be before
 * it keeps its distance.
 */
const NUDGE_REACH = 0.71;
const NUDGE_CLOSE = 0.045;
const NUDGE_SPARE = 0.006;
const NUDGE_TALL = 0.15;
/** How near the paw comes to the thing before it starts to push it, metres: touching, to look at. */
const NUDGE_GAP = 0.003;
/** How fast the paw keeps up with a thing that has slid on a little, per second. */
const NUDGE_FOLLOW = 14;
/** How far the sole is turned up towards the thing, radians, and how much the wrist is bent to do it. */
const NUDGE_TILT = 0.6;
const NUDGE_WRIST = 0.12;
/** How low the cat gets to do it, 0..1: a leg reaches further along a table from a shoulder that is nearer to it. */
const NUDGE_CROUCH = 0.4;
/** How far a full crouch brings the shoulders down, as a share of their height. */
const CROUCH_DEPTH = 0.3;
/**
 * Shuffling up: how near to where it means to stand is near enough, metres;
 * how long it will spend getting there, and then getting its feet under it,
 * seconds; and how nearly it has to be facing the right way, radians.
 */
const NUDGE_NEAR = 0.012;
const NUDGE_SHUFFLE = 1.4;
const NUDGE_SETTLE = 0.8;
const NUDGE_SQUARE = 0.08;
/** How far towards its paw's side of it the thing is kept: 0 dead ahead of its chest, 1 dead ahead of that shoulder. */
const NUDGE_ASIDE = 0.5;
/** How long the paw takes to come home when it is done, seconds. */
const NUDGE_HOME = 0.24;
/** How fast the tail goes from side to side meanwhile, radians a second. */
const NUDGE_SWISH = 2.3;
/** Tail wrapped round the body. */
const SIT_TAIL = { lift: -0.05, curl: 0.5, sway: 0.95, hook: 0.7 };
/** Tail laid flat on the floor and curled round beside the haunch. */
const LIE_TAIL = { lift: -0.2, curl: 0, sway: 2.3, hook: 0.2 };
/** Tail up and over, as it goes in a stretch. */
const STRETCH_TAIL = { lift: 0.85, curl: 0.3, sway: 0, hook: 0.55 };
/** Tail out low and straight behind a cat about to spring; the tip is left to twitch. */
const COIL_TAIL = { lift: -0.12, curl: 0.12, sway: 0, hook: 0.3 };
/** How many times a second the hips go from side to side: as the wiggle starts, and once it is in full swing. */
const WIGGLE_RATE = [3.1, 4.4] as const;
/** How far the hips swing to either side at the height of it, metres. */
const WIGGLE_SWAY = 0.016;
/** How far off the line of a leap prey can sit and still be taken as being in the way of it, radians. */
const IN_THE_WAY = 0.3;
/** How far round the stick has to go, radians, before a cat that was after something is taken to be after something else. */
const CHANGE_OF_MIND = 0.45;
/** How nearly it has to be facing what it is aiming at before it gathers itself to spring, radians. */
const SQUARE_ON = 0.2;
/**
 * How far round prey that enthralls it may get before a cat left to itself
 * turns to find it again, radians: where it stops turning, and where it
 * starts. And how long the thing has to stay round there first, seconds.
 */
const KEEP_IN_VIEW = [0.4, 1.0] as const;
const KEEP_IN_VIEW_AFTER = 0.25;
/** How long the paws stay down on whatever was sprung on, seconds. */
const PIN_TIME = 0.4;
/** How long something caught takes to eat, seconds. */
const SNACK_TIME = 0.85;
/** How far off the cat notices something alive, metres. */
const WATCH_RANGE = 3.6;
/** Higher off the floor than this, prey is out of reach and gets chattered at instead. */
const CHATTER_HEIGHT = 0.3;
/** And further off than this, it is only watched. */
const CHATTER_RANGE = 2.6;
/** How long the cat watches before its teeth start, seconds. */
const CHATTER_WAIT = 1.1;
/** The shortest and the longest it leaves between one burst and the next, seconds. */
const CHATTER_GAP = [2.4, 5.2] as const;
/** How long a burst lasts, seconds, and how many times a second the jaw opens in it. The sound keeps time with these. */
export const CHATTER_LENGTH = 0.75;
export const CHATTER_RATE = 11;
