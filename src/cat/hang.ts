import * as THREE from "three";
import { clamp, clamp01, damp, lerp, smoothstep, wrap01 } from "../core/math";
import { type LegId } from "./anatomy";
import type { Cat } from "./cat";
import type { GroundSample } from "./environment";
import { headingOf } from "./rig";

/**
 * Being picked up.
 *
 * Two hands have the cat round the ribs, just behind its forelegs, and the
 * rest of it does what the rest of a cat does about that, which is hang.
 * Nothing here is played back. There are three rules, and what is seen
 * comes out of them:
 *
 *  - The chest is between the hands and goes where they go. It cannot twist
 *    in them, but it can tip, as on an axle: which way up it is depends on
 *    where the hindquarters are. Only so far, though: nothing the hands do
 *    stands it on its head or lays it on its back.
 *  - The hindquarters are a weight on a string as long as the back. While a
 *    hind paw is on something they stand on it, and sit back on their heels
 *    as the chest comes down to them; when neither is, they swing.
 *  - A paw on something stays on it until its leg runs out, and then lets
 *    go and hangs. A hanging paw that something comes up under stands on it,
 *    and a hind leg feels for what is coming up: straight down, under its hip.
 *
 * So a cat lifted off a worktop comes up forepaws first, rears, leaves it
 * toes last, and swings; one lowered to the floor meets it hind paws first.
 * Let go of standing on its hind legs, it drops onto its forepaws. Let go of
 * with nothing under it, it falls, and that is `CatJump.drop`'s business.
 */

const GRAVITY = 9.81;
/** How far the back gives with the hindquarters hanging from it, and how far it will crumple, as shares of its length. */
const STRETCH = 1.07;
const CRUMPLE = 0.72;
/** How far out of reach a paw's goal has to be before the paw lets go of what it is on, metres. */
const LET_GO = 0.006;
/** How long a paw that has just let go leaves alone whatever is under it, seconds. */
const LEFT_ALONE = 0.3;
/** The hindquarters, as a ball to keep out of the furniture, metres. */
const RUMP = 0.05;
/** How quickly a swing dies away, per second: a cat is not a plumb bob. */
const SWING_DRAG = 2.6;
/** How quickly the hips come to where the hind legs hold them, per second. */
const STAND_RATE = 15;
/**
 * Stood on its hind paws in the hands, it sits back on its heels as its
 * chest is brought down: how far back and how far down the hips go by the
 * time it is sat, metres, which is where a sitting cat's are; and how long
 * the back likes to be meanwhile, as a share of its length.
 */
const HAUNCH_BACK = 0.063;
const HAUNCH_DOWN = 0.134;
const SAT_BACK = 0.9;
/** How long it takes to come to lie in the hands as hands hold it, from however it stood when they closed on it, seconds. */
const SETTLE_TIME = 0.4;
/** How far the back is rounded, hanging, radians; and how much further with its hind legs drawn up to kick. */
const CURL = 0.2;
const CURL_KICK = 0.5;
/** Kicks a second, flat out. */
const KICK_RATE = 3.4;
/** How far a leg is from its full length, hanging, as a share of it; the forelegs first, then the hind. */
const HANG = [0.8, 0.86] as const;
/** How much of the length a foreleg is given credit for is leg and not shoulder blade. */
const FORE_SPAN = 0.73;
/** A hind leg starts to feel for something under it when that is this far below the hip, and is straight down at it by this far, as shares of the leg. */
const FEEL_FOR = [1.5, 1.05] as const;
/** How the paws follow where they would hang: cycles a second, and how soon a swing dies, forelegs and hind legs. */
const PAW_SPRING = [
  { hz: 3.2, damping: 0.5 },
  { hz: 2.5, damping: 0.38 },
] as const;
/**
 * How far it will tip in the hands, radians: from lying level in them, the
 * right way up, as far as nose down by the first of these and as far over
 * backwards, past hanging straight down, as the second. Past either, the
 * hands take its hindquarters round with them.
 */
const TIP = [-0.6, 1.95] as const;
/** How near whoever has it the forepaws may come down when it is let go of, metres beyond how far round they are. */
const CLEAR_OF_HOLDER = 0.1;
/** Ways it will turn to come down clear of them, as turns from the way it was facing: the first with room wins. */
const DOWN_TURNS = [0, 1.2, -1.2, 2.2, -2.2] as const;
/** Something further round behind it than this, radians, is behind it: neither to one side nor to the other. */
const LOOK_BEHIND = 2.3;
/** How long a snap at a hand takes, and how far through it the teeth meet. */
export const HELD_NIP_TIME = 0.5;
export const HELD_NIP_SNAP = 0.45;

type Phase = "none" | "held" | "down" | "fall";

const UP = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();
const vf = new THREE.Vector3();
const axisX = new THREE.Vector3();
const axisY = new THREE.Vector3();
const axisZ = new THREE.Vector3();
const tipAhead = new THREE.Vector3();
const tipUp = new THREE.Vector3();
const tipAcross = new THREE.Vector3();
const was = new THREE.Vector3();
const heels = new THREE.Vector3();
const sunk = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const basis = new THREE.Matrix4();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const sample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const HIND: readonly LegId[] = ["HL", "HR"];
const ALL: readonly LegId[] = ["FL", "FR", "HL", "HR"];

/** Sets `out` to the turn that takes x, y and z to the three given directions, which are square to each other. */
function frame(out: THREE.Quaternion, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion {
  return out.setFromRotationMatrix(basis.makeBasis(x, y, z));
}

interface Paw {
  /** Where it is, hanging, and how it is moving. */
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  /** Where it would hang if nothing had ever moved, last step. */
  readonly goal: THREE.Vector3;
  primed: boolean;
  /** Seconds since it let go of something. */
  free: number;
  /** Where it was, and where it is to stand, when the cat is let go of to come down onto it. */
  readonly from: THREE.Vector3;
  readonly mark: THREE.Vector3;
  readonly markNormal: THREE.Vector3;
  fromFlex: number;
  fromDroop: number;
}

export class CatHang {
  phase: Phase = "none";
  /** How hard it is trying to get out of the hands, 0..1. Set by whoever is playing the cat. */
  struggle = 0;
  /** Something for it to look at. Set by whoever is playing the cat, or left null. */
  look: THREE.Vector3 | null = null;
  /** Whoever has it: where they stand and how far round they are, for its hindquarters to keep out of. No distance round is nobody. */
  readonly holder = { x: 0, z: 0, radius: 0 };
  /** Called when a hanging paw comes down on something. */
  onPaw: ((id: LegId) => void) | null = null;
  /** Called when the cat is standing by itself again, having come down onto its forepaws, with how hard it came down, m/s. */
  onDown: ((impact: number) => void) | null = null;
  /** Seconds it has been in the hands. */
  time = 0;

  /** Where the hands have its ribs, how they are turned, and which way round it is in them: 1 with its left to their left, -1 face to face. */
  private readonly grip = new THREE.Vector3();
  private readonly gripTurn = new THREE.Quaternion();
  private facing: 1 | -1 = 1;
  /** Where its ribs are from its chest joint, in the chest's own frame. */
  private readonly ribs = new THREE.Vector3();
  /** How it lay in the hands when they closed, against how they hold it: where its chest was from there, in their frame, and how it was turned. */
  private readonly offPosition = new THREE.Vector3();
  private readonly offRotation = new THREE.Quaternion();
  private settle = 0;
  private readonly chest = new THREE.Vector3();
  private readonly chestZ = new THREE.Vector3(0, 0, 1);
  private readonly pelvis = new THREE.Vector3();
  private readonly pelvisVelocity = new THREE.Vector3();
  /** Which way the left hip is from the right: it follows the shoulders round, late. */
  private readonly hipX = new THREE.Vector3(1, 0, 0);
  private readonly paws: Record<LegId, Paw>;
  /** Where the kicking has got to, in kicks; and how hard it is going at it, smoothed. */
  private kick = 0;
  private effort = 0;
  /** A snap at one of the hands: seconds into it, or -1, and which side. */
  private nip = -1;
  private nipSide: 1 | -1 = 1;
  /** Where its head is turned to, from straight ahead, radians; and over which shoulder it looks at what is behind it. */
  private headYaw = 0;
  private headPitch = 0;
  private lookSide: 1 | -1 = 1;
  private readonly tailPose = { lift: 0, curl: 0, sway: 0, hook: 0 };
  /** Coming down onto its forepaws: how long that takes and how far through it is, and how it was when it began. */
  private downTime = 0;
  private downLength = 0.2;
  private downYaw = 0;
  private readonly fromChest = new THREE.Vector3();
  private readonly fromPelvis = new THREE.Vector3();
  private readonly fromChestTurn = new THREE.Quaternion();
  private readonly fromPelvisTurn = new THREE.Quaternion();
  private readonly fromHead = new THREE.Vector3();
  private readonly fromHeadTurn = new THREE.Quaternion();
  private readonly standChest = new THREE.Vector3();
  private readonly standPelvis = new THREE.Vector3();

  constructor(private readonly cat: Cat) {
    const make = (): Paw => ({
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      primed: false,
      free: 1,
      from: new THREE.Vector3(),
      mark: new THREE.Vector3(),
      markNormal: new THREE.Vector3(0, 1, 0),
      fromFlex: 0,
      fromDroop: 0,
    });
    this.paws = { FL: make(), FR: make(), HL: make(), HR: make() };
  }

  /** True from the moment it is taken hold of until it is on its own feet again, or falling. */
  get active(): boolean {
    return this.phase === "held" || this.phase === "down";
  }

  /** True while the hands have it. */
  get held(): boolean {
    return this.phase === "held";
  }

  /** True once it has been let go of with nothing under it: whoever is playing the cat has to do something about that. */
  get falling(): boolean {
    return this.phase === "fall";
  }

  /** True while it has a hind paw on something. */
  get standing(): boolean {
    const feet = this.cat.locomotion.feet;
    return feet.HL.planted || feet.HR.planted;
  }

  /** True while it has its teeth in, or on the way to, a hand. */
  get nipping(): boolean {
    return this.nip >= 0;
  }

  /**
   * Two hands close on it. `at` is the middle of the space between their
   * palms, and `turn` how they are turned: x from the right palm to the
   * left, y up between them, z the way their owner faces.
   */
  take(at: THREE.Vector3, turn: THREE.Quaternion): void {
    const cat = this.cat;
    const pose = cat.rig.pose;
    const locomotion = cat.locomotion;
    locomotion.suspended = true;
    cat.inHand = true;
    const ribs = cat.anatomy.landmarks.ribs;
    this.ribs.set(ribs.at[0], ribs.at[1], ribs.at[2]).sub(cat.skeleton.rest("chest"));
    this.grip.copy(at);
    this.gripTurn.copy(turn);
    // Whichever way round it is nearer to already.
    this.facing = va.copy(AXIS_X).applyQuaternion(pose.chestRotation).dot(vb.copy(AXIS_X).applyQuaternion(turn)) >= 0 ? 1 : -1;
    this.chest.copy(pose.chestPosition);
    this.pelvis.copy(pose.pelvisPosition);
    this.pelvisVelocity.set(0, 0, 0);
    locomotion.velocity.set(0, 0, 0);
    this.chestZ.set(0, 0, 1).applyQuaternion(pose.chestRotation);
    this.hipX.copy(AXIS_X).applyQuaternion(pose.pelvisRotation);
    // How it stood between them, against how they will have it.
    const held = this.chestLine(qa);
    this.offRotation.copy(held).invert().multiply(pose.chestRotation);
    va.copy(this.ribs).applyQuaternion(pose.chestRotation);
    this.offPosition.copy(pose.chestPosition).add(va).sub(at).applyQuaternion(qb.copy(turn).invert());
    this.settle = 0;
    for (const id of ALL) {
      const foot = locomotion.feet[id];
      const paw = this.paws[id];
      foot.held = false;
      // A paw caught in the middle of a step hangs from where it had got to.
      if (!foot.planted) foot.position.copy(pose.legs[id].position);
      paw.position.copy(foot.position);
      paw.velocity.set(0, 0, 0);
      paw.primed = false;
      paw.free = foot.planted ? 0 : 1;
    }
    this.time = 0;
    this.kick = 0;
    this.effort = 0;
    this.struggle = 0;
    this.nip = -1;
    this.headYaw = 0;
    this.headPitch = 0;
    this.phase = "held";
  }

  /** Where the hands have got to with it. Call this every step that they have it, before `update`. */
  carry(at: THREE.Vector3, turn: THREE.Quaternion): void {
    this.grip.copy(at);
    this.gripTurn.copy(turn);
  }

  /** Has a go at one of the hands that hold it: `side` is 1 for the one on its left and -1 for the one on its right. */
  bite(side: 1 | -1): void {
    if (this.phase !== "held" || this.nip >= 0) return;
    this.nip = 0;
    this.nipSide = side;
  }

  /** How far through a snap at a hand it is, 0..1, or -1. */
  get nipProgress(): number {
    return this.nip < 0 ? -1 : this.nip / HELD_NIP_TIME;
  }

  /**
   * The hands open. With a hind paw on something it comes down onto its
   * forepaws, if there is anything in front of it to put them on; otherwise
   * it is falling.
   */
  letGo(): void {
    if (this.phase !== "held") return;
    const cat = this.cat;
    const pose = cat.rig.pose;
    const locomotion = cat.locomotion;
    const feet = locomotion.feet;
    this.nip = -1;
    this.struggle = 0;
    this.phase = "fall";
    if (!this.standing) return;
    // Which way it will be facing: the way it is, if it is pointing anywhere, and otherwise the way its belly is.
    const dx = pose.chestPosition.x - pose.pelvisPosition.x;
    const dz = pose.chestPosition.z - pose.pelvisPosition.z;
    const pointing = Math.hypot(dx, dz) > locomotion.restLength * 0.35 ? Math.atan2(dx, dz) : headingOf(pose.chestRotation);
    // Where its hind paws are.
    const stood = vc.set(0, 0, 0);
    let count = 0;
    for (const id of HIND) {
      if (!feet[id].planted) continue;
      stood.add(feet[id].position);
      count += 1;
    }
    stood.multiplyScalar(1 / count);
    const hindHome = feet.HL.homeZ;
    const holder = this.holder;
    const rear = va;
    const front = vb;
    let yaw = pointing;
    let found = false;
    // Round a little, if that is what it takes to come down on something and not on whoever had it.
    for (const turn of DOWN_TURNS) {
      yaw = pointing + turn;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      // The hips over the hind paws; and the shoulders a body's length on from there.
      rear.set(stood.x - sin * hindHome, stood.y, stood.z - cos * hindHome);
      front.set(rear.x + sin * locomotion.restLength, rear.y, rear.z + cos * locomotion.restLength);
      if (holder.radius > 0 && Math.hypot(front.x - holder.x, front.z - holder.z) < holder.radius + CLEAR_OF_HOLDER) continue;
      if (!cat.environment.sampleGround(front.x, front.z, rear.y + 0.14, rear.y - 0.14, sample)) continue;
      found = true;
      break;
    }
    if (!found) return;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    front.y = sample.y;
    this.standPelvis.set(rear.x, rear.y + locomotion.pelvisHeight, rear.z);
    this.standChest.set(front.x, front.y + locomotion.chestHeight, front.z);
    for (const id of ALL) {
      const foot = feet[id];
      const paw = this.paws[id];
      const target = pose.legs[id];
      paw.from.copy(target.position);
      paw.fromFlex = target.flex;
      paw.fromDroop = target.droop;
      if (foot.planted) {
        paw.mark.copy(foot.position);
        paw.markNormal.copy(foot.normal);
        continue;
      }
      const ground = foot.front ? front : rear;
      paw.mark.set(ground.x + fz * foot.homeX + fx * foot.homeZ, ground.y, ground.z - fx * foot.homeX + fz * foot.homeZ);
      paw.markNormal.set(0, 1, 0);
      if (cat.environment.sampleGround(paw.mark.x, paw.mark.z, ground.y + 0.1, ground.y - 0.1, sample)) {
        paw.mark.y = sample.y;
        paw.markNormal.copy(sample.normal);
      }
    }
    this.fromChest.copy(pose.chestPosition);
    this.fromPelvis.copy(pose.pelvisPosition);
    this.fromChestTurn.copy(pose.chestRotation);
    this.fromPelvisTurn.copy(pose.pelvisRotation);
    this.fromHead.copy(pose.headPosition);
    this.fromHeadTurn.copy(pose.headRotation);
    this.downYaw = yaw;
    this.downTime = 0;
    // As long as it takes the shoulders to fall that far, and a little longer: the hind legs let it down.
    const drop = Math.max(0, pose.chestPosition.y - this.standChest.y) + 0.3 * Math.hypot(pose.chestPosition.x - this.standChest.x, pose.chestPosition.z - this.standChest.z);
    this.downLength = clamp(Math.sqrt((2 * drop) / GRAVITY) * 1.25, 0.1, 0.42);
    this.phase = "down";
  }

  /** Gives the cat up to whatever is going to pose it next: for whoever catches it falling. */
  end(): void {
    this.cat.inHand = false;
    if (this.phase === "none") return;
    this.phase = "none";
    this.struggle = 0;
    this.nip = -1;
    this.cat.tailOverride = null;
    this.cat.tailFloor = null;
    this.cat.tail.stiffness = 1;
  }

  /** Writes the pose. Call between locomotion and the rig solve. */
  update(dt: number): void {
    if (this.phase === "held") this.poseHeld(dt);
    else if (this.phase === "down") this.poseDown(dt);
  }

  // ---- in the hands -------------------------------------------------------------------

  /** How the chest is turned with nothing bent: its left along the hands, and the way it faces as far from the hips as that allows. */
  private chestLine(out: THREE.Quaternion): THREE.Quaternion {
    const x = axisX.set(this.facing, 0, 0).applyQuaternion(this.gripTurn).normalize();
    const z = axisZ.subVectors(this.chest, this.pelvis);
    z.addScaledVector(x, -z.dot(x));
    // Hips dead in line with the hands: it is facing whichever way it was.
    if (z.lengthSq() < 1e-8) z.copy(this.chestZ).addScaledVector(x, -this.chestZ.dot(x));
    if (z.lengthSq() < 1e-8) z.set(-x.z, 0, x.x);
    z.normalize();
    this.tip(z);
    this.chestZ.copy(z);
    return frame(out, x, axisY.crossVectors(z, x), z);
  }

  /**
   * Keeps the way the chest faces within how far it will tip in the hands.
   * `z` is that way: of unit length, and square to the line between them.
   * Returns true if it had to be brought back.
   */
  private tip(z: THREE.Vector3): boolean {
    // Level in the hands and the right way up, it faces `ahead`; hanging straight down from them, `up`.
    const ahead = tipAhead.set(0, 0, this.facing).applyQuaternion(this.gripTurn);
    const up = tipUp.set(0, 1, 0).applyQuaternion(this.gripTurn);
    const angle = Math.atan2(z.dot(up), z.dot(ahead));
    if (angle >= TIP[0] && angle <= TIP[1]) return false;
    // Whichever end of what is allowed is nearer, going round.
    const beyond = (TIP[1] + TIP[0]) / 2 - Math.PI;
    const to = angle > TIP[1] || angle < beyond ? TIP[1] : TIP[0];
    z.copy(ahead).multiplyScalar(Math.cos(to)).addScaledVector(up, Math.sin(to));
    return true;
  }

  private poseHeld(dt: number): void {
    const cat = this.cat;
    const rig = cat.rig;
    const pose = rig.pose;
    const locomotion = cat.locomotion;
    const feet = locomotion.feet;
    const environment = cat.environment;
    const step = Math.min(dt, 1 / 20);
    this.time += step;
    this.settle = Math.min(1, this.settle + step / SETTLE_TIME);
    const lying = 1 - smoothstep(0, 1, this.settle);
    this.effort = damp(this.effort, clamp01(this.struggle), this.struggle > this.effort ? 9 : 3.5, step);
    const effort = this.effort;
    this.kick += step * KICK_RATE * (0.35 + 0.65 * effort);
    if (this.nip >= 0) {
      this.nip += step;
      if (this.nip >= HELD_NIP_TIME) this.nip = -1;
    }
    for (const id of ALL) this.paws[id].free += step;

    // ---- the chest: between the hands, tipping in them as the hips hang -----------------
    // How far it has its hind legs drawn up, 0..1: both at once, when it kicks.
    const tuck = effort * (0.5 + 0.5 * Math.sin(this.kick * Math.PI * 2));
    const curl = (this.standing ? 0.4 : 1) * (CURL + CURL_KICK * tuck) * (1 - lying);
    const line = this.chestLine(qa);
    pose.chestRotation.copy(line).multiply(qb.setFromAxisAngle(AXIS_X, curl * 0.5));
    if (lying > 0) pose.chestRotation.multiply(qb.identity().slerp(this.offRotation, lying));
    was.copy(this.chest);
    const chest = this.chest.copy(this.ribs).applyQuaternion(pose.chestRotation).negate().add(this.grip);
    if (lying > 0) chest.add(va.copy(this.offPosition).multiplyScalar(lying).applyQuaternion(this.gripTurn));
    pose.chestPosition.copy(chest);
    // It is going wherever it is being taken: for whoever asks how fast the cat is moving.
    if (step > 0) locomotion.velocity.subVectors(chest, was).multiplyScalar(1 / step);

    // ---- the hindquarters: stood on, or swinging -----------------------------------------
    const rest = locomotion.restLength;
    const pelvis = this.pelvis;
    const before = va.copy(pelvis);
    // Which way it faces, on the level: the way its belly does, while it is on end.
    const facing = headingOf(pose.chestRotation);
    const faceX = Math.sin(facing);
    const faceZ = Math.cos(facing);
    let floor = -Infinity;
    if (this.standing) {
      // On its hind legs for as long as they reach: the hips over the paws as they are when it stands.
      const goal = heels.set(0, 0, 0);
      let count = 0;
      for (const id of HIND) {
        if (!feet[id].planted) continue;
        goal.add(feet[id].position);
        count += 1;
      }
      goal.multiplyScalar(1 / count);
      floor = goal.y;
      const hindHome = feet.HL.homeZ;
      goal.x -= faceX * hindHome;
      goal.z -= faceZ * hindHome;
      goal.y += locomotion.pelvisHeight;
      // And as the chest comes down to them, back and down onto its heels: as far as leaves its back the length it likes.
      const sit = sunk.set(-faceX * HAUNCH_BACK, -HAUNCH_DOWN, -faceZ * HAUNCH_BACK);
      const short = (sat: number): number => vc.copy(goal).addScaledVector(sit, sat).distanceTo(chest) - rest * SAT_BACK;
      let sat = 0;
      if (short(0) < 0) {
        sat = 1;
        if (short(1) > 0) {
          let low = 0;
          let high = 1;
          for (let pass = 0; pass < 8; pass += 1) {
            sat = (low + high) / 2;
            if (short(sat) < 0) low = sat;
            else high = sat;
          }
        }
      }
      goal.addScaledVector(sit, sat);
      if (effort > 0.01) {
        // Fighting it on its feet: its hips go from side to side, and it shoves up off whatever it is stood on.
        goal.addScaledVector(this.hipX, Math.sin(this.kick * Math.PI) * 0.032 * effort);
        goal.y += (0.5 + 0.5 * Math.sin(this.kick * Math.PI * 2)) * 0.022 * effort;
      }
      const away = vc.subVectors(goal, chest);
      const far = away.length();
      if (far > rest * STRETCH) goal.copy(chest).addScaledVector(away, (rest * STRETCH) / far);
      pelvis.lerp(goal, 1 - Math.exp(-STAND_RATE * step));
    } else {
      const velocity = this.pelvisVelocity;
      velocity.y -= GRAVITY * step;
      if (effort > 0.01) {
        // Throwing its weight about: from side to side, and away from whoever has it.
        const swing = Math.sin(this.kick * Math.PI) * 9 * effort;
        velocity.addScaledVector(this.hipX, swing * step);
      }
      velocity.multiplyScalar(Math.exp(-SWING_DRAG * step));
      // As far as the furniture lets it: along, and then down.
      const move = vb.copy(velocity).multiplyScalar(step);
      const to = vc.copy(pelvis).add(move);
      if (environment.sweep(pelvis, to, RUMP) >= 1) pelvis.copy(to);
      else {
        to.set(pelvis.x + move.x, pelvis.y, pelvis.z + move.z);
        if (environment.sweep(pelvis, to, RUMP) >= 1) pelvis.copy(to);
        to.set(pelvis.x, pelvis.y + move.y, pelvis.z);
        if (environment.sweep(pelvis, to, RUMP) >= 1) pelvis.copy(to);
      }
      // Out of whoever is holding it.
      const holder = this.holder;
      if (holder.radius > 0) {
        const hx = pelvis.x - holder.x;
        const hz = pelvis.z - holder.z;
        const off = Math.hypot(hx, hz);
        const room = holder.radius + RUMP;
        if (off < room && off > 1e-5) {
          pelvis.x = holder.x + (hx / off) * room;
          pelvis.z = holder.z + (hz / off) * room;
        }
      }
    }
    // The back is only so long, and only crumples so far.
    const along = vb.subVectors(pelvis, chest);
    const length = along.length();
    if (length < 1e-6) along.set(0, -1, 0);
    else along.multiplyScalar(1 / length);
    if (length > rest * STRETCH) pelvis.copy(chest).addScaledVector(along, rest * STRETCH);
    else if (length < rest * CRUMPLE) pelvis.copy(chest).addScaledVector(along, rest * CRUMPLE);
    const sitting = floor + locomotion.pelvisHeight - HAUNCH_DOWN;
    if (pelvis.y < sitting) {
      // Sat right down, the hips go no lower: what the back still cannot take up, they give by sliding out along the floor behind it.
      pelvis.y = sitting;
      const rise = chest.y - sitting;
      const least = rest * CRUMPLE;
      if (Math.abs(rise) < least) {
        const out = Math.sqrt(least * least - rise * rise);
        let ox = pelvis.x - chest.x;
        let oz = pelvis.z - chest.z;
        const off = Math.hypot(ox, oz);
        if (off < out) {
          if (off < 1e-4) {
            ox = -faceX;
            oz = -faceZ;
          } else {
            ox /= off;
            oz /= off;
          }
          pelvis.x = chest.x + ox * out;
          pelvis.z = chest.z + oz * out;
        }
      }
    }
    // And the hands only let it tip so far: past that its hindquarters go round with them, whatever they were standing on.
    const across = tipAcross.set(this.facing, 0, 0).applyQuaternion(this.gripTurn);
    const back = vb.subVectors(chest, pelvis);
    const aside = back.dot(across);
    back.addScaledVector(across, -aside);
    const swung = back.length();
    if (swung > 1e-5) {
      back.multiplyScalar(1 / swung);
      if (this.tip(back)) pelvis.copy(chest).addScaledVector(across, -aside).addScaledVector(back, -swung);
    }
    if (step > 0) this.pelvisVelocity.subVectors(pelvis, before).multiplyScalar(1 / step);
    pose.pelvisPosition.copy(pelvis);

    // The hips come round after the shoulders, and go from side to side with the kicking.
    const spine = axisZ.subVectors(chest, pelvis).normalize();
    const shoulders = axisX.set(this.facing, 0, 0).applyQuaternion(this.gripTurn);
    const hipX = this.hipX.lerp(shoulders, 1 - Math.exp(-11 * step));
    if (effort > 0.01) hipX.applyAxisAngle(spine, Math.cos(this.kick * Math.PI) * 2.6 * effort * step);
    hipX.addScaledVector(spine, -hipX.dot(spine));
    if (hipX.lengthSq() < 1e-8) hipX.copy(shoulders).addScaledVector(spine, -shoulders.dot(spine));
    hipX.normalize();
    const hips = frame(qa, hipX, axisY.crossVectors(spine, hipX), spine);
    pose.pelvisRotation.copy(hips).multiply(qb.setFromAxisAngle(AXIS_X, -curl));

    // ---- which way it is facing, for everything that hangs off that ----------------------
    const heading = facing;
    const ahead = ve.set(faceX, 0, faceZ);
    locomotion.yaw = heading;
    // What is under each end of it, for whoever asks where the cat is.
    locomotion.frontPoint.set(chest.x, environment.sampleGround(chest.x, chest.z, chest.y, chest.y - 3, sample) ? sample.y : locomotion.frontPoint.y, chest.z);
    locomotion.rearPoint.set(pelvis.x, environment.sampleGround(pelvis.x, pelvis.z, pelvis.y, pelvis.y - 3, sample) ? sample.y : locomotion.rearPoint.y, pelvis.z);

    // ---- paws ----------------------------------------------------------------------------
    const surprise = 1 - smoothstep(0.35, 1.3, this.time);
    for (const id of ALL) {
      const foot = feet[id];
      const paw = this.paws[id];
      const target = pose.legs[id];
      const front = foot.front;
      if (foot.planted) {
        // It stays where it is, until the leg it is on the end of has no more to give.
        if (rig.reachError[id] > LET_GO) {
          foot.planted = false;
          paw.free = 0;
          paw.position.copy(foot.position);
          paw.velocity.set(0, 0, 0);
          paw.primed = false;
        } else {
          target.position.copy(foot.position);
          target.normal.copy(foot.normal);
          target.yaw = heading;
          target.flex = 0;
          target.droop = 0;
          target.heel = 0;
          foot.load = front ? 0.3 : 0.75;
          foot.swing = 0;
          continue;
        }
      }
      // Where it would hang: from the shoulder out in front and down, from the hip down and a little forward.
      const root = rig.legRoot(id, va);
      const girdle = front ? pose.chestRotation : hips;
      const belly = vb.set(0, -1, 0).applyQuaternion(girdle);
      const side = vc.set(foot.side, 0, 0).applyQuaternion(girdle);
      const span = rig.legReach[id] * (front ? FORE_SPAN : 1);
      const goal = vd;
      let flex: number;
      let droop: number;
      if (front) {
        // Stuck straight out to begin with, as if the floor might come back. Then they hang. Fighting it, they paddle.
        const paddle = effort * Math.sin((this.kick * 0.5 + (foot.side > 0 ? 0 : 0.5)) * Math.PI * 2);
        goal.copy(belly).addScaledVector(UP, -lerp(0.8, 0.12, surprise) - 0.35 * paddle).addScaledVector(side, lerp(0.1, 0.3, surprise) + 0.1 * effort).normalize();
        goal.multiplyScalar(span * lerp(HANG[0], 0.96, Math.max(surprise, 0.5 * effort + 0.4 * paddle))).add(root);
        flex = lerp(0.32, 0.05, Math.max(surprise, effort * 0.7));
        droop = lerp(0.9, 0.35, Math.max(surprise, effort * 0.7));
      } else {
        // Drawn up under it and driven out again, one after the other: that is what the hind legs are for.
        const beat = wrap01(this.kick + (foot.side > 0 ? 0 : 0.5));
        const drawn = effort * (beat < 0.62 ? smoothstep(0, 0.62, beat) : 1 - smoothstep(0.62, 0.8, beat));
        goal.copy(UP).multiplyScalar(-1).addScaledVector(belly, 0.3).addScaledVector(side, 0.07).normalize().multiplyScalar(span * lerp(HANG[1], 0.97, effort * (1 - drawn)));
        // Something coming up under it: the leg goes straight down to meet that, so that it stands under its hip and not out in front.
        if (environment.sampleGround(root.x, root.z, root.y, root.y - span * FEEL_FOR[0], sample)) {
          const feel = 1 - smoothstep(span * FEEL_FOR[1], span * FEEL_FOR[0], root.y - sample.y);
          vf.copy(UP).multiplyScalar(-1).addScaledVector(side, 0.05).normalize().multiplyScalar(span * 0.97);
          goal.lerp(vf, feel);
        }
        vf.copy(belly).addScaledVector(axisZ, 0.5).addScaledVector(side, 0.12).normalize().multiplyScalar(span * 0.5);
        goal.lerp(vf, drawn).add(root);
        flex = lerp(0.12, 0.75, drawn);
        droop = lerp(0.85, 0.3, drawn);
      }
      if (!paw.primed) {
        paw.primed = true;
        paw.goal.copy(goal);
      }
      // After it on a spring, and with it wherever it is being carried.
      const spring = PAW_SPRING[front ? 0 : 1];
      const omega = spring.hz * Math.PI * 2 * (1 + 0.6 * effort);
      const k = omega * omega;
      const c = 2 * spring.damping * omega;
      const carried = vc.subVectors(goal, paw.goal).multiplyScalar(step > 0 ? 1 / step : 0);
      paw.goal.copy(goal);
      const velocity = paw.velocity;
      velocity.x = (velocity.x + (k * (goal.x - paw.position.x) - c * (velocity.x - carried.x)) * step) / (1 + c * step * 0.5 + k * step * step * 0.25);
      velocity.y = (velocity.y + (k * (goal.y - paw.position.y) - c * (velocity.y - carried.y)) * step) / (1 + c * step * 0.5 + k * step * step * 0.25);
      velocity.z = (velocity.z + (k * (goal.z - paw.position.z) - c * (velocity.z - carried.z)) * step) / (1 + c * step * 0.5 + k * step * step * 0.25);
      paw.position.addScaledVector(velocity, step);
      // A leg is only so long.
      const out = vc.subVectors(paw.position, root);
      const far = out.length();
      if (far > span * 0.98) paw.position.copy(root).addScaledVector(out, (span * 0.98) / far);
      // Something has come up under it: it stands on that.
      if (paw.free > LEFT_ALONE && environment.sampleGround(paw.position.x, paw.position.z, paw.position.y + 0.1, paw.position.y - 0.012, sample) && root.y - sample.y > 0.03) {
        foot.planted = true;
        foot.position.set(paw.position.x, sample.y, paw.position.z);
        foot.normal.copy(sample.normal);
        foot.yaw = heading;
        target.position.copy(foot.position);
        target.normal.copy(foot.normal);
        target.yaw = heading;
        target.flex = 0;
        target.droop = 0;
        target.heel = 0;
        this.onPaw?.(id);
        continue;
      }
      foot.position.copy(paw.position);
      foot.load = 0.12 + 0.6 * effort;
      foot.swing = front ? 0.2 + 0.3 * effort : 0.15 + 0.5 * effort;
      target.position.copy(paw.position);
      // A paw with nothing under it hangs from its wrist or its hock: toes down.
      target.normal.copy(UP).multiplyScalar(front ? 0.62 : 0.82).addScaledVector(ahead, front ? 0.78 : 0.57).normalize();
      target.yaw = heading;
      target.flex = flex;
      target.droop = droop;
      target.heel = 0;
    }

    this.head(step, heading, effort);

    // ---- tail ----------------------------------------------------------------------------
    const tail = this.tailPose;
    const hung = this.standing ? 0 : 1;
    // Hanging with the rest of it; tucked under when it is put out; thrashing when it is fighting.
    tail.lift = lerp(0.1, -0.35 - 0.3 * clamp01(cat.mood.annoyed) + 0.5 * effort, hung);
    tail.curl = lerp(0.3, -0.25 + 0.3 * effort, hung);
    tail.hook = lerp(0.3, 0.15, hung);
    tail.sway = Math.sin(this.kick * Math.PI * 2) * 0.8 * effort;
    cat.tailOverride = tail;
    cat.tail.stiffness = lerp(1, 0.55 + 0.6 * effort, hung);
    cat.tailFloor = this.standing ? Math.min(locomotion.rearPoint.y, locomotion.frontPoint.y) : -1000;
  }

  /** The head: carried on the chest, kept level whatever the chest is doing, and turned to whatever it is looking at, or biting. */
  private head(dt: number, heading: number, effort: number): void {
    const cat = this.cat;
    const pose = cat.rig.pose;
    const rest = cat.locomotion.headRest;
    const forward = va.set(0, 0, 1).applyQuaternion(pose.chestRotation);
    // On end, the neck comes forward over the chest: the head is not carried on the back of it.
    const reared = clamp(Math.asin(clamp(forward.y, -1, 1)), -0.4, 1.5);
    let yawTo = 0;
    let pitchTo = -0.08 - 0.12 * reared;
    const look = this.look;
    const at = vb.copy(rest).applyQuaternion(qa.copy(pose.chestRotation).multiply(qb.setFromAxisAngle(AXIS_X, reared * 0.62))).add(pose.chestPosition);
    if (look) {
      const dx = look.x - at.x;
      const dy = look.y - at.y;
      const dz = look.z - at.z;
      let off = Math.atan2(dx, dz) - heading;
      off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
      // Right behind it, it looks over whichever shoulder it was looking over: not over each in turn.
      if (Math.abs(off) < LOOK_BEHIND) this.lookSide = off < 0 ? -1 : 1;
      else off = this.lookSide * Math.abs(off);
      yawTo = clamp(off, -1.35, 1.35);
      pitchTo = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.7, 0.8);
    }
    // Fighting it, the head goes from side to side with the rest.
    yawTo += Math.sin(this.kick * Math.PI) * 0.45 * effort;
    let roll = 0;
    const nip = this.nipProgress;
    if (nip >= 0) {
      // Round and down at the hand on that side, mouth open; and back.
      const turn = smoothstep(0, 0.3, nip) * (1 - smoothstep(0.7, 1, nip));
      yawTo = lerp(yawTo, this.nipSide * 2.0, turn);
      pitchTo = lerp(pitchTo, -0.75, turn);
      roll = -this.nipSide * 0.35 * turn;
      at.addScaledVector(vc.set(this.nipSide * this.facing, 0, 0).applyQuaternion(this.gripTurn), 0.02 * turn).addScaledVector(forward, -0.028 * turn);
      cat.mouthOpen = Math.max(cat.mouthOpen, smoothstep(0, 0.25, nip) * (1 - smoothstep(HELD_NIP_SNAP - 0.04, HELD_NIP_SNAP + 0.04, nip)) * 0.85);
    }
    const rate = nip >= 0 ? 26 : 7;
    this.headYaw = damp(this.headYaw, yawTo, rate, dt);
    this.headPitch = damp(this.headPitch, pitchTo, rate, dt);
    pose.headPosition.copy(at);
    pose.headRotation.setFromEuler(euler.set(-this.headPitch, heading + this.headYaw, roll));
  }

  // ---- let go of, standing on its hind legs ---------------------------------------------

  private poseDown(dt: number): void {
    const cat = this.cat;
    const pose = cat.rig.pose;
    const locomotion = cat.locomotion;
    const feet = locomotion.feet;
    this.downTime += dt;
    const u = clamp01(this.downTime / this.downLength);
    // The shoulders fall; the hips are let down.
    const fall = Math.pow(u, 1.7);
    const ease = u * u * (3 - 2 * u);
    const level = qa.setFromAxisAngle(UP, this.downYaw);
    pose.chestPosition.lerpVectors(this.fromChest, this.standChest, fall);
    pose.pelvisPosition.lerpVectors(this.fromPelvis, this.standPelvis, ease);
    pose.chestRotation.copy(this.fromChestTurn).slerp(level, fall);
    pose.pelvisRotation.copy(this.fromPelvisTurn).slerp(level, ease);
    pose.headPosition.copy(locomotion.headRest).applyQuaternion(level).add(this.standChest).lerp(this.fromHead, 1 - fall);
    pose.headRotation.copy(this.fromHeadTurn).slerp(level, ease);
    const reach = smoothstep(0.1, 0.92, u);
    for (const id of ALL) {
      const paw = this.paws[id];
      const target = pose.legs[id];
      target.position.lerpVectors(paw.from, paw.mark, feet[id].planted ? 1 : reach);
      target.normal.copy(UP).lerp(paw.markNormal, reach).normalize();
      target.yaw = this.downYaw;
      target.flex = paw.fromFlex * (1 - reach);
      target.droop = paw.fromDroop * (1 - reach);
      target.heel = 0;
    }
    locomotion.yaw = this.downYaw;
    cat.tailFloor = Math.min(this.standChest.y - locomotion.chestHeight, this.standPelvis.y - locomotion.pelvisHeight);
    if (u < 1) return;
    // On its feet: the legs have it from here.
    const impact = GRAVITY * this.downLength * 0.55;
    this.end();
    locomotion.suspended = false;
    locomotion.adopt(0);
    locomotion.setVerticalVelocity(-impact * 0.12, -impact * 0.04);
    cat.flesh.kick(va.set(0, -impact * 0.25, 0));
    this.onDown?.(impact);
  }
}
