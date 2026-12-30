import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from "../core/math";
import type { LegId } from "./anatomy";
import type { Cat } from "./cat";
import { chatterBeats, chatterJaw, chatterLength } from "./chatter";
import { CatHang, HELD_NIP_SNAP } from "./hang";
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
 *
 * Picked up, it is out of its own hands (`pickUp`): where it goes is up to
 * whoever has it, and all that is left to decide is how much of a fight to
 * make of it. How it hangs there is `hang.ts`.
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
  /** Held: back arched, coat on end, tail like a brush. It is how a cat says no. */
  puff: boolean;
  /** Held: the eyes are closed, slowly, and opened again when it is let go. It is how a cat says it means no harm. */
  blink: boolean;
}

export function createCommand(): CatCommand {
  return { moveX: 0, moveZ: 0, sprint: false, sneak: false, jump: false, swipe: false, paw: false, grab: false, meow: false, sit: false, scratch: false, puff: false, blink: false };
}

/** How the cat finds out about the world, and how the world finds out about the cat. */
export interface CatSenses {
  /** Something worth batting near `from`; fill `out` with where it is. */
  swipeTarget?(from: THREE.Vector3, forward: THREE.Vector3, out: THREE.Vector3): boolean;
  /** The cat's mouth has closed at `mouth`: take hold of whatever is there. Return true if something was. */
  bite?(mouth: THREE.Vector3): boolean;
  /** The cat has let go of what it was carrying. */
  release?(velocity: THREE.Vector3): void;
  /** The cat has opened its mouth to meow: how loud, 0..1, and how long it will take over it, seconds. */
  onMeow?(loudness: number, seconds: number): void;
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
  /** A burst of chattering has begun: its teeth will meet at these moments, seconds from now. */
  onChatter?(beats: readonly number[]): void;
  /**
   * The cat has snapped at a hand: the one that was on it, or one of the two
   * that have it picked up. Its teeth have this moment shut. Return true if
   * they found it.
   */
  onNip?(): boolean;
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
const vd = new THREE.Vector3();
const forward = new THREE.Vector3();
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const scratchRoll = new THREE.Quaternion();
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
  /** How it hangs in a pair of hands, while it is in one. */
  readonly hang: CatHang;
  /** Where the cat would land if it jumped now; only meaningful while `aiming`. */
  readonly aim: JumpTarget = createJumpTarget();
  aiming = false;
  aimValid = false;
  /** 0..1 as the jump button is held. */
  power = 0;
  /**
   * 0..1: how wet it is. A wet cat is slow, will not run, and cannot put
   * much into a leap: it goes about as far as a tapped one whatever is done
   * with the button. Whoever soaked it says so; whatever dries it says so.
   */
  sodden = 0;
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
  /**
   * Somewhere above it that the cat would be welcome: the middle of the top
   * of a lap. A jump made roughly towards it is taken to be meant for it,
   * whatever else lies dead ahead. Set by the game, or left null.
   */
  welcome: THREE.Vector3 | null = null;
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
  /**
   * A hand on the cat: how far along it is, from between the ears (0) to the
   * root of the tail (1); how firmly it lies there, 0..1; for a hand that is
   * over the cat and not on it yet, how near it has come, 0..1; and which
   * side of the cat the arm it is on the end of comes from, 1 its left and
   * -1 its right, or 0 if there is no saying. Set by the game. No weight and
   * no nearness is no hand at all.
   */
  readonly touch = { along: 0, weight: 0, near: 0, side: 0 };
  /**
   * How much it is enjoying being made a fuss of, 0..1. It comes on with the
   * hand and takes its time going: the purr is this, and so is most of what
   * its face does.
   */
  bliss = 0;
  /** True while it is treading with its forepaws for the pleasure of it. */
  kneading = false;
  /** Set to let the cat please itself when left alone: sit, wash, yawn, doze off, stretch. */
  autoRest = true;
  /** What it does then. */
  readonly leisure: CatLeisure;
  /** Seconds of fright left. While it lasts the cat bolts, whatever the player wants. */
  spooked = 0;
  /**
   * Seconds left of getting down from somewhere it has been asked to leave.
   * While it lasts the cat goes, whatever the player wants, but there is no
   * fright in it: it walks, and keeps hold of what it had.
   */
  shifting = 0;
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
  /** When the teeth meet in the burst that is going on, seconds from its start. */
  private chatterBeats: readonly number[] = [];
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
  private meowCount = 0;
  private dipTime = -1;
  private readonly dipPoint = new THREE.Vector3();
  private bitten = false;
  /**
   * A snap at a hand: seconds into it, or -1; how far along the cat the
   * hand was, and which side the head goes round to get at it; how far open
   * the jaw is; whether the teeth have shut yet; and how far round and up
   * the head is being taken, 0..1.
   */
  private nipTime = -1;
  private nipAlong = 0;
  private nipSide: 1 | -1 = 1;
  private nipJaw = 0;
  private nipShut = false;
  private nipTurn = 0;
  /** Seconds left of looking whoever it has bitten in the eye. */
  private gloat = 0;
  /** Which of the hands that have it picked up it last had a go at: 1 the one on its left, -1 the one on its right. */
  private heldNipSide: 1 | -1 = -1;
  private scratchClock = 0;
  /** The way round to what it is scratching, radians; how high up that its paws can go, metres from the floor (0 is the floor itself); whether it is up against it yet; and how long it has been getting there. */
  private scratchYaw = 0;
  private scratchTop = 0;
  private scratchUp = false;
  private scratchWait = 0;
  /** How far through its pull each forepaw is, 0 at the top .. 1 at the bottom, for the body to go down with; and where it set out from. */
  private readonly scratchPull = { FL: 0, FR: 0 };
  private readonly scratchFrom = { FL: new THREE.Vector3(), FR: new THREE.Vector3() };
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
  /** 0..1 as it makes itself bigger than it is, and 0..1 as its eyes are closed on purpose. */
  puffed = 0;
  blinking = 0;
  /** Which way to turn to while it stands with nothing else to turn it, radians; null to stay as it is. */
  face: number | null = null;
  /** How far shut its eyes are held from outside, 0..1: a cat that is not the player's has no other way to be asleep. */
  lids = 0;
  private readonly puffTail = { lift: 1.15, curl: 0.04, sway: 0, hook: 0.06 };
  private readonly mouthLocal = new THREE.Vector3();
  private readonly headBone: THREE.Bone;
  /**
   * What it feels of a hand, each smoothed so that nothing about the cat
   * jumps when the hand does: one coming to its head (`meet`), one lying on
   * its head, on the back of its neck, along its back and on its rump, and
   * the first weight of one arriving (`give`).
   */
  private readonly felt = { meet: 0, head: 0, nape: 0, back: 0, rump: 0, give: 0 };
  /** Whether a hand was on it a moment ago, and how far along the cat it came down. */
  private handOn = false;
  private handCame = 0;
  /** What being stroked does to its eyelids, 0..1, and to how its head is carried: metres up, and radians nose up. */
  private strokedLids = 0;
  private strokedRise = 0;
  private strokedTilt = 0;
  /** Seconds it has been made a fuss of, for whatever goes round and round while it is; and its feet, treading. */
  private fussClock = 0;
  private treadWait = 0;
  private treadSide: 1 | -1 = 1;
  private readonly fussTail = { lift: 0.2, curl: 0.55, sway: 0, hook: 0.35 };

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
    this.hang = new CatHang(cat);
    // Put down on its hind paws and let go of, it comes down onto the others: that is a landing, if a small one.
    this.hang.onDown = (impact) => this.senses.onLanding?.(impact);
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
    return this.jump.active || this.hang.active || this.swipePhase !== "none" || this.dipTime >= 0 || this.approach > 0 || this.nipTime >= 0;
  }

  /** True while somebody has it in their hands. */
  get held(): boolean {
    return this.hang.held;
  }

  /**
   * Two hands close on it, round its ribs: `at` is the middle of the space
   * between their palms and `turn` how they are turned, x from the right
   * palm to the left, y up between them. From then until it is put down or
   * gets away, where it goes is up to them (`holdAt`). Returns false if it
   * is not there to be taken: it is in the air, or somebody has it already.
   */
  pickUp(at: THREE.Vector3, turn: THREE.Quaternion): boolean {
    if (this.jump.active || this.hang.active || this.hang.falling) return false;
    // Whatever it was about, it is not about it any more.
    this.spooked = 0;
    this.shifting = 0;
    this.eating = 0;
    this.pinning = 0;
    this.snack = false;
    this.aiming = false;
    this.power = 0;
    this.approach = 0;
    this.dipTime = -1;
    this.nipTime = -1;
    this.nipTurn = 0;
    this.gloat = 0;
    this.chatterTime = -1;
    this.chattering = false;
    if (this.nudging) this.endNudge();
    this.endSwipe();
    if (this.scratching) {
      this.scratching = false;
      this.releasePaw("FL");
      this.releasePaw("FR");
    }
    this.uncoil();
    this.leisure.dropPaw();
    this.setPosture("stand");
    this.cat.locomotion.rearUp = 0;
    this.hang.take(at, turn);
    // Not without saying something about it.
    if (this.meowTime < 0) {
      this.meowTime = 0;
      this.meowLength = HELD_CRY;
      this.senses.onMeow?.(0.7, HELD_CRY);
    }
    return true;
  }

  /** Where the hands that have it have got to: said every step, before `update`. */
  holdAt(at: THREE.Vector3, turn: THREE.Quaternion): void {
    if (this.hang.held) this.hang.carry(at, turn);
  }

  /**
   * The hands open. With its hind paws on something it comes down onto the
   * other two; with nothing under it, it falls, and lands on its feet.
   */
  putDown(): void {
    this.hang.letGo();
  }

  /** True while there is a hand on the cat, or near enough over it to be got at with its teeth. */
  get handy(): boolean {
    return this.touch.weight > 0 || this.touch.near > NIP_NEAR;
  }

  /** True while it is snapping at a hand. */
  get nipping(): boolean {
    return this.nipTime >= 0;
  }

  /** True for a moment after it has bitten somebody: it wants to see how they have taken it. */
  get gloating(): boolean {
    return this.gloat > 0;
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
    // In somebody's hands there is nowhere to bolt to.
    if (this.spooked > 0 || this.hang.active) return;
    this.spooked = 1.15;
    this.cat.thrill = 1;
    this.shifting = 0;
    this.eating = 0;
    this.spookFrom.set(fromX, 0, fromZ);
    this.drop();
    this.setPosture("stand");
    this.aiming = false;
    this.approach = 0;
    if (this.nudging) this.endNudge();
    const locomotion = this.cat.locomotion;
    const dx = locomotion.chest.x - fromX;
    const dz = locomotion.chest.z - fromZ;
    this.pickFlight(Math.hypot(dx, dz) < 1e-3 ? locomotion.yaw : Math.atan2(dx, dz));
    this.senses.onStartle?.();
  }

  /**
   * Asks the cat to get down from where it is, the way given if there is a
   * way down there: what a lap does when it is about to get up.
   */
  shift(yaw: number): void {
    if (this.spooked > 0 || this.shifting > 0 || this.jump.active || this.hang.active) return;
    this.shifting = 1.3;
    this.eating = 0;
    this.setPosture("stand");
    this.aiming = false;
    this.approach = 0;
    if (this.nudging) this.endNudge();
    this.pickFlight(yaw);
  }

  /** Chooses which way to go: `away` if there is a way out there, otherwise the nearest way out to that. */
  private pickFlight(away: number): void {
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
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
    if (this.spooked > 0 || this.shifting > 0) {
      // Flight takes over: away from whatever it was, flat out. Asked to move, it goes the same way at a walk.
      const frightened = this.spooked > 0;
      if (frightened) this.spooked -= dt;
      else this.shifting -= dt;
      const flee = this.spookCommand;
      flee.moveX = Math.sin(this.spookYaw);
      flee.moveZ = Math.cos(this.spookYaw);
      flee.sprint = frightened;
      command = flee;
    }
    // Cross, for as long as it is frightened or has its teeth in somebody, and for a while after.
    // (Picked up, it is put out to begin with, and crosser the more of a fight it makes of it.)
    const hang = this.hang;
    const cross = this.spooked > 0 || this.nipTime >= 0 || hang.nipping ? 1 : hang.held ? HELD_CROSS + (1 - HELD_CROSS) * clamp01(hang.struggle) : 0;
    cat.mood.annoyed = damp(cat.mood.annoyed, cross, cross >= 1 ? 25 : cross > cat.mood.annoyed ? 6 : 1.1, dt);
    const moveLength = Math.min(1, Math.hypot(command.moveX, command.moveZ));
    const wantsMove = moveLength > 0.12;
    this.steering = wantsMove;
    this.pawHeld = command.paw;
    const acting = wantsMove || command.jump || command.swipe || command.paw || command.grab || command.meow || command.sit || command.scratch;
    this.idle = acting || jump.active || this.eating > 0 ? 0 : this.idle + dt;
    this.feel(dt);

    // ---- left to itself, the cat finds things to do -----------------------------------
    const leisure = this.leisure;
    // With that about there is no question of a wash or a nap.
    const rapt = this.enthralled && this.prey !== null && this.prey.distanceToSquared(locomotion.chest) < WATCH_RANGE * WATCH_RANGE;
    const free = this.autoRest && !rapt && !acting && !jump.active && !hang.active && this.spooked <= 0 && this.shifting <= 0 && this.eating <= 0 && !this.carrying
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
    // Making itself big is for a cat on its feet, and a slow blink for one that has not got the wind up.
    const big = command.puff && !hang.active && !jump.active && this.posture !== "lie";
    this.puffed = damp(this.puffed, big ? 1 : 0, big ? 7 : 4, dt);
    this.blinking = damp(this.blinking, command.blink && this.spooked <= 0 && !big ? 1 : 0, command.blink ? 3.2 : 9, dt);
    if (this.puffed > 0.02) cat.mood.annoyed = Math.max(cat.mood.annoyed, this.puffed);
    cat.bristle = this.puffed;
    cat.eyesClosed = Math.max(this.sleepLid, leisure.eyes, this.strokedLids, this.blinking, this.lids);

    // ---- in somebody's hands: nothing to decide but how much of a fight to make of it ----
    if (hang.active && this.inHands(dt, command, wantsMove ? moveLength : 0)) return;
    if (hang.falling) {
      // Let go of with nothing under it. It turns to face away from whoever had it, and lands on its feet.
      const from = cat.centre(va);
      const holder = hang.holder;
      const away = holder.radius > 0 && Math.hypot(from.x - holder.x, from.z - holder.z) > 0.02 ? Math.atan2(from.x - holder.x, from.z - holder.z) : cat.heading;
      hang.end();
      jump.drop(away);
    }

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
    // Sat down, with a hand at the root of its tail, it comes half-way up off its haunches after it.
    locomotion.sit = this.sitValue * (1 - SIT_RISE * this.felt.rump);
    locomotion.lie = this.lieValue;
    const upright = 1 - clamp01((this.sitValue + this.lieValue) * 3);

    // ---- taking aim -------------------------------------------------------------------
    const pressed = command.jump && !this.jumpWasHeld;
    const released = !command.jump && this.jumpWasHeld;
    this.jumpWasHeld = command.jump;
    const speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    const moveYaw = wantsMove ? Math.atan2(command.moveX, command.moveZ) : locomotion.yaw;
    let leaping = false;
    if ((this.spooked > 0 || this.shifting > 0) && (locomotion.atLedge || this.spookLeap) && this.swipePhase === "none") {
      // Up on something with nowhere to run: off it goes, as soon as it has turned to face the drop.
      if (Math.abs(angleDelta(locomotion.yaw, moveYaw)) < 1.1 && jump.plan(moveYaw, 0.2, this.aim, true) && this.aim.kind !== "hop") {
        jump.begin(this.aim, 0.2);
        this.spookLeap = false;
        // Down is all that was asked of it.
        this.shifting = 0;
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
      this.power = smoothstep(0.25, 1.1, this.holdTime) * (1 - 0.9 * this.sodden);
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
    this.jump.reach = 1 - 0.8 * this.sodden;
    const pace = (command.sprint && this.sodden < 0.5 ? SPEED.run : command.sneak ? SPEED.sneak : moveLength > 0.62 ? SPEED.trot : SPEED.walk) * (1 - 0.4 * this.sodden);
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
    if (this.scratching) {
      // Square on to it, and a step nearer if it is out of reach of its claws.
      faceTo = this.scratchYaw;
      if (!this.scratchUp) {
        this.scratchWait += dt;
        wantYaw = this.scratchYaw;
        const off = Math.abs(angleDelta(locomotion.yaw, this.scratchYaw));
        const away = this.scratchReach(SCRATCH_LOOK);
        const near = away <= SCRATCH_STAND;
        if (!near && off < 0.5) wantSpeed = clamp((away - SCRATCH_STAND) * 5 + 0.12, 0, 0.45);
        if ((near && off < 0.2) || this.scratchWait > SCRATCH_PATIENCE) this.scratchFromHere();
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
    // Somebody outside may have a view on which way it should be looking while it stands there: a cat that is not the player's has no stick to be turned by.
    locomotion.faceTo = wantSpeed === 0 && upright > 0.9 ? faceTo ?? this.face : null;
    this.quarryLostFor = this.quarryLost ? this.quarryLostFor + dt : 0;
    if (this.push.lengthSq() > 1e-4) {
      if (this.posture !== "stand") this.setPosture("stand");
      locomotion.desiredVelocity.x += this.push.x * upright;
      locomotion.desiredVelocity.z += this.push.z * upright;
      this.push.set(0, 0, 0);
    }
    locomotion.crouch = damp(locomotion.crouch, crouch, 9, dt);

    // ---- claws ------------------------------------------------------------------------
    const canScratch = command.scratch && !wantsMove && this.posture === "stand" && this.swipePhase === "none" && speed < (this.scratching ? 0.8 : 0.3);
    if (canScratch && !this.scratching) this.beginScratch();
    else if (!canScratch && this.scratching) this.endScratch();
    // Up it goes once it is near enough to get its claws in, and as high as there is something to get them into.
    const rearing = this.scratching && this.scratchUp ? clamp01((this.scratchTop - 0.2) / (SCRATCH_TOP - 0.2)) : 0;
    locomotion.rearUp = damp(locomotion.rearUp, rearing, rearing > 0 ? 7.5 : 8, dt);
    if (this.scratching && this.scratchUp) this.scratchClock += dt;

    this.advanceSwipe(dt);

    // ---- the mouth --------------------------------------------------------------------
    if (command.grab && this.dipTime < 0 && this.nipTime < 0 && this.swipePhase === "none" && this.eating <= 0) {
      if (this.carrying) this.drop();
      else if (this.handy) {
        // There is a hand within reach of its teeth, and that is what they are for.
        this.nipTime = 0;
        this.nipShut = false;
        this.nipAlong = clamp01(this.touch.along);
        // Round by the side the arm comes from, where there is most to get hold of; or if there is no telling, by the other side from last time.
        this.nipSide = this.touch.side > 0 ? 1 : this.touch.side < 0 ? -1 : this.nipSide === 1 ? -1 : 1;
      } else {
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
    this.nipJaw = 0;
    if (this.nipTime >= 0) {
      // Round at it with its mouth open, shut on it, and back as if nothing had happened.
      this.nipTime += dt;
      const t = this.nipTime / NIP_TIME;
      this.nipJaw = smoothstep(0, 0.3, t) * (1 - smoothstep(NIP_SNAP - 0.05, NIP_SNAP + 0.04, t)) * 0.85;
      this.nipTurn = 1 - smoothstep(0.72, 1, t);
      if (!this.nipShut && t >= NIP_SNAP) {
        this.nipShut = true;
        if (this.senses.onNip?.()) this.gloat = NIP_GLOAT;
      }
      if (t >= 1) this.nipTime = -1;
    } else {
      this.nipTurn = 0;
      this.gloat = Math.max(0, this.gloat - dt);
      if (acting) this.gloat = 0;
    }
    if (command.meow && this.meowTime < 0) {
      this.meowTime = 0;
      this.meowCount += 1;
      // Round something in its mouth, a short muffled one. Otherwise a proper meow, and no two the same length.
      this.meowLength = this.carrying ? 0.4 : MEOW_LENGTHS[this.meowCount % MEOW_LENGTHS.length] as number;
      this.senses.onMeow?.(this.carrying ? 0.4 : 1, this.meowLength);
    }
    this.updateVoice(dt);

    // ---- attention --------------------------------------------------------------------
    const mood = cat.mood;
    // Something alive nearby has all of its attention.
    // (Unless somebody is making a fuss of it, which is not a thing to be distracted from.)
    const pampered = this.bliss > 0.1 || this.felt.meet > 0.2;
    const prey = this.prey && leisure.act === "none" && !leisure.asleep && speed < 2.2 && !pampered
      && this.prey.distanceToSquared(locomotion.chest) < WATCH_RANGE * WATCH_RANGE ? this.prey : null;
    // (Unless it has a paw on something of somebody's: that is done with the whole of its mind, and its mouth shut.)
    const pawBusy = this.swipePhase !== "none";
    if (prey && !this.nudging) hunting = Math.max(hunting, 0.5);
    this.updateChatter(dt, prey, wantsMove || speed > 0.2 || this.aiming || this.eating > 0 || this.carrying || this.pinning > 0 || pawBusy || this.posture === "lie");
    mood.hunting = damp(mood.hunting, hunting, 5, dt);
    mood.alert = damp(mood.alert, clamp01(0.35 + (this.interest ? 0.4 : 0) + speed * 0.1 + (this.aiming ? 0.4 : 0) - this.lieValue * 0.5), 3, dt);
    mood.smug = damp(mood.smug, this.carrying ? 0.8 : this.scratching && this.scratchUp ? 0.75 : this.nudging || this.gloat > 0 ? 0.9 : this.posture === "sit" ? 0.35 : 0, 2, dt);
    if (this.nipTime >= 0) {
      // Where its head goes for that is not a matter of looking.
      locomotion.lookAt = null;
    } else if (this.gloat > 0 && this.audience) {
      locomotion.lookAt = this.audience;
    } else if (this.aiming && this.aimValid) {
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
    } else if (this.scratching) {
      locomotion.lookAt = null;
    } else if (this.nudging) {
      // It watches its paw to the thing. After that it has eyes only for whoever is there to see it done.
      const watched = this.audience !== null && (this.nudgePhase === "rest" || this.nudgePhase === "push");
      locomotion.lookAt = watched ? this.audience : this.nudgeAim.centre;
    } else if (this.swipePhase !== "none") {
      locomotion.lookAt = this.swipeHit;
    } else if (prey) {
      locomotion.lookAt = prey;
    } else if (this.interest && speed < 2.2 && leisure.act === "none" && !leisure.asleep && !pampered) {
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
    locomotion.headOffset.y += this.strokedRise;
    locomotion.headPitch = -dip * (this.snack ? 0.95 : 0.55) + meow * 0.3 + (this.carrying ? 0.12 : 0) + leisure.headPitch + this.strokedTilt;
    // At the post it looks up at its paws, and enjoys it.
    if (this.scratching && this.scratchTop > 0) locomotion.headPitch += 0.34 * locomotion.rearUp;
    locomotion.headYaw = leisure.headYaw;
    locomotion.headRoll = leisure.headRoll;
    if (this.nipTurn > 0) {
      // A hand on its head is snapped at straight up. One further down its back is a long way round.
      const back = smoothstep(0.05, 0.6, this.nipAlong);
      const turn = this.nipTurn;
      locomotion.headYaw += this.nipSide * lerp(0.55, 1.75, back) * turn;
      locomotion.headPitch += lerp(1.0, 0.3, back) * turn;
      locomotion.headRoll -= this.nipSide * 0.35 * back * turn;
      locomotion.headOffset.x += this.nipSide * 0.016 * back * turn;
      locomotion.headOffset.y += lerp(0.022, 0.006, back) * turn;
      locomotion.headOffset.z -= lerp(0.012, 0.03, back) * turn;
    }
    if (this.puffed > 0.25) {
      // Straight up and stiff, with a shake in it.
      this.puffTail.sway = Math.sin(cat.time * 31) * 0.05 * this.puffed;
      cat.tailOverride = this.puffTail;
    } else if (leisure.tailUp) {
      cat.tailOverride = STRETCH_TAIL;
    } else if (this.nudging && this.posture === "stand") {
      // Up, hooked over, and going slowly from side to side: it is enjoying this.
      this.nudgeTail.sway = Math.sin(this.nudgeClock * NUDGE_SWISH) * 0.5;
      cat.tailOverride = this.nudgeTail;
    } else if (this.bliss > 0.04 && this.coilValue <= 0.3) {
      cat.tailOverride = this.carryTail();
    } else if (this.scratching && this.scratchTop > 0) {
      cat.tailOverride = SCRATCH_TAIL;
    } else if (this.posture === "sit") {
      cat.tailOverride = SIT_TAIL;
    } else if (this.posture === "lie") {
      cat.tailOverride = LIE_TAIL;
    } else if (this.coilValue > 0.3) {
      cat.tailOverride = COIL_TAIL;
    } else if (
      cat.tailOverride === SIT_TAIL || cat.tailOverride === LIE_TAIL || cat.tailOverride === STRETCH_TAIL || cat.tailOverride === SCRATCH_TAIL || cat.tailOverride === COIL_TAIL
      || cat.tailOverride === this.nudgeTail || cat.tailOverride === this.fussTail || cat.tailOverride === this.puffTail
    ) {
      cat.tailOverride = null;
    }

    cat.update(dt, () => this.posePaws(dt));
  }

  /**
   * Picked up. It hangs there, and looks whoever has it in the eye. Pushed
   * any way at all, or told to jump, it fights: the harder it is pushed the
   * harder it kicks, and whoever has it will not keep hold of that for long.
   * Told to bite, it has a go at one of the hands. It can still say what it
   * thinks. Returns false once it has been let go of with nothing under it,
   * which is for `update` to see to.
   */
  private inHands(dt: number, command: CatCommand, push: number): boolean {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const hang = this.hang;
    this.leisure.dropPaw();
    this.aiming = false;
    this.power = 0;
    this.jumpWasHeld = command.jump;
    this.watchTime = 0;
    // Nor is it left to itself: it does not come down and go straight off to sleep.
    this.idle = 0;
    // Its legs are not doing anything they were: it comes down, when it does, standing up.
    this.sitValue = damp(this.sitValue, 0, 7, dt);
    this.lieValue = damp(this.lieValue, 0, 6, dt);
    locomotion.sit = this.sitValue;
    locomotion.lie = this.lieValue;
    locomotion.crouch = damp(locomotion.crouch, 0, 9, dt);
    locomotion.lookAt = null;
    if (hang.held) {
      hang.struggle = Math.max(push, command.jump || command.scratch ? 1 : 0);
      if (command.grab && !hang.nipping) {
        // One hand and then the other.
        this.heldNipSide = this.heldNipSide === 1 ? -1 : 1;
        this.nipShut = false;
        hang.bite(this.heldNipSide);
      }
      if (hang.nipping && !this.nipShut && hang.nipProgress >= HELD_NIP_SNAP) {
        this.nipShut = true;
        if (this.senses.onNip?.()) this.gloat = NIP_GLOAT;
      }
    }
    if (hang.falling) return false;
    if (command.meow && this.meowTime < 0) {
      this.meowTime = 0;
      this.meowCount += 1;
      this.meowLength = this.carrying ? 0.4 : MEOW_LENGTHS[this.meowCount % MEOW_LENGTHS.length] as number;
      this.senses.onMeow?.(this.carrying ? 0.4 : 1, this.meowLength);
    }
    this.updateVoice(dt);
    const mood = cat.mood;
    mood.hunting = damp(mood.hunting, 0, 5, dt);
    mood.alert = damp(mood.alert, 0.8, 3, dt);
    mood.smug = damp(mood.smug, this.carrying ? 0.8 : 0, 2, dt);
    // It looks round at whoever has it while it is being told what they think of it, and when it has something to say back. After that it looks where it is going.
    hang.look = hang.time < HELD_LOOK || this.meowTime >= 0 ? this.audience : null;
    cat.update(dt, () => hang.update(dt));
    return true;
  }

  /**
   * Being stroked. A hand coming to its head is met half-way. Under it the
   * eyes shut and the ears go out flat. As it goes on down the back the back
   * comes up under it, and when it gets to the root of the tail the hind legs
   * straighten and the rump goes up after it. None of it is asked for: it is
   * what a cat's body does about a hand, and the player has only to keep
   * still for it.
   */
  private feel(dt: number): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const touch = this.touch;
    const felt = this.felt;
    // Not in the air, not picked up, not with the wind up, and not with its teeth in the hand.
    const deaf = this.spooked > 0 || this.jump.active || this.hang.active || this.nipTime >= 0;
    const weight = deaf ? 0 : clamp01(touch.weight);
    const near = deaf ? 0 : Math.max(weight, clamp01(touch.near));
    const along = clamp01(touch.along);
    // Which part of it the hand is on: its head, the length of its back, or its rump.
    const onHead = 1 - smoothstep(HEAD_ENDS[0], HEAD_ENDS[1], along);
    const onRump = smoothstep(RUMP_BEGINS[0], RUMP_BEGINS[1], along);
    const onNape = smoothstep(0.08, 0.2, along) * (1 - smoothstep(0.3, 0.46, along));
    felt.meet = damp(felt.meet, near * onHead, 9, dt);
    felt.head = damp(felt.head, weight * onHead, 12, dt);
    felt.nape = damp(felt.nape, weight * onNape, 9, dt);
    felt.back = damp(felt.back, weight * (1 - onHead) * (1 - onRump), 8, dt);
    // The rump is quick to go up and in no hurry to come down.
    const rump = weight * onRump;
    felt.rump = damp(felt.rump, rump, rump > felt.rump ? 9 : 3.2, dt);
    // A hand coming down on it is a weight before it is a pleasure: whichever end it lands on gives under it.
    const on = weight > 0.5;
    if (on && !this.handOn) {
      felt.give = 1;
      this.handCame = along;
    }
    this.handOn = on;
    felt.give = damp(felt.give, 0, 6.5, dt);
    this.bliss = clamp01(this.bliss + (deaf ? -BLISS_FRIGHT : weight > 0.3 ? BLISS_GAIN : -BLISS_FADE) * dt);
    const bliss = this.bliss;
    if (bliss > 0) this.fussClock += dt;
    else this.fussClock = 0;
    cat.pampered = bliss;
    this.leisure.pampered = bliss > 0.1;
    // Skin and coat go with the hand.
    cat.stroked(along, weight, dt);

    // ---- its back and its legs ----
    const upright = 1 - clamp01((this.sitValue + this.lieValue) * 3);
    // Only a cat that is standing still has its legs to spare for this.
    const stand = upright * (1 - smoothstep(0.15, 0.6, locomotion.speed));
    // Sat or lying it can still round its back, a little.
    const supple = stand + (1 - upright) * lerp(0.4, 0.2, clamp01(this.lieValue));
    // Puffed up, its back is as high as it will go and it stands as tall as its legs let it.
    const puff = this.puffed * (1 - clamp01(this.lieValue * 3));
    locomotion.arch = clamp(felt.back * ARCH_UP * supple - felt.rump * RUMP_HOLLOW * stand + puff * PUFF_ARCH, -1, 1);
    const giveFront = felt.give * (1 - this.handCame) * GIVE;
    const giveRear = felt.give * this.handCame * GIVE;
    locomotion.heave.front = stand * (felt.back * BACK_RISE * 0.8 - felt.rump * RUMP_DIP - giveFront) + puff * upright * PUFF_RISE;
    locomotion.heave.rear = stand * (felt.back * BACK_RISE + felt.rump * RUMP_RISE - giveRear) + puff * upright * PUFF_RISE;

    // ---- its head and its face ----
    // Fast asleep it stirs for a hand, and no more.
    const awake = 1 - 0.75 * this.leisure.slumber;
    const keen = lerp(0.75, 1, bliss);
    this.strokedRise = (felt.meet * MEET_RISE * keen - felt.head * felt.give * 0.004) * awake;
    this.strokedTilt = (felt.meet * 0.2 + felt.nape * 0.16 + felt.rump * 0.26 * stand) * awake;
    this.strokedLids = clamp01(felt.head * 0.95 + (felt.meet - felt.head) * 0.45 + bliss * BLISS_LIDS + felt.rump * 0.3);
    cat.earsFlat = felt.head;

    // ---- its feet ----
    this.kneading = false;
    this.treadWait -= dt;
    if (stand > 0.9 && this.idle > 0.4 && this.swipePhase === "none" && !this.scratching && this.leisure.act === "none") {
      if (felt.rump > 0.5) {
        // A hand going at the root of its tail sets its hind feet treading.
        if (this.treadWait <= 0 && locomotion.tread(this.treadSide > 0 ? "HL" : "HR", 0.2, 0.015)) {
          this.treadSide = this.treadSide > 0 ? -1 : 1;
          this.treadWait = 0.31;
        }
      } else if (bliss > KNEAD_FROM && felt.rump < 0.15) {
        // Thoroughly pleased, it kneads whatever it is standing on: one forepaw and then the other.
        this.kneading = true;
        if (this.treadWait <= 0 && locomotion.tread(this.treadSide > 0 ? "FL" : "FR", KNEAD_TIME, 0.021)) {
          this.treadSide = this.treadSide > 0 ? -1 : 1;
          this.treadWait = KNEAD_TIME + 0.2;
        }
      }
    }
  }

  /** How the tail is carried while somebody is making a fuss of the cat. */
  private carryTail(): { lift: number; curl: number; sway: number; hook: number } {
    const tail = this.fussTail;
    const rump = this.felt.rump;
    const glad = smoothstep(0.04, 0.45, this.bliss);
    const clock = this.fussClock;
    if (this.posture === "stand") {
      // Straight up, as it goes to greet somebody it likes; and with a hand at the root of it, further still, and all of a quiver.
      tail.lift = lerp(0.3, lerp(1.02, 1.3, rump), glad);
      tail.curl = lerp(0.5, lerp(0.3, 0.08, rump), glad);
      tail.hook = lerp(0.35, lerp(0.75, 0.4, rump), glad);
      tail.sway = (Math.sin(clock * 1.7) * 0.2 * (1 - rump) + Math.sin(clock * TAIL_QUIVER) * 0.1 * rump) * glad;
    } else if (this.posture === "sit") {
      // Round its feet as ever, with the end of it going up and down.
      // (And with a hand at the root of it, the whole of it going up after its rump.)
      tail.lift = SIT_TAIL.lift + rump * 0.95;
      tail.curl = SIT_TAIL.curl * (1 - 0.5 * rump);
      tail.sway = SIT_TAIL.sway * (1 - 0.7 * rump);
      tail.hook = SIT_TAIL.hook + (0.5 + 0.5 * Math.sin(clock * 2.3)) * 0.55 * glad;
    } else {
      tail.lift = LIE_TAIL.lift + rump * 0.2;
      tail.curl = LIE_TAIL.curl;
      tail.sway = LIE_TAIL.sway;
      tail.hook = LIE_TAIL.hook + (0.5 + 0.5 * Math.sin(clock * 1.9)) * 0.6 * glad;
    }
    return tail;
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
    let found = jump.plan(yaw, power, out);
    const spare = this.spareAim;
    const steered = this.steering;
    // A cat that jumps at somebody's knees means their lap, and not the cushion beside them that it happens
    // to be pointing at.
    if (this.welcome && this.planOnto(this.welcome, yaw, power, steered ? WELCOME_CONE.steered : WELCOME_CONE.free, spare)) {
      copyJumpTarget(spare, out);
      found = true;
    }
    const open = !found || out.kind === "hop";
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

  /**
   * Plans a jump up onto the thing whose top has its middle at `spot`, if
   * that lies within `cone` of the way the cat means to go and a jump made
   * straight at it comes down on it.
   */
  private planOnto(spot: THREE.Vector3, yaw: number, power: number, cone: number, out: JumpTarget): boolean {
    const from = this.cat.locomotion.centre(leapFrom);
    const dx = spot.x - from.x;
    const dz = spot.z - from.z;
    const towards = Math.atan2(dx, dz);
    if (Math.hypot(dx, dz) < ONTO_NEAREST || Math.abs(angleDelta(yaw, towards)) > cone) return false;
    if (!this.jump.plan(towards, power, out) || out.kind !== "up") return false;
    return Math.abs(out.point.y - spot.y) < 0.04 && Math.hypot(out.point.x - spot.x, out.point.z - spot.z) < ONTO_WITHIN;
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
   * Where a tap of the jump button would put the cat, facing the way it is:
   * null if it would go nowhere, spring on something, or only hop along the
   * floor it is on. For telling the player; it changes nothing.
   */
  wouldLeapTo(): THREE.Vector3 | null {
    if (this.jump.active || this.pinning > 0 || this.eating > 0) return null;
    const kind = this.chooseLeap(this.cat.locomotion.yaw, 0, this.promptAim);
    return kind === "plain" && this.promptAim.kind !== "hop" ? this.promptAim.point : null;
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
      if (this.chatterTime >= chatterLength(this.chatterBeats)) {
        this.chatterTime = -1;
        // The next burst comes when it comes: never quite regular.
        this.watchTime = CHATTER_WAIT - lerp(CHATTER_GAP[0], CHATTER_GAP[1], (this.chatterCount * 0.618) % 1);
      }
    } else if (this.watchTime > CHATTER_WAIT) {
      this.chatterTime = 0;
      this.chatterCount += 1;
      this.chatterBeats = chatterBeats(this.chatterCount);
      this.senses.onChatter?.(this.chatterBeats);
    }
    this.chattering = this.chatterTime >= 0;
    // The jaw quivers, small and tight, and the teeth meet at each click that was promised.
    if (this.chattering) this.cat.mouthOpen = Math.max(this.cat.mouthOpen, chatterJaw(this.chatterBeats, this.chatterTime));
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
    open = Math.max(open, this.leisure.mouth, this.nipJaw);
    // Chattering: the jaw quivers, small and tight, and the teeth meet at each click.
    // Chattering has its own say after this (`updateChatter`), and a jaw that is chattering shuts quicker than a
    // mouth is let fall shut from anything else: or the teeth would be late for their click.
    cat.mouthOpen = damp(cat.mouthOpen, open, this.chatterTime >= 0 ? 120 : 30, dt);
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

  /** Claws out. Is there something upright in front of it to scratch, or only the floor? */
  private beginScratch(): void {
    const locomotion = this.cat.locomotion;
    this.scratching = true;
    this.scratchClock = 0;
    this.scratchWait = 0;
    this.lastStroke = -1;
    this.scratchUp = false;
    this.scratchTop = 0;
    this.scratchPull.FL = 0;
    this.scratchPull.FR = 0;
    this.scratchYaw = locomotion.yaw;
    // A post is a narrow thing, and a cat that wants one does not miss it for being a little to one side.
    let nearest = Infinity;
    for (const aside of [0, 0.2, -0.2, 0.4, -0.4]) {
      const yaw = locomotion.yaw + aside;
      const away = this.scratchReach(SCRATCH_LOOK, SCRATCH_LOW, yaw);
      if (away < SCRATCH_LOOK && away + Math.abs(aside) * 0.12 < nearest - 1e-3) {
        nearest = away + Math.abs(aside) * 0.12;
        this.scratchYaw = yaw;
      }
    }
    if (nearest === Infinity) {
      // The floor it is, and there is no waiting for that.
      this.scratchFromHere();
      return;
    }
    // How far up does it go? No further than there is something there for a paw.
    this.scratchTop = SCRATCH_LOW;
    for (let high = SCRATCH_TOP; high > SCRATCH_LOW; high -= 0.05) {
      if (this.scratchReach(SCRATCH_LOOK, high) < nearest + 0.06) {
        this.scratchTop = high;
        break;
      }
    }
  }

  /** It is as near as it is going to get: up with its paws. */
  private scratchFromHere(): void {
    this.scratchUp = true;
    for (const id of ["FL", "FR"] as const) this.scratchFrom[id].copy(this.cat.locomotion.feet[id].position);
  }

  /** Claws in again. The paws come down off whatever they were on by themselves, while the body does. */
  private endScratch(): void {
    this.scratching = false;
    const locomotion = this.cat.locomotion;
    for (const id of ["FL", "FR"] as const) {
      const target = this.cat.rig.pose.legs[id];
      if (locomotion.feet[id].held) locomotion.bringHome(id, target.position, target.normal, this.scratchTop > 0 ? (id === "FL" ? 0.3 : 0.38) : 0.16, 0.02);
    }
  }

  /** How far it is along the floor from its shoulders to something upright, `high` off the floor and in the direction `yaw`, metres; `limit` if there is nothing nearer than that. */
  private scratchReach(limit: number, high = SCRATCH_LOW, yaw = this.scratchYaw): number {
    va.copy(this.cat.locomotion.frontPoint);
    va.y += high;
    vb.set(va.x + Math.sin(yaw) * limit, va.y, va.z + Math.cos(yaw) * limit);
    const clear = this.cat.environment.sweep(va, vb, SCRATCH_PROBE);
    return clear < 1 ? clear * limit + SCRATCH_PROBE : limit;
  }

  /**
   * The forepaws at their scratching, and the body going with them. Both are
   * on the post most of the time, up above its head with the claws in. One
   * is dragged down with the weight of that shoulder behind it, and is
   * barely at the bottom before it is flicked back up to the top; then the
   * other. It is a slow, hard, luxurious pull, not a drumming of paws.
   */
  private poseScratch(dt: number, yaw: number): void {
    const cat = this.cat;
    const locomotion = cat.locomotion;
    const pose = cat.rig.pose;
    const ground = locomotion.frontPoint.y;
    const upright = this.scratchTop > 0;
    const settle = smoothstep(0, upright ? 0.34 : 0.2, this.scratchClock);
    const fx = Math.sin(this.scratchYaw);
    const fz = Math.cos(this.scratchYaw);
    if (upright) {
      // The shoulder over the paw that is pulling goes down with it, and comes up again as the paw goes back.
      const left = Math.sin(Math.PI * 0.5 * this.scratchPull.FL);
      const right = Math.sin(Math.PI * 0.5 * this.scratchPull.FR);
      const rise = clamp01(locomotion.rearUp);
      const down = (left + right) * 0.5 * SCRATCH_DIP * rise;
      pose.chestPosition.y -= down;
      pose.pelvisPosition.y -= down * 0.35;
      pose.headPosition.y -= down * 0.6;
      pose.chestRotation.multiply(scratchRoll.setFromAxisAngle(AXIS_Z, (right - left) * SCRATCH_ROLL * rise));
    }
    for (const id of ["FL", "FR"] as const) {
      const foot = locomotion.feet[id];
      foot.held = true;
      const side = id === "FL" ? 1 : -1;
      const target = pose.legs[id];
      const cycle = (this.scratchClock * SCRATCH_RATE + (side > 0 ? 0 : 0.5)) % 1;
      // Down, slowly at first with the claws catching; and back up in a hurry.
      const pulling = cycle < SCRATCH_DRAG;
      const through = pulling ? cycle / SCRATCH_DRAG : (cycle - SCRATCH_DRAG) / (1 - SCRATCH_DRAG);
      const stroke = pulling ? Math.pow(through, 1.35) : 1 - smoothstep(0, 1, through);
      const off = pulling ? 0 : Math.sin(Math.PI * through);
      this.scratchPull[id] = damp(this.scratchPull[id], stroke, 20, dt);
      if (upright) {
        const shoulder = cat.rig.legRoot(id, vd);
        const high = ground + this.scratchTop - clamp(this.scratchTop - SCRATCH_LOW, 0.03, SCRATCH_STROKE) * stroke;
        // Straight ahead of a line a little inside its shoulder: a post is narrower than the cat.
        const chest = locomotion.frontPoint;
        const aside = side * SCRATCH_APART;
        // If there is nothing there (it is over the top, or round the side of something round), it is as far off as it is dead ahead.
        let out = this.scratchReach(SCRATCH_STAND + 0.05) + 0.008;
        vb.set(chest.x + fz * aside, high, chest.z - fx * aside);
        vc.set(vb.x + fx * SCRATCH_LOOK, high, vb.z + fz * SCRATCH_LOOK);
        const clear = cat.environment.sweep(vb, vc, SCRATCH_CLAW);
        if (clear < 1) out = Math.min(out + 0.03, clear * SCRATCH_LOOK + SCRATCH_CLAW);
        out -= 0.002 + off * 0.028;
        vb.x += fx * out;
        vb.z += fz * out;
        // No further up than the leg is long from where the body has got to.
        const flat = Math.hypot(vb.x - shoulder.x, vb.z - shoulder.z);
        const reach = cat.rig.limbLength[id] * 0.97;
        vb.y = Math.min(vb.y, shoulder.y + Math.sqrt(Math.max(0, reach * reach - flat * flat)));
        target.position.lerpVectors(this.scratchFrom[id], vb, settle);
        // Out and up to it, not along the floor and through it.
        target.position.x -= fx * Math.sin(Math.PI * settle) * 0.03;
        target.position.z -= fz * Math.sin(Math.PI * settle) * 0.03;
        // The sole flat to the post with the toes up it, and the wrist hanging below them.
        target.normal.set(-fx, 0, -fz).lerp(UP, 1 - settle).normalize();
        target.heel = settle * (0.72 - 0.3 * off);
        target.flex = Math.sin(Math.PI * settle) * 0.5;
        target.droop = 0;
        target.overhead = settle;
        target.yaw = yaw + angleDelta(yaw, this.scratchYaw) * settle;
      } else {
        // The floor: each paw out ahead of it, claws in, and drawn back.
        const home = this.scratchFrom[id];
        const along = lerp(0.05, -0.02, stroke);
        vb.set(home.x + fx * along, home.y + off * 0.03, home.z + fz * along);
        target.position.lerpVectors(home, vb, settle);
        target.normal.copy(UP);
        target.flex = off * 0.5;
        target.droop = off * 0.6;
        target.heel = 0;
        target.yaw = yaw;
      }
    }
    // Heard as each paw is dragged down.
    const strokes = Math.floor(this.scratchClock * SCRATCH_RATE * 2);
    if (strokes !== this.lastStroke && settle >= 1) {
      this.lastStroke = strokes;
      this.senses.onScratch?.(vc.copy(pose.legs[strokes % 2 === 0 ? "FL" : "FR"].position));
    }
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
  /** Takes the paw off whatever it is laid against, as if it had been finished with (a thing that will go no further). */
  letGo(): void {
    if (this.nudging) this.endNudge();
  }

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

    if (this.scratching && this.scratchUp) this.poseScratch(dt, yaw);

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
/**
 * Being stroked. Where along the cat a hand stops being on its head, and
 * where it starts being on its rump: each a stretch over which one turns
 * into the other.
 */
const HEAD_ENDS = [0.1, 0.3] as const;
const RUMP_BEGINS = [0.6, 0.86] as const;
/** How fast the pleasure of it comes on with a hand on the cat, goes with none, and goes when something frightens it: all per second. */
const BLISS_GAIN = 0.3;
const BLISS_FADE = 0.11;
const BLISS_FRIGHT = 3;
/** How far a cat that is thoroughly pleased lets its eyes close: 1 would be shut. */
const BLISS_LIDS = 0.5;
/** How far the head comes up to meet a hand, metres. A hand is held out a little nearer than this. */
const MEET_RISE = 0.036;
/** How far the back arches up under a hand going down it, 0..1, and how far each end of the cat comes up on its legs to do it, metres. */
const ARCH_UP = 0.85;
/** How far a cat making itself big arches its back, 0..1, and how much taller it stands, metres. */
const PUFF_ARCH = 1;
const PUFF_RISE = 0.014;
const BACK_RISE = 0.011;
/**
 * A hand at the root of the tail: how far the hips go up after it, metres,
 * which is most of what the hind legs have left; how far the shoulders go
 * down; and how far the back hollows between them, 0..1.
 */
const RUMP_RISE = 0.035;
const RUMP_DIP = 0.007;
const RUMP_HOLLOW = 0.8;
/** How far a cat gives under a hand that has just come down on it, metres. */
const GIVE = 0.006;
/** How much of the way up off its haunches a sitting cat comes for a hand at the root of its tail. */
const SIT_RISE = 0.45;
/** How pleased it has to be before it starts to knead, and how long each paw takes over it, seconds. */
const KNEAD_FROM = 0.6;
const KNEAD_TIME = 0.36;
/** How fast a tail held straight up quivers, radians a second. */
const TAIL_QUIVER = 41;
/**
 * A snap at a hand: how near over the cat a hand that is not on it has to be
 * to be snapped at, 0..1 (see `touch`); how long the whole thing takes,
 * seconds; and how far through it the teeth shut.
 */
const NIP_NEAR = 0.3;
const NIP_TIME = 0.6;
const NIP_SNAP = 0.42;
/** How long it looks whoever it has bitten in the eye afterwards, seconds. */
const NIP_GLOAT = 1.7;
/** How cross it is at being picked up, before it has done anything about it, 0..1. */
const HELD_CROSS = 0.35;
/** How long the cry it gives when it is picked up lasts, seconds; and how long it looks round at whoever has done it. */
const HELD_CRY = 0.42;
const HELD_LOOK = 2.8;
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
/**
 * How far to either side of the way it is going somewhere it is welcome may
 * lie and still be what a jump is for, radians: left to itself, and with the
 * player pointing it somewhere, which is them saying where they do mean.
 */
const WELCOME_CONE = { steered: 0.3, free: 0.6 } as const;
/** Nearer than this to the middle of it, metres, the cat is as good as on it already. */
const ONTO_NEAREST = 0.3;
/** How far from the middle of it a landing may be and still be on it, metres. */
const ONTO_WITHIN = 0.3;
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
/**
 * Scratching. How far off it looks for something to do it on, metres from
 * its shoulders; how near it stands to it; how thick a thing it looks with,
 * and how long it will spend getting to it, seconds. How high up it goes for,
 * and how low is not worth calling upright, metres from the floor. How far
 * each paw is dragged, how far to either side of the middle, and how big a
 * claw is to the post. How many times a second each paw goes round, and what
 * share of that is the pull. And how far its shoulders go down with it,
 * metres, and tip, radians.
 */
const SCRATCH_LOOK = 0.46;
const SCRATCH_STAND = 0.15;
const SCRATCH_PROBE = 0.03;
const SCRATCH_PATIENCE = 1.1;
const SCRATCH_TOP = 0.52;
const SCRATCH_LOW = 0.24;
const SCRATCH_STROKE = 0.115;
const SCRATCH_APART = 0.03;
const SCRATCH_CLAW = 0.008;
const SCRATCH_RATE = 1.25;
const SCRATCH_DRAG = 0.7;
const SCRATCH_DIP = 0.022;
const SCRATCH_ROLL = 0.13;
const SCRATCH_TAIL = { lift: 0.55, curl: 0.5, sway: 0, hook: 0.9 };
/** How long a meow takes, seconds: one after another of these, so that it does not say the same thing twice running. */
const MEOW_LENGTHS = [0.8, 0.92, 0.72, 0.86, 0.76] as const;
