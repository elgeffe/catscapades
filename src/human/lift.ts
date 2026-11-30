import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, moveToward } from "../core/math";
import { TAKE_TIME, type Handhold, type HumanBody } from "./human-body";

/**
 * Picking the cat up: two hands round its ribs, just behind its forelegs,
 * whichever way it is standing; up it comes, to be held out and told what
 * they think of it; and then it is carried off and put down somewhere else,
 * hind paws first.
 *
 * The cat is known here only as a pair of ribs to take hold of, and as
 * something that goes where the hands go from then on (see `Liftable`).
 * What it does about that, hanging there, is its own affair. The brain
 * (human.ts) decides whether it is to be picked up at all, where it is taken
 * and what is said to it on the way; this decides what the hands do.
 */

/** What can be picked up. */
export interface Liftable {
  /**
   * Where it is taken hold of: the middle of its rib cage, just behind its
   * forelegs. `turn` is set to how its chest is turned there: x to its left,
   * y the way its back faces and z the way it faces. Returns how far its
   * sides are from the middle, metres.
   */
  catRibs(out: THREE.Vector3, turn: THREE.Quaternion): number;
  /**
   * Two hands close on it. `at` is the middle of the space between their
   * palms, and `turn` how they are turned: x from the right palm to the
   * left, y up between them. Returns false if it is not there to be taken.
   */
  takeCat(at: THREE.Vector3, turn: THREE.Quaternion): boolean;
  /** Where the hands have got to with it: said every step that they have it. */
  carryCat(at: THREE.Vector3, turn: THREE.Quaternion): void;
  /** The hands open. What becomes of it then is up to it, and to what is under it. */
  dropCat(): void;
  /** True while a pair of hands has it. */
  readonly catHeld: boolean;
  /** True while it has a hind paw on something. */
  readonly catStanding: boolean;
  /** How hard it is trying to get out of the hands, 0..1. */
  readonly catStruggle: number;
}

/**
 * What the hands are doing: going for it; holding it, up in front of their
 * face or down where it is carried; lowering it to the floor; or nothing,
 * because they have not got it.
 */
export type LiftPhase = "reach" | "have" | "lower" | "done";

/** How far in from its sides the palms come, metres: a cat gives, and hands that only touched it would not have hold of it. */
const GRIP_IN = 0.005;
/** How it is to hold, apart from how wide it is: how far its back is above the middle of its ribs, and how far out in front of the hands the rest of it hangs, metres. */
const DEPTH = 0.05;
const BULK = 0.17;
/** Hands that end up further than this from its ribs have not got it, metres. */
const HAND_SHORT = 0.1;
/**
 * They take it facing the way they do, from behind or from either side:
 * further round than this from that, radians, and they take it face to face
 * instead. Then how far round the hands will go at all, and how fast they
 * come back square once they have it, radians a second.
 */
const TURN_MOST = 1.75;
const TURN_LIMIT = 2;
const TURN_RATE = 2.2;
/** Put down, it is let go of with its ribs this far off the floor, metres: its hind paws are down by then and it is sat back on them. */
const LET_GO_AT = 0.31;
/** How fast it is lowered, m/s; the least time that takes, seconds; and how long the hands wait after that for its hind paws to find the floor before they let go anyway. */
const LOWER_SPEED = 0.7;
const LOWER_LEAST = 0.8;
const LOWER_WAIT = 0.35;
/** The hands are down when they are within this of where they were taking it, metres. */
const LOWERED = 0.05;
/**
 * While it has a hind paw on whatever it was taken off, it is kept up and
 * out in front of them, where it stands on end: brought in to where it is
 * carried, it would be pulled over backwards. And for this long after the
 * last of its paws has left, seconds, so that it is not let down onto the
 * same thing again.
 */
const CLEAR_FOR = 0.4;
/** A cat that fights it turns in the hands that have it: how far each way, radians, and how many times a second. */
const SQUIRM = 0.17;
const SQUIRM_RATE = 2.1;

const point = new THREE.Vector3();
const turn = new THREE.Quaternion();
const at = new THREE.Vector3();
const hands = new THREE.Quaternion();
const ahead = new THREE.Vector3();
const back = new THREE.Vector3();

/** Which way something turned like that faces, on the level, radians about the upright: the way its belly does, if it is up on end. */
function heading(rotation: THREE.Quaternion): number {
  ahead.set(0, 0, 1).applyQuaternion(rotation);
  if (Math.hypot(ahead.x, ahead.z) > 0.35) return Math.atan2(ahead.x, ahead.z);
  back.set(0, 1, 0).applyQuaternion(rotation);
  const sign = ahead.y > 0 ? -1 : 1;
  return Math.atan2(back.x * sign, back.z * sign);
}

export class Lift {
  /** True from the hands setting out for it until they have let go of it, or missed it. */
  active = false;
  phase: LiftPhase = "done";
  /** Whether it is held up in front of their face while they have it, or down where it is carried. */
  shown = false;
  /**
   * Whether it is held up against their chest instead: as high, but in
   * close. That is how they turn round with it. Held out, or let down to
   * where it is carried, its hindquarters are swung through whatever is
   * next to them: the thing it was taken off, or the back of a chair.
   */
  close = false;
  /** Seconds the hands have had it. */
  time = 0;
  /** True once it has been put down where it was being taken and let go of there: not dropped, and not lost. */
  put = false;

  private timer = 0;
  private hold: Handhold = { grasp: "both", girth: 0.04, depth: DEPTH, bulk: BULK, heavy: 1 };
  /** Taken face to face, the hands are turned to it the other way about. */
  private faceToFace = false;
  /** Seconds since it last had a hind paw on something, while they have it. */
  private clear = 0;
  /** How far round from square the hands still are with it, radians; and how hard it is fighting them, smoothed. */
  private round = 0;
  private fight = 0;
  /** Lowering it: from where, to where, and how long that takes. */
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private length = 1;

  constructor(private readonly body: HumanBody, private readonly cat: Liftable) {}

  /** True while the hands have it. */
  get has(): boolean {
    return this.active && (this.phase === "have" || this.phase === "lower");
  }

  /**
   * How far round from square to them the hands have to be to have its ribs
   * between them, as it stands and as they stand: radians.
   */
  private offSquare(ribs: THREE.Vector3, chest: THREE.Quaternion): number {
    const body = this.body;
    const way = Math.atan2(ribs.x - body.position.x, ribs.z - body.position.z);
    let off = angleDelta(way, heading(chest));
    if (this.faceToFace) off = angleDelta(0, off + Math.PI);
    return clamp(off, -TURN_LIMIT, TURN_LIMIT);
  }

  /** Points the hands at its ribs, as it is standing now. */
  private aim(): void {
    const body = this.body;
    this.cat.catRibs(point, turn);
    body.grasp = this.hold;
    body.reach.copy(point);
    body.graspTurn = this.offSquare(point, turn);
  }

  /** Settles which way round they take it, from how it stands to them now: it does not change its mind half-way there. */
  private choose(ribs: THREE.Vector3, chest: THREE.Quaternion): void {
    this.faceToFace = false;
    this.faceToFace = Math.abs(this.offSquare(ribs, chest)) > TURN_MOST;
  }

  /**
   * How far short of its ribs the hands would be from where they stand,
   * however they went about it, metres: nothing, if they can get there. For
   * whoever has to decide whether to try. The body has to have been told how
   * much room there is in front of it first.
   */
  short(): number {
    const body = this.body;
    const had = body.grasp;
    const turned = body.graspTurn;
    const half = this.cat.catRibs(point, turn);
    const round = this.faceToFace;
    this.choose(point, turn);
    body.graspTurn = this.offSquare(point, turn);
    this.faceToFace = round;
    const short = body.shortOf(point, { grasp: "both", girth: Math.max(0.02, half - GRIP_IN), depth: DEPTH, bulk: BULK, heavy: 1 });
    body.grasp = had;
    body.graspTurn = turned;
    return short;
  }

  /** The hands set out for it. */
  begin(): void {
    const half = this.cat.catRibs(point, turn);
    this.hold = { grasp: "both", girth: Math.max(0.02, half - GRIP_IN), depth: DEPTH, bulk: BULK, heavy: 1 };
    this.choose(point, turn);
    this.put = false;
    this.active = true;
    this.phase = "reach";
    this.shown = false;
    this.close = false;
    this.timer = 0;
    this.time = 0;
    this.body.raise = 0;
    this.body.high = 0;
  }

  /**
   * Starts lowering it, to be let go of over `floor`: a place on something
   * it can stand on, in front of them.
   */
  setDown(floor: THREE.Vector3): void {
    if (this.phase !== "have") return;
    this.body.held(this.from, hands);
    this.to.set(floor.x, floor.y + LET_GO_AT, floor.z);
    this.length = Math.max(LOWER_LEAST, this.from.distanceTo(this.to) / LOWER_SPEED);
    this.timer = 0;
    this.phase = "lower";
    this.shown = false;
    this.close = false;
  }

  /** Opens the hands, wherever they have got to with it. */
  release(): void {
    if (this.has) this.cat.dropCat();
    this.end();
  }

  /** The hands have nothing to do with it any more. */
  end(): void {
    if (!this.active) return;
    this.active = false;
    this.phase = "done";
    this.shown = false;
    this.close = false;
    const body = this.body;
    body.grasp = null;
    body.graspTurn = 0;
    body.raise = 0;
    body.high = 0;
    if (body.gesture === "reach" || body.gesture === "hold" || body.gesture === "place") body.gesture = "swing";
  }

  /**
   * Tells the body what its hands are to do this step: call it before the
   * body is posed. Returns false once there is nothing more for them to do:
   * they missed it, it has got away, or they have put it down and let go.
   */
  update(dt: number): boolean {
    if (!this.active) return false;
    const body = this.body;
    const cat = this.cat;
    if (this.phase === "reach") {
      // After its ribs, wherever it takes them, and round to them however it turns.
      this.aim();
      body.gesture = "reach";
      body.raise = 0;
      this.timer += dt;
      if (this.timer < TAKE_TIME) return true;
      body.held(at, hands);
      if (at.distanceTo(point) > HAND_SHORT || !cat.takeCat(at, hands)) {
        this.end();
        return false;
      }
      this.phase = "have";
      this.time = 0;
      this.clear = 0;
      this.round = body.graspTurn;
      this.fight = 0;
      body.gesture = "hold";
      body.raise = 1;
      return true;
    }
    if (!cat.catHeld) {
      // It is not there any more.
      this.end();
      return false;
    }
    this.time += dt;
    this.clear = cat.catStanding ? 0 : this.clear + dt;
    body.grasp = this.hold;
    // Round square to them, now that it will come: as square as it lets them have it.
    this.round = moveToward(this.round, 0, TURN_RATE * dt);
    this.fight = damp(this.fight, clamp01(cat.catStruggle), 8, dt);
    body.graspTurn = this.round + Math.sin(this.time * SQUIRM_RATE * Math.PI * 2) * SQUIRM * this.fight;
    if (this.phase === "have") {
      body.gesture = "hold";
      body.raise = this.shown || this.clear < CLEAR_FOR ? 1 : 0;
      body.high = this.close ? 1 : 0;
      return true;
    }
    // Down to the floor, and no faster at the end of it than at the start.
    this.timer += dt;
    const along = clamp01(this.timer / this.length);
    body.gesture = "place";
    body.raise = 0;
    body.high = 0;
    body.reach.lerpVectors(this.from, this.to, along * along * (3 - 2 * along));
    if (along < 1) return true;
    body.held(at, hands);
    if ((cat.catStanding && at.distanceTo(this.to) < LOWERED) || this.timer > this.length + LOWER_WAIT) {
      this.put = true;
      this.release();
      return false;
    }
    return true;
  }

  /** Tells the cat where the hands have got to with it: call it once the body has been posed. */
  follow(): void {
    if (!this.has || !this.cat.catHeld) return;
    this.body.held(at, hands);
    this.cat.carryCat(at, hands);
  }
}
