import * as THREE from "three";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import { DIGITS, END_JOINT, FINGERS, Fingers, HAND_SHAPES, THUMB_JOINTS, type Digit, type HandMarks } from "./hand";
import { SIDES, type HumanAnatomy, type Side } from "./human-anatomy";

/**
 * Poses the human's skeleton from a short description: where the hips are
 * and how they are turned, how the back is bent, where the head is looking,
 * where each foot and hand should be, which way each hand is to face and
 * what shape it is folded into. Legs and arms are solved for; a forearm and
 * a wrist turn the hand as far as they will go, and the fingers are bent
 * joint by joint. It can also be asked where a shoulder, the chest or the
 * head would be for a trunk held some other way, without holding it so.
 */

export class FootGoal {
  /** The ankle, in the world. */
  readonly position = new THREE.Vector3();
  /** Toes down is positive, radians. */
  pitch = 0;
  /** Turn-out relative to the body's heading. */
  yaw = 0;
}

export class HumanPose {
  /** The pelvis joint, in the world. */
  readonly pelvis = new THREE.Vector3(0, 0.93, 0);
  /** Heading, radians about +Y. */
  yaw = 0;
  /** Hips tipped forwards (positive) or back. */
  pitch = 0;
  roll = 0;
  /** Forward curl of the back, radians from hips to shoulders. */
  bend = 0;
  /** Shoulders turned relative to the hips. */
  twist = 0;
  /** Leaning to the left (positive) or right. */
  side = 0;
  headYaw = 0;
  /** Looking down is positive. */
  headPitch = 0;
  headRoll = 0;
  readonly feet: Record<Side, FootGoal> = { L: new FootGoal(), R: new FootGoal() };
  /** The wrists, in the world. */
  readonly hands: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  /** How far the elbows are carried away from the ribs, 0..1. */
  elbowOut = 0.3;
  /** How far the elbows hang under the hands instead of trailing behind them, 0..1: a forearm held upright. */
  elbowDown = 0;
  /**
   * How each hand is to be turned, in the world (see the rig's `layHand` and
   * `turnHand`), and how far it is: 0 leaves it in line with the forearm, 1
   * turns it all the way, or as far as a forearm and a wrist will go.
   */
  readonly handGoal: Record<Side, THREE.Quaternion> = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  readonly handTurn: Record<Side, number> = { L: 0, R: 0 };
  /** The shape each hand is in. */
  readonly fingers: Record<Side, Fingers> = { L: new Fingers(HAND_SHAPES.relaxed), R: new Fingers(HAND_SHAPES.relaxed) };

  copy(other: HumanPose): this {
    this.pelvis.copy(other.pelvis);
    this.yaw = other.yaw;
    this.pitch = other.pitch;
    this.roll = other.roll;
    this.bend = other.bend;
    this.twist = other.twist;
    this.side = other.side;
    this.headYaw = other.headYaw;
    this.headPitch = other.headPitch;
    this.headRoll = other.headRoll;
    this.elbowOut = other.elbowOut;
    this.elbowDown = other.elbowDown;
    for (const s of SIDES) {
      this.handTurn[s] = other.handTurn[s];
      this.handGoal[s].copy(other.handGoal[s]);
      this.fingers[s].copy(other.fingers[s]);
      this.feet[s].position.copy(other.feet[s].position);
      this.feet[s].pitch = other.feet[s].pitch;
      this.feet[s].yaw = other.feet[s].yaw;
      this.hands[s].copy(other.hands[s]);
    }
    return this;
  }

  /** Moves this pose a fraction `t` of the way to `other`. Headings take the short way round. */
  blend(other: HumanPose, t: number): this {
    if (t <= 0) return this;
    if (t >= 1) return this.copy(other);
    const mix = (a: number, b: number): number => a + (b - a) * t;
    this.pelvis.lerp(other.pelvis, t);
    let turn = (other.yaw - this.yaw) % (Math.PI * 2);
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    this.yaw += turn * t;
    this.pitch = mix(this.pitch, other.pitch);
    this.roll = mix(this.roll, other.roll);
    this.bend = mix(this.bend, other.bend);
    this.twist = mix(this.twist, other.twist);
    this.side = mix(this.side, other.side);
    this.headYaw = mix(this.headYaw, other.headYaw);
    this.headPitch = mix(this.headPitch, other.headPitch);
    this.headRoll = mix(this.headRoll, other.headRoll);
    this.elbowOut = mix(this.elbowOut, other.elbowOut);
    this.elbowDown = mix(this.elbowDown, other.elbowDown);
    for (const s of SIDES) {
      // A hand that is not being turned has no goal worth blending from.
      if (this.handTurn[s] < 1e-3) this.handGoal[s].copy(other.handGoal[s]);
      else if (other.handTurn[s] >= 1e-3) this.handGoal[s].slerp(other.handGoal[s], t);
      this.handTurn[s] = mix(this.handTurn[s], other.handTurn[s]);
      this.fingers[s].blend(other.fingers[s], t);
      this.feet[s].position.lerp(other.feet[s].position, t);
      this.feet[s].pitch = mix(this.feet[s].pitch, other.feet[s].pitch);
      this.feet[s].yaw = mix(this.feet[s].yaw, other.feet[s].yaw);
      this.hands[s].lerp(other.hands[s], t);
    }
    return this;
  }
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** From the joint the head turns on to the middle of it, face and all, metres. */
const HEAD_MIDDLE = new THREE.Vector3(0, 0.09, 0.03);
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();

/** How far a wrist bends, radians; and how far a forearm turns a hand over, either way from how it hangs. */
const WRIST_LIMIT = 1.25;
const FOREARM_LIMIT = 1.6;
const frame = new THREE.Matrix4();
const across = new THREE.Vector3();
const twist = new THREE.Quaternion();
const swing = new THREE.Quaternion();

/** Shortens a turn to at most `limit` radians, about the axis it was already about. */
function limitTurn(turn: THREE.Quaternion, limit: number): THREE.Quaternion {
  if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  const angle = 2 * Math.acos(Math.min(1, turn.w));
  if (angle <= limit) return turn;
  const s = Math.sin(limit / 2) / Math.max(1e-9, Math.sin(angle / 2));
  return turn.set(turn.x * s, turn.y * s, turn.z * s, Math.cos(limit / 2));
}

/** One finger, or the thumb, as the rig holds it: its bones, and what they turn about. */
interface DigitRig {
  readonly bones: readonly [THREE.Bone, THREE.Bone, THREE.Bone];
  readonly fold: THREE.Vector3;
  readonly fan: THREE.Vector3;
  readonly splay: number;
  /** The middle of the tip, from the last of its joints. */
  readonly tip: THREE.Vector3;
  readonly pad: number;
}

/** The turn that takes the axes x, y, z to: the way a palm faces, across the hand, and along the fingers. */
function handFrame(out: THREE.Quaternion, palm: THREE.Vector3, fingers: THREE.Vector3): THREE.Quaternion {
  across.crossVectors(fingers, palm);
  return out.setFromRotationMatrix(frame.makeBasis(palm, across, fingers));
}

/** Finds the middle joint of a two-bone limb reaching from `root` towards `target`, bending towards `pole`. */
function solveTwoBone(root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, first: number, second: number, out: THREE.Vector3): THREE.Vector3 {
  const direction = va.subVectors(target, root);
  const wanted = direction.length();
  if (wanted < 1e-6) direction.set(0, -1, 0);
  else direction.multiplyScalar(1 / wanted);
  const reach = Math.min(Math.max(wanted, Math.abs(first - second) + 1e-3), (first + second) * 0.999);
  const along = (first * first - second * second + reach * reach) / (2 * reach);
  const out2 = Math.sqrt(Math.max(0, first * first - along * along));
  const sideways = vb.copy(pole).addScaledVector(direction, -pole.dot(direction));
  if (sideways.lengthSq() < 1e-8) sideways.set(0, 0, 1).addScaledVector(direction, -direction.z);
  sideways.normalize();
  return out.copy(root).addScaledVector(direction, along).addScaledVector(sideways, out2);
}

export class HumanRig {
  readonly pose = new HumanPose();
  /** Where the joints ended up, for anything that wants to hang off them. */
  readonly wrist: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  readonly headPosition = new THREE.Vector3();
  readonly headRotation = new THREE.Quaternion();
  readonly chestRotation = new THREE.Quaternion();
  readonly handRotation: Record<Side, THREE.Quaternion> = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  /** Where each shoulder joint ended up; and each hip and knee. */
  readonly shoulder: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  readonly hip: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  readonly knee: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  /** The longest reach from a shoulder to the wrist, metres. */
  readonly armReach: number;

  /** The hand as it was modelled: its turn from the axes the rig lays hands down in. */
  private readonly handRestInverse: Record<Side, THREE.Quaternion>;
  /** From the wrist to the middle of the palm, metres; and from there to the skin of it. */
  readonly palmAlong: number;
  readonly palmDepth: number;
  private readonly digits: Record<Side, Record<Digit, DigitRig>>;
  private readonly oppose: Record<Side, THREE.Vector3>;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly offsets: Record<string, THREE.Vector3> = {};
  private readonly armRest: Record<Side, THREE.Vector3>;
  private readonly thighRest: Record<Side, THREE.Vector3>;
  private readonly shinRest: Record<Side, THREE.Vector3>;
  private readonly lengths: { thigh: number; shin: number; upperArm: number; forearm: number };
  private readonly pelvisRotation = new THREE.Quaternion();
  private readonly spineRotation = new THREE.Quaternion();
  private readonly neckRotation = new THREE.Quaternion();
  private readonly heading = new THREE.Quaternion();

  constructor(readonly skeleton: CreatureSkeleton, anatomy: HumanAnatomy) {
    const names = ["pelvis", "spine", "chest", "neck", "head"];
    for (const s of SIDES) names.push(`upperArm.${s}`, `forearm.${s}`, `hand.${s}`, `thigh.${s}`, `shin.${s}`, `foot.${s}`);
    for (const name of names) this.bones[name] = skeleton.bone(name);
    // Each joint's place relative to the joint it hangs from, at rest.
    const offset = (name: string, parent: string): void => {
      this.offsets[name] = skeleton.rest(name).clone().sub(skeleton.rest(parent));
    };
    offset("spine", "pelvis");
    offset("chest", "spine");
    offset("neck", "chest");
    offset("head", "neck");
    for (const s of SIDES) {
      offset(`upperArm.${s}`, "chest");
      offset(`thigh.${s}`, "pelvis");
    }
    const unit = (from: string, to: string): THREE.Vector3 => skeleton.rest(to).clone().sub(skeleton.rest(from)).normalize();
    this.armRest = { L: unit("upperArm.L", "forearm.L"), R: unit("upperArm.R", "forearm.R") };
    this.thighRest = { L: unit("thigh.L", "shin.L"), R: unit("thigh.R", "shin.R") };
    this.shinRest = { L: unit("shin.L", "foot.L"), R: unit("shin.R", "foot.R") };
    const marks = anatomy.landmarks;
    this.lengths = { thigh: marks.thigh, shin: marks.shin, upperArm: marks.upperArm, forearm: marks.forearm };
    this.armReach = (marks.upperArm + marks.forearm) * 0.985;
    this.palmAlong = Math.hypot(marks.palm.L[0] - marks.wrist.L[0], marks.palm.L[1] - marks.wrist.L[1], marks.palm.L[2] - marks.wrist.L[2]);
    this.palmDepth = marks.hand.L.depth;
    const vector = (v: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]);
    const restOf = (hand: HandMarks): THREE.Quaternion => handFrame(new THREE.Quaternion(), vector(hand.facing), vector(hand.along)).invert();
    this.handRestInverse = { L: restOf(marks.hand.L), R: restOf(marks.hand.R) };
    const digitsOf = (hand: HandMarks): Record<Digit, DigitRig> => {
      const out = {} as Record<Digit, DigitRig>;
      for (const name of DIGITS) {
        const digit = hand.digits[name];
        out[name] = {
          bones: [skeleton.bone(digit.bones[0]), skeleton.bone(digit.bones[1]), skeleton.bone(digit.bones[2])],
          fold: vector(digit.fold),
          fan: vector(digit.fan),
          splay: digit.splay,
          tip: vector(digit.tip).sub(vector(digit.joints[2])),
          pad: digit.pad,
        };
      }
      return out;
    };
    this.digits = { L: digitsOf(marks.hand.L), R: digitsOf(marks.hand.R) };
    this.oppose = { L: vector(marks.hand.L.oppose), R: vector(marks.hand.R.oppose) };
  }

  /**
   * Works out how to lay a hand flat on something. `contact` is where the
   * middle of the palm is to touch it and `facing` the way the palm is to
   * face: into the thing, unit length. The fingers point away from `from`,
   * where the arm is coming from, as nearly as lying flat allows. Writes
   * where that puts the wrist to `wrist`, and how the hand is turned to
   * `turn`: a goal for `pose.handGoal`.
   */
  layHand(side: Side, contact: THREE.Vector3, facing: THREE.Vector3, from: THREE.Vector3, wrist: THREE.Vector3, turn: THREE.Quaternion): THREE.Vector3 {
    const fingers = va.subVectors(contact, from);
    fingers.addScaledVector(facing, -fingers.dot(facing));
    if (fingers.lengthSq() < 1e-8) fingers.set(0, 0, 1).addScaledVector(facing, -facing.z);
    fingers.normalize();
    handFrame(turn, facing, fingers).multiply(this.handRestInverse[side]);
    return wrist.copy(contact).addScaledVector(facing, -this.palmDepth).addScaledVector(fingers, -this.palmAlong);
  }

  /**
   * Works out how a hand is turned when its palm faces `facing`, unit
   * length, and its fingers point along `fingers` as nearly as that allows.
   * Writes it to `turn`: a goal for `pose.handGoal`.
   */
  turnHand(side: Side, facing: THREE.Vector3, fingers: THREE.Vector3, turn: THREE.Quaternion): THREE.Quaternion {
    const along = va.copy(fingers).addScaledVector(facing, -fingers.dot(facing));
    if (along.lengthSq() < 1e-8) along.set(0, 0, 1).addScaledVector(facing, -facing.z);
    along.normalize();
    return handFrame(turn, facing, along).multiply(this.handRestInverse[side]);
  }

  /**
   * Where a shoulder joint would be with the trunk held like this: what
   * `solve` would make of it, without touching the skeleton. For working out
   * how far somebody has to bend to get a hand to something.
   */
  shoulderFor(pelvis: THREE.Vector3, yaw: number, pitch: number, bend: number, turn: number, side: Side, out: THREE.Vector3): THREE.Vector3 {
    const trunk = qc.setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(X, pitch));
    out.copy(this.offset("spine")).applyQuaternion(trunk).add(pelvis);
    trunk.multiply(qa.setFromAxisAngle(Y, turn * 0.35)).multiply(qb.setFromAxisAngle(X, bend * 0.4));
    out.add(va.copy(this.offset("chest")).applyQuaternion(trunk));
    trunk.multiply(qa.setFromAxisAngle(Y, turn * 0.65)).multiply(qb.setFromAxisAngle(X, bend * 0.6));
    return out.add(va.copy(this.offset(`upperArm.${side}`)).applyQuaternion(trunk));
  }

  /**
   * Where the middle of the chest and the middle of the head would be with
   * the trunk held like this, as `shoulderFor` has it for a shoulder: for
   * knowing what bending that way would put them into.
   */
  trunkFor(pelvis: THREE.Vector3, yaw: number, pitch: number, bend: number, chest: THREE.Vector3, head: THREE.Vector3): void {
    const trunk = qc.setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(X, pitch));
    chest.copy(this.offset("spine")).applyQuaternion(trunk).add(pelvis);
    trunk.multiply(qb.setFromAxisAngle(X, bend * 0.4));
    chest.add(va.copy(this.offset("chest")).applyQuaternion(trunk));
    trunk.multiply(qb.setFromAxisAngle(X, bend * 0.6));
    const neck = va.copy(this.offset("neck")).applyQuaternion(trunk);
    head.copy(this.offset("head")).add(HEAD_MIDDLE).applyQuaternion(trunk).add(neck).add(chest);
    chest.addScaledVector(neck, 0.5);
  }

  /** Where the middle of the tip of a finger or thumb has got to, in the world, and how far its skin is from there. */
  fingertip(side: Side, digit: Digit, out: THREE.Vector3): THREE.Vector3 {
    const rig = this.digits[side][digit];
    return out.copy(rig.tip).applyMatrix4(rig.bones[2].matrixWorld);
  }

  /** Where one of the joints of a finger or thumb has got to, in the world: 0 is the knuckle. */
  fingerJoint(side: Side, digit: Digit, joint: 0 | 1 | 2, out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(this.digits[side][digit].bones[joint].matrixWorld);
  }

  /** Folds one hand into the shape the pose asks for. */
  private fold(side: Side): void {
    const shape = this.pose.fingers[side];
    const digits = this.digits[side];
    FINGERS.forEach((name, index) => {
      const digit = digits[name];
      // Back from where it was modelled to side by side, then out again as far as is asked; and folded from there.
      digit.bones[0].quaternion.setFromAxisAngle(digit.fan, digit.splay * (shape.spread - 1)).multiply(qa.setFromAxisAngle(digit.fold, shape.knuckle[index] as number));
      const curl = shape.curl[index] as number;
      digit.bones[1].quaternion.setFromAxisAngle(digit.fold, curl);
      digit.bones[2].quaternion.setFromAxisAngle(digit.fold, curl * END_JOINT);
    });
    const thumb = digits.thumb;
    thumb.bones[0].quaternion
      .setFromAxisAngle(this.oppose[side], shape.thumbAcross)
      .multiply(qa.setFromAxisAngle(thumb.fan, thumb.splay * (1 - shape.thumbOut)));
    thumb.bones[1].quaternion.setFromAxisAngle(thumb.fold, shape.thumbCurl * THUMB_JOINTS[0]);
    thumb.bones[2].quaternion.setFromAxisAngle(thumb.fold, shape.thumbCurl * THUMB_JOINTS[1]);
  }

  private bone(name: string): THREE.Bone {
    return this.bones[name] as THREE.Bone;
  }

  private offset(name: string): THREE.Vector3 {
    return this.offsets[name] as THREE.Vector3;
  }

  /** Writes the pose to the skeleton. */
  solve(): void {
    const pose = this.pose;
    const heading = this.heading.setFromAxisAngle(Y, pose.yaw);
    const pelvis = this.pelvisRotation.copy(heading).multiply(qa.setFromAxisAngle(X, pose.pitch)).multiply(qb.setFromAxisAngle(Z, pose.roll));
    const spine = this.spineRotation
      .copy(pelvis)
      .multiply(qa.setFromAxisAngle(Y, pose.twist * 0.35))
      .multiply(qb.setFromAxisAngle(X, pose.bend * 0.4))
      .multiply(qa.setFromAxisAngle(Z, pose.side * 0.5));
    const chest = this.chestRotation
      .copy(spine)
      .multiply(qa.setFromAxisAngle(Y, pose.twist * 0.65))
      .multiply(qb.setFromAxisAngle(X, pose.bend * 0.6))
      .multiply(qa.setFromAxisAngle(Z, pose.side * 0.5));
    const neck = this.neckRotation
      .copy(chest)
      .multiply(qa.setFromAxisAngle(Y, pose.headYaw * 0.35))
      .multiply(qb.setFromAxisAngle(X, pose.headPitch * 0.35));
    const head = this.headRotation
      .copy(neck)
      .multiply(qa.setFromAxisAngle(Y, pose.headYaw * 0.65))
      .multiply(qb.setFromAxisAngle(X, pose.headPitch * 0.65))
      .multiply(qa.setFromAxisAngle(Z, pose.headRoll));

    const root = this.bone("pelvis");
    root.position.copy(pose.pelvis);
    root.quaternion.copy(pelvis);
    this.bone("spine").quaternion.copy(qa.copy(pelvis).invert()).multiply(spine);
    this.bone("chest").quaternion.copy(qa.copy(spine).invert()).multiply(chest);
    this.bone("neck").quaternion.copy(qa.copy(chest).invert()).multiply(neck);
    this.bone("head").quaternion.copy(qa.copy(neck).invert()).multiply(head);

    const spinePosition = vc.copy(this.offset("spine")).applyQuaternion(pelvis).add(pose.pelvis);
    const chestPosition = vd.copy(this.offset("chest")).applyQuaternion(spine).add(spinePosition);
    this.headPosition.copy(this.offset("neck")).applyQuaternion(chest).add(chestPosition);
    this.headPosition.add(va.copy(this.offset("head")).applyQuaternion(neck));

    const jointA = new THREE.Vector3();
    const middle = new THREE.Vector3();
    const pole = new THREE.Vector3();
    const first = new THREE.Quaternion();
    const second = new THREE.Quaternion();
    const base = new THREE.Quaternion();
    const direction = new THREE.Vector3();
    const rest = new THREE.Vector3();

    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      // ---- leg ---------------------------------------------------------------------
      const foot = pose.feet[s];
      jointA.copy(this.offset(`thigh.${s}`)).applyQuaternion(pelvis).add(pose.pelvis);
      base.setFromAxisAngle(Y, pose.yaw + foot.yaw * 0.5);
      // Knees bend forwards and a touch outwards.
      pole.set(sign * 0.12, 0, 1).applyQuaternion(base);
      solveTwoBone(jointA, foot.position, pole, this.lengths.thigh, this.lengths.shin, middle);
      this.hip[s].copy(jointA);
      this.knee[s].copy(middle);
      direction.subVectors(middle, jointA).normalize();
      first.setFromUnitVectors(rest.copy(this.thighRest[s]).applyQuaternion(base), direction).multiply(base);
      direction.subVectors(foot.position, middle).normalize();
      second.setFromUnitVectors(rest.copy(this.shinRest[s]).applyQuaternion(base), direction).multiply(base);
      this.bone(`thigh.${s}`).quaternion.copy(qa.copy(pelvis).invert()).multiply(first);
      this.bone(`shin.${s}`).quaternion.copy(qa.copy(first).invert()).multiply(second);
      base.setFromAxisAngle(Y, pose.yaw + foot.yaw).multiply(qb.setFromAxisAngle(X, foot.pitch));
      this.bone(`foot.${s}`).quaternion.copy(qa.copy(second).invert()).multiply(base);

      // ---- arm ---------------------------------------------------------------------
      jointA.copy(this.offset(`upperArm.${s}`)).applyQuaternion(chest).add(chestPosition);
      // Elbows point back and out, or straight down when a forearm is held up in front.
      pole.set(sign * (0.25 + pose.elbowOut * 1.6), -0.35 - pose.elbowDown * 3, -1).applyQuaternion(chest);
      const target = pose.hands[s];
      solveTwoBone(jointA, target, pole, this.lengths.upperArm, this.lengths.forearm, middle);
      direction.subVectors(middle, jointA).normalize();
      first.setFromUnitVectors(rest.copy(this.armRest[s]).applyQuaternion(chest), direction).multiply(chest);
      direction.subVectors(target, middle).normalize();
      second.setFromUnitVectors(rest.copy(this.armRest[s]).applyQuaternion(chest), direction).multiply(chest);
      this.bone(`upperArm.${s}`).quaternion.copy(qa.copy(chest).invert()).multiply(first);
      this.bone(`forearm.${s}`).quaternion.copy(qa.copy(first).invert()).multiply(second);
      this.shoulder[s].copy(jointA);
      // The hand goes on in line with the forearm, unless it has been told which way to face: then the
      // forearm turns it over and the wrist bends, each as far as it will go.
      const hand = this.bone(`hand.${s}`).quaternion.identity();
      const turned = pose.handTurn[s];
      if (turned > 1e-3) {
        const bent = qa.copy(second).invert().multiply(pose.handGoal[s]);
        // What of that is a turn about the forearm, and what is left over for the wrist.
        const axis = this.armRest[s];
        const about = bent.x * axis.x + bent.y * axis.y + bent.z * axis.z;
        twist.set(axis.x * about, axis.y * about, axis.z * about, bent.w);
        if (twist.lengthSq() < 1e-12) twist.identity();
        else twist.normalize();
        swing.copy(bent).multiply(qb.copy(twist).invert());
        limitTurn(twist, FOREARM_LIMIT);
        limitTurn(swing, WRIST_LIMIT);
        hand.slerp(swing.multiply(twist), turned);
      }
      this.wrist[s].copy(middle).addScaledVector(direction, this.lengths.forearm);
      this.handRotation[s].copy(second).multiply(hand);
      this.fold(s);
    }
    this.skeleton.root.updateMatrixWorld(true);
  }
}
