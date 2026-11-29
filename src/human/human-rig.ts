import * as THREE from "three";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import { SIDES, type HumanAnatomy, type Side } from "./human-anatomy";

/**
 * Poses the human's skeleton from a short description: where the hips are
 * and how they are turned, how the back is bent, where the head is looking,
 * and where each foot and hand should be. Legs and arms are solved for.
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
   * How far each hand is turned at the wrist to lie flat on something, 0..1.
   * 0 leaves it in line with the forearm. What it lies flat on is told to the
   * rig with `layHand`.
   */
  readonly palmFlat: Record<Side, number> = { L: 0, R: 0 };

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
      this.palmFlat[s] = other.palmFlat[s];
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
      this.palmFlat[s] = mix(this.palmFlat[s], other.palmFlat[s]);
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
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();

/** How far the palm's skin is from the middle of the hand, metres: half the thickness of a hand. */
const PALM_DEPTH = 0.02;
/** How far a wrist bends, radians. */
const WRIST_LIMIT = 1.3;
const frame = new THREE.Matrix4();
const across = new THREE.Vector3();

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
  /** Where each shoulder joint ended up. */
  readonly shoulder: Record<Side, THREE.Vector3> = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  /** The longest reach from a shoulder to the wrist, metres. */
  readonly armReach: number;

  /** How each hand would be turned to lie flat on what it was last laid on (see `layHand`). */
  private readonly handGoal: Record<Side, THREE.Quaternion> = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };
  /** The hand as it was modelled: which way its palm faces, and its turn from the axes the rig lays hands down in. */
  private readonly palmRest: Record<Side, THREE.Vector3>;
  private readonly handRestInverse: Record<Side, THREE.Quaternion>;
  /** From the wrist to the middle of the palm, metres; and from there to the skin of it. */
  private readonly palmAlong: number;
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
    // A hand hangs with its palm to the thigh: square to the arm, and towards the body.
    const palmOf = (s: Side): THREE.Vector3 => {
      const along = this.armRest[s];
      return new THREE.Vector3(s === "L" ? -1 : 1, 0, 0).addScaledVector(along, -(s === "L" ? -1 : 1) * along.x).normalize();
    };
    this.palmRest = { L: palmOf("L"), R: palmOf("R") };
    const restOf = (s: Side): THREE.Quaternion => handFrame(new THREE.Quaternion(), this.palmRest[s], this.armRest[s]).invert();
    this.handRestInverse = { L: restOf("L"), R: restOf("R") };
  }

  /**
   * Works out how to lay a hand flat on something. `contact` is where the
   * middle of the palm is to touch it and `facing` the way the palm is to
   * face: into the thing, unit length. The fingers point away from `from`,
   * where the arm is coming from, as nearly as lying flat allows. Writes
   * where that puts the wrist to `wrist`, and keeps the turn of the hand for
   * the next solve, which uses it as far as `pose.palmFlat` says to.
   */
  layHand(side: Side, contact: THREE.Vector3, facing: THREE.Vector3, from: THREE.Vector3, wrist: THREE.Vector3): THREE.Vector3 {
    const fingers = va.subVectors(contact, from);
    fingers.addScaledVector(facing, -fingers.dot(facing));
    if (fingers.lengthSq() < 1e-8) fingers.set(0, 0, 1).addScaledVector(facing, -facing.z);
    fingers.normalize();
    handFrame(this.handGoal[side], facing, fingers).multiply(this.handRestInverse[side]);
    return wrist.copy(contact).addScaledVector(facing, -PALM_DEPTH).addScaledVector(fingers, -this.palmAlong);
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
      // The hand goes on in line with the forearm, unless it is lying on something: then the wrist bends to let it.
      const hand = this.bone(`hand.${s}`).quaternion.identity();
      const flat = pose.palmFlat[s];
      if (flat > 1e-3) {
        const bent = qa.copy(second).invert().multiply(this.handGoal[s]);
        if (bent.w < 0) bent.set(-bent.x, -bent.y, -bent.z, -bent.w);
        const angle = 2 * Math.acos(Math.min(1, bent.w));
        // A wrist only goes so far.
        hand.slerp(bent, flat * Math.min(1, WRIST_LIMIT / Math.max(angle, 1e-6)));
      }
      this.wrist[s].copy(middle).addScaledVector(direction, this.lengths.forearm);
      this.handRotation[s].copy(second).multiply(hand);
    }
    this.skeleton.root.updateMatrixWorld(true);
  }
}
