import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from "../core/math";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { Fingers, HAND_SHAPES, type HandShape, type HandShapeName } from "./hand";
import { HALF_THICK, OPEN_ANGLE } from "./book";
import { buildHumanAnatomy, SIDES, type HumanAnatomy, type Side } from "./human-anatomy";
import type { HumanModel } from "./human-model";
import { HumanPose, HumanRig } from "./human-rig";

/**
 * How the human moves: walking, standing about, sitting, crouching and what
 * the hands are doing. A hand that is sent somewhere takes the rest of them
 * with it as far as it has to: a bow, a squat, a lean in or a stretch up
 * onto the toes, whichever is the least trouble and keeps them out of what
 * they are standing in front of. It knows nothing about the flat or the cat;
 * the brain (human.ts) tells it where to be, what to act out, what it has
 * hold of and how much room there is in front of it.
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
  | "reach" // going for something at `reach`: to take hold of it as `grasp` says, or with an open right hand
  | "place" // putting what they have hold of down at `reach`
  | "point" // right hand held out in front, turned towards `reach`
  | "warn" // right hand up with a finger going from side to side
  | "hold" // carrying something, held as `grasp` says
  | "lap" // resting on the knees
  | "stroke" // one hand laid flat on something at `reach`, the other out of the way
  | "sting" // that hand snatched back and shaken, because something has bitten it
  | "aside" // both hands down beside them, because there is somebody on their lap
  | "pat" // right hand patting their knee, to say that there is room on it
  | "flail"; // windmilling

/** How a thing is taken hold of. */
export interface Handhold {
  /**
   * `around` it with the right hand, thumb uppermost, as a mug is taken;
   * `over` it with the right hand from above, as something small that lies
   * flat is; or with a hand flat against either side of it, for anything
   * that takes `both`.
   */
  readonly grasp: "around" | "over" | "both";
  /** How far its sides are from the middle of it, where the hand goes round it or the hands are put, metres. */
  readonly girth: number;
  /** How far its top is above the middle of it, metres. */
  readonly depth: number;
  /** For `both`: how far its front and back are from the middle of it, between the hands, metres. */
  readonly bulk: number;
  /**
   * How much of a weight it is, 0..1, if it is any: hands that have hold of
   * something heavy do not snatch it about, and on its way down to be put
   * somewhere it does not bob about with their shoulders either.
   */
  readonly heavy?: number;
}

/** The biggest thing one hand will go round, as a radius, metres. */
export const ONE_HAND = 0.065;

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
/** How high off the knee a hand that is patting it comes, metres. */
const PAT_HEIGHT = 0.06;
/** How quickly a hand changes its shape, 1/s. */
const FINGER_RATE = 15;
/** How far along a thigh from the hip a hand rests on it, as a share of the thigh. */
const THIGH_REST = 0.6;
/**
 * Where the middle of a thing is carried, from between the shoulders: to
 * their left, up, and out in front, metres. One for each way of holding it:
 * a mug in front of them, something small down by their side, and anything
 * big against their middle.
 */
const CARRY = { around: [-0.115, -0.34, 0.3], over: [-0.2, -0.47, 0.16], both: [0, -0.33, 0.27] } as const;
/** Where something in both hands is held up to be looked at, from between the shoulders: up, and out in front, metres. */
const SHOWN = [-0.14, 0.45] as const;
/** How quickly a hand gets to where it is going, 1/s; and how quickly with all of something heavy in it. */
const HAND_RATE = 10;
const HEAVY_RATE = 4.2;
/** How far a hand that carries something `over` is tipped back from flat, radians: an arm that hangs does not hold its palm level. */
const CARRY_TILT = 0.6;
/** How far clear of their front a big thing is carried, metres. */
const CARRY_CLEAR = 0.13;
/** Two hands either side of something come down on it from above once it is turned this far across them, radians: not at all at the first, altogether by the second. */
const FROM_ABOVE = [0.35, 1.1] as const;
/** A hand comes at a thing from this far off, metres, before it closes on it; and lowers what it is putting down from this far above where it goes. */
const APPROACH = 0.07;
const SET_DOWN = 0.06;
/** How long that takes, seconds. */
const APPROACH_TIME = 0.42;
/** How much wider than its grip a hand is as it goes for something, 0..1 of the way to wide open. */
const PRESHAPE = 0.55;
/** When a hand that is going for something starts to close on it, seconds after it set out; and how long closing takes. */
const GRIP_AT = 0.62;
const GRIP_TIME = 0.2;
/** How long it is from a hand setting out for something to its having hold of it, seconds: whoever is in charge takes the thing then. */
export const TAKE_TIME = 0.9;
/** A palm is this far up a thing it is flat against, at least, metres: hands either side of a plate have their fingers under it. */
const PALM_CLEAR = 0.03;
/**
 * Getting down to something. How far they lean when they are bowed as far
 * as they go, radians; how much the knees give as they bow, metres, and how
 * far into the bow that is all given; how high their hips are, off the
 * floor, when they are right down on their heels; and how far back the hips
 * go to keep them from falling on their face, metres.
 */
const STOOP_LEAN = 1.3;
const KNEE_GIVE = 0.045;
const KNEES_GIVEN = 0.4;
const SQUAT_HEIGHT = 0.34;
const HIPS_BACK = 0.16;
/**
 * Choosing how to get down to something. How many ways each of bowing and
 * squatting is tried. How much trouble squatting is, against a bow that is
 * no trouble to begin with and more and more the further it goes: little,
 * for something on the floor, which is what getting down on their heels is
 * for; and a lot for something at the height of a table, which they bow
 * over, and bend their knees for only when bowing is not enough. Those are
 * the heights of the hand above the floor, metres, between which it goes
 * from the one to the other. How much trouble a metre still out of reach
 * counts as, which is more than any amount of either; and how far out of
 * reach a thing has to be, metres, for getting nearer to it not to count for
 * anything, so that nobody ties themselves in a knot over what they are not
 * going to get a hand to anyway.
 */
const SETTLE_STEPS = 10;
const SQUAT_TROUBLE = [1, 3] as const;
const SQUAT_FOR = [0.15, 0.6] as const;
const OUT_OF_REACH = 60;
const HOPELESS = 0.4;
/**
 * For the last of a long reach, over a table or to the back of a sofa, they
 * lean in from the ankles: how far that brings the hips forward at the most,
 * metres, and how much trouble all of that is, which is as much as a deep bow.
 */
const LEAN_IN = 0.2;
const LEAN_TROUBLE = 1.2;
/**
 * And for what is too high, they go up on their toes: how far that is beyond
 * where a foot gets to as it pushes off in a step, and how much trouble it is.
 */
const TIPTOE = 1.3;
const TIPTOE_TROUBLE = 0.8;
/**
 * What is in front of them. Whoever knows the house says how far forward of
 * where they stand it or its furniture begins, at each of these heights
 * above their feet, metres: see `room`. How far the front of the hips, of
 * the chest and of the head is from the middle of each, with a little to
 * spare. And how much trouble a metre of being in something is: more than a
 * metre out of reach, because nobody leans into a bookcase to get a hand to
 * the top of it.
 */
const ROOM_STEP = 0.2;
export const ROOM_HEIGHTS: readonly number[] = Array.from({ length: 9 }, (_, index) => 0.36 + index * ROOM_STEP);
const BODY_FRONT = { hips: 0.13, chest: 0.15, head: 0.17 } as const;
const IN_THE_WAY = 150;
/** Leaning in and going up on their toes, each tried before the other. */
const LEAN_FIRST = [true, false] as const;
/** How far the shoulders turn towards a hand that is reaching down on its own, radians. */
const STOOP_TURN = 0.3;
/** How quickly they get down and up again, 1/s: the stiffness of a spring that never overshoots. */
const STOOP_RATE = 9;
/** How much of the length of an arm is used before the body moves to help, 0..1. */
const ARM_COMFORT = 0.94;
/** A free hand goes onto a knee once they are this far down, 0..1. */
const HAND_ON_KNEE = 0.45;
/**
 * A book held open to read. How far out from the gutter between its pages a
 * palm is, behind it, and how far below the middle of it, metres; how far
 * off the palm the back of it is, because it is the fingers it lies
 * against; and how quickly it is got out and put away, 1/s.
 */
const BOOK_PALM = 0.09;
const BOOK_LOW = 0.058;
const BOOK_OFF = 0.007;
const BOOK_RATE = 7;
/** How far down they look to read it, radians. */
const READING_DOWN = 0.62;
/** Where the wrists are for typing: how far short of the middle of the keys, and how far above them, metres. */
const KEYS_REACH = 0.12;
const KEYS_HEIGHT = 0.045;
/** How a pointer lies in the hand, radians: how far round towards the thumb from the way the fingers point, and how far out of the front of the fist. */
const POINTER_OFF = 0.25;
const POINTER_TILT = 0.3;
/** Where it is held, from the wrist: along the hand, across it towards the thumb, and out in front of the palm, metres. */
const POINTER_GRIP = [0.096, 0.044, 0.036] as const;
/** How the ankle moves as the foot rocks over the heel at the start of a step and the toes at the end, metres. */
const HEEL_BACK = 0.024;
const HEEL_UP = 0.019;
const TOE_FORWARD = 0.067;
const TOE_UP = 0.055;
/** How far the foot is tipped up onto its toes by then, radians. */
const TOE_PITCH = 0.55;
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();

/** Takes something that is between 0 and 1 towards where it is wanted, as a spring that never overshoots would. */
function spring(state: { now: number; rate: number }, wanted: number, stiffness: number, dt: number): void {
  state.rate += (stiffness * stiffness * (wanted - state.now) - 2 * stiffness * state.rate) * dt;
  state.now += state.rate * dt;
  if (state.now <= 0 || state.now >= 1) {
    state.now = clamp01(state.now);
    state.rate = 0;
  }
}

const forward = new THREE.Vector3();
const left = new THREE.Vector3();
const facing = new THREE.Vector3();
const pointing = new THREE.Vector3();
const wantTurn = new THREE.Quaternion();
const heldX = new THREE.Vector3();
const heldY = new THREE.Vector3();
const heldZ = new THREE.Vector3();
const heldFrame = new THREE.Matrix4();
const holdAt = new THREE.Vector3();
const holdFrom = new THREE.Vector3();
const holdPalm = new THREE.Vector3();
const holdTo = new THREE.Vector3();
const holdGoal = new THREE.Vector3();
const holdFingers = new THREE.Vector3();
const handStay = new THREE.Vector3();
const UPRIGHT = new THREE.Vector3(0, 1, 0);
const aimTo = new THREE.Vector3();
const aimAt = new THREE.Vector3();
const shoulderAt = new THREE.Vector3();
const chestAt = new THREE.Vector3();
const headAt = new THREE.Vector3();
const keptReach = new THREE.Vector3();
const keptAim = { L: { wrist: new THREE.Vector3(), turn: new THREE.Quaternion() }, R: { wrist: new THREE.Vector3(), turn: new THREE.Quaternion() } };
const stance = new THREE.Vector3();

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
  /**
   * How far down they are to get, at least: 0 standing, through a bow, to 1
   * squatting on their heels. They go further by themselves when a hand has
   * to get to something lower than that leaves it.
   */
  crouch = 0;
  gesture: Gesture = "swing";
  /** The point `type` and `reach` go for, `point` points at and `stroke` lays a palm on, in the world. */
  readonly reach = new THREE.Vector3();
  /** For `stroke`: which hand, and the way what it is laid on faces there. */
  handed: Side = "R";
  readonly reachNormal = new THREE.Vector3(0, 1, 0);
  /**
   * How far in front of where they stand the house or its furniture begins,
   * metres, at each of `ROOM_HEIGHTS`: what a hand may be reached into, and
   * the rest of them may not. Whoever knows the house fills it in. As it is
   * made, there is nothing in front of them at all.
   */
  readonly room: number[] = ROOM_HEIGHTS.map(() => Infinity);
  /** Something to look at, or null to look where they are going. */
  lookAt: THREE.Vector3 | null = null;
  /** Set to 1 to trip; it wears off by itself. */
  stumble = 0;
  /** Seconds alive. */
  time = 0;
  /** 0 standing .. 1 seated. */
  sitting = 0;
  /** How far they have got down to something, 0..1: bowed over it, down on their heels, or both. */
  crouching = 0;
  /** How much of what they read is out, 0..1: it comes out as the hands come up for it, and is put away as they go down. */
  reading = 0;

  private phase = 0;
  private previousYaw = 0;
  private turning = 0;
  private readonly lastSeat = { position: new THREE.Vector3(), yaw: 0, recline: 0, legs: SEAT_LEGS };
  private readonly walk = new HumanPose();
  private readonly sit = new HumanPose();
  private readonly squat = new HumanPose();
  /** Where each wrist is being held, relative to the shoulders. */
  private readonly hand: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(0.235, -0.5, 0), R: new THREE.Vector3(-0.235, -0.5, 0) };
  /**
   * Where the middle of something held in both hands has got to, relative to
   * the shoulders, and whether they had it there last step. It is one thing:
   * it is slow to follow where it is being taken, and the hands go with it
   * together. Left to follow each on its own, each a little late, they come
   * together through it whenever it is turned in them.
   */
  private readonly between = new THREE.Vector3();
  private betweenHeld = false;
  /** Where each wrist was sent last step, in the world; and whether it has been sent anywhere yet, where they now stand. */
  private readonly handWas: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private handKept = false;
  private elbowOut = 0.3;
  private elbowDown = 0;
  private readonly handTurn: Record<Side, number> = { L: 0, R: 0 };
  /** The shape each hand is in, on its way to the one that what it is doing asks for. */
  private readonly fingers: Record<Side, Fingers> = { L: new Fingers(HAND_SHAPES.relaxed), R: new Fingers(HAND_SHAPES.relaxed) };
  /** Which way each is turned, when what it is doing says which way that should be. */
  private readonly handGoal: Record<Side, THREE.Quaternion> = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  /** The shape of a hand round what it is holding, which depends on how big that is. */
  private readonly grip = new Fingers();
  /** How far they are bowed from the hips, and how far down on their heels: each 0..1, and each with how fast it is changing, 1/s. */
  private readonly bowed = { now: 0, rate: 0 };
  private readonly squatted = { now: 0, rate: 0 };
  /** And how far they are leaning in from the ankles, 0..1 of `LEAN_IN`, and up on their toes, 0..1. */
  private readonly leant = { now: 0, rate: 0 };
  private readonly risen = { now: 0, rate: 0 };
  /** How far of each it would take for the hands to get where they are going: see `settle`. */
  private readonly wanted = { bow: 0, squat: 0, lean: 0, rise: 0 };
  /** How far the shoulders have come round to a hand that is reaching down on its own, 0..1. */
  private turned = 0;
  /** How long the hands have been going for whatever they are going for, seconds. */
  private reaching = 0;
  /** Where that needs each wrist, in the world, and how each hand is turned when it gets there. */
  private readonly aimed: Record<Side, { wrist: THREE.Vector3; turn: THREE.Quaternion }> = {
    L: { wrist: new THREE.Vector3(), turn: new THREE.Quaternion() },
    R: { wrist: new THREE.Vector3(), turn: new THREE.Quaternion() },
  };
  /** How the trunk is held some of the way down: see `stoop`. */
  private readonly trunk = { pelvis: new THREE.Vector3(), pitch: 0, bend: 0, turn: 0, squat: 0, rise: 0 };
  /** A shape for both hands to be in whatever they are doing: for looking at one in the lab. */
  shape: HandShapeName | null = null;
  /** What `reach` is going for and `hold` and `place` have hold of, and how; null to reach with an open hand. */
  grasp: Handhold | null = null;
  /**
   * How far round the two hands are turned from square to them, about the
   * upright, radians: for something that has to be had by its own sides,
   * which are not always to their left and right. Turned one way the left
   * hand is the nearer and the right goes over the top; the other way, the
   * other way about.
   */
  graspTurn = 0;
  /** How far up in front of their face what they carry in both hands is held, 0..1: to have a look at it, or a word with it. */
  raise = 0;
  /** How far up against their chest it is held instead, 0..1: as high as that, but no further out than it is carried. For turning round with, where there are things to swing it into. */
  high = 0;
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
    this.bowed.now = this.bowed.rate = 0;
    this.squatted.now = this.squatted.rate = 0;
    this.leant.now = this.leant.rate = 0;
    this.risen.now = this.risen.rate = 0;
    this.reaching = 0;
    this.handKept = false;
    this.update(0);
  }

  /** The palm of a hand, in the world. */
  palm(side: Side, out: THREE.Vector3): THREE.Vector3 {
    const marks = this.anatomy.landmarks;
    out.set(marks.palm[side][0] - marks.wrist[side][0], marks.palm[side][1] - marks.wrist[side][1], marks.palm[side][2] - marks.wrist[side][2]);
    return out.applyQuaternion(this.rig.handRotation[side]).add(this.rig.wrist[side]);
  }

  /** The way the palm of a hand faces, in the world. */
  palmFacing(side: Side, out: THREE.Vector3): THREE.Vector3 {
    const facing = this.anatomy.landmarks.hand[side].facing;
    return out.set(facing[0], facing[1], facing[2]).applyQuaternion(this.rig.handRotation[side]);
  }

  /**
   * Where the thing they have hold of is, held as `grasp` says: the middle
   * of it, and the turn that takes its own axes, y up, to where the hands
   * have them. A mug stands on the thumb's side of the fist, upright while
   * the thumb is uppermost. Something held from above lies under the palm
   * with its z along the knuckles. Something between two hands has its x
   * running from the right palm to the left.
   */
  held(position: THREE.Vector3, rotation: THREE.Quaternion): void {
    const grasp = this.grasp;
    if (!grasp || grasp.grasp === "both") {
      const right = this.palm("R", vd);
      this.palm("L", position);
      heldX.subVectors(position, right);
      if (heldX.lengthSq() < 1e-8) heldX.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      heldX.normalize();
      heldY.set(0, 1, 0).addScaledVector(heldX, -heldX.y).normalize();
      heldZ.crossVectors(heldX, heldY);
      // The palms are further up the sides of something thin than the middle of it is.
      position.add(right).multiplyScalar(0.5).addScaledVector(heldY, -Math.max(0, PALM_CLEAR - (grasp?.depth ?? PALM_CLEAR)));
    } else {
      const hand = this.anatomy.landmarks.hand.R;
      const turn = this.rig.handRotation.R;
      const facing = vd.set(hand.facing[0], hand.facing[1], hand.facing[2]).applyQuaternion(turn);
      this.palm("R", position);
      if (grasp.grasp === "around") {
        position.addScaledVector(facing, this.rig.palmDepth + grasp.girth);
        heldX.copy(facing);
        heldY.set(hand.thumbward[0], hand.thumbward[1], hand.thumbward[2]).applyQuaternion(turn);
        heldZ.set(hand.along[0], hand.along[1], hand.along[2]).applyQuaternion(turn);
      } else {
        position.addScaledVector(facing, this.rig.palmDepth + grasp.depth);
        heldX.set(-hand.along[0], -hand.along[1], -hand.along[2]).applyQuaternion(turn);
        heldY.copy(facing).negate();
        heldZ.set(hand.thumbward[0], hand.thumbward[1], hand.thumbward[2]).applyQuaternion(turn);
      }
    }
    rotation.setFromRotationMatrix(heldFrame.makeBasis(heldX, heldY, heldZ));
  }

  /**
   * Where the book they are reading is: open, with its back against their
   * palms and its pages towards their face. The middle of the gutter between
   * the pages, and the turn that takes the book's own axes (x to the
   * reader's right, y up the page, z out of it) to where the hands have
   * them. Returns how much of it is out, 0..1.
   */
  book(position: THREE.Vector3, rotation: THREE.Quaternion): number {
    const leftPalm = this.palm("L", va);
    const rightPalm = this.palm("R", vb);
    heldX.subVectors(rightPalm, leftPalm).normalize();
    heldZ.copy(this.palmFacing("L", vc)).add(this.palmFacing("R", vd));
    heldZ.addScaledVector(heldX, -heldZ.dot(heldX)).normalize();
    heldY.crossVectors(heldZ, heldX);
    // Each half of it is tipped up towards the reader from the gutter, so the palms behind them are nearer the reader than the gutter is.
    const forwardOfGutter = BOOK_PALM * Math.sin(OPEN_ANGLE) - (HALF_THICK + BOOK_OFF) * Math.cos(OPEN_ANGLE);
    position.addVectors(leftPalm, rightPalm).multiplyScalar(0.5).addScaledVector(heldZ, -forwardOfGutter).addScaledVector(heldY, BOOK_LOW);
    rotation.setFromRotationMatrix(heldFrame.makeBasis(heldX, heldY, heldZ));
    return this.reading;
  }

  /**
   * Where a pointer held in the right hand is held: pinched between the thumb
   * and the side of the first finger, as a key is.
   */
  pointerGrip(out: THREE.Vector3): THREE.Vector3 {
    const hand = this.anatomy.landmarks.hand.R;
    out.set(0, 0, 0);
    for (let axis = 0; axis < 3; axis += 1) {
      out.setComponent(axis, hand.along[axis]! * POINTER_GRIP[0] + hand.thumbward[axis]! * POINTER_GRIP[1] + hand.facing[axis]! * POINTER_GRIP[2]);
    }
    return out.applyQuaternion(this.rig.handRotation.R).add(this.rig.wrist.R);
  }

  /** The knuckle of the middle finger of a hand, in the world. */
  knuckles(side: Side, out: THREE.Vector3): THREE.Vector3 {
    return this.rig.fingerJoint(side, "middle", 0, out);
  }

  /** Between the eyes, in the world. */
  eyes(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0.095, 0.09).applyQuaternion(this.rig.headRotation).add(this.rig.headPosition);
  }

  /** Just above the head, for a speech bubble. */
  crown(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0.34, 0).add(this.rig.headPosition);
  }

  /**
   * Works out how to turn a hand so that its palm faces one way and its
   * fingers point another, both given in the body's own terms: out to that
   * hand's side, up, and forwards.
   */
  private aim(side: Side, turn: THREE.Quaternion, fx: number, fy: number, fz: number, dx: number, dy: number, dz: number): void {
    const sign = side === "L" ? 1 : -1;
    facing.set(0, fy, 0).addScaledVector(left, sign * fx).addScaledVector(forward, fz).normalize();
    pointing.set(0, dy, 0).addScaledVector(left, sign * dx).addScaledVector(forward, dz);
    this.rig.turnHand(side, facing, pointing, turn);
  }

  /**
   * A point on the top of a thigh, a share `along` of the way from the hip to
   * the knee, and the way the thigh faces there. From where the legs were
   * when they were last solved: a hand resting on one is in no hurry.
   */
  private thighTop(side: Side, along: number, out: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
    const hip = this.rig.hip[side];
    const knee = this.rig.knee[side];
    const axis = out.subVectors(knee, hip).normalize();
    normal.set(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
    const front = this.anatomy.landmarks.thighFront;
    return out.lerpVectors(hip, knee, along).addScaledVector(normal, lerp(front[0], front[1], along));
  }

  /** Lays a hand on the thigh of its own side, or holds it `lift` above it: writes where that puts the wrist, and how the hand is turned. */
  private onThigh(side: Side, lift: number, wrist: THREE.Vector3, turn: THREE.Quaternion): void {
    const contact = this.thighTop(side, THIGH_REST, vd, facing);
    // Fingers towards the knee.
    const from = vc.subVectors(this.rig.hip[side], this.rig.knee[side]).add(contact);
    contact.addScaledVector(facing, lift);
    this.rig.layHand(side, contact, facing.negate(), from, wrist, turn);
  }

  /** Lays a hand on the side of the top of the head, fingers over the crown. */
  private onHead(side: Side, wrist: THREE.Vector3, turn: THREE.Quaternion): void {
    const sign = side === "L" ? 1 : -1;
    const head = this.rig.headRotation;
    const contact = vd.set(sign * 0.083, 0.19, -0.012).applyQuaternion(head).add(this.rig.headPosition);
    facing.set(-sign * 0.76, -0.64, 0.05).normalize().applyQuaternion(head);
    const from = vc.set(sign * 0.6, -0.75, 0.3).applyQuaternion(head).add(contact);
    this.rig.layHand(side, contact, facing, from, wrist, turn);
  }

  /**
   * Puts a hand out of the way: sitting, flat on the seat beside them, where
   * `settled` is told that the wrist is a place in the world and the hand is
   * turned; standing, hanging.
   */
  private aside(side: Side, sign: number, seated: boolean, wrist: THREE.Vector3, turn: THREE.Quaternion, settled: () => void): void {
    if (!seated) {
      wrist.set(sign * 0.22, -0.45, 0.08);
      return;
    }
    const pelvis = this.rig.pose.pelvis;
    const contact = vd.copy(pelvis).addScaledVector(left, sign * 0.245).addScaledVector(forward, 0.07);
    contact.y = this.lastSeat.position.y;
    const from = vc.copy(contact).addScaledVector(forward, -1).addScaledVector(left, -sign * 0.25);
    this.rig.layHand(side, contact, facing.set(0, -1, 0), from, wrist, turn);
    settled();
  }

  /**
   * Works out how to turn the hand that holds the pointer so that the pointer
   * is in line with its beam: from where the hand is going to be, to `reach`.
   * `wrist` is where that is, relative to the shoulders.
   */
  private aimPointer(side: Side, shoulders: THREE.Vector3, wrist: THREE.Vector3, turn: THREE.Quaternion): void {
    const sign = side === "L" ? 1 : -1;
    const from = vc.copy(shoulders).addScaledVector(left, wrist.x).addScaledVector(forward, wrist.z);
    from.y += wrist.y;
    const beam = vd.subVectors(this.reach, from).normalize();
    // The palm faces down and in, as nearly as it can with the pointer lying where it does in the hand: along the
    // thumb, which is round from the way the fingers point, and coming out of the front of the fist, not flat in the palm.
    facing.set(0, -0.8, 0).addScaledVector(left, -sign * 0.6);
    facing.addScaledVector(beam, -facing.dot(beam)).normalize();
    facing.multiplyScalar(Math.cos(POINTER_TILT)).addScaledVector(beam, Math.sin(POINTER_TILT));
    // What of the pointer lies flat in the palm, and from that, which way the fingers go.
    const flat = pointing.copy(beam).addScaledVector(facing, -Math.sin(POINTER_TILT)).normalize();
    const thumbward = vc.crossVectors(facing, flat).multiplyScalar(sign);
    pointing.multiplyScalar(Math.cos(POINTER_OFF)).addScaledVector(thumbward, -Math.sin(POINTER_OFF));
    this.rig.turnHand(side, facing, pointing, turn);
  }

  /**
   * Works out where a hand's wrist goes, and how the hand is turned, for it
   * to have hold of a thing whose middle is at `centre` in the way `grasp`
   * says, coming at it along `to`: level, and of unit length. `back` holds
   * the hand off it, 0..1 of how far off a hand is while it is still on its
   * way; `tilt` tips a hand that is over a thing back from flat, radians.
   */
  private takeHold(side: Side, grasp: Handhold, centre: THREE.Vector3, to: THREE.Vector3, back: number, tilt: number, wrist: THREE.Vector3, turn: THREE.Quaternion): void {
    const sign = side === "L" ? 1 : -1;
    const contact = holdAt;
    const palm = holdPalm;
    if (grasp.grasp === "over") {
      // Down onto the top of it, the knuckles along the length of it.
      palm.set(0, -Math.cos(tilt), 0).addScaledVector(to, -Math.sin(tilt));
      contact.copy(centre).addScaledVector(palm, -grasp.depth - back * APPROACH);
    } else {
      // A palm against the side of it: the right hand's against its right, and the left's, if it takes both, against its left.
      palm.set(to.z, 0, -to.x).multiplyScalar(-sign);
      contact.copy(centre).addScaledVector(palm, -grasp.girth - back * APPROACH * 0.6);
      if (grasp.grasp === "around") contact.addScaledVector(to, -back * APPROACH);
      else contact.y += Math.max(0, PALM_CLEAR - grasp.depth);
    }
    this.rig.layHand(side, contact, palm, holdFrom.copy(contact).sub(this.fingersFor(grasp, to, holdFingers)), wrist, turn);
  }

  /**
   * Which way the fingers of a hand point that has hold of a thing, coming
   * at it along `to`: along that, level, for a hand on its own, and for two
   * with something square in front of them. Two that have to go either side
   * of something turned across them come down on it from above instead,
   * fingers down its sides. The far one goes over the top of it, which is
   * the only way there is to its far side; brought round the end of it with
   * the wrist bent double, the hand ends up in the thing and not on it.
   */
  private fingersFor(grasp: Handhold, to: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    out.copy(to);
    if (grasp.grasp !== "both") return out;
    const over = smoothstep(FROM_ABOVE[0], FROM_ABOVE[1], Math.abs(this.graspTurn));
    if (over <= 0) return out;
    out.multiplyScalar(1 - over);
    out.y -= over;
    return out.normalize();
  }

  /** The shape of a hand that has hold of something that way; or, with `open` above nothing, of one that is still on its way to it. */
  private shapeFor(grasp: Handhold | null, open: number): HandShape {
    if (!grasp) return HAND_SHAPES.open;
    if (grasp.grasp === "both") return open > 0.5 * PRESHAPE ? HAND_SHAPES.open : HAND_SHAPES.hold;
    const shape = this.grip.copy(HAND_SHAPES.pen).blend(HAND_SHAPES.grip, clamp01((grasp.girth - 0.012) / 0.03));
    return open > 0 ? shape.blend(HAND_SHAPES.open, open) : shape;
  }

  /**
   * Where the wrists have to be, in the world, for the hands to get to
   * `reach` and take hold there, or to put down there what they have hold
   * of: worked out before the body is posed, because how far it has to bend
   * depends on it. Fills `aimed`, and returns how many hands that is for:
   * none, the right one, or both.
   */
  private aimHands(gesture: Gesture, dt: number): 0 | 1 | 2 {
    if (gesture !== "reach" && gesture !== "place") {
      this.reaching = 0;
      return 0;
    }
    this.reaching += dt;
    const early = clamp01(1 - this.reaching / APPROACH_TIME);
    return this.aimFor(gesture === "place", early * early);
  }

  /**
   * Fills `aimed` for hands that are going to `reach`, to put something
   * down there if `placing` and to take hold there if not; `back` is how
   * far they still are from having got there, 1..0. Returns how many hands
   * that is.
   */
  private aimFor(placing: boolean, back: number): 1 | 2 {
    const grasp = this.grasp;
    const both = grasp?.grasp === "both";
    for (const s of SIDES) {
      if (s === "L" && !both) continue;
      const sign = s === "L" ? 1 : -1;
      const aimed = this.aimed[s];
      if (!grasp) {
        // Open, and palm first to whatever it is: coming down on it from above, unless it is overhead.
        const line = aimTo.subVectors(this.reach, this.rig.shoulder[s]).normalize();
        aimed.wrist.copy(this.reach).addScaledVector(line, -this.rig.palmAlong);
        aimed.wrist.y += this.rig.palmDepth + 0.02;
        facing.set(0, -1, 0).addScaledVector(line, line.y * 0.7).normalize();
        this.rig.turnHand(s, facing, line, aimed.turn);
        continue;
      }
      // The way to it, on the level: from that shoulder if the hand goes alone, from the middle of them if both do.
      const to = aimTo.subVectors(this.reach, this.position);
      if (!both) to.addScaledVector(left, -sign * this.shoulderWidth);
      to.y = 0;
      if (to.lengthSq() < 0.01) to.copy(forward);
      else to.normalize();
      if (both && this.graspTurn !== 0) to.applyAxisAngle(UPRIGHT, this.graspTurn);
      const centre = aimAt.copy(this.reach);
      // What is being put down comes down onto the place from above it.
      if (placing) centre.y += back * SET_DOWN;
      this.takeHold(s, grasp, centre, to, placing ? 0 : back, 0, aimed.wrist, aimed.turn);
    }
    return both ? 2 : 1;
  }

  /**
   * How the trunk is held when they are bowed from the hips by `bow`, down
   * on their heels by `squat`, leaning in from the ankles by `inward` and
   * up on their toes by `rise`, each 0..1. The knees give a little as the
   * bow starts, and the hips go back as the head goes forward, or they
   * would be on their face. `turned` is how far the shoulders have come
   * round to a right hand that is reaching on its own, 0..1. Fills `trunk`,
   * from the pose they stand in.
   */
  private stoop(standing: HumanPose, bow: number, squat: number, inward: number, rise: number, turned: number): void {
    const trunk = this.trunk;
    const lean = STOOP_LEAN * bow;
    const give = KNEE_GIVE * Math.min(1, bow / KNEES_GIVEN);
    trunk.squat = squat;
    trunk.rise = rise;
    trunk.pelvis.copy(standing.pelvis).addScaledVector(forward, LEAN_IN * inward + TOE_FORWARD * TIPTOE * rise - HIPS_BACK * Math.min(1, lean / 0.9));
    trunk.pelvis.y += TOE_UP * TIPTOE * rise;
    trunk.pelvis.y -= give + squat * Math.max(0, standing.pelvis.y - this.position.y - give - SQUAT_HEIGHT);
    trunk.pitch = standing.pitch + lean * 0.53;
    trunk.bend = standing.bend + lean * 0.63;
    trunk.turn = standing.twist + turned * STOOP_TURN * Math.min(1, Math.max(bow, squat) / 0.3);
  }

  /** How far out of reach of its shoulder the furthest wrist would be with them bowed, squatted, leaning in and up on their toes that far, metres: nothing or less, if both are within it. */
  private shortBy(standing: HumanPose, bow: number, squat: number, inward: number, rise: number, hands: 1 | 2): number {
    this.stoop(standing, bow, squat, inward, rise, hands === 1 ? 1 : 0);
    const trunk = this.trunk;
    let worst = -Infinity;
    for (const s of SIDES) {
      if (s === "L" && hands === 1) continue;
      const shoulder = this.rig.shoulderFor(trunk.pelvis, standing.yaw, trunk.pitch, trunk.bend, trunk.turn, s, shoulderAt);
      worst = Math.max(worst, shoulder.distanceTo(this.aimed[s].wrist) - this.rig.armReach * ARM_COMFORT);
    }
    return worst;
  }

  /** How far in front of where they stand a point is, on the level, metres. */
  private ahead(point: THREE.Vector3): number {
    return (point.x - this.position.x) * forward.x + (point.z - this.position.z) * forward.z;
  }

  /** How far in front of them the house or its furniture begins at the height of a point, metres. */
  private roomAt(point: THREE.Vector3): number {
    const index = Math.round((point.y - this.position.y - (ROOM_HEIGHTS[0] as number)) / ROOM_STEP);
    return this.room[clamp(index, 0, this.room.length - 1)] as number;
  }

  /**
   * How much further forward they could go, held as `stoop` last left
   * `trunk`, before their hips, their chest or their head met what is in
   * front of them, metres: less than nothing, if one of them is in it as
   * they are.
   */
  private spare(yaw: number): number {
    const trunk = this.trunk;
    this.rig.trunkFor(trunk.pelvis, yaw, trunk.pitch, trunk.bend, chestAt, headAt);
    const hips = this.roomAt(trunk.pelvis) - BODY_FRONT.hips - this.ahead(trunk.pelvis);
    const chest = this.roomAt(chestAt) - BODY_FRONT.chest - this.ahead(chestAt);
    const head = this.roomAt(headAt) - BODY_FRONT.head - this.ahead(headAt);
    return Math.min(hips, chest, head);
  }

  /**
   * How far they have to bow and how far to squat for where the wrists are
   * wanted to be within an arm's length of the shoulders: whichever mixture
   * of the two is least trouble. A bow alone does for a worktop or a desk,
   * the floor wants both, and neither is done any further than it takes.
   * What is still out of reach then, they lean in for, or go up on their
   * toes for, as far as there is room in front of them to: nothing puts
   * them into the furniture. If nothing brings the hands there, it is
   * whatever gets them nearest. Fills `wanted`, and returns how far short
   * that leaves the hands, metres.
   */
  private settle(standing: HumanPose, hands: 1 | 2): number {
    const wanted = this.wanted;
    let low = this.aimed.R.wrist.y;
    if (hands === 2) low = Math.min(low, this.aimed.L.wrist.y);
    const squatting = lerp(SQUAT_TROUBLE[0], SQUAT_TROUBLE[1], smoothstep(SQUAT_FOR[0], SQUAT_FOR[1], low - this.position.y));
    let least = Infinity;
    let leftShort = 0;
    let centreBow = 0;
    let centreSquat = this.crouch;
    // Looked for coarsely over all of it, then finely round the best of that.
    for (let pass = 0; pass < 2; pass += 1) {
      const steps = pass === 0 ? SETTLE_STEPS : 8;
      const bowFrom = pass === 0 ? 0 : Math.max(0, centreBow - 1 / SETTLE_STEPS);
      const bowTo = pass === 0 ? 1 : Math.min(1, centreBow + 1 / SETTLE_STEPS);
      const squatFrom = pass === 0 ? this.crouch : Math.max(this.crouch, centreSquat - 1 / SETTLE_STEPS);
      const squatTo = pass === 0 ? 1 : Math.min(1, centreSquat + 1 / SETTLE_STEPS);
      for (let i = 0; i <= steps; i += 1) {
        const bow = lerp(bowFrom, bowTo, i / steps);
        for (let j = 0; j <= steps; j += 1) {
          const squat = lerp(squatFrom, squatTo, j / steps);
          const reached = Math.max(0, this.shortBy(standing, bow, squat, 0, 0, hands));
          // How much further forward they could go like that; and if it is less than nothing, how far into something that has them.
          const spare = this.spare(standing.yaw);
          const fixed = bow * bow + squat * squatting + Math.max(0, -spare) * IN_THE_WAY;
          let trouble = Math.min(reached, HOPELESS) * OUT_OF_REACH + fixed;
          let short = reached;
          let inward = 0;
          let rise = 0;
          if (reached > 0 && spare > 0) {
            // For what is still out of reach they lean in from the ankles, or go up on their toes, or both. Each takes
            // them forward, so whichever is done first has first call on what room there is: and each is tried first.
            for (const leanFirst of LEAN_FIRST) {
              let still = reached;
              let room = spare;
              let leant = 0;
              let risen = 0;
              for (let turn = 0; turn < 2 && still > 0; turn += 1) {
                const leaning = (turn === 0) === leanFirst;
                // Going up on their toes is no help to anyone who is down on their heels.
                if (!leaning && squat !== 0) continue;
                const takes = leaning ? LEAN_IN : TOE_FORWARD * TIPTOE;
                const most = clamp01(room / takes);
                if (most <= 0) continue;
                // How much of it they need, going by what all of it does: if that is any use at all.
                const after = this.shortBy(standing, bow, squat, leaning ? most : leant, leaning ? risen : most, hands);
                if (after >= Math.min(still, HOPELESS)) continue;
                const much = after <= 0 ? (most * still) / (still - after) : most;
                if (leaning) leant = much;
                else risen = much;
                room -= much * takes;
                still = Math.max(0, after);
              }
              const cost = Math.min(still, HOPELESS) * OUT_OF_REACH + fixed + leant * LEAN_TROUBLE + risen * TIPTOE_TROUBLE;
              if (cost < trouble) {
                trouble = cost;
                short = still;
                inward = leant;
                rise = risen;
              }
            }
          }
          if (trouble < least) {
            least = trouble;
            leftShort = short;
            wanted.bow = bow;
            wanted.squat = squat;
            wanted.lean = inward;
            wanted.rise = rise;
          }
        }
      }
      centreBow = wanted.bow;
      centreSquat = wanted.squat;
    }
    return leftShort;
  }

  /**
   * How far short of `point` the hands would be, however they went about
   * it from where they stand, if they were to put something down there that
   * they have hold of as `grasp` says: nothing, if they can. Metres. For
   * whoever has to decide what becomes of something that cannot be put where
   * it goes, before they try.
   */
  shortOf(point: THREE.Vector3, grasp: Handhold): number {
    forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    left.set(forward.z, 0, -forward.x);
    const wanted = this.wanted;
    const { bow, squat, lean, rise } = wanted;
    const had = this.grasp;
    keptReach.copy(this.reach);
    for (const s of SIDES) {
      keptAim[s].wrist.copy(this.aimed[s].wrist);
      keptAim[s].turn.copy(this.aimed[s].turn);
    }
    this.reach.copy(point);
    this.grasp = grasp;
    const short = this.settle(this.walk, this.aimFor(true, 0));
    this.reach.copy(keptReach);
    this.grasp = had;
    for (const s of SIDES) {
      this.aimed[s].wrist.copy(keptAim[s].wrist);
      this.aimed[s].turn.copy(keptAim[s].turn);
    }
    wanted.bow = bow;
    wanted.squat = squat;
    wanted.lean = lean;
    wanted.rise = rise;
    return short;
  }

  /** Brings each finger down in its turn, as on a key: a little out of step with its neighbours, and never quite regularly. */
  private tap(shape: Fingers, sign: number): void {
    for (let finger = 0; finger < 4; finger += 1) {
      const beat = Math.sin(this.time * (17 + finger * 2.3) + finger * 1.9 + sign * 0.8) * Math.sin(this.time * 6.1 + finger * 2.6 + sign);
      const down = Math.max(0, beat);
      shape.knuckle[finger] = (shape.knuckle[finger] as number) + down * down * 0.32;
    }
  }

  /** Keeps the fingers of a hand that is busy with something from holding still. */
  private fidget(shape: Fingers, sign: number): void {
    for (let finger = 0; finger < 4; finger += 1) {
      const move = Math.sin(this.time * 4.6 + finger * 0.9 + sign * 2);
      shape.knuckle[finger] = (shape.knuckle[finger] as number) + move * 0.12;
      shape.curl[finger] = (shape.curl[finger] as number) + move * 0.18;
    }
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
        pitch = -0.28 * heel + push * TOE_PITCH;
      } else {
        const t = (cycle - duty) / (1 - duty);
        const eased = t * t * (3 - 2 * t);
        along = lerp(-half + TOE_FORWARD, half - HEEL_BACK, eased);
        lift = lerp(TOE_UP, HEEL_UP, t) + Math.sin(Math.PI * t) * (0.05 + hurry * 0.07);
        pitch = lerp(TOE_PITCH, -0.28, eased);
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

    // ---- getting down to something ------------------------------------------------------
    const gesture = this.stumble > 0.15 ? "flail" : this.gesture;
    this.reading = damp(this.reading, gesture === "read" ? 1 : 0, BOOK_RATE, dt);
    const busy = this.aimHands(gesture, dt);
    // As far as they have been told to, or as brings what the hands are going for within reach of the
    // shoulders: a bow for the top of a low table, down on their heels for the floor.
    const wanted = this.wanted;
    if (busy !== 0 && this.sitting < 0.5) this.settle(walk, busy);
    else {
      wanted.bow = 0;
      wanted.squat = this.crouch;
      wanted.lean = 0;
      wanted.rise = 0;
    }
    spring(this.bowed, wanted.bow, STOOP_RATE, dt);
    spring(this.squatted, wanted.squat, STOOP_RATE, dt);
    spring(this.leant, wanted.lean, STOOP_RATE, dt);
    spring(this.risen, wanted.rise, STOOP_RATE, dt);
    this.crouching = Math.max(this.bowed.now, this.squatted.now);
    this.turned = damp(this.turned, busy === 1 ? 1 : 0, 8, dt);
    if (this.crouching > 0.001 || this.risen.now > 0.001) {
      const squat = this.squat;
      const trunk = this.trunk;
      squat.copy(walk);
      this.stoop(walk, this.bowed.now, this.squatted.now, this.leant.now, this.risen.now, this.turned);
      squat.pelvis.copy(trunk.pelvis);
      squat.pitch = trunk.pitch;
      squat.bend = trunk.bend;
      squat.twist = trunk.turn;
      squat.roll *= 1 - trunk.squat;
      for (const s of SIDES) {
        // Feet apart and turned out, one a little in front of the other, by the time they are down on them.
        const sign = s === "L" ? 1 : -1;
        const foot = squat.feet[s];
        stance.copy(this.position).addScaledVector(left, sign * 0.13).addScaledVector(forward, s === "L" ? 0.06 : -0.02);
        stance.y += marks.ankle.L[1];
        foot.position.lerp(stance, trunk.squat);
        foot.pitch *= 1 - trunk.squat;
        foot.yaw = lerp(foot.yaw, sign * 0.3, trunk.squat);
        // Up on their toes, the ankle goes where it does at the end of a step, and a bit further.
        foot.position.addScaledVector(forward, TOE_FORWARD * TIPTOE * trunk.rise);
        foot.position.y += TOE_UP * TIPTOE * trunk.rise;
        foot.pitch = lerp(foot.pitch, TOE_PITCH * TIPTOE, trunk.rise);
      }
      pose.blend(squat, 1 - this.sitting);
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
    const time = this.time;
    const seated = this.sitting > 0.5;
    let elbowOut = 0.3;
    let elbowDown = 0;
    // Something in both hands: where the middle of it has got to, on its way to where that way of holding a thing carries it.
    const twoHanded = gesture === "hold" && this.grasp?.grasp === "both" ? this.grasp : null;
    if (twoHanded) {
      const carry = CARRY.both;
      // It can be held up in front of their face.
      const shown = clamp01(this.raise);
      // Or up against their chest: as high, and no further out than it is carried.
      const up = Math.max(shown, clamp01(this.high));
      const goal = holdGoal.set(carry[0], lerp(carry[1], SHOWN[0], up), lerp(Math.max(carry[2], twoHanded.bulk + CARRY_CLEAR), SHOWN[1], shown));
      if (!this.betweenHeld) {
        // From wherever the hands have it now: half-way between the wrists, and a palm's length on the way the fingers point.
        const to = holdTo.copy(forward);
        if (this.graspTurn !== 0) to.applyAxisAngle(UPRIGHT, this.graspTurn);
        const fingers = this.fingersFor(twoHanded, to, holdFingers);
        const between = this.between.addVectors(this.hand.L, this.hand.R).multiplyScalar(0.5);
        between.x += fingers.dot(left) * this.rig.palmAlong;
        between.z += fingers.dot(forward) * this.rig.palmAlong;
        between.y += fingers.y * this.rig.palmAlong - Math.max(0, PALM_CLEAR - twoHanded.depth);
        this.betweenHeld = true;
      }
      this.between.lerp(goal, dt > 0 ? 1 - Math.exp(-lerp(HAND_RATE, HEAVY_RATE, clamp01(twoHanded.heavy ?? 0)) * dt) : 1);
    } else this.betweenHeld = false;
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const want = vb;
      const turn = wantTurn;
      /** `want` is a place in the world, not one relative to the shoulders. */
      let world = false;
      /** The hand has been told which way to face. */
      let turned = false;
      /** It is on something, or busy, and must keep up. */
      let quick = false;
      let fingers: HandShape = HAND_SHAPES.relaxed;
      // What a hand does when it has nothing to do: lies on a thigh, if they are sitting or well down on their heels, or hangs.
      const idle = (): void => {
        if (seated || this.crouching > HAND_ON_KNEE) {
          this.onThigh(s, 0, want, turn);
          world = true;
          turned = true;
        } else want.set(sign * 0.22, -0.45, 0.08);
      };
      // And when they are walking: swings, opposite arm to leg.
      const swing = (): void => {
        const angle = Math.sin(TAU * (phase - 0.25)) * sign * (0.42 + hurry * 0.35) * moving;
        const reachDown = 0.5 - Math.max(0, angle) * 0.07 - hurry * 0.1;
        want.set(sign * 0.235, -Math.cos(angle) * reachDown, Math.sin(angle) * reachDown + 0.015);
      };
      switch (gesture) {
        case "hips":
          want.set(sign * 0.172, -0.405, 0.015);
          elbowOut = 1;
          fingers = HAND_SHAPES.hip;
          // The palm on the side of the hip, the fingers round the front of it and the thumb behind.
          this.aim(s, turn, -0.94, -0.33, 0.08, -0.15, -0.5, 0.85);
          turned = true;
          break;
        case "up":
          want.set(sign * 0.27, 0.12, 0.2);
          elbowOut = 0.8;
          fingers = HAND_SHAPES.splayed;
          // Palms out, as if to fend something off.
          this.aim(s, turn, -0.25, 0.15, 0.95, 0.2, 1, 0);
          turned = true;
          break;
        case "shoo": {
          // The backs of the hands to whatever it is, and the fingers flicked at it.
          const flick = Math.sin(time * 15 + sign);
          want.set(sign * 0.13, -0.3 + flick * 0.05, 0.42);
          elbowOut = 0.5;
          fingers = HAND_SHAPES.flat;
          this.aim(s, turn, -0.1, -0.5 - flick * 0.4, -0.85, 0, -0.75 + flick * 0.5, 0.65);
          turned = true;
          quick = true;
          break;
        }
        case "dismay":
          // A hand flat on either side of the top of their head.
          this.onHead(s, want, turn);
          world = true;
          turned = true;
          elbowOut = 1;
          fingers = HAND_SHAPES.cupped;
          break;
        case "back":
          want.set(sign * 0.07, -0.43, -0.17);
          elbowOut = 0.7;
          break;
        case "read":
          // Under a book held open in front of them: palms towards their face, fingers up the back of it.
          want.set(sign * 0.105, -0.25, 0.3);
          fingers = HAND_SHAPES.book;
          this.aim(s, turn, -0.36, 0.5, -0.8, -0.1, 0.85, 0.5);
          turned = true;
          break;
        case "work":
          want.set(sign * (0.12 + Math.sin(time * 2.3 + sign) * 0.04), -0.36 + Math.sin(time * 4.6 + sign * 2) * 0.025, 0.31);
          elbowOut = 0.4;
          fingers = HAND_SHAPES.open;
          this.aim(s, turn, -0.3, -0.9, 0.25, -0.2, -0.2, 1);
          turned = true;
          break;
        case "lap":
          idle();
          break;
        case "stroke":
          if (s === this.handed) {
            // Palm down on it, wherever it is and whichever way it faces.
            const from = vc.copy(shoulders).addScaledVector(left, sign * this.shoulderWidth);
            this.rig.layHand(s, this.reach, vd.copy(this.reachNormal).negate(), from, want, turn);
            world = true;
            turned = true;
            quick = true;
            fingers = HAND_SHAPES.cupped;
          } else this.aside(s, sign, seated, want, turn, () => {
            world = true;
            turned = true;
          });
          elbowOut = 0.6;
          break;
        case "sting":
          if (s === this.handed) {
            // Up in front of the chest, out of harm's way, and shaken as if that would help.
            want.set(sign * (0.13 + Math.sin(time * 27 + 1) * 0.022), -0.1 + Math.sin(time * 31) * 0.04, 0.27);
            fingers = HAND_SHAPES.splayed;
            quick = true;
          } else this.aside(s, sign, seated, want, turn, () => {
            world = true;
            turned = true;
          });
          elbowOut = 0.55;
          break;
        case "aside":
          this.aside(s, sign, seated, want, turn, () => {
            world = true;
            turned = true;
          });
          elbowOut = 0.6;
          break;
        case "pat":
          if (s === "R" && seated) {
            // Up off the knee and down on it again, three times a second: the other one stays where it was.
            this.onThigh(s, Math.abs(Math.sin(time * PAT_RATE)) * PAT_HEIGHT, want, turn);
            world = true;
            turned = true;
            quick = true;
            fingers = HAND_SHAPES.flat;
          } else idle();
          break;
        case "flail":
          want.set(sign * 0.44, -0.02 + Math.sin(time * 23 + sign * 1.5) * 0.12, 0.22);
          elbowOut = 1;
          fingers = HAND_SHAPES.splayed;
          break;
        case "hold": {
          const grasp = this.grasp;
          if (grasp && (s === "R" || grasp.grasp === "both")) {
            // Wherever that way of holding a thing carries it: the hand has hold of it there just as it took hold of it.
            const carry = CARRY[grasp.grasp];
            const both = grasp.grasp === "both";
            const centre = aimAt.copy(shoulders);
            if (both) {
              // Wherever the thing has got to, and however it is turned in them: each hand keeps to its own side of it.
              centre.addScaledVector(left, this.between.x).addScaledVector(forward, this.between.z);
              centre.y += this.between.y;
              quick = true;
            } else {
              centre.addScaledVector(left, carry[0]).addScaledVector(forward, carry[2]);
              centre.y += carry[1];
            }
            const to = holdTo.copy(forward);
            if (both && this.graspTurn !== 0) to.applyAxisAngle(UPRIGHT, this.graspTurn);
            this.takeHold(s, grasp, centre, to, 0, grasp.grasp === "over" ? CARRY_TILT : 0, want, turn);
            world = true;
            turned = true;
            fingers = this.shapeFor(grasp, 0);
          } else swing();
          break;
        }
        case "type": {
          // Over the keys, palms down, and every finger coming down on one in its turn.
          want.copy(this.reach).addScaledVector(left, sign * 0.1).addScaledVector(forward, -KEYS_REACH);
          want.y += KEYS_HEIGHT + Math.sin(time * 7 + sign * 2.1) * 0.004;
          world = true;
          quick = true;
          fingers = HAND_SHAPES.keys;
          this.aim(s, turn, 0, -1, 0.12, -0.12, 0, 1);
          turned = true;
          break;
        }
        case "reach":
        case "place":
          if (s === "R" || busy === 2) {
            // Where it was worked out that this hand has to be: see `aimHands`. Open on its way to a thing,
            // shut on it once it is there, and shut all along on anything it already has.
            want.copy(this.aimed[s].wrist);
            turn.copy(this.aimed[s].turn);
            world = true;
            turned = true;
            fingers = this.shapeFor(this.grasp, gesture === "place" ? 0 : PRESHAPE * (1 - smoothstep(GRIP_AT, GRIP_AT + GRIP_TIME, this.reaching)));
          } else idle();
          // Bent over, an elbow that pointed behind them would point at the ceiling: it goes out to the side
          // and back towards the hip instead, which lays the forearm of a hand that is on a knee along the thigh.
          elbowOut = lerp(0.3, 1, this.crouching);
          elbowDown = this.crouching * 0.6;
          break;
        case "point":
          if (s === "R") {
            // Held out over their knee, and turned at the wrist to follow whatever it is pointed at.
            want.copy(this.reach).sub(shoulders);
            const x = want.dot(left);
            const z = Math.max(0.25, want.dot(forward));
            const follow = 0.08 / Math.max(0.3, Math.hypot(x, want.y, z));
            want.set(-0.2 + x * follow, -0.3 + want.y * follow, 0.3 + z * follow);
            fingers = HAND_SHAPES.pen;
            // The pointer lies along the thumb: that is what has to be in line with the beam.
            this.aimPointer(s, shoulders, want, turn);
            turned = true;
            quick = true;
          } else idle();
          break;
        case "warn":
          if (s === "R") {
            // Up in front of the shoulder, forearm standing, and going from side to side: not fast, because they mean it.
            const wag = Math.sin(time * WAG_RATE);
            want.set(-0.26 + wag * 0.06, 0.06, 0.26);
            fingers = HAND_SHAPES.point;
            // The finger leads the hand over, as a finger being wagged does.
            this.aim(s, turn, -0.6, 0, 0.8, wag * 0.3, 1, 0.1);
            turned = true;
            quick = true;
          } else if (seated) idle();
          else {
            want.set(0.172, -0.405, 0.015);
            fingers = HAND_SHAPES.hip;
            this.aim(s, turn, -0.94, -0.33, 0.08, -0.15, -0.5, 0.85);
            turned = true;
          }
          // The elbow hangs under the hand, or the arm reads as wiping a nose on a sleeve.
          elbowOut = 0.1;
          elbowDown = 1;
          break;
        default:
          swing();
          break;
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
      // One with something heavy in it is slower than any.
      const laden = gesture === "hold" || gesture === "place" ? clamp01(this.grasp?.heavy ?? 0) : 0;
      if (laden > 0 && gesture === "place" && this.handKept && dt > 0) {
        // Something heavy that is on its way down stays where it has got to while they get down after it. Carried
        // with their shoulders as everything else is, it would go down with them as they bow, up again as they
        // change to going down on their heels, and past where it is going before the hands had caught up.
        const was = handStay.copy(this.handWas[s]).sub(shoulders);
        hand.lerp(handStay.set(was.dot(left), was.y, was.dot(forward)), laden);
      }
      const rate = dt > 0 ? 1 - Math.exp(-(gesture === "swing" ? 16 : quick || gesture === "sting" ? 28 : lerp(HAND_RATE, HEAVY_RATE, laden)) * dt) : 1;
      hand.lerp(want, rate);
      pose.hands[s].copy(shoulders).addScaledVector(left, hand.x).addScaledVector(forward, hand.z);
      pose.hands[s].y += hand.y;
      this.handWas[s].copy(pose.hands[s]);
      // Which way it is turned follows in the same way, starting from wherever the last thing it did left it.
      const goal = this.handGoal[s];
      if (turned) {
        if (this.handTurn[s] < 0.02 || dt <= 0) goal.copy(turn);
        else goal.slerp(turn, rate);
      }
      this.handTurn[s] = damp(this.handTurn[s], turned ? 1 : 0, 9, dt);
      pose.handGoal[s].copy(goal);
      pose.handTurn[s] = dt > 0 ? this.handTurn[s] : turned ? 1 : 0;
      // Fingers are light and quick: a hand has changed its shape before the arm has got it anywhere.
      const shape = pose.fingers[s].copy(this.fingers[s].blend(this.shape ? HAND_SHAPES[this.shape] : fingers, dt > 0 ? 1 - Math.exp(-FINGER_RATE * dt) : 1));
      if (gesture === "type") this.tap(shape, sign);
      else if (gesture === "work") this.fidget(shape, sign);
    }
    this.handKept = true;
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
    } else if (this.reading > 0.5) {
      // Down at the page, and along each line of it and back.
      wantPitch = READING_DOWN;
      wantYaw = Math.sin(time * 0.8) * 0.05;
    }
    this.headYaw = damp(this.headYaw, wantYaw, 7, dt);
    this.headPitch = damp(this.headPitch, wantPitch, 7, dt);
    pose.headYaw = this.headYaw;
    pose.headPitch = clamp(this.headPitch - (pose.pitch + pose.bend) * 0.9, -0.7, 0.8);
    pose.headRoll = 0;

    this.rig.solve();
  }
}
