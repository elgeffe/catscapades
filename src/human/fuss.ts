import * as THREE from "three";
import { clamp01, smoothstep } from "../core/math";
import type { HumanBody } from "./human-body";
import type { Side } from "./human-anatomy";

/**
 * Making a fuss of the cat: one hand, going from between its ears down its
 * neck and back to its tail and round again, with a scratch here and there.
 *
 * The cat is known here only as a line to follow (see `Strokable`), so the
 * hand lies on it whatever shape it is in: standing, sitting, lying down, or
 * arching up under the hand as it goes by. The brain (human.ts) decides when
 * there is to be any fuss at all; this decides what the hand does about it.
 */

/** What can be stroked: a line along the top of it, and somewhere to say where the hand has got to. */
export interface Strokable {
  /** A point on the top of the cat: `along` is 0 between its ears and 1 at the root of its tail. `normal` is set to the way its skin faces there. */
  catBack(along: number, out: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3;
  /** How long that line is, metres. */
  readonly catBackLength: number;
  /**
   * Tells the cat where a hand is: how far along it, how firmly it lies
   * there, 0..1, and how near it has come if it is not on the cat yet, 0..1.
   */
  touchCat(along: number, weight: number, near: number): void;
}

/**
 * What the hand is doing: coming over to the cat, held out to it by its head,
 * going down its back, staying to scratch where it has got to, or coming
 * back up through the air for another go.
 */
export type FussPhase = "reach" | "offer" | "stroke" | "scratch" | "return";

/** How fast a hand goes down a cat, metres a second: slow enough to be felt. */
const STROKE_SPEED = 0.27;
/** How long the hand takes to come over, is held out, and takes to come back up for the next stroke, seconds. */
const REACH_TIME = 0.5;
const OFFER_TIME = 0.7;
const RETURN_TIME = 0.5;
/** How long it is held out again at the top of every stroke after the first: by then the cat knows what is coming. */
const OFFER_AGAIN = 0.34;
/** How far off the cat the hand is held when it is offered, and how high it comes off it on the way back, metres. */
const OFFER_GAP = 0.03;
const RETURN_HEIGHT = 0.075;
/** How far off the cat a hand has to be before the cat can no longer feel it, metres; and before it can no longer tell that it is coming. */
const FELT_WITHIN = 0.025;
const SEEN_WITHIN = 0.07;
/** How much of the time it is held out the hand waits where it is before it comes down the rest of the way by itself. */
const OFFER_WAIT = 0.55;
/** A cat that has come up to within this of a hand held out to it has taken it, metres. */
const TAKEN = 0.004;
/** A scratch: how long it goes on for, how fast the fingers go, and how far along the cat they wander, as a share of its length. */
const SCRATCH_TIME = [1.5, 2.4] as const;
const SCRATCH_RATE = 21;
const SCRATCH_REACH = 0.012;
/** Where the scratching is done: behind the ears, and at the root of the tail. */
const SCRATCH_SPOTS = [0.1, 0.93] as const;
/** How much of the cat a hand must be able to get at to make stroking it worth while, as a share of its length. */
const WORTH_IT = 0.5;
/** How far the middle of the palm can be from the shoulder beyond what the arm will reach to the wrist, metres. */
const PALM_REACH = 0.04;
/** How far in from the end of what it can reach a stroke starts and stops. */
const MARGIN = 0.03;
/** How far above the skin the palm rides: on the fur, and pressing it down a little, metres. */
const FUR = 0.006;

const point = new THREE.Vector3();
const normal = new THREE.Vector3();
const held = new THREE.Vector3();

export class Fuss {
  /** True while a hand is at it. */
  active = false;
  side: Side = "R";
  phase: FussPhase = "reach";
  /** How far down the cat the hand is, 0..1, and how far off it, metres. */
  along = 0;
  lift = 0;
  /** How many times the hand has been down the cat's back this time, and how many scratches it has had. */
  strokes = 0;
  scratches = 0;
  /** Seconds this fuss has been going on. */
  time = 0;

  private timer = 0;
  private length = 0;
  /** The stretch of the cat the hand can get at, from and to, 0..1. */
  private from = 0;
  private to = 1;
  private scratchSpot = 0;
  /** Where in the world the hand was held out. The cat may come up to it there. */
  private readonly offered = new THREE.Vector3();
  /** A number that changes with every stroke, for varying them without throwing dice. */
  private turn = 0;
  private readonly span: [number, number] = [0, 0];

  constructor(private readonly body: HumanBody, private readonly cat: Strokable) {}

  /**
   * The stretch of the cat that the hand on `side` can get at from where they
   * sit: written to `span` as the two ends of it, 0..1. Returns how much of
   * the cat that is.
   */
  reach(side: Side, span: [number, number] = [0, 0]): number {
    const shoulder = this.body.rig.shoulder[side];
    const limit = this.body.rig.armReach + PALM_REACH;
    let best = 0;
    let start = -1;
    span[0] = 0;
    span[1] = 0;
    const within = (along: number): boolean => this.cat.catBack(along, point, normal).distanceTo(shoulder) <= limit;
    // Where between a place the arm will reach and one it will not it gives out, near enough: a cat sat up on a
    // lap has the root of its tail right at the end of an arm, and a tenth of its back is a lot to go without.
    const edge = (inside: number, outside: number): number => {
      for (let pass = 0; pass < 3; pass += 1) {
        const middle = (inside + outside) / 2;
        if (within(middle)) inside = middle;
        else outside = middle;
      }
      return inside;
    };
    for (let step = 0; step <= 10; step += 1) {
      const along = step / 10;
      const here = within(along);
      if (here && start < 0) start = step > 0 ? edge(along, along - 0.1) : along;
      if (start >= 0 && (!here || step === 10)) {
        const end = here ? along : edge(along - 0.1, along);
        if (end - start > best) {
          best = end - start;
          span[0] = start;
          span[1] = end;
        }
        start = -1;
      }
    }
    return best;
  }

  /** The hand that could do it from here, or null if the cat is not to be got at with either. */
  handFor(): Side | null {
    const left = this.reach("L");
    const right = this.reach("R");
    if (Math.max(left, right) < WORTH_IT) return null;
    // Whichever can get at more of it; and with nothing in it, the right.
    return left > right + 0.05 ? "L" : "R";
  }

  begin(side: Side): void {
    this.active = true;
    this.side = side;
    this.phase = "reach";
    this.timer = 0;
    this.time = 0;
    this.strokes = 0;
    this.scratches = 0;
    this.turn = 0;
    this.measure();
    this.along = this.from;
    this.lift = RETURN_HEIGHT;
  }

  /** Takes the hand off the cat. */
  end(): void {
    if (!this.active) return;
    this.active = false;
    this.cat.touchCat(0, 0, 0);
  }

  /**
   * Moves the hand on, and puts the body's hand there. Returns false, with
   * the hand off the cat, once the cat is no longer to be got at.
   */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.time += dt;
    this.timer += dt;
    this.measure();
    if (this.to - this.from < WORTH_IT * 0.6) {
      this.cat.touchCat(0, 0, 0);
      return false;
    }
    const length = Math.max(0.1, this.cat.catBackLength);
    switch (this.phase) {
      case "reach": {
        // Over to its head, and down to just above it.
        const t = clamp01(this.timer / REACH_TIME);
        this.along = this.from;
        this.lift = OFFER_GAP + (RETURN_HEIGHT - OFFER_GAP) * (1 - smoothstep(0, 1, t));
        if (t >= 1) {
          this.cat.catBack(this.from, point, normal);
          this.offered.copy(point).addScaledVector(normal, FUR + OFFER_GAP);
          this.next("offer");
        }
        break;
      }
      case "offer": {
        // Held where it is, for the cat to come up to if it wants it; and if it does not, the hand comes down to the cat.
        this.along = this.from;
        this.cat.catBack(this.from, point, normal);
        const gap = held.subVectors(this.offered, point).dot(normal) - FUR;
        const length = this.strokes > 0 ? OFFER_AGAIN : OFFER_TIME;
        const lowered = OFFER_GAP * (1 - smoothstep(OFFER_WAIT, 1, this.timer / length));
        this.lift = Math.max(0, Math.min(gap, lowered));
        if (this.lift < TAKEN || this.timer >= length) this.next("stroke");
        break;
      }
      case "stroke": {
        this.lift = 0;
        this.along = Math.min(this.to, this.along + (STROKE_SPEED * dt) / length);
        // Now and then it stops on the way for a scratch behind the ears; more often it has one at the tail.
        const early = this.turn % 4 === 2 && this.scratchAt(SCRATCH_SPOTS[0]);
        if (early && this.along >= SCRATCH_SPOTS[0] && this.scratchSpot !== SCRATCH_SPOTS[0]) {
          this.scratch(SCRATCH_SPOTS[0]);
        } else if (this.along >= this.to) {
          this.strokes += 1;
          if (this.turn % 3 === 1 && this.scratchAt(SCRATCH_SPOTS[1])) this.scratch(SCRATCH_SPOTS[1]);
          else this.next("return");
        }
        break;
      }
      case "scratch": {
        // Fingers going on the spot.
        this.lift = 0;
        this.along = this.scratchSpot + Math.sin(this.timer * SCRATCH_RATE) * (SCRATCH_REACH / length) * smoothstep(0, 0.2, this.timer);
        if (this.timer >= this.length) {
          this.scratches += 1;
          // From behind the ears the hand goes on down the back. From the tail it has nowhere to go but up.
          if (this.scratchSpot < 0.5) this.next("stroke");
          else this.next("return");
        }
        break;
      }
      default: {
        // Up off the tail and back through the air to just over the head, where it is held out again.
        const t = clamp01(this.timer / RETURN_TIME);
        const eased = t * t * (3 - 2 * t);
        this.along = this.to + (this.from - this.to) * eased;
        this.lift = Math.sin(Math.PI * Math.min(1, t * 1.6) * 0.5) * RETURN_HEIGHT * (1 - eased) + OFFER_GAP * eased;
        if (t >= 1) {
          this.turn += 1;
          this.scratchSpot = -1;
          this.cat.catBack(this.from, point, normal);
          this.offered.copy(point).addScaledVector(normal, FUR + OFFER_GAP);
          this.next("offer");
        }
        break;
      }
    }
    this.along = Math.min(Math.max(this.along, this.from), this.to);

    const body = this.body;
    this.cat.catBack(this.along, point, normal);
    body.handed = this.side;
    body.reachNormal.copy(normal);
    body.reach.copy(point).addScaledVector(normal, FUR + this.lift);
    this.cat.touchCat(this.along, clamp01(1 - this.lift / FELT_WITHIN), clamp01(1 - this.lift / SEEN_WITHIN));
    return true;
  }

  private next(phase: FussPhase): void {
    this.phase = phase;
    this.timer = 0;
  }

  private scratch(spot: number): void {
    this.scratchSpot = spot;
    // A little longer each time it turns out to be wanted.
    this.length = SCRATCH_TIME[0] + (SCRATCH_TIME[1] - SCRATCH_TIME[0]) * ((this.turn * 0.37) % 1);
    this.next("scratch");
  }

  /** Whether a spot is far enough inside what the hand can reach to be scratched. */
  private scratchAt(spot: number): boolean {
    return spot > this.from + 0.01 && spot < this.to + 0.01;
  }

  /** Finds how much of the cat the hand can get at just now. */
  private measure(): void {
    const span = this.span;
    this.reach(this.side, span);
    this.from = span[0] + (span[0] > 0 ? MARGIN : 0.02);
    this.to = span[1] - (span[1] < 1 ? MARGIN : 0.02);
  }
}
