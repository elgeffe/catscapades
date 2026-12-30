import * as THREE from "three";
import { angleDelta, clamp, clamp01, damp, lerp, moveToward, phaseDelta, smoothstep, Spring, wrap01 } from "../core/math";
import { LEG_IDS, type LegId } from "./anatomy";
import type { CatEnvironment, GroundSample } from "./environment";
import type { CatRig } from "./rig";

/**
 * Ground locomotion.
 *
 * The cat is two girdles joined by a spine. The *shoulders* are steered: they
 * go where the player points. The *hips* follow like a trailer, so the body
 * bends into turns and pivots about its haunches without any turning
 * animation. Each girdle keeps its own height on its own pair of legs, which
 * is why the cat can stand with its forepaws on a step.
 *
 * Legs are not played back; they are planned. A stride clock decides when a
 * paw may leave the ground. A paw in the air is aimed at the spot that will
 * be under its hip or shoulder half-way through its next stance, found on the
 * real ground. A paw on the ground does not move. Everything else — the rise
 * and fall of each girdle, the roll of the hips, the sway of the shoulders,
 * the flexing spine at a gallop — is read back off where the paws are.
 *
 * Two rules keep that honest however the cat is steered. No paw is put down
 * further off than its leg is long, reckoned from where the rig says the top
 * of that leg will be; and a leg about to be stretched past its length lets
 * go there and then. Between them nothing ever has to pull the body down to
 * a paw, which is what a snatch or a slide on screen always turned out to be.
 */

export type Gait = "stand" | "walk" | "trot" | "gallop";

/** Radius of the collision sphere carried at each girdle. */
export const BODY_RADIUS = 0.068;

export class Foot {
  planted = true;
  /** Pad contact point: fixed while planted, travelling while swinging. */
  readonly position = new THREE.Vector3();
  readonly normal = new THREE.Vector3(0, 1, 0);
  yaw = 0;
  /** Seconds since the paw was last planted or lifted. */
  time = 0;
  /** Swing progress, 0..1. */
  swing = 0;
  swingDuration = 0.2;
  swingHeight = 0.03;
  readonly lift = new THREE.Vector3();
  readonly liftNormal = new THREE.Vector3(0, 1, 0);
  liftYaw = 0;
  readonly landing = new THREE.Vector3();
  readonly landingNormal = new THREE.Vector3(0, 1, 0);
  /** False when the planned landing spot has no floor under it. */
  landingValid = true;
  flex = 0;
  droop = 0;
  /** 0..1 share of effort the leg is making; drives extensor muscle tone. */
  load = 0.3;
  /**
   * How much of the cat is on this paw: none while it is in the air, 1 for
   * its share of a cat stood square, and up to 2 while the other one of its
   * pair is in the air and it has that one's share as well.
   */
  weight = 1;
  /** True while an action owns this paw (a swipe, a held pose); locomotion leaves it alone. */
  held = false;
  /** True for a paw on its way back from something it was not standing on: where it has come from says nothing of how high the ground is. */
  brought = false;
  /** Where the paw would stand at rest for the current body position. */
  readonly home = new THREE.Vector3();

  constructor(
    readonly id: LegId,
    readonly front: boolean,
    readonly side: 1 | -1,
    readonly homeX: number,
    readonly homeZ: number,
  ) {}

  /** Height the leg is supporting the body from: the pad when planted, the planned path when not. */
  support(): number {
    if (this.planted) return this.position.y;
    if (this.brought) return this.landing.y;
    const e = this.swing * this.swing * (3 - 2 * this.swing);
    return lerp(this.lift.y, this.landing.y, e);
  }
}

class Girdle {
  /** Track point on the ground plane; y is the smoothed height of the ground under it. */
  readonly point = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  /** How high its joint is carried for the posture asked of it, which it comes to as a thing with weight does. */
  readonly height = new Spring();
  /** The rise and fall of its stride on top of that, metres: this is as quick as the legs that make it. */
  bounce = 0;
  yawOffset = 0;
  roll = 0;
  shift = 0;
  /**
   * How far round from the line between hips and shoulders this end of the
   * cat faces, radians. A cat going round a curve is bent along it: its
   * shoulders face the way they are going and its hips trail out of the
   * turn, so that each pair of legs steps straight ahead of itself. Held
   * stiff, it would have to walk its forelegs sideways across each other.
   */
  turn = 0;
  /** Mean fore-aft offset of this girdle's paws from their home position. */
  feetForward = 0;
  /** True while it is over something higher than its paws are on, and is taken to stand on that. */
  raised = false;

  constructor(readonly rest: number) {}

  /** How high its joint is, all told. */
  get top(): number {
    return this.height.value + this.bounce;
  }
}

/** The deepest drop the cat will walk down rather than jump. */
export const MAX_STEP_DOWN = 0.24;
/** How far up a paw will go for the next step, metres. */
const STEP_UP = 0.17;
/** A rise of less than this is the floor the cat is on already, as far as getting up onto something goes. */
const LEVEL = 0.02;
/** How much room there has to be over a step up for the cat to go up it: its own height at the shoulder. */
const HEADROOM = 0.28;
/**
 * Further down than `DEEP` is not a step a leg takes while the rest of the
 * cat stays where it is: the cat has to go down after its paw. So an end of
 * the cat only goes down that far onto something with room for it, the same
 * ground still there `ROOM` further on and to either side; and a paw only
 * where that end of the cat is on its way to, which is where it will have
 * got to `FOLLOW` seconds after the paw comes down. The rail of a bed a
 * hand's breadth below the mattress is not somewhere a cat puts a paw.
 */
const DEEP = 0.12;
const ROOM = 0.08;
const FOLLOW = 0.18;
/** How far into something the place an end of the cat stands can be before it is taken to be inside it. */
const SUNK = 0.03;
/** How far over where it stands the top of what it is inside is looked for: near, further, and as far as a cat could scramble. */
const WAY_OUT: readonly number[] = [0.14, 0.3, 0.5];
/**
 * Where else a paw is put down when there is nothing under where it would
 * go: how much of the way out to the side of the cat, and how much of the
 * way ahead, each as a share of where it was going. Nearer the middle of
 * itself first, which is how a cat goes along a rail: one paw in front of
 * the other.
 */
const NEARER: readonly (readonly [number, number])[] = [[0.5, 1], [0, 1], [0, 0.5], [0, 0]];
/**
 * Turning round with no room to. A cat turns by swinging its shoulders
 * about. Asked to go somewhere more than `BACK_OFF_ANGLE` off the way it
 * faces, and stopped (by a wall, or by the edge of the shelf it is on), it
 * swings them round the other way instead. With its head in between two
 * table legs there is no other way either. If after `BACK_OFF_AFTER` seconds
 * of trying it has come round by less than `BACK_OFF_SHORT` of what all that
 * swinging should have turned it, it steps straight back `BACK_OFF` metres
 * at `BACK_SPEED` and tries the turn again from there.
 */
const BACK_OFF_ANGLE = 1.2;
const BACK_OFF_AFTER = 0.25;
const BACK_OFF_SHORT = 0.3;
const BACK_OFF = 0.24;
const BACK_SPEED = 0.45;
/** Height of the pelvis joint with the rump on the floor. */
const SIT_PELVIS = 0.072;
/**
 * Reared up against something to scratch it: how much higher the chest is
 * carried, how much lower the hips sit, and how much shorter the back gets
 * along the floor. A cat at a post is most of the way to upright, its weight
 * back on its haunches the way it sits, and its forepaws up on the post above
 * its head; not a standing cat with its front lifted a little and its paws
 * held out in front of it.
 */
const REAR_CHEST = 0.183;
const REAR_PELVIS = 0.03;
const REAR_SHORTEN = 0.36;
/** And its neck goes on up from its shoulders, not out in front of them: how much nearer its head is to them along the floor, and how much higher, metres. */
const REAR_HEAD_BACK = 0.05;
const REAR_HEAD_UP = 0.012;
/**
 * Keeping its head out of things. A cat's face is a long way out in front of
 * its shoulders, so its shoulders stop short of a wall by enough to leave it
 * some room: how far ahead of them the ball is that does the stopping, and
 * how big it is, metres. For the rest it lifts its chin over what is under
 * it, and turns its face along what is in front of it and draws its neck in.
 * Its brow and its muzzle, as two balls: how far up from and out in front of
 * the joint of its head each is, and how big.
 */
const NOSE_AHEAD = 0.05;
const NOSE_ROOM = 0.064;
const BROW = { up: 0.012, out: 0.03, radius: 0.038 } as const;
const MUZZLE = { up: -0.012, out: 0.074, radius: 0.021 } as const;
/** The ways it might turn its face, radians either way; and what a turn costs, metres a radian, against being that much further into something. */
const ASIDE: readonly number[] = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2];
const ASIDE_COST = 0.012;
/** The most its neck draws in, and the most its chin is lifted, metres. */
const NECK_IN = 0.07;
const CHIN_UP = 0.13;
/** How much further than the slope of its back a sitting cat's ribs are tipped up, radians; and how far back and up that carries its head. */
const SIT_UP = 0.25;
const SIT_HEAD_BACK = 0.045;
const SIT_HEAD_UP = 0.02;
const LIE_PELVIS = 0.075;
/** Height of the chest joint with the brisket on the floor. */
const SPHINX_CHEST = 0.098;
/** Height of the chest joint at the bottom of a bow, the brisket just off the floor. */
const BOW_CHEST = 0.114;
/** How far ahead of where they stand the forepaws are walked out for a bow. */
export const BOW_REACH = 0.125;
/** Height of the chest joint coiled to spring: brisket nearly on the floor, elbows up past the shoulder blades. */
const COIL_CHEST = 0.126;
/** Height of the pelvis joint coiled to spring: the hind legs folded tight, the rump still higher than the shoulders. */
const COIL_PELVIS = 0.168;
/** How far forward under the hips the hind paws are drawn in a coil. */
export const COIL_GATHER = 0.045;
/** A back arched as far as it goes: how far each end of the spine is tipped, radians, and how much shorter the cat is for it. */
const ARCH_BEND = 0.27;
const ARCH_GATHER = 0.035;
/** Gravity, for scaling gaits to the animal. */
const GRAVITY = 9.81;
/**
 * The longest distance a paw can stay planted while the body passes over it.
 * Set by leg length; it is what forces the duty factor down as speed rises.
 * A cat's paw is down for about as far at any pace, which is why its legs
 * swing forward in much the same time whether it is strolling or flat out.
 */
const STANCE_TRAVEL = 0.25;
/**
 * A body has weight, and hears of a change of pace a moment after its legs
 * do. Setting off it hangs back and sits down on its hind legs; pulling up
 * it carries on over its forepaws and its rump comes up; and then it swings
 * back to where it belongs. How hard it can be pushed for this, m/s²; how
 * far it gives for each m/s², metres, and at most; how far its head gives
 * on top of that, on its longer and softer neck; and how far each end of it
 * rises or sinks, metres for each m/s².
 */
const PUSH_MOST = 9;
const SURGE_GIVE = 0.0016;
const SURGE_MOST = 0.012;
const NOD_GIVE = 0.0024;
const NOD_MOST = 0.02;
const SQUAT_FRONT = 0.0008;
const SQUAT_REAR = 0.0014;
/**
 * How far each end of the cat leans out over the paw it is standing on while
 * the other one of the pair is in the air, metres; and how much of the swing
 * of its legs each end turns with, the hips more than the shoulders, which
 * have blades that slide instead.
 */
const SHIFT_FRONT = 0.008;
const SHIFT_REAR = 0.012;
const TURN_FRONT = 0.09;
const TURN_REAR = 0.14;
/**
 * The rise and fall of each end of the cat as it goes, metres, read off the
 * paws of that end. Walking, it rises over the leg it stands on as the other
 * one swings past; trotting, it sinks onto that leg and is thrown up off it
 * again; galloping, both legs of an end leave the ground together and that
 * end rides up after them, the hips further than the shoulders, and is down
 * again by the time they land.
 */
const VAULT = 0.004;
const SINK = 0.009;
const BOUND_FRONT = 0.011;
const BOUND_REAR = 0.016;
/**
 * A back gives along its length to save its legs: it is longer while the
 * hind paws are left behind and the forepaws reach out, shorter as they come
 * together under it. How much of the distance between where its paws are
 * and where they stand at rest it takes up, which is little enough at a
 * walk and a hand's breadth at a gallop; and the most it will shorten and
 * lengthen, as a share of itself.
 */
const SPINE_GIVE = 0.11;
const SPINE_SHORTEST = -0.16;
const SPINE_LONGEST = 0.05;
/**
 * A paw is never put down further off than this share of its leg's length
 * from where the top of the leg will be by then. The cat stands no taller
 * than leaves its legs that much to reach with, so a paw set down within it
 * pulls nothing down after it. And a paw on the ground whose leg would be
 * stretched further than `LET_GO` of its length by the next frame is picked
 * up now.
 */
const LAND_WITHIN = 0.97;
const LET_GO = 0.985;
/** How soon a paw in the air is put down when the other one of its pair has had to leave the ground as well, seconds. */
const CATCH = 0.06;
/** How far from where it belongs a paw of a cat that has stopped is left, metres: standing, and for a hind paw folded under a cat sitting or lying. */
const STRAY = 0.032;
const STRAY_FOLDED = 0.008;
/**
 * How wide apart a cat that is going somewhere puts its paws, as a share of
 * how wide apart it stands: nearly one in front of the other, which is why
 * it can walk along the top of a fence without thinking about it.
 */
const NARROW = 0.66;
/** How far down and forward a walking cat carries its head, metres: about level with its back. It comes up again for a trot. */
const WALK_LOW = 0.026;
const WALK_OUT = 0.01;
/** The shortest time a paw is put down for, as a share of a whole stance. */
const SHORT_STEP = 0.35;
/** How far into a turn a paw is pointed as it is put down, radians, at most. */
const TOE_IN = 0.35;
/** The most a cat is taken to turn in the time it is looked ahead for, radians: it does not know what it will do next either. */
const TURN_AHEAD = 1.1;
/**
 * A walking cat's head does not go where its shoulders go: it is carried
 * level and still on the end of its neck while they roll and swing under
 * it. How much of the shoulders' swing, sway and roll gets as far as the
 * head.
 */
const HEAD_SWING = 0.12;
const HEAD_SWAY = 0.25;
const HEAD_ROLL = 0.15;
/**
 * How far a back bends to the side, radians, from one end to the other; how
 * much of that the hips have, turned out of the curve while the shoulders
 * turn into it; and how quickly it gives, 1/s. Turning on the spot, how far
 * the shoulders lead the way round for each rad/s of it.
 */
const BEND_MOST = 0.62;
const BEND_HIPS = 0.28;
const BEND_RATE = 11;
const BEND_SPIN = 0.1;
/**
 * Turning on the spot: the fastest it goes round, rad/s; how hard it eases
 * into the last of a turn, 1/s; and how quickly it gets going and stops,
 * rad/s². A cat comes about in a couple of steps of each pair of paws.
 */
const SPIN_RATE = 3.1;
const SPIN_EASE = 6;
const SPIN_SURGE = 24;

const UP = new THREE.Vector3(0, 1, 0);
const sample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const beyond: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();
const vf = new THREE.Vector3();
const arc = { x: 0, z: 0, sin: 0, cos: 1 };

/** `value`, kept between `low`, which is less than nothing, and `high`, which is more, with no corner where it comes up against either. */
function eased(value: number, low: number, high: number): number {
  const limit = value < 0 ? low : high;
  return limit * Math.tanh(value / limit);
}

/** How far through the air a paw is, as a hump: nothing on the ground, 1 as it passes the paw beside it, and no jolt at either end. */
function passing(foot: Foot): number {
  if (foot.planted || foot.held) return 0;
  const sin = Math.sin(Math.PI * foot.swing);
  return sin * sin;
}
const headWanted = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");

/**
 * Distance covered by one full stride at a given speed, for a cat with hips
 * `hipHeight` above the ground. Cats on a treadmill take a stride every
 * 0.54 * speed ^ -0.59 seconds from a stroll to a gallop (Halbertsma, 1983);
 * that is put here in the form that holds for a cat of any size (stride over
 * hip height = 2.8 * Froude number ^ 0.2), taking those cats' hips to have
 * been 0.23 m up. Animals in general fit 2.3 * Froude ^ 0.3 (Alexander),
 * which at a walk is three steps where a cat takes two: a cat's stride is
 * long and unhurried for its size.
 */
export function strideLength(speed: number, hipHeight = 0.2): number {
  const froude = (speed * speed) / (GRAVITY * hipHeight);
  return Math.min(2.8 * hipHeight * Math.pow(froude, 0.204), 1.25 * speed + 0.02);
}

/** Fraction of the stride each paw spends on the ground. */
export function dutyFactor(speed: number, stride = strideLength(speed)): number {
  return clamp(Math.min(0.76 - 0.12 * speed, STANCE_TRAVEL / Math.max(stride, 1e-6)), 0.2, 0.76);
}

export class CatLocomotion {
  /** Where the cat is being asked to go: world velocity on the ground plane, m/s. */
  readonly desiredVelocity = new THREE.Vector3();
  /**
   * A way to face, radians, or null. A cat that is not being asked to go
   * anywhere turns to it on the spot: the shoulders step one way round the
   * middle of it and the hips the other, so it ends up standing where it was.
   */
  faceTo: number | null = null;
  /** 0 standing tall .. 1 belly to the floor. */
  crouch = 0;
  /** Extra height at the withers/hips (a proud trot, or stretching up to look). */
  lift = 0;
  /** Something to look at, or null to look where it is going. */
  lookAt: THREE.Vector3 | null = null;
  /** Additional head offset in the chest's heading frame (sniffing, peering), metres. */
  readonly headOffset = new THREE.Vector3();
  /** Additional head pitch, radians, positive looking up. */
  headPitch = 0;
  /** Additional head turn, radians, positive to the cat's left. */
  headYaw = 0;
  /** Head tilt, radians: positive drops the right ear towards the shoulder. */
  headRoll = 0;
  /** Sideways offset of the hips, metres: the wiggle before a pounce. */
  hipSway = 0;
  /**
   * 0 .. 1 coiled to spring: chest down over the forepaws, hind paws drawn up
   * under the hips, rump left high. How a cat gathers itself before a pounce.
   */
  coil = 0;
  /** 0 standing .. 1 sitting on its haunches. */
  sit = 0;
  /** 0 standing .. 1 lying down, legs folded under. */
  lie = 0;
  /** 0 .. 1 rearing up at the front (reaching up a sofa arm to scratch it). */
  rearUp = 0;
  /**
   * 0 .. 1 bowing: forepaws walked out ahead, chest down between them, rump
   * left up in the air. The stretch a cat has when it gets up.
   */
  bow = 0;
  /**
   * -1 .. 1: the back hollowed, rump tipped up and ribs laid flat, or arched
   * up like a bridge. A cat being stroked does one after the other.
   */
  arch = 0;
  /**
   * Extra height at the shoulders and at the hips, metres: each end of the
   * cat pushing up under a hand, or giving a little as one comes down on it.
   * The legs do it, so it can go no higher than they are long.
   */
  readonly heave = { front: 0, rear: 0 };

  readonly feet: Record<LegId, Foot>;
  /** Heading of the body, radians about +Y; 0 faces +Z. */
  yaw = 0;
  /** Requested ground speed after acceleration limits, m/s. */
  speed = 0;
  /** Speed the stride clock is running at, m/s. */
  strideSpeed = 0;
  /** Yaw rate, rad/s; positive turns left. */
  turnRate = 0;
  /** The same, heard of sooner and so less steady: what paws are aimed by. */
  private veer = 0;
  gait: Gait = "stand";
  /** Stride clock, 0..1. */
  phase = 0;
  /** 0 symmetric gaits (walk, trot) .. 1 gallop. */
  gallop = 0;
  /** Current distance between the girdles relative to rest (1 = neutral). */
  stretch = 1;
  /** True when a paw is waiting for floor that is not there (a ledge ahead). */
  atEdge = false;
  /** True on frames where the body was held back from walking off a drop. */
  atLedge = false;
  /** When set, `update` does nothing: something else (a jump) is posing the cat. */
  suspended = false;
  onFootfall: ((foot: Foot, impact: number) => void) | null = null;

  private readonly front: Girdle;
  private readonly rear: Girdle;
  /** Distance between the chest and pelvis joints at rest. */
  readonly restLength: number;
  /** Height of the chest joint above the ground at rest. */
  readonly chestHeight: number;
  /** Height of the pelvis joint above the ground at rest. */
  readonly pelvisHeight: number;
  /** Head joint relative to the chest joint at rest. */
  readonly headRest = new THREE.Vector3();
  private readonly hipHeight: number;
  /** How long its back is for the posture it is in; how much longer than that for where its paws are; and how long it was when the hips were last towed. */
  private readonly length = new Spring();
  private lengthen = 0;
  private towed = 0;
  private moveYaw = 0;
  /** How fast it is turning on the spot, rad/s. */
  private spin = 0;
  /** Seconds the cat has been trying to turn away, since it was last looked at how that was going. */
  private pinned = 0;
  /** The way it faced when that began, and how far its shoulders have been asked to swing since, metres. */
  private pinnedYaw = 0;
  private pinnedSwing = 0;
  /** Metres it has still to step back before it tries to turn again. */
  private backing = 0;
  private frequency = 0;
  private duty = 0.7;
  private stride = 0.3;
  private settleTimer = 0;
  private pitch = 0;
  /** How fast it is going the way it faces, m/s, and how hard it is being pushed that way, m/s². */
  private forwardSpeed = 0;
  private push = 0;
  /** How far its body is ahead of where its legs have taken it, metres (behind, if less than none); and its head ahead of its body. */
  private readonly surge = new Spring();
  private readonly nod = new Spring();
  private headY = 0;
  /** What it does with its head to keep it out of things: how far it has turned its face aside, radians; lifted its chin, and drawn its neck in, metres. */
  private aside = 0;
  private chin = 0;
  private neckIn = 0;
  /** 0 .. 1 as it carries its head the way a cat out for a walk does. */
  private amble = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private gallopLatch = false;
  private readonly offsets: Record<LegId, number> = { HL: 0, HR: 0.5, FL: 0.25, FR: 0.75 };

  constructor(readonly rig: CatRig, private readonly environment: CatEnvironment) {
    const landmarks = rig.anatomy.landmarks;
    const skeleton = rig.anatomy.bones;
    const restOf = (name: string): THREE.Vector3 => {
      const spec = skeleton.find((bone) => bone.name === name);
      if (!spec) throw new Error(`Missing bone ${name}`);
      return new THREE.Vector3().fromArray(spec.head);
    };
    const chest = restOf("chest");
    const pelvis = restOf("pelvis");
    this.restLength = chest.z - pelvis.z;
    this.chestHeight = chest.y;
    this.pelvisHeight = pelvis.y;
    this.length.reset(this.restLength);
    this.headRest.subVectors(restOf("head"), chest);
    this.front = new Girdle(chest.y);
    this.rear = new Girdle(pelvis.y);
    this.hipHeight = restOf("femur.L").y;

    const make = (id: LegId): Foot => {
      const isFront = id[0] === "F";
      const rest = landmarks.footRest[id];
      return new Foot(id, isFront, id[1] === "L" ? 1 : -1, rest[0], rest[2] - (isFront ? chest.z : pelvis.z));
    };
    this.feet = { FL: make("FL"), FR: make("FR"), HL: make("HL"), HR: make("HR") };
    this.teleport(new THREE.Vector3(0, 0, 0), 0);
  }

  /** World position of the chest joint. */
  get chest(): THREE.Vector3 {
    return this.rig.pose.chestPosition;
  }

  /** World position of the pelvis joint. */
  get pelvis(): THREE.Vector3 {
    return this.rig.pose.pelvisPosition;
  }

  /** Actual velocity of the shoulders over the ground. */
  get velocity(): THREE.Vector3 {
    return this.front.velocity;
  }

  /** Ground point under the middle of the body. */
  centre(out: THREE.Vector3): THREE.Vector3 {
    return out.addVectors(this.front.point, this.rear.point).multiplyScalar(0.5);
  }

  /** Ground point under the shoulders. */
  get frontPoint(): THREE.Vector3 {
    return this.front.point;
  }

  /** Ground point under the hips. */
  get rearPoint(): THREE.Vector3 {
    return this.rear.point;
  }

  /** How long a paw stays down at the current pace, seconds. */
  get stanceDuration(): number {
    return this.frequency > 0 ? this.duty / this.frequency : 0.6;
  }

  /**
   * Stands the cat at a place: `position` is the ground point under the middle
   * of the body.
   */
  teleport(position: THREE.Vector3, yaw: number): void {
    const half = this.restLength / 2;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.yaw = yaw;
    this.moveYaw = yaw;
    this.speed = 0;
    this.spin = 0;
    this.pinned = 0;
    this.backing = 0;
    this.strideSpeed = 0;
    this.turnRate = 0;
    this.veer = 0;
    this.gallop = 0;
    this.gallopLatch = false;
    this.pitch = 0;
    this.aside = 0;
    this.chin = 0;
    this.neckIn = 0;
    this.forwardSpeed = 0;
    this.push = 0;
    this.surge.reset(0);
    this.nod.reset(0);
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.length.reset(this.restLength);
    this.lengthen = 0;
    this.towed = this.restLength;
    this.front.point.set(position.x + fx * half, position.y, position.z + fz * half);
    this.rear.point.set(position.x - fx * half, position.y, position.z - fz * half);
    for (const girdle of [this.front, this.rear]) {
      if (this.environment.sampleGround(girdle.point.x, girdle.point.z, position.y + 0.2, position.y - 0.5, sample)) {
        girdle.point.y = sample.y;
      }
      girdle.velocity.set(0, 0, 0);
      girdle.height.reset(girdle.point.y + girdle.rest * this.posture());
      girdle.bounce = 0;
      girdle.yawOffset = 0;
      girdle.turn = 0;
      girdle.roll = 0;
      girdle.shift = 0;
      girdle.feetForward = 0;
    }
    for (const id of LEG_IDS) {
      const foot = this.feet[id];
      const girdle = foot.front ? this.front : this.rear;
      this.homeOf(foot, girdle, 1, foot.position);
      foot.position.y = girdle.point.y;
      if (this.environment.sampleGround(foot.position.x, foot.position.z, girdle.point.y + 0.15, girdle.point.y - 0.3, sample)) {
        foot.position.y = sample.y;
        foot.normal.copy(sample.normal);
      }
      foot.planted = true;
      foot.held = false;
      foot.yaw = yaw;
      foot.time = 1;
      foot.swing = 0;
      foot.flex = 0;
      foot.droop = 0;
      foot.load = 0.3;
      foot.weight = 1;
      foot.landing.copy(foot.position);
      foot.lift.copy(foot.position);
    }
    this.headY = this.front.top + this.headRest.y;
    this.writePose(0);
  }

  /**
   * What the cat is standing on has moved, and the cat with it: everything
   * about where it stands goes along by that much, and nothing about how it
   * stands changes. A cat sat on a tram stays sat.
   */
  carry(dx: number, dz: number): void {
    for (const girdle of [this.front, this.rear]) {
      girdle.point.x += dx;
      girdle.point.z += dz;
    }
    for (const id of LEG_IDS) {
      const foot = this.feet[id];
      for (const point of [foot.position, foot.landing, foot.lift]) {
        point.x += dx;
        point.z += dz;
      }
    }
  }

  /**
   * Picks up from a pose something else left the cat in (the end of a jump):
   * the girdles and paws are taken as they stand and the cat carries on at
   * `speed` along its heading.
   */
  adopt(speed: number): void {
    const pose = this.rig.pose;
    this.front.point.set(pose.chestPosition.x, this.front.point.y, pose.chestPosition.z);
    this.rear.point.set(pose.pelvisPosition.x, this.rear.point.y, pose.pelvisPosition.z);
    const dx = this.front.point.x - this.rear.point.x;
    const dz = this.front.point.z - this.rear.point.z;
    this.yaw = Math.atan2(dx, dz);
    this.moveYaw = this.yaw;
    this.speed = speed;
    this.spin = 0;
    // It lands going as fast as it is going: there is no jolt in that for its body to answer.
    this.forwardSpeed = speed;
    this.push = 0;
    this.surge.reset(0);
    this.nod.reset(0);
    const trot = smoothstep(0.95, 1.6, speed);
    for (const girdle of [this.front, this.rear]) {
      const jointY = girdle === this.front ? pose.chestPosition.y : pose.pelvisPosition.y;
      if (this.environment.sampleGround(girdle.point.x, girdle.point.z, jointY + 0.05, jointY - 0.6, sample)) {
        girdle.point.y = sample.y;
      }
      // It is as high as it was left, all told, with all four paws down; and whatever vertical speed the caller left in the spring is kept.
      girdle.bounce = this.strideBounce(girdle, 0, trot);
      girdle.height.value = jointY - girdle.bounce;
      girdle.velocity.set(Math.sin(this.yaw) * speed, 0, Math.cos(this.yaw) * speed);
      girdle.turn = 0;
    }
    for (const id of LEG_IDS) {
      const foot = this.feet[id];
      const target = pose.legs[id];
      foot.position.copy(target.position);
      foot.normal.copy(target.normal);
      foot.yaw = target.yaw;
      foot.planted = true;
      foot.held = false;
      foot.time = 0;
      foot.swing = 0;
      foot.flex = 0;
      foot.droop = 0;
    }
    // Its back is as long as it was left as well: so much of that for where its paws are, and the rest its posture's.
    const long = Math.hypot(dx, dz);
    this.length.reset(long);
    this.lengthen = 0;
    for (let pass = 0; pass < 4; pass += 1) {
      this.lengthen = this.spineGive();
      this.length.value = long - this.lengthen;
    }
    this.towed = long;
    this.headY = pose.headPosition.y;
  }

  /** Vertical speed of the chest and hips, for handing momentum in and out of jumps. */
  get verticalVelocity(): { chest: number; pelvis: number } {
    return { chest: this.front.height.velocity, pelvis: this.rear.height.velocity };
  }

  setVerticalVelocity(chest: number, pelvis: number): void {
    this.front.height.velocity = chest;
    this.rear.height.velocity = pelvis;
  }

  update(dt: number): void {
    if (this.suspended) return;
    const step = Math.min(dt, 1 / 20);
    if (step <= 0) return;
    this.steer(step);
    this.moveBody(step);
    this.bend(step);
    this.updateClock(step);
    this.updateFeet(step);
    this.updateGirdles(step);
    this.writePose(step);
  }

  private posture(): number {
    return 1 - 0.3 * clamp01(this.crouch) + this.lift;
  }

  /** How far down the chest is in a bow, 0..1. It follows the paws out. */
  private bowed(): number {
    return smoothstep(0.25, 1, this.bow);
  }

  // ---- steering ---------------------------------------------------------------------

  private steer(dt: number): void {
    const want = this.desiredVelocity;
    const wantSpeed = Math.hypot(want.x, want.z);
    let target = 0;
    if (wantSpeed > 0.03) {
      const wantYaw = Math.atan2(want.x, want.z);
      let moveYaw = wantYaw;
      if (this.speed > 0.1) {
        // Momentum: a running cat cannot change direction instantly.
        const turn = lerp(11, 3.8, clamp01(this.speed / 3.5));
        moveYaw = this.moveYaw + clamp(angleDelta(this.moveYaw, wantYaw), -turn * dt, turn * dt);
      }
      // The shoulders can only travel so far off the line of the spine; the rest is pivoting.
      const allowed = lerp(1.9, 0.55, clamp01(this.speed / 2.4));
      this.moveYaw = this.yaw + clamp(angleDelta(this.yaw, moveYaw), -allowed, allowed);
      const sharp = smoothstep(0.8, 2.4, Math.abs(angleDelta(this.yaw, wantYaw)));
      target = wantSpeed * lerp(1, 0.4, sharp);
    }
    const rate = target > this.speed ? lerp(6, 3.4, clamp01(this.speed / 3.5)) : 8.5;
    this.speed = moveToward(this.speed, target, rate * dt);

    // Turning on the spot is for a cat that is standing on it.
    let spin = 0;
    if (this.faceTo !== null && wantSpeed <= 0.03 && this.speed < 0.2) {
      const off = angleDelta(this.yaw, this.faceTo);
      // Quick while there is a way to go, and easing into the last of it.
      if (Math.abs(off) > 0.015) spin = clamp(off * SPIN_EASE, -SPIN_RATE, SPIN_RATE);
    }
    this.spin = moveToward(this.spin, spin, SPIN_SURGE * dt);
  }

  private moveBody(dt: number): void {
    const front = this.front;
    const rear = this.rear;
    const environment = this.environment;
    const previousYaw = this.yaw;
    this.atLedge = false;
    // How each end is going is smoothed, and what is smoothed comes late. In a turn that would have it always going
    // the way it was facing a moment ago, and every paw put down to the outside of where it belongs: so it is carried
    // round with the cat first.
    if (this.veer !== 0) for (const girdle of [front, rear]) girdle.velocity.applyAxisAngle(UP, clamp(this.veer * dt, -0.2, 0.2));
    if (this.backing > 0 && this.backAway(dt)) return;

    const move = va.set(Math.sin(this.moveYaw) * this.speed * dt, 0, Math.cos(this.moveYaw) * this.speed * dt);
    // A turn on the spot: each end goes round the middle of the cat, and they go opposite ways.
    let swingX = 0;
    let swingZ = 0;
    if (this.spin !== 0) {
      const turn = this.spin * dt;
      const sin = Math.sin(turn);
      const cos = Math.cos(turn);
      const halfX = (front.point.x - rear.point.x) / 2;
      const halfZ = (front.point.z - rear.point.z) / 2;
      swingX = halfX * cos + halfZ * sin - halfX;
      swingZ = halfZ * cos - halfX * sin - halfZ;
      move.x += swingX;
      move.z += swingZ;
      this.moveYaw += turn;
    }
    const allowed = this.shoulder(move, vb);
    this.holdToFloor(front, allowed);
    // Trying to turn away from the way it faces, and the shoulders are not getting round? It is the part of
    // the move across the line of the body that turns a cat; sliding along a wall or a shelf turns nothing.
    const want = this.desiredVelocity;
    const turningAway = Math.hypot(want.x, want.z) > 0.03 && Math.abs(angleDelta(this.yaw, Math.atan2(want.x, want.z))) > BACK_OFF_ANGLE;
    const headingX = Math.sin(this.yaw);
    const headingZ = Math.cos(this.yaw);
    const across = Math.abs(move.x * headingZ - move.z * headingX);
    if (turningAway && across > 1e-6 && Math.abs(allowed.x * headingZ - allowed.z * headingX) < across * 0.2) {
      // Then round the other way, if that way is open: the same swing of the shoulders, to the other side.
      const mirrored = this.yaw - angleDelta(this.yaw, this.moveYaw);
      const step = this.speed * dt;
      const other = this.shoulder(vc.set(Math.sin(mirrored) * step, 0, Math.cos(mirrored) * step), vd);
      this.holdToFloor(front, other);
      if (Math.abs(other.x * headingZ - other.z * headingX) >= across * 0.2) {
        allowed.copy(other);
        this.moveYaw = mirrored;
      }
    }
    // Is all this getting it anywhere? What counts is how far round it has come, not whether it moved:
    // a cat sent to and fro between two walls a whisker apart is as stuck as one held still.
    if (turningAway) {
      if (this.pinned === 0) {
        this.pinnedYaw = this.yaw;
        this.pinnedSwing = 0;
      }
      this.pinned += dt;
      this.pinnedSwing += across;
      if (this.pinned > BACK_OFF_AFTER) {
        const turned = Math.abs(angleDelta(this.pinnedYaw, this.yaw)) * this.restLength;
        if (turned < this.pinnedSwing * BACK_OFF_SHORT) this.backing = BACK_OFF;
        this.pinned = 0;
      }
    } else this.pinned = 0;
    front.point.x += allowed.x;
    front.point.z += allowed.z;
    const actual = Math.hypot(allowed.x, allowed.z) / dt;
    // Pushing against a wall bleeds off the intended speed.
    this.speed = Math.min(this.speed, actual + 0.5);
    front.velocity.set(damp(front.velocity.x, allowed.x / dt, 30, dt), 0, damp(front.velocity.z, allowed.z / dt, 30, dt));

    // The hips' half of a turn on the spot.
    let swungX = 0;
    let swungZ = 0;
    if (swingX !== 0 || swingZ !== 0) {
      const swung = environment.slide(rear.point, BODY_RADIUS, va.set(-swingX, 0, -swingZ), vb);
      this.holdToFloor(rear, swung);
      rear.point.x += swung.x;
      rear.point.z += swung.z;
      swungX = swung.x;
      swungZ = swung.z;
    }

    // The hips are towed.
    const length = this.length.value + this.lengthen;
    let dx = front.point.x - rear.point.x;
    let dz = front.point.z - rear.point.z;
    let distance = Math.hypot(dx, dz);
    if (distance < 1e-6) {
      dx = Math.sin(this.yaw);
      dz = Math.cos(this.yaw);
      distance = 1;
    }
    const tow = va.set(front.point.x - (dx / distance) * length - rear.point.x, 0, front.point.z - (dz / distance) * length - rear.point.z);
    const towed = environment.slide(rear.point, BODY_RADIUS, tow, vb);
    this.holdToFloor(rear, towed);
    rear.point.x += towed.x;
    rear.point.z += towed.z;
    // How far the hips were moved to make the back longer or shorter is not distance travelled: no paw is planned by it.
    const grew = length - this.towed;
    this.towed = length;
    rear.velocity.set(
      damp(rear.velocity.x, (towed.x + swungX + (dx / distance) * grew) / dt, 14, dt),
      0,
      damp(rear.velocity.z, (towed.z + swungZ + (dz / distance) * grew) / dt, 14, dt),
    );

    dx = front.point.x - rear.point.x;
    dz = front.point.z - rear.point.z;
    distance = Math.hypot(dx, dz);
    if (distance > length * 1.06) {
      // The hips are stuck behind something: the shoulders cannot leave them. They come back as far as there is room to.
      const pull = (length * 1.06) / distance;
      const back = environment.slide(front.point, BODY_RADIUS, va.set(rear.point.x + dx * pull - front.point.x, 0, rear.point.z + dz * pull - front.point.z), vb);
      front.point.x += back.x;
      front.point.z += back.z;
    }
    if (distance > 1e-6) this.yaw = Math.atan2(dx, dz);
    this.turnRate = damp(this.turnRate, angleDelta(previousYaw, this.yaw) / dt, 12, dt);
    this.veer = damp(this.veer, angleDelta(previousYaw, this.yaw) / dt, 40, dt);
    this.stretch = distance / this.restLength;
  }

  /**
   * How much of a move of the shoulders there is room for: for them, and for
   * a face in front of them. The face only ever has a say in how far on they
   * go. It does not stop them swinging round, and a cat that has come to be
   * nearer than that already is not made to back off.
   */
  private shoulder(move: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const point = this.front.point;
    this.environment.slide(point, BODY_RADIUS, move, out);
    const heading = this.headingOf(this.front);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const on = out.x * fx + out.z * fz;
    const want = this.desiredVelocity;
    if (on <= 1e-7 || Math.abs(angleDelta(heading, Math.atan2(want.x, want.z))) > 0.6) return out;
    ve.set(point.x + fx * NOSE_AHEAD, point.y, point.z + fz * NOSE_AHEAD);
    const room = this.environment.slide(ve, NOSE_ROOM, vf.set(fx * on, 0, fz * on), vf);
    const short = on - Math.max(0, room.x * fx + room.z * fz);
    if (short > 1e-7) {
      out.x -= fx * short;
      out.z -= fz * short;
    }
    return out;
  }

  /**
   * Bends the back along the curve the cat is on. The hips are towed, so
   * they always go the way the line of the body points; the shoulders go
   * wherever they are steered, and that is the way they face.
   */
  private bend(dt: number): void {
    const { x, z } = this.front.velocity;
    let want = 0;
    if (this.backing <= 0) {
      // Going slowly it hardly matters which way it is going, and it is not known very well either.
      const going = smoothstep(0.06, 0.3, Math.hypot(x, z)) * (1 - smoothstep(0, 0.6, Math.abs(this.spin)));
      if (going > 0) want = going * eased(angleDelta(this.yaw, Math.atan2(x, z)), -BEND_MOST, BEND_MOST);
      want += this.spin * BEND_SPIN;
    }
    this.front.turn = damp(this.front.turn, want, BEND_RATE, dt);
    this.rear.turn = -this.front.turn * BEND_HIPS;
  }

  /** The way one end of the cat faces, radians. */
  private headingOf(girdle: Girdle): number {
    return this.yaw + girdle.turn;
  }

  /**
   * A step straight back, hips first and the shoulders towed after them: the
   * way out of somewhere there is no room to turn round in. False if it is
   * not to be done after all: nobody is asking the cat to turn away any
   * more, or there is something behind it as well.
   */
  private backAway(dt: number): boolean {
    const front = this.front;
    const rear = this.rear;
    const environment = this.environment;
    const want = this.desiredVelocity;
    const previousYaw = this.yaw;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    if (Math.hypot(want.x, want.z) <= 0.03 || Math.abs(angleDelta(this.yaw, Math.atan2(want.x, want.z))) <= BACK_OFF_ANGLE) {
      this.backing = 0;
      return false;
    }
    const step = Math.min(BACK_SPEED * dt, this.backing);
    const back = environment.slide(rear.point, BODY_RADIUS, va.set(-fx * step, 0, -fz * step), vb);
    this.holdToFloor(rear, back);
    const went = Math.hypot(back.x, back.z);
    if (went < step * 0.2) {
      this.backing = 0;
      return false;
    }
    rear.point.x += back.x;
    rear.point.z += back.z;
    this.backing -= went;
    // Still no room to turn when it has gone the distance (a shelf too narrow to turn round on)? Then it
    // is not kept waiting as long before the next step back: a cat backs along a ledge without stopping to think.
    if (this.backing <= 1e-6) {
      this.pinned = BACK_OFF_AFTER * 0.6;
      this.pinnedYaw = this.yaw;
      this.pinnedSwing = 0;
    }
    rear.velocity.set(damp(rear.velocity.x, back.x / dt, 14, dt), 0, damp(rear.velocity.z, back.z / dt, 14, dt));

    const length = this.length.value + this.lengthen;
    this.towed = length;
    let dx = front.point.x - rear.point.x;
    let dz = front.point.z - rear.point.z;
    let distance = Math.hypot(dx, dz);
    if (distance < 1e-6) {
      dx = fx;
      dz = fz;
      distance = 1;
    }
    const tow = va.set(rear.point.x + (dx / distance) * length - front.point.x, 0, rear.point.z + (dz / distance) * length - front.point.z);
    const towed = environment.slide(front.point, BODY_RADIUS, tow, vb);
    front.point.x += towed.x;
    front.point.z += towed.z;
    front.velocity.set(damp(front.velocity.x, towed.x / dt, 30, dt), 0, damp(front.velocity.z, towed.z / dt, 30, dt));

    dx = front.point.x - rear.point.x;
    dz = front.point.z - rear.point.z;
    distance = Math.hypot(dx, dz);
    if (distance > 1e-6) this.yaw = Math.atan2(dx, dz);
    // When it has backed far enough it sets off again from a standstill, and turns whichever way is shorter.
    this.moveYaw = this.yaw;
    this.speed = 0;
    this.turnRate = damp(this.turnRate, angleDelta(previousYaw, this.yaw) / dt, 12, dt);
    this.veer = damp(this.veer, angleDelta(previousYaw, this.yaw) / dt, 40, dt);
    this.stretch = distance / this.restLength;
    return true;
  }

  /**
   * How high an end of the cat stands is taken from its paws, and its paws
   * may be down on something lower than the rest of that end is over: a
   * step, or the rail of a bed beside the mattress. Left at that it would
   * reckon itself to be standing inside the mattress, where whatever is
   * round it is either a wall or a drop, and there it would stay. So an end
   * whose place to stand is inside something stands on top of that instead,
   * if it has a top and there is room over it. True if that is how it is.
   */
  private surface(girdle: Girdle): boolean {
    const environment = this.environment;
    const point = girdle.point;
    if (environment.headroom(point.x, point.y + SUNK, point.z, 0.01) > 0) return false;
    for (const up of WAY_OUT) {
      if (environment.sampleGround(point.x, point.z, point.y + up, point.y, sample)) {
        if (environment.headroom(point.x, sample.y + 0.01, point.z, HEADROOM) < HEADROOM - 0.011) return false;
        point.y = sample.y;
        return true;
      }
      // Looked for from over it and not found: it has no top to speak of.
      if (environment.headroom(point.x, point.y + up, point.z, 0.01) > 0) return false;
    }
    return false;
  }

  /**
   * A cat does not blunder off a table. If a move would take a girdle over a
   * drop too deep to step down, the part of the move that leads over the edge
   * is removed; getting down is a jump.
   */
  private holdToFloor(girdle: Girdle, move: THREE.Vector3): void {
    const y = girdle.point.y;
    const probe = 0.05;
    const length = Math.hypot(move.x, move.z);
    if (length < 1e-7) return;
    const ahead = (dx: number, dz: number): boolean => {
      const l = Math.hypot(dx, dz);
      if (l < 1e-7) return true;
      const x = girdle.point.x + dx + (dx / l) * probe;
      const z = girdle.point.z + dz + (dz / l) * probe;
      if (this.environment.sampleGround(x, z, y + 0.2, y - MAX_STEP_DOWN, sample)) {
        if (sample.y >= y - DEEP) return true;
        const ux = (dx / l) * ROOM;
        const uz = (dz / l) * ROOM;
        return this.same(x + ux, z + uz) && this.same(x + uz * 0.75, z - ux * 0.75) && this.same(x - uz * 0.75, z + ux * 0.75);
      }
      // No floor found may mean there is none, or that the place it was looked for from is inside something.
      // That is a wall or a step too high, not a drop, and whether the cat gets past it is for whatever
      // stops its body to say. Taken for a drop, it would hold fast a cat that had got in among things.
      return this.environment.headroom(x, y + 0.2, z, 0.01) <= 0;
    };
    if (ahead(move.x, move.z)) return;
    this.atLedge = true;
    if (ahead(move.x, 0)) move.z = 0;
    else if (ahead(0, move.z)) move.x = 0;
    else move.set(0, 0, 0);
  }

  // ---- stride clock -----------------------------------------------------------------

  private updateClock(dt: number): void {
    const frontSpeed = this.front.velocity.length();
    const rearSpeed = this.rear.velocity.length();
    const v = Math.max(frontSpeed, rearSpeed * 0.85);
    this.strideSpeed = v;

    if (frontSpeed > 2.5) this.gallopLatch = true;
    else if (frontSpeed < 2.05) this.gallopLatch = false;
    this.gallop = damp(this.gallop, this.gallopLatch ? 1 : 0, 9, dt);

    this.stride = strideLength(v, this.hipHeight) * (1 - 0.22 * clamp01(this.crouch));
    this.duty = dutyFactor(v, this.stride);
    this.frequency = v > 0.05 ? v / this.stride : 0;
    this.phase = wrap01(this.phase + this.frequency * dt);
    this.gait = v <= 0.05 ? "stand" : this.gallop > 0.5 ? "gallop" : v > 1.25 ? "trot" : "walk";

    // Footfall order. Walk: each forepaw follows the hind paw on its own side
    // by a quarter stride; that lag grows to a half stride at the trot, where
    // diagonal pairs move together. Gallop: hind pair, then fore pair.
    const trot = smoothstep(0.95, 1.6, v);
    const foreLag = lerp(0.25, 0.5, trot);
    const g = this.gallop;
    this.offsets.HL = 0;
    this.offsets.HR = wrap01(0.5 + phaseDelta(0.5, 0.1) * g);
    this.offsets.FL = wrap01(foreLag + phaseDelta(foreLag, 0.6) * g);
    this.offsets.FR = wrap01(foreLag + 0.5 + phaseDelta(foreLag + 0.5, 0.48) * g);
  }

  // ---- paws ---------------------------------------------------------------------------

  private homeOf(foot: Foot, girdle: Girdle, track: number, out: THREE.Vector3): THREE.Vector3 {
    const heading = this.headingOf(girdle);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    // Left of the heading is (fz, -fx).
    const sit = clamp01(this.sit);
    const lie = clamp01(this.lie);
    // Sitting, the hind paws sit forward of the hips and a little wide; lying, all four tuck in.
    const coil = clamp01(this.coil);
    const lateral = foot.homeX * track * (foot.front ? 1 - 0.1 * lie : 1 + 0.22 * sit + 0.1 * lie + 0.14 * coil);
    // The forepaws go out first in a bow, before the chest comes down.
    const reach = BOW_REACH * smoothstep(0, 0.35, this.bow);
    // Coiled, the hind paws come forward under the hips where they can push, and the forepaws a little ahead.
    // Lying, the forepaws go out in front as far as lays the forearms flat with the elbows on the floor.
    // Sitting, they stand under its breast, which is further forward than its shoulders were.
    // And the hind paws belong under where its hips would be if its back had not given for its stride.
    const along = foot.homeZ + (foot.front ? 0.115 * lie + 0.03 * sit + reach + 0.018 * coil : 0.072 * sit + 0.05 * lie + COIL_GATHER * coil + this.lengthen);
    return out.set(
      girdle.point.x + fz * lateral + fx * along,
      girdle.point.y,
      girdle.point.z - fx * lateral + fz * along,
    );
  }

  private updateFeet(dt: number): void {
    const v = this.strideSpeed;
    const moving = this.frequency > 0;
    // (In a tight turn it needs the room between them, or one leg would be put across the other.)
    const track = lerp(1, NARROW, smoothstep(0.12, 0.7, v) * (1 - smoothstep(0.5, 2, Math.abs(this.turnRate))));
    const halfStance = 0.5 * this.duty * this.stride;
    const reachLimit = halfStance + 0.035;
    const feet = this.feet;
    const padHeight = this.rig.anatomy.landmarks.padHeight;
    this.settleTimer -= dt;
    let swinging = 0;
    let edge = false;

    for (const id of LEG_IDS) {
      const foot = feet[id];
      const girdle = foot.front ? this.front : this.rear;
      const home = this.homeOf(foot, girdle, track, foot.home);
      if (foot.held) continue;
      foot.time += dt;

      if (foot.planted) {
        const partner = feet[(id[0] + (id[1] === "L" ? "R" : "L")) as LegId];
        const stray = Math.hypot(foot.position.x - home.x, foot.position.z - home.z);
        const psi = wrap01(this.phase - this.offsets[id]);
        // Its turn comes round by the clock; but a paw only just put down is not picked straight up again
        // because the clock says so, whatever became of the step before.
        const due = moving && psi >= this.duty && psi < this.duty + (1 - this.duty) * 0.6 && foot.time > SHORT_STEP * this.stanceDuration;
        // A leg at full stretch has finished pushing: it leaves the ground now,
        // whatever the clock says. Look one frame ahead so it never over-stretches.
        const next = vd.set(foot.position.x - girdle.velocity.x * dt, foot.position.y, foot.position.z - girdle.velocity.z * dt);
        const top = this.legTop(foot, girdle, next, foot.weight, ve);
        const run = Math.hypot(next.x - top.x, next.z - top.z);
        const drop = top.y - foot.position.y - padHeight;
        const spent = Math.hypot(run, drop) > this.rig.limbLength[id] * LET_GO || this.rig.reachError[id] > 0.0005;
        const overReached = stray > reachLimit || spent;
        const partnerDown = partner.planted || partner.swing > 0.8 || this.gallop > 0.5 || spent;
        // A paw only just put down is left there a moment; but not one its leg cannot hold there, or the leg would hold the cat down instead.
        if ((due || overReached) && (foot.time > 0.05 || spent) && partnerDown) {
          // A paw that is already where it would be put down stays down.
          const lead = this.leadOf(girdle);
          const need = Math.hypot(foot.position.x - (home.x + lead.x), foot.position.z - (home.z + lead.z));
          const twisted = Math.abs(angleDelta(foot.yaw, this.headingOf(girdle))) > 0.45;
          if (need > 0.018 || twisted || overReached) {
            // With the other one of the pair still in the air, that one is put down as quick as it can be: a cat catches
            // itself. (Not at a gallop, where the two of them are meant to be in the air together.)
            if (this.gallop <= 0.5 && !partner.planted && !partner.held && partner.swing < 1) {
              partner.swingDuration = Math.min(partner.swingDuration, CATCH / (1 - partner.swing));
            }
            // Whenever it leaves the ground, it comes down when its turn to comes round. A leg that ran out
            // of length a little before its time takes that much longer over its swing, and the cat does not
            // fall out of step with itself: which it would, and stay so, if each paw kept its own time.
            const onTime = moving && psi > 0.5 * this.duty;
            const remaining = onTime ? (1 - psi) / this.frequency : this.strayStep(psi);
            this.beginSwing(foot, clamp(remaining, 0.11, 0.4), this.swingHeightFor(foot));
          }
        }
        // Effort across the stance: builds, peaks as the leg drives, falls away.
        const u = clamp01(foot.time / Math.max(0.05, this.stanceDuration));
        // Standing, a leg works as hard as the weight over it: wound up to spring the hind
        // legs are doing most of it, and whichever the hips have swung across to does more.
        const over = foot.front ? 0 : clamp((foot.side * this.hipSway) / 0.012, -1, 1);
        const standing = 0.3 + clamp01(this.coil) * (foot.front ? 0.1 : 0.3 + 0.3 * over);
        foot.load = moving ? 0.35 + 0.65 * Math.sin(Math.PI * Math.pow(u, 0.8)) : standing;
      }

      if (!foot.planted) {
        swinging += 1;
        if (this.advanceSwing(foot, girdle, home, dt)) edge = true;
      }
    }

    // Standing still: tidy the stance one paw at a time.
    if (!moving && swinging === 0 && this.settleTimer <= 0) {
      let worst: Foot | null = null;
      let worstScore = 1;
      // A standing cat's paws are near enough where they belong. Once it is down on its haunches the hind ones are
      // put just so: a hind leg folded up under a cat shows a finger's breadth of difference at the knee, and a cat
      // sat with one knee out and the other tucked in looks as if it had been dropped there.
      const neat = lerp(STRAY, STRAY_FOLDED, smoothstep(0.85, 1, Math.max(clamp01(this.sit), clamp01(this.lie))));
      for (const id of LEG_IDS) {
        const foot = feet[id];
        if (foot.held) continue;
        const stray = Math.hypot(foot.position.x - foot.home.x, foot.position.z - foot.home.z);
        const score = stray / (foot.front ? STRAY : neat) + Math.abs(angleDelta(foot.yaw, this.headingOf(foot.front ? this.front : this.rear))) / 0.5;
        if (score > worstScore) {
          worstScore = score;
          worst = foot;
        }
      }
      if (worst) {
        this.beginSwing(worst, 0.19, 0.02);
        this.settleTimer = 0.24;
      }
    }
    this.atEdge = edge;
  }

  /**
   * Picks a planted paw up and puts it straight down again: a cat treading
   * its hind feet as it settles to spring. Returns false, and does nothing,
   * if the paw is busy or the other one of its pair is off the ground.
   */
  tread(id: LegId, duration = 0.11, height = 0.012): boolean {
    const foot = this.feet[id];
    const partner = this.feet[(id[0] + (id[1] === "L" ? "R" : "L")) as LegId];
    if (this.suspended || foot.held || !foot.planted || !partner.planted) return false;
    this.beginSwing(foot, duration, height);
    // The stance is being fidgeted with on purpose: no tidying it up meanwhile.
    this.settleTimer = Math.max(this.settleTimer, duration + 0.04);
    return true;
  }

  /**
   * Takes back a paw that something else has had hold of and has left in the
   * air: from `from`, where it has got to, it is brought home and put down
   * like any other step.
   */
  bringHome(id: LegId, from: THREE.Vector3, normal: THREE.Vector3, duration = 0.24, height = 0.02): void {
    const foot = this.feet[id];
    foot.held = false;
    foot.position.copy(from);
    foot.normal.copy(normal);
    this.beginSwing(foot, duration, height);
    foot.brought = true;
    foot.landing.y = (foot.front ? this.front : this.rear).point.y;
  }

  /** How far ahead of its home a paw should land so the home passes over it mid-stance. */
  private leadOf(girdle: Girdle): THREE.Vector3 {
    if (this.frequency <= 0) return vc.set(0, 0, 0);
    return vc.copy(girdle.velocity).multiplyScalar(this.duty / (2 * this.frequency));
  }

  /**
   * How one end of the cat will have moved in `time` seconds if it keeps its
   * pace and the cat goes on turning as it is: round an arc. Left in `arc`:
   * how far it goes, and the sine and cosine of how far round it comes.
   * Taken to go straight on, a paw put down in a turn is a hand's breadth
   * from where its leg is by the time it lands.
   */
  private sweep(girdle: Girdle, time: number): void {
    const angle = clamp(this.veer * time, -TURN_AHEAD, TURN_AHEAD);
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    // Along the arc and across it for each m/s: the time and nothing, where the arc is a straight line.
    const turning = Math.abs(angle) > 1e-4;
    const along = turning ? (sin / angle) * time : time;
    const across = turning ? ((1 - cos) / angle) * time : 0;
    const velocity = girdle.velocity;
    arc.x = velocity.x * along + velocity.z * across;
    arc.z = velocity.z * along - velocity.x * across;
    arc.sin = sin;
    arc.cos = cos;
  }

  /** Where a place that goes with one end of the cat, now at (`x`, `z`), will have got to in `time` seconds: carried along and turned about with the cat. */
  private ahead(girdle: Girdle, x: number, z: number, time: number, out: THREE.Vector3): THREE.Vector3 {
    this.sweep(girdle, time);
    const ox = x - girdle.point.x;
    const oz = z - girdle.point.z;
    return out.set(girdle.point.x + arc.x + ox * arc.cos + oz * arc.sin, 0, girdle.point.z + arc.z + oz * arc.cos - ox * arc.sin);
  }

  /** The other way about: where beside the cat as it is now the place is that will be at (`x`, `z`) in `time` seconds. */
  private back(girdle: Girdle, x: number, z: number, time: number, out: THREE.Vector3): THREE.Vector3 {
    this.sweep(girdle, time);
    const ox = x - girdle.point.x - arc.x;
    const oz = z - girdle.point.z - arc.z;
    return out.set(girdle.point.x + ox * arc.cos - oz * arc.sin, 0, girdle.point.z + oz * arc.cos + ox * arc.sin);
  }

  /**
   * Where the top of a leg is, its shoulder or its hip, with its paw at
   * `paw` and carrying `weight`, as near as can be told before the body is posed: that end of the
   * cat where it has got to, leant and carried forward or back as it was a
   * moment ago, and turned and tipped as it last was.
   */
  private legTop(foot: Foot, girdle: Girdle, paw: THREE.Vector3, weight: number, out: THREE.Vector3): THREE.Vector3 {
    const pose = this.rig.pose;
    const rear = girdle === this.rear;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const aside = girdle.shift + (rear ? this.hipSway : 0);
    const surge = this.surge.value;
    vf.set(girdle.point.x + fz * aside + fx * surge, girdle.top, girdle.point.z - fx * aside + fz * surge);
    return this.rig.limbTop(foot.id, vf, rear ? pose.pelvisRotation : pose.chestRotation, paw, weight, out);
  }

  /**
   * Brings the place a paw in the air is to come down within reach of where
   * the top of its leg will be in `time` seconds. True if it had to be moved.
   * How far up that end of the cat is counts from the ground it is over, not
   * from the place the paw is going: on its way down a step a cat comes down
   * after its paw.
   */
  private withinReach(foot: Foot, girdle: Girdle, time: number): boolean {
    // All of it is reckoned beside the cat as it is now: where the paw will be from the cat is what its leg has to reach.
    const paw = this.back(girdle, foot.landing.x, foot.landing.z, time, vd);
    paw.y = girdle.point.y;
    const top = this.legTop(foot, girdle, paw, 1, ve);
    const drop = top.y - girdle.point.y - this.rig.anatomy.landmarks.padHeight;
    const reach = this.rig.limbLength[foot.id] * LAND_WITHIN;
    const most = Math.sqrt(Math.max(0.0009, reach * reach - drop * drop));
    const dx = paw.x - top.x;
    const dz = paw.z - top.z;
    const off = Math.hypot(dx, dz);
    if (off <= most) return false;
    const then = this.ahead(girdle, top.x + (dx / off) * most, top.z + (dz / off) * most, time, vd);
    foot.landing.x = then.x;
    foot.landing.z = then.z;
    return true;
  }

  private swingHeightFor(foot: Foot): number {
    const pace = clamp01(this.strideSpeed / 2);
    const height = lerp(0.026, 0.048, pace) + this.gallop * 0.03 + clamp01(this.crouch) * 0.012;
    // Hind paws skim: the hock folds and the foot is carried through low.
    return foot.front ? height : height * 0.58;
  }

  private beginSwing(foot: Foot, duration: number, height: number): void {
    foot.planted = false;
    foot.brought = false;
    foot.swing = 0;
    foot.time = 0;
    foot.lift.copy(foot.position);
    foot.liftNormal.copy(foot.normal);
    foot.liftYaw = foot.yaw;
    foot.landing.copy(foot.position);
    foot.landingNormal.copy(foot.normal);
    foot.landingValid = true;
    foot.swingDuration = duration;
    foot.swingHeight = height;
    foot.load = 0;
  }

  /**
   * The ground a paw of one end of the cat would come down on at (x, z),
   * left in `sample`, for a cat standing at the height `reference`; false if
   * there is none.
   *
   * Somewhere higher than the cat stands only counts if there is room over
   * it for the rest of the cat. The body goes where its paws take it, so a
   * paw put up on the shelf under a coffee table would take the cat in under
   * the table top after it, into a gap it does not fit and cannot get out
   * of. A paw that finds no room up there goes down on the floor below.
   */
  private footing(x: number, z: number, reference: number, girdle: Girdle, time: number): boolean {
    const environment = this.environment;
    if (!environment.sampleGround(x, z, reference + STEP_UP, reference - MAX_STEP_DOWN, sample)) return false;
    if (sample.y > reference + LEVEL) {
      if (environment.headroom(x, sample.y + 0.01, z, HEADROOM) >= HEADROOM - 0.011) return true;
      if (!environment.sampleGround(x, z, reference + LEVEL, reference - MAX_STEP_DOWN, sample)) return false;
    }
    if (sample.y >= reference - DEEP) return true;
    // A long way down: only if that is where the end of the cat this paw belongs to is going as well, which is
    // where it will have got to `time` seconds from now; and only if there is the room for it there that it
    // would have to find to be let go there at all. An end of the cat pulled up at a drop is still slowing
    // for a moment after, and by its speed alone is on its way out over whatever is beside the drop.
    const velocity = girdle.velocity;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed < 1e-3) return false;
    const bodyX = girdle.point.x + velocity.x * time;
    const bodyZ = girdle.point.z + velocity.z * time;
    const ux = (velocity.x / speed) * ROOM;
    const uz = (velocity.z / speed) * ROOM;
    return this.same(bodyX, bodyZ) && this.same(bodyX + ux, bodyZ + uz) && this.same(bodyX + uz * 0.75, bodyZ - ux * 0.75) && this.same(bodyX - uz * 0.75, bodyZ + ux * 0.75);
  }

  /** Whether there is ground at (x, z) too, at about the height of what was just found and left in `sample`: no further down, and not a wall. */
  private same(x: number, z: number): boolean {
    return this.environment.sampleGround(x, z, sample.y + DEEP, sample.y - DEEP, beyond);
  }

  /**
   * How long the swing of a paw picked up out of its turn takes: as long as
   * any other, drawn out or hurried by as much as will pass for a step, so
   * that it lands nearer to when it should. Every such step taken at the
   * usual length, a pair of legs once thrown out of time (by a sharp turn,
   * say) would go on out of time with the rest of the cat for good.
   */
  private strayStep(psi: number): number {
    const usual = (1 - this.duty) / Math.max(this.frequency, 2.4);
    if (this.frequency <= 0) return usual;
    const late = phaseDelta(wrap01(psi + usual * this.frequency), 0) / this.frequency;
    return usual + clamp(late, -usual * 0.35, usual * 0.5);
  }

  /**
   * Half the time a paw will be down for, if it lands in `remaining` seconds.
   * One that lands when the clock says it should is down for a whole stance.
   * One that had to be picked up out of turn lands out of turn as well, and
   * is only down until its next turn comes round: put down for a whole
   * stance, its leg would run out of length at the wrong moment again, and
   * the cat would never get back into step.
   */
  private halfStance(foot: Foot, remaining: number): number {
    if (this.frequency <= 0) return 0;
    const lands = wrap01(this.phase - this.offsets[foot.id] + remaining * this.frequency);
    const left = lands < this.duty ? this.duty - lands : this.duty + 1 - lands;
    return clamp(left, SHORT_STEP * this.duty, this.duty * 1.15) / (2 * this.frequency);
  }

  /** Moves a swinging paw along its arc. Returns true if it has nowhere to land. */
  private advanceSwing(foot: Foot, girdle: Girdle, home: THREE.Vector3, dt: number): boolean {
    foot.swing = Math.min(1, foot.swing + dt / foot.swingDuration);
    const s = foot.swing;
    const remaining = (1 - s) * foot.swingDuration;

    // Keep re-aiming until late in the swing, then commit.
    const aiming = s < 0.82;
    if (aiming) {
      // At where its home will have got to half-way through the stance to come.
      const target = this.ahead(girdle, home.x, home.z, remaining + this.halfStance(foot, remaining), vd);
      const blend = foot.time <= dt * 1.5 ? 1 : 1 - Math.exp(-22 * dt);
      foot.landing.x += (target.x - foot.landing.x) * blend;
      foot.landing.z += (target.z - foot.landing.z) * blend;
    }
    // Committed or not, it is put down where its leg will reach: a cat that pulls up or turns after
    // a paw has left the ground takes the paw with it.
    if (this.withinReach(foot, girdle, remaining) || aiming) {
      const reference = girdle.point.y;
      // This end of the cat is judged by where it will have got to a moment after the paw is down.
      const follow = remaining + FOLLOW;
      let found = this.footing(foot.landing.x, foot.landing.z, reference, girdle, follow);
      if (!found) {
        // Nothing to stand on there: it is over the edge of what the cat is on. A paw is not put down on air.
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        const ox = foot.landing.x - girdle.point.x;
        const oz = foot.landing.z - girdle.point.z;
        const across = ox * fz - oz * fx;
        const along = ox * fx + oz * fz;
        for (const [side, forward] of NEARER) {
          const x = girdle.point.x + fz * across * side + fx * along * forward;
          const z = girdle.point.z - fx * across * side + fz * along * forward;
          if (!this.footing(x, z, reference, girdle, follow)) continue;
          foot.landing.x = x;
          foot.landing.z = z;
          found = true;
          break;
        }
      }
      if (found) {
        foot.landing.y = sample.y;
        foot.landingNormal.copy(sample.normal);
        foot.landingValid = true;
      } else {
        foot.landing.y = reference;
        foot.landingNormal.set(0, 1, 0);
        foot.landingValid = false;
      }
    }

    const e = s * s * (3 - 2 * s);
    const early = Math.pow(s, 0.75);
    const arc = 4 * early * (1 - early);
    const rise = Math.max(0, foot.landing.y - foot.lift.y);
    foot.position.set(
      lerp(foot.lift.x, foot.landing.x, e),
      lerp(foot.lift.y, foot.landing.y, e) + (foot.swingHeight + rise * 0.4) * arc,
      lerp(foot.lift.z, foot.landing.z, e),
    );
    foot.normal.copy(foot.liftNormal).lerp(foot.landingNormal, e).normalize();
    // It is put down pointing the way its end of the cat will be facing with the paw under it, and not the way it faces now.
    const facing = this.headingOf(girdle) + clamp(this.veer * (remaining + 0.4 * this.stanceDuration), -TOE_IN, TOE_IN) * (this.frequency > 0 ? 1 : 0);
    foot.yaw = foot.liftYaw + angleDelta(foot.liftYaw, facing) * e;
    const fold = foot.front ? 0.5 + 0.4 * clamp01(this.strideSpeed / 2.5) : 0.55;
    foot.flex = Math.pow(arc, 0.8) * fold;
    foot.droop = Math.sin(Math.PI * s) * (1 - 0.5 * s);

    if (s >= 1) {
      foot.position.copy(foot.landing);
      foot.normal.copy(foot.landingNormal);
      foot.yaw = facing;
      foot.planted = true;
      foot.time = 0;
      foot.flex = 0;
      foot.droop = 0;
      const impact = (2 * foot.swingHeight) / foot.swingDuration + this.strideSpeed * 0.25;
      this.onFootfall?.(foot, impact);
    }
    return !foot.landingValid;
  }

  // ---- body from paws -------------------------------------------------------------

  private updateGirdles(dt: number): void {
    const feet = this.feet;
    const v = this.strideSpeed;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const trot = smoothstep(0.95, 1.6, v);
    const moving = this.frequency > 0 ? 1 : 0;
    // A moving cat carries itself lower than a standing one, on legs with some bend in them: that is where
    // the length comes from to reach out in front and push off behind.
    const carriage = this.posture() - moving * lerp(0.06, 0.07, trot);
    const padHeight = this.rig.anatomy.landmarks.padHeight;
    const lean = clamp(this.turnRate * v * 0.05, -0.22, 0.22);
    const sit = clamp01(this.sit);
    const lie = clamp01(this.lie);
    const rearing = clamp01(this.rearUp);
    const bowed = this.bowed();
    const coil = clamp01(this.coil);
    // How hard it is being pushed along, felt a moment late; and what its body does about that.
    const forward = this.front.velocity.x * fx + this.front.velocity.z * fz;
    this.push = damp(this.push, clamp((forward - this.forwardSpeed) / dt, -PUSH_MOST, PUSH_MOST), 12, dt);
    this.forwardSpeed = forward;
    this.surge.step(clamp(-this.push * SURGE_GIVE, -SURGE_MOST, SURGE_MOST), 2.6, 0.5, dt);
    this.nod.step(clamp(-this.push * NOD_GIVE, -NOD_MOST, NOD_MOST), 1.9, 0.5, dt);
    // Only a cat up on its legs has them to sink on.
    const sprung = (1 - sit) * (1 - lie);
    // Height of each girdle joint above its paws for the posture asked for.
    const stance = (girdle: Girdle): number => {
      const standing = lerp(girdle.rest * carriage, girdle === this.front ? COIL_CHEST : COIL_PELVIS, coil);
      if (girdle === this.front) {
        return lerp(lerp(lerp(standing, BOW_CHEST, bowed), girdle.rest * 0.985, sit), SPHINX_CHEST, lie) + rearing * REAR_CHEST + this.heave.front + this.push * SQUAT_FRONT * sprung;
      }
      return lerp(lerp(standing + bowed * 0.012, SIT_PELVIS, sit), LIE_PELVIS, lie) - rearing * REAR_PELVIS + this.heave.rear - this.push * SQUAT_REAR * sprung;
    };

    const solve = (girdle: Girdle, left: Foot, right: Foot, yawGain: number): void => {
      const heading = this.headingOf(girdle);
      const hx = Math.sin(heading);
      const hz = Math.cos(heading);
      const sl = left.support();
      const sr = right.support();
      const wl = left.planted ? 1 : 0.45;
      const wr = right.planted ? 1 : 0.45;
      let support = (sl * wl + sr * wr) / (wl + wr);
      // Lying down it is not its paws it is on but its chest and its haunches, and its paws may be up on something in front of it.
      const down = girdle === this.front ? lie : Math.max(lie, sit);
      if (down > 0.01 && this.environment.sampleGround(girdle.point.x, girdle.point.z, support + 0.06, support - 0.14, sample)) support = lerp(support, sample.y, down);
      girdle.point.y = damp(girdle.point.y, support, 30, dt);
      girdle.raised = this.surface(girdle);

      // Over something higher than its paws are on, it does not go down into it to get nearer them: the least it can do is lie on it.
      const least = girdle.raised ? girdle.point.y + (girdle === this.front ? SPHINX_CHEST : LIE_PELVIS) : -Infinity;
      girdle.height.step(Math.max(least, support + stance(girdle)), lerp(4.2, 6.5, clamp01(v / 3)), 0.85, dt);
      const up = passing(left);
      const over = passing(right);
      girdle.bounce = this.strideBounce(girdle, up + over, trot);

      // Never stand taller than the planted legs can reach. A paw held up (on a post, scratching it) is not one to stand on.
      for (const foot of [left, right]) {
        if (!foot.planted || foot.held) continue;
        const reach = this.rig.limbLength[foot.id] * LAND_WITHIN;
        const top = this.legTop(foot, girdle, foot.position, foot.weight, ve);
        const run = Math.hypot(foot.position.x - top.x, foot.position.z - top.z);
        const rise = Math.sqrt(Math.max(0.0004, reach * reach - run * run));
        const ceiling = foot.position.y + padHeight + rise - (top.y - girdle.top);
        if (girdle.top > ceiling) {
          girdle.height.value = ceiling - girdle.bounce;
          girdle.height.velocity = Math.min(girdle.height.velocity, 0);
        }
      }
      // A paw that cannot be reached from on top of what the cat is over is a paw that will be picked up and put somewhere else.
      if (girdle.top < least) {
        girdle.height.value = least - girdle.bounce;
        girdle.height.velocity = Math.max(girdle.height.velocity, 0);
      }

      const zl = (left.position.x - girdle.point.x) * hx + (left.position.z - girdle.point.z) * hz - left.homeZ;
      const zr = (right.position.x - girdle.point.x) * hx + (right.position.z - girdle.point.z) * hz - right.homeZ;
      const width = Math.abs(left.homeX) + Math.abs(right.homeX);
      // Flat out, its back has to keep up with its legs.
      girdle.feetForward = damp(girdle.feetForward, (zl + zr) / 2, lerp(16, 60, this.gallop), dt);
      // The girdle turns to follow its paws: the side whose paw is ahead leads.
      girdle.yawOffset = damp(girdle.yawOffset, -Math.atan2(zl - zr, width) * yawGain, 14, dt);
      // The side whose paw is in the air has nothing under it, and drops a little.
      const drop = (up - over) * 0.04 * (1 - this.gallop);
      girdle.roll = damp(girdle.roll, Math.atan2(sl - sr, width) * 0.75 - drop - lean, 16, dt);
      // It leans out over whichever paw of the pair it is standing on, furthest as the other one passes it.
      const shift = (over - up) * (girdle === this.front ? SHIFT_FRONT : SHIFT_REAR) * (1 - trot);
      girdle.shift = damp(girdle.shift, shift, 24, dt);
      // And that paw has the other one's share of the cat to carry, most of all as the other passes it in the air.
      for (const [foot, other] of [[left, right], [right, left]] as const) {
        const share = foot.planted || foot.held ? 1 + (other.planted || other.held ? 0 : Math.sin(Math.PI * other.swing) * (1 - this.gallop)) : 0;
        foot.weight = damp(foot.weight, share, 24, dt);
      }
    };
    solve(this.front, feet.FL, feet.FR, TURN_FRONT);
    solve(this.rear, feet.HL, feet.HR, TURN_REAR);

    // Its back is as long as the posture it is in makes it, and gives for where its paws are.
    const posture = 1 - 0.05 * clamp01(this.crouch) - 0.3285 * sit - 0.027 * lie - REAR_SHORTEN * rearing - 0.07 * bowed - 0.0506 * coil - ARCH_GATHER * clamp01(this.arch);
    this.length.step(this.restLength * posture, 7, 0.9, dt);
    this.lengthen = damp(this.lengthen, this.spineGive(), 60, dt);

    const rise = (this.front.top - this.front.rest) - (this.rear.top - this.rear.rest);
    this.pitch = Math.atan2(rise, this.length.value + this.lengthen);
  }

  /**
   * The rise and fall of one end of the cat for where the two paws of that
   * end are in their stride: `aloft` is how far through the air they are
   * between them, nothing with both down and 2 with both passing under it at
   * once, which they only do at a gallop.
   */
  private strideBounce(girdle: Girdle, aloft: number, trot: number): number {
    return lerp(lerp(VAULT, -SINK, trot) * Math.min(aloft, 1), (girdle === this.front ? BOUND_FRONT : BOUND_REAR) * (aloft - 1), this.gallop);
  }

  /**
   * How much longer than its posture makes it the cat's back is for where
   * its paws are, metres. The hind paws are taken from where its hips would
   * be if its back gave nothing, so that what the back does about its paws
   * does not come round and change the question.
   */
  private spineGive(): number {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const front = this.front.point;
    let span = 0;
    for (const id of LEG_IDS) {
      const foot = this.feet[id];
      const along = (foot.position.x - front.x) * fx + (foot.position.z - front.z) * fz + (foot.front ? 0 : this.length.value);
      span += (along - foot.homeZ) * (foot.front ? 0.5 : -0.5);
    }
    return eased(SPINE_GIVE * span, SPINE_SHORTEST * this.restLength, SPINE_LONGEST * this.restLength) * (1 - this.bowed());
  }

  private writePose(dt: number): void {
    const pose = this.rig.pose;
    const front = this.front;
    const rear = this.rear;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const flex = lerp(0.3, 1, this.gallop);

    const surge = this.surge.value;
    pose.chestPosition.set(front.point.x + fz * front.shift + fx * surge, front.top, front.point.z - fx * front.shift + fz * surge);
    const sway = rear.shift + this.hipSway;
    pose.pelvisPosition.set(rear.point.x + fz * sway + fx * surge, rear.top, rear.point.z - fx * sway + fz * surge);
    // Paws under the body tuck the pelvis and arch the back; paws out behind hollow it.
    const tuck = clamp(rear.feetForward / 0.11, -1, 1) * 0.42 * flex;
    const dip = clamp(front.feetForward / 0.11, -1, 1) * 0.2 * flex;
    // Sitting, the pelvis rocks back onto the haunches further than the spine alone would take it.
    const haunch = clamp01(this.sit) * 0.42 - clamp01(this.lie) * 0.05;
    // In a bow the back hollows: the rump tips up further than the slope of the spine, and the ribs lie flatter.
    // An arch is the same thing the other way up.
    const hollow = this.bowed() * 0.14 - clamp(this.arch, -1, 1) * ARCH_BEND;
    pose.pelvisRotation.setFromEuler(euler.set(-(this.pitch + tuck + haunch - hollow), this.headingOf(rear) + rear.yawOffset - this.hipSway * 9, rear.roll));
    // Sitting, the ribs are tipped up further than the line from hips to shoulders: a sitting cat's breast faces
    // forwards over its forepaws, and the bend that takes up is in the small of its back.
    const upright = clamp01(this.sit) * SIT_UP;
    pose.chestRotation.setFromEuler(euler.set(-(this.pitch + dip + hollow + upright), this.headingOf(front) + front.yawOffset, front.roll));

    for (const id of LEG_IDS) {
      const foot = this.feet[id];
      if (foot.held) continue;
      const target = pose.legs[id];
      target.position.copy(foot.position);
      target.normal.copy(foot.normal);
      target.yaw = foot.yaw;
      target.flex = foot.flex;
      target.droop = foot.droop;
      target.overhead = 0;
      target.weight = foot.weight;
      // Hocks on the floor when sitting or lying, and wrists too when lying, but not while the paw is being moved.
      target.heel = (foot.front ? clamp01(this.lie) : Math.max(clamp01(this.sit), clamp01(this.lie))) * (foot.planted ? 1 : 1 - Math.sin(Math.PI * foot.swing));
    }

    // ---- head: steady, level, and looking somewhere ------------------------------
    const crouch = clamp01(this.crouch);
    const chestYaw = this.headingOf(front) + front.yawOffset * HEAD_SWING;
    let wantYaw = 0;
    let wantPitch = -0.05 - crouch * 0.06 + this.gallop * 0.05;
    if (this.lookAt) {
      const dx = this.lookAt.x - pose.headPosition.x;
      const dy = this.lookAt.y - pose.headPosition.y;
      const dz = this.lookAt.z - pose.headPosition.z;
      wantYaw = clamp(angleDelta(chestYaw, Math.atan2(dx, dz)), -1.35, 1.35);
      wantPitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.9);
    } else if (this.speed > 0.05) {
      // Look into the turn.
      wantYaw = clamp(angleDelta(chestYaw, this.moveYaw) * 0.7 + this.turnRate * 0.12, -0.8, 0.8);
    }
    const blend = dt > 0 ? 1 - Math.exp(-9 * dt) : 1;
    this.lookYaw += (wantYaw + this.headYaw - this.lookYaw) * blend;
    this.lookPitch += (wantPitch + this.headPitch - this.lookPitch) * blend;

    const hx = this.headOffset.x + Math.sin(this.lookYaw) * 0.02;
    // Sat up, its head is over its forepaws and not out in front of them.
    const sat = clamp01(this.sit);
    const reared = clamp01(this.rearUp);
    // Going somewhere at its own pace with nothing to look at, it carries its head low.
    const ambling = smoothstep(0.2, 0.7, this.strideSpeed) * (1 - smoothstep(1.1, 1.9, this.strideSpeed)) * (this.lookAt ? 0.35 : 1) * (1 - crouch);
    this.amble = dt > 0 ? damp(this.amble, ambling, 3, dt) : ambling;
    const hy = this.headRest.y - this.amble * WALK_LOW - crouch * 0.03 - this.gallop * 0.018 + this.headOffset.y + Math.sin(this.lookPitch) * 0.02 + sat * SIT_HEAD_UP + reared * REAR_HEAD_UP;
    const hz = this.headRest.z + this.amble * WALK_OUT + crouch * 0.012 + this.gallop * 0.008 + this.headOffset.z - (1 - Math.cos(this.lookYaw)) * 0.025 - sat * SIT_HEAD_BACK - reared * REAR_HEAD_BACK;
    const cy = Math.sin(chestYaw);
    const cz = Math.cos(chestYaw);
    // The body's pitch carries the neck with it.
    const carried = pose.chestPosition.y + hy + Math.sin(this.pitch) * this.headRest.z;
    this.headY = dt > 0 ? damp(this.headY, carried, 11, dt) : carried;
    // It goes where the shoulders are going, and not from side to side with them on the way; and it is
    // later still than they are to hear of a change of pace.
    const headSway = front.shift * HEAD_SWAY;
    const headSurge = surge + this.nod.value;
    pose.headPosition.set(
      front.point.x + fz * headSway + fx * headSurge + cz * hx + cy * hz,
      this.headY,
      front.point.z - fx * headSway + fz * headSurge - cy * hx + cz * hz,
    );
    pose.headRotation.setFromEuler(euler.set(-this.lookPitch, chestYaw + this.lookYaw, front.roll * HEAD_ROLL + this.headRoll));
  }

  /**
   * Keeps the head out of whatever is there, wherever the pose has put it:
   * said once everything that has a say in the pose has had it. What is under its chin (the rim of its bed) it lifts its chin
   * onto. From what is in front of its face it turns its face aside, and
   * what that does not do is done by drawing its neck in.
   */
  clearHead(dt: number): void {
    const environment = this.environment;
    const head = this.rig.pose.headPosition;
    const rotation = this.rig.pose.headRotation;
    const wanted = headWanted.copy(rotation);
    const turned = (aside: number): void => {
      rotation.setFromAxisAngle(UP, aside).multiply(wanted);
    };
    turned(this.aside);

    let lift = 0;
    for (const part of [MUZZLE, BROW]) {
      const at = va.set(0, part.up, part.out).applyQuaternion(rotation).add(head);
      if (environment.sampleGround(at.x, at.z, at.y + CHIN_UP, at.y - 0.1, sample)) lift = Math.max(lift, sample.y + part.radius - at.y);
    }
    lift = Math.min(lift, CHIN_UP);
    this.chin = dt > 0 ? damp(this.chin, lift, lift > this.chin ? 22 : 7, dt) : lift;
    head.y += this.chin;

    // From the root of the neck, which the shoulders keep clear, out to the brow and to the muzzle: how much of that is in something?
    const root = vb.copy(this.rig.pose.chestPosition);
    root.y += 0.02;
    const into = (): number => {
      let deepest = 0;
      for (const part of [MUZZLE, BROW]) {
        const at = va.set(0, part.up, part.out).applyQuaternion(rotation).add(head);
        const clear = environment.sweep(root, at, part.radius);
        if (clear < 1) deepest = Math.max(deepest, (1 - clear) * at.distanceTo(root));
      }
      return deepest;
    };
    let aside = 0;
    if (this.aside !== 0) turned(0);
    const ahead = into();
    if (ahead > 0.002) {
      let least = Infinity;
      for (const way of ASIDE) {
        turned(way);
        // Whichever way it has begun to turn it goes on turning, unless the other is a good deal better.
        const cost = (way === 0 ? ahead : into()) + ASIDE_COST * Math.abs(way) + (way * this.aside < 0 ? 0.02 : 0);
        if (cost < least - 1e-4) {
          least = cost;
          aside = way;
        }
      }
    }
    this.aside = dt > 0 ? damp(this.aside, aside, 9, dt) : aside;
    if (Math.abs(this.aside) < 1e-3 && aside === 0) this.aside = 0;
    turned(this.aside);
    const deep = this.aside === 0 && aside === 0 ? ahead : into();
    // (Quickly, but not in no time: a head that is somewhere else the next instant is worse than one with its nose in a cushion.)
    this.neckIn = dt > 0 ? damp(this.neckIn, Math.min(NECK_IN, deep), deep > this.neckIn ? 20 : 6, dt) : Math.min(NECK_IN, deep);
    if (this.neckIn > 1e-4) {
      // Back towards the shoulders, and up a little: that is the way a neck folds.
      const back = vc.subVectors(root, head);
      back.y = 0;
      const far = back.length();
      if (far > 1e-4) head.addScaledVector(back, Math.min(this.neckIn, far * 0.9) / far);
      head.y += this.neckIn * 0.3;
    }
  }
}
