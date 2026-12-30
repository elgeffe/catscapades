import * as THREE from "three";
import { clamp, smoothstep } from "../core/math";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import { LEG_IDS, type CatAnatomy, type LegId } from "./anatomy";

/**
 * The cat's control rig.
 *
 * Nothing here is keyframed. Behaviour and locomotion describe a pose with a
 * handful of world-space goals (where the hips and shoulders are, where each
 * paw stands, where the head is and what it looks at) and the rig works out
 * every joint:
 *
 *  - the spine and neck are constant-length splines between their two ends,
 *    so the back arches when the cat gathers and bends when it turns;
 *  - each leg is an analytic two-bone IK chain with a digitigrade foot. The
 *    wrist and hock are placed by rules taken from how a cat actually stands
 *    (heel rises as the leg trails, paw folds under in swing);
 *  - the shoulder blades are not jointed to the rib cage. They swing with
 *    the stride and ride up past the spine when the cat crouches.
 *  - the body wall (ribs, flank and belly) lies on the spine and swells out
 *    from it as the lungs fill.
 *
 * At the rest goals the solve returns exactly the rest pose.
 */

/** A paw's goal. */
export class LegTarget {
  /** Where the main pad meets the surface, world space. */
  readonly position = new THREE.Vector3();
  /** Surface normal at the contact. */
  readonly normal = new THREE.Vector3(0, 1, 0);
  /** Heading of the toes about the normal. 0 points along world +Z. */
  yaw = 0;
  /** 0 planted .. 1 fully folded mid-swing (flexes the wrist or hock). */
  flex = 0;
  /** 0 toes flat on the surface .. 1 paw hanging limp. */
  droop = 0;
  /** 1 lays the hock on the ground, as when sitting, or the wrist, as when lying with the forearms out in front. */
  heel = 0;
  /**
   * How much of the cat this paw is carrying: 0 none, in the air; 1 its share
   * of a cat stood square; 2 its own and its pair's. The ribs hang between
   * the shoulder blades, so a foreleg with weight on it has its blade pushed
   * up past the spine, and one with none lets it down.
   */
  weight = 1;
  /** 0 .. 1 for a forepaw reaching up something in front of the cat: the elbow hangs under the arm, where on the ground it points back. */
  overhead = 0;
}

export class CatPose {
  readonly pelvisPosition = new THREE.Vector3();
  readonly pelvisRotation = new THREE.Quaternion();
  readonly chestPosition = new THREE.Vector3();
  readonly chestRotation = new THREE.Quaternion();
  /** Goal for the head joint (the atlas). Pulled back if out of the neck's reach. */
  readonly headPosition = new THREE.Vector3();
  readonly headRotation = new THREE.Quaternion();
  readonly legs: Record<LegId, LegTarget> = {
    FL: new LegTarget(),
    FR: new LegTarget(),
    HL: new LegTarget(),
    HR: new LegTarget(),
  };
  /** Jaw opening in radians: 0 is shut. */
  jaw = 0;
  /** How full the lungs are: 0 as the cat was modelled, 1 a full breath, below 0 breathed out. */
  breath = 0;
  /** Ear rotations in head space: +x tips forward (negative folds back), y swivels, z splays sideways. */
  readonly ears = { L: new THREE.Euler(), R: new THREE.Euler() };
  /** How much the ear tips lag behind (set by secondary motion), radians about X. */
  readonly earTips = { L: 0, R: 0 };
  /** Tail joints, base to tip, world space. One more entry than there are tail bones. */
  readonly tail: THREE.Vector3[] = [];
}

interface LegChain {
  readonly id: LegId;
  readonly front: boolean;
  readonly girdle: number;
  readonly scapula: number;
  readonly upper: number;
  readonly lower: number;
  readonly meta: number;
  readonly toes: number;
  /** Scapula head (front) or hip joint (hind), relative to the girdle joint. */
  readonly rootOffset: THREE.Vector3;
  /** Shoulder joint relative to the scapula head (front only). */
  readonly shoulderOffset: THREE.Vector3;
  readonly upperLength: number;
  readonly lowerLength: number;
  readonly metaLength: number;
  /** Bend direction of the elbow or knee in the girdle's frame. */
  readonly poleLocal: THREE.Vector3;
  readonly upperFrameInverse: THREE.Quaternion;
  readonly lowerFrameInverse: THREE.Quaternion;
  readonly metaFrameInverse: THREE.Quaternion;
  /** Unit vector knuckle -> wrist/hock at rest. */
  readonly metaUpRest: THREE.Vector3;
  /** Unit vector knuckle -> shoulder/hip at rest. */
  readonly toRootRest: THREE.Vector3;
  readonly knuckleHeight: number;
  readonly restSwing: number;
  readonly restReach: number;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** How far the scapula swings with the limb, as a fraction of the limb's swing. */
const SCAPULA_SWING = 0.85;
/** How much of a shortened foreleg the scapula absorbs by sliding up the ribs. */
const SCAPULA_LIFT = 0.5;
/** How far a blade is pushed up past the spine by a foreleg carrying the other one's share of the cat as well as its own, and how far one carrying nothing is let down, metres. */
const SCAPULA_BEAR = 0.012;
const SCAPULA_HANG = 0.005;
/** How much longer than it stands a foreleg has to be stretched before its blade is not pushed up at all, metres. */
const SCAPULA_SLACK = 0.012;
/**
 * How far a wrist or hock folds at full flex, radians. The two joints bend
 * opposite ways: a wrist folds the paw back under the forearm, a hock draws
 * the foot forward and up towards the shin.
 */
const FRONT_FLEX = 1.2;
const HIND_FLEX = -0.55;
/** How closely the long bone of the foot leans after the limb as the limb swings fore and aft. */
const FRONT_FOLLOW = 0.34;
const HIND_FOLLOW = 0.95;

const SPLINE_SAMPLES = 20;

/**
 * How far up the ribs a shoulder blade stands, metres, on a foreleg `shorter`
 * than it is at rest from the top of the blade to the knuckles and carrying
 * `weight`. Folded up under the cat the leg pushes its blade up the ribs;
 * folded up in the air it does not. And with more than its share of the cat
 * on it, the ribs sink between the blades and this one stands proud. A leg at
 * full stretch has no length to spare for that: the blade only stands proud
 * of one with some bend in it.
 */
function scapulaLift(shorter: number, weight: number): number {
  const carried = clamp(weight, 0, 2);
  const folded = clamp(shorter * SCAPULA_LIFT, -0.006, 0.026);
  return folded * Math.min(1, carried) + (carried < 1 ? (carried - 1) * SCAPULA_HANG : (carried - 1) * SCAPULA_BEAR * clamp(1 + shorter / SCAPULA_SLACK, 0, 1));
}

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();
const vf = new THREE.Vector3();
const vg = new THREE.Vector3();
const vh = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const basis = new THREE.Matrix4();
const splinePoints: THREE.Vector3[] = Array.from({ length: SPLINE_SAMPLES + 1 }, () => new THREE.Vector3());
const splineLengths = new Float32Array(SPLINE_SAMPLES + 1);
const tangentA = new THREE.Vector3();
const tangentB = new THREE.Vector3();

/** Orientation whose +Z is `direction` and whose +X is as close to `normal` as that allows. */
function frameQuaternion(out: THREE.Quaternion, direction: THREE.Vector3, normal: THREE.Vector3): THREE.Quaternion {
  const z = vf.copy(direction).normalize();
  const x = vg.copy(normal).addScaledVector(z, -normal.dot(z));
  if (x.lengthSq() < 1e-10) x.set(1, 0, 0).addScaledVector(z, -z.x);
  x.normalize();
  const y = vh.crossVectors(z, x);
  basis.makeBasis(x, y, z);
  return out.setFromRotationMatrix(basis);
}

/** Orientation of a surface-aligned frame: +Y along `normal`, turned by `yaw` about it. */
export function surfaceQuaternion(out: THREE.Quaternion, normal: THREE.Vector3, yaw: number): THREE.Quaternion {
  out.setFromUnitVectors(Y_AXIS, normal);
  return out.multiply(qc.setFromAxisAngle(Y_AXIS, yaw));
}

/** Heading (rotation about world Y) of an orientation, stable even when it pitches steeply. */
export function headingOf(rotation: THREE.Quaternion): number {
  const forward = va.copy(Z_AXIS).applyQuaternion(rotation);
  const flat = Math.hypot(forward.x, forward.z);
  if (flat > 0.35) return Math.atan2(forward.x, forward.z);
  // Rearing or diving: the spine is near vertical, so read heading off the back instead.
  const up = vb.copy(Y_AXIS).applyQuaternion(rotation);
  const sign = forward.y > 0 ? -1 : 1;
  return Math.atan2(up.x * sign, up.z * sign);
}

function hermite(out: THREE.Vector3, p0: THREE.Vector3, m0: THREE.Vector3, p1: THREE.Vector3, m1: THREE.Vector3, s: number): void {
  const s2 = s * s;
  const s3 = s2 * s;
  out.copy(p0).multiplyScalar(2 * s3 - 3 * s2 + 1)
    .addScaledVector(m0, s3 - 2 * s2 + s)
    .addScaledVector(p1, -2 * s3 + 3 * s2)
    .addScaledVector(m1, s3 - s2);
}

function sampleSpline(p0: THREE.Vector3, d0: THREE.Vector3, p1: THREE.Vector3, d1: THREE.Vector3, magnitude: number): number {
  tangentA.copy(d0).multiplyScalar(magnitude);
  tangentB.copy(d1).multiplyScalar(magnitude);
  let length = 0;
  splineLengths[0] = 0;
  (splinePoints[0] as THREE.Vector3).copy(p0);
  for (let index = 1; index <= SPLINE_SAMPLES; index += 1) {
    const point = splinePoints[index] as THREE.Vector3;
    hermite(point, p0, tangentA, p1, tangentB, index / SPLINE_SAMPLES);
    length += point.distanceTo(splinePoints[index - 1] as THREE.Vector3);
    splineLengths[index] = length;
  }
  return length;
}

/**
 * Lays a chain of fixed-length segments along a curve from `p0` (leaving in
 * direction `d0`) to `p1` (arriving in direction `d1`). The curve is given
 * exactly as much slack as the chain is longer than the straight line, so a
 * shortened spine arches and an extended one pulls straight. Writes the
 * interior joints to `out[first .. first + lengths.length - 2]`.
 */
function solveSplineChain(
  out: THREE.Vector3[],
  first: number,
  p0: THREE.Vector3,
  d0: THREE.Vector3,
  p1: THREE.Vector3,
  d1: THREE.Vector3,
  lengths: readonly number[],
  total: number,
): void {
  const chord = p0.distanceTo(p1);
  let curveLength: number;
  if (chord >= total * 0.9995) {
    curveLength = sampleSpline(p0, d0, p1, d1, 0);
  } else {
    let low = 0;
    let high = total * 3;
    for (let iteration = 0; iteration < 14; iteration += 1) {
      const mid = (low + high) / 2;
      if (sampleSpline(p0, d0, p1, d1, mid) < total) low = mid;
      else high = mid;
    }
    curveLength = sampleSpline(p0, d0, p1, d1, (low + high) / 2);
  }
  // Walk the samples, dropping a joint each time a segment's worth has gone by.
  const stretch = curveLength / total;
  let travelled = 0;
  let sample = 1;
  for (let joint = 0; joint < lengths.length - 1; joint += 1) {
    travelled += (lengths[joint] as number) * stretch;
    while (sample < SPLINE_SAMPLES && (splineLengths[sample] as number) < travelled) sample += 1;
    const before = splineLengths[sample - 1] as number;
    const after = splineLengths[sample] as number;
    const t = after > before ? (travelled - before) / (after - before) : 0;
    (out[first + joint] as THREE.Vector3).lerpVectors(
      splinePoints[sample - 1] as THREE.Vector3,
      splinePoints[sample] as THREE.Vector3,
      clamp(t, 0, 1),
    );
  }
}

export class CatRig {
  readonly pose = new CatPose();
  /** World position of every joint after `solve`, by bone index. */
  readonly positions: THREE.Vector3[] = [];
  /** World orientation of every joint after `solve`, by bone index. */
  readonly rotations: THREE.Quaternion[] = [];
  /** How far each paw ended from its goal; 0 when the leg could reach. */
  readonly reachError: Record<LegId, number> = { FL: 0, FR: 0, HL: 0, HR: 0 };
  /**
   * How far each paw can get from its limb's pivot: the hip for a hind leg,
   * the top of the shoulder blade for a foreleg (the blade is part of the limb).
   */
  readonly legReach: Record<LegId, number> = { FL: 0, FR: 0, HL: 0, HR: 0 };
  /** That pivot, relative to the girdle joint, in the girdle's rest frame. */
  readonly legPivot: Record<LegId, THREE.Vector3> = {
    FL: new THREE.Vector3(),
    FR: new THREE.Vector3(),
    HL: new THREE.Vector3(),
    HR: new THREE.Vector3(),
  };
  /** Scapula lift above its rest position, metres (for the soft-tissue pass and debugging). */
  readonly scapulaLift = { L: 0, R: 0 };
  /** How long each leg is from its top joint, the shoulder or the hip, to its knuckles, laid out straight. */
  readonly limbLength: Record<LegId, number> = { FL: 0, FR: 0, HL: 0, HR: 0 };

  private readonly rest: readonly THREE.Vector3[];
  private readonly parents: number[] = [];
  private readonly spine: number[];
  private readonly neck: number[];
  private readonly tail: number[] = [];
  private readonly spineLengths: number[] = [];
  private readonly neckLengths: number[] = [];
  private spineTotal = 0;
  private neckTotal = 0;
  private readonly spineStartDirection = new THREE.Vector3();
  private readonly spineEndDirection = new THREE.Vector3();
  private readonly neckStartDirection = new THREE.Vector3();
  private readonly neckEndDirection = new THREE.Vector3();
  private readonly restDirections: THREE.Vector3[] = [];
  private readonly legs: LegChain[] = [];
  private readonly jaw: number;
  /** The skin was grown with the mouth this far open; shut is that far back from rest. */
  private readonly jawAjar: number;
  private readonly ears: { ear: number; tip: number; key: "L" | "R" }[] = [];
  /** The stretches of body wall: each lies on a bone of the spine, and is `wide` and `deep` wider and deeper with the lungs full. */
  private readonly wall: { bone: number; host: number; wide: number; deep: number }[] = [];
  private readonly jointCount: number;

  constructor(private readonly skeleton: CreatureSkeleton<CatAnatomy>) {
    const anatomy = skeleton.definition;
    this.jointCount = skeleton.jointCount;
    this.rest = skeleton.restPositions;
    const definition = anatomy.bones;
    for (let index = 0; index < this.jointCount; index += 1) {
      const parent = (definition[index] as { parent: string | null }).parent;
      this.parents.push(parent === null ? -1 : skeleton.index(parent));
      this.positions.push((this.rest[index] as THREE.Vector3).clone());
      this.rotations.push(new THREE.Quaternion());
      this.restDirections.push(new THREE.Vector3(0, 0, 1));
    }

    this.spine = anatomy.landmarks.spineBones.map((name) => skeleton.index(name));
    this.neck = anatomy.landmarks.neckBones.map((name) => skeleton.index(name));
    for (let index = 0; index < anatomy.landmarks.tailSegments; index += 1) this.tail.push(skeleton.index(`tail${index}`));

    // Rest direction of each chain bone: towards the next joint along the chain.
    const setChainDirections = (chain: readonly number[]): void => {
      for (let index = 0; index < chain.length - 1; index += 1) {
        (this.restDirections[chain[index] as number] as THREE.Vector3)
          .subVectors(this.restOf(chain[index + 1] as number), this.restOf(chain[index] as number))
          .normalize();
      }
    };
    setChainDirections(this.spine);
    setChainDirections(this.neck);
    for (const index of this.tail) (this.restDirections[index] as THREE.Vector3).set(0, 0, -1);

    // The pelvis and the first lumbar bone move as one; the spline runs from there.
    for (let index = 1; index < this.spine.length - 1; index += 1) {
      const length = this.restOf(this.spine[index] as number).distanceTo(this.restOf(this.spine[index + 1] as number));
      this.spineLengths.push(length);
      this.spineTotal += length;
    }
    for (let index = 1; index < this.neck.length - 1; index += 1) {
      const length = this.restOf(this.neck[index] as number).distanceTo(this.restOf(this.neck[index + 1] as number));
      this.neckLengths.push(length);
      this.neckTotal += length;
    }
    this.spineStartDirection.copy(this.restDirections[this.spine[1] as number] as THREE.Vector3);
    this.spineEndDirection.copy(this.restDirections[this.spine[this.spine.length - 2] as number] as THREE.Vector3);
    this.neckStartDirection.copy(this.restDirections[this.neck[1] as number] as THREE.Vector3);
    this.neckEndDirection.copy(this.restDirections[this.neck[this.neck.length - 2] as number] as THREE.Vector3);

    for (const id of LEG_IDS) this.legs.push(this.buildLeg(id));
    this.jaw = skeleton.index("jaw");
    this.jawAjar = anatomy.landmarks.jawAjar;
    for (const key of ["L", "R"] as const) {
      this.ears.push({ ear: skeleton.index(`ear.${key}`), tip: skeleton.index(`earTip.${key}`), key });
    }
    for (const { bone, host, swell } of anatomy.landmarks.bodyWall) {
      this.wall.push({ bone: skeleton.index(bone), host: skeleton.index(host), wide: swell[0], deep: swell[1] });
    }
    for (let index = 0; index <= anatomy.landmarks.tailSegments; index += 1) this.pose.tail.push(new THREE.Vector3());
    this.setRestPose();
  }

  /** The cat this is the rig of, as it is built now. */
  get anatomy(): CatAnatomy {
    return this.skeleton.definition;
  }

  private restOf(index: number): THREE.Vector3 {
    return this.rest[index] as THREE.Vector3;
  }

  private buildLeg(id: LegId): LegChain {
    const front = id[0] === "F";
    const s = id[1] === "L" ? "L" : "R";
    const skeleton = this.skeleton;
    const girdle = skeleton.index(front ? "chest" : "pelvis");
    const scapula = front ? skeleton.index(`scapula.${s}`) : -1;
    const upper = skeleton.index(front ? `humerus.${s}` : `femur.${s}`);
    const lower = skeleton.index(front ? `radius.${s}` : `tibia.${s}`);
    const meta = skeleton.index(front ? `metacarpus.${s}` : `metatarsus.${s}`);
    const toes = skeleton.index(front ? `toesF.${s}` : `toesH.${s}`);
    const a = this.restOf(upper);
    const b = this.restOf(lower);
    const c = this.restOf(meta);
    const k = this.restOf(toes);
    const rootJoint = front ? this.restOf(scapula) : a;

    const axis = new THREE.Vector3().subVectors(c, a).normalize();
    const bend = new THREE.Vector3().subVectors(b, a);
    const pole = bend.clone().addScaledVector(axis, -bend.dot(axis)).normalize();
    const normal = new THREE.Vector3().crossVectors(axis, pole).normalize();
    const inverseFrame = (from: THREE.Vector3, to: THREE.Vector3): THREE.Quaternion =>
      frameQuaternion(new THREE.Quaternion(), new THREE.Vector3().subVectors(to, from), normal).invert();

    const toKnuckle = new THREE.Vector3().subVectors(k, rootJoint);
    const chain: LegChain = {
      id,
      front,
      girdle,
      scapula,
      upper,
      lower,
      meta,
      toes,
      rootOffset: new THREE.Vector3().subVectors(rootJoint, this.restOf(girdle)),
      shoulderOffset: front ? new THREE.Vector3().subVectors(a, rootJoint) : new THREE.Vector3(),
      upperLength: a.distanceTo(b),
      lowerLength: b.distanceTo(c),
      metaLength: c.distanceTo(k),
      poleLocal: pole,
      upperFrameInverse: inverseFrame(a, b),
      lowerFrameInverse: inverseFrame(b, c),
      metaFrameInverse: inverseFrame(c, k),
      metaUpRest: new THREE.Vector3().subVectors(c, k).normalize(),
      toRootRest: new THREE.Vector3().subVectors(a, k).normalize(),
      knuckleHeight: k.y,
      restSwing: Math.atan2(toKnuckle.z, -toKnuckle.y),
      restReach: toKnuckle.length(),
    };
    this.legReach[id] = chain.shoulderOffset.length() * 0.9 + chain.upperLength + chain.lowerLength + chain.metaLength;
    this.legPivot[id].copy(chain.rootOffset);
    this.limbLength[id] = chain.upperLength + chain.lowerLength + chain.metaLength;
    return chain;
  }

  /** Fills the pose with the rest stance, optionally carried to another place and heading. */
  setRestPose(origin?: THREE.Vector3, yaw = 0): void {
    const pose = this.pose;
    const turn = qa.setFromAxisAngle(Y_AXIS, yaw);
    const place = (out: THREE.Vector3, rest: THREE.Vector3): THREE.Vector3 => {
      out.copy(rest).applyQuaternion(turn);
      if (origin) out.add(origin);
      return out;
    };
    place(pose.pelvisPosition, this.restOf(this.spine[0] as number));
    place(pose.chestPosition, this.restOf(this.spine[this.spine.length - 1] as number));
    place(pose.headPosition, this.restOf(this.neck[this.neck.length - 1] as number));
    pose.pelvisRotation.copy(turn);
    pose.chestRotation.copy(turn);
    pose.headRotation.copy(turn);
    for (const chain of this.legs) {
      const target = pose.legs[chain.id];
      const knuckle = this.restOf(chain.toes);
      place(target.position, va.set(knuckle.x, 0, knuckle.z));
      target.normal.set(0, 1, 0);
      target.yaw = yaw;
      target.flex = 0;
      target.droop = 0;
      target.heel = 0;
      target.overhead = 0;
    }
    pose.jaw = 0;
    pose.breath = 0;
    pose.ears.L.set(0, 0, 0);
    pose.ears.R.set(0, 0, 0);
    pose.earTips.L = 0;
    pose.earTips.R = 0;
    const tailBase = this.restOf(this.tail[0] as number);
    const segment = this.anatomy.landmarks.tailSegmentLength;
    pose.tail.forEach((point, index) => place(point, va.set(tailBase.x, tailBase.y, tailBase.z - index * segment)));
  }

  /** Where the tail is rooted for the current pelvis goal. */
  tailRoot(out: THREE.Vector3): THREE.Vector3 {
    const pelvis = this.spine[0] as number;
    return out.subVectors(this.restOf(this.tail[0] as number), this.restOf(pelvis))
      .applyQuaternion(this.pose.pelvisRotation)
      .add(this.pose.pelvisPosition);
  }

  /** World position a hip or scapula head would take for the current girdle goals. */
  legRoot(id: LegId, out: THREE.Vector3): THREE.Vector3 {
    const chain = this.legs[LEG_IDS.indexOf(id)] as LegChain;
    const pose = this.pose;
    if (chain.front) {
      return out.copy(chain.rootOffset).add(chain.shoulderOffset).applyQuaternion(pose.chestRotation).add(pose.chestPosition);
    }
    return out.copy(chain.rootOffset).applyQuaternion(pose.pelvisRotation).add(pose.pelvisPosition);
  }

  /** Solves the whole skeleton for the current pose and writes it to the bones. */
  solve(): void {
    this.solveSpine();
    this.solveNeck();
    this.solveHead();
    for (const chain of this.legs) this.solveLeg(chain);
    this.solveTail();
    this.commit();
  }

  private solveSpine(): void {
    const pose = this.pose;
    const P = this.positions;
    const Q = this.rotations;
    const spine = this.spine;
    const pelvis = spine[0] as number;
    const lumbar = spine[1] as number;
    const chest = spine[spine.length - 1] as number;
    (P[pelvis] as THREE.Vector3).copy(pose.pelvisPosition);
    (Q[pelvis] as THREE.Quaternion).copy(pose.pelvisRotation);
    (P[chest] as THREE.Vector3).copy(pose.chestPosition);
    (Q[chest] as THREE.Quaternion).copy(pose.chestRotation);
    const start = (P[lumbar] as THREE.Vector3)
      .subVectors(this.restOf(lumbar), this.restOf(pelvis))
      .applyQuaternion(pose.pelvisRotation)
      .add(pose.pelvisPosition);

    const d0 = va.copy(this.spineStartDirection).applyQuaternion(pose.pelvisRotation);
    const d1 = vb.copy(this.spineEndDirection).applyQuaternion(pose.chestRotation);
    // A gathered spine arches upwards rather than buckling at random.
    const slack = clamp((1 - start.distanceTo(pose.chestPosition) / this.spineTotal) * 2.2, 0, 1);
    if (slack > 0) {
      const up = vc.copy(Y_AXIS).applyQuaternion(qa.copy(pose.pelvisRotation).slerp(pose.chestRotation, 0.5));
      d0.addScaledVector(up, slack).normalize();
      d1.addScaledVector(up, -slack).normalize();
    }
    // Joints spine2..spine5 sit at chain indices 2..length-2.
    this.chainOut.length = 0;
    for (let index = 2; index < spine.length - 1; index += 1) this.chainOut.push(P[spine[index] as number] as THREE.Vector3);
    solveSplineChain(this.chainOut, 0, start, d0, pose.chestPosition, d1, this.spineLengths, this.spineTotal);
    this.orientChain(spine, 1, pose.pelvisRotation, pose.chestRotation);
    // The body wall goes wherever the spine that carries it goes.
    for (const { bone, host } of this.wall) {
      (P[bone] as THREE.Vector3).copy(P[host] as THREE.Vector3);
      (Q[bone] as THREE.Quaternion).copy(Q[host] as THREE.Quaternion);
    }
  }

  private readonly chainOut: THREE.Vector3[] = [];

  private solveNeck(): void {
    const pose = this.pose;
    const P = this.positions;
    const Q = this.rotations;
    const neck = this.neck;
    const chest = neck[0] as number;
    const base = neck[1] as number;
    const head = neck[neck.length - 1] as number;
    const start = (P[base] as THREE.Vector3)
      .subVectors(this.restOf(base), this.restOf(chest))
      .applyQuaternion(pose.chestRotation)
      .add(pose.chestPosition);
    // The head cannot leave the reach of the neck.
    const end = (P[head] as THREE.Vector3).copy(pose.headPosition);
    const offset = va.subVectors(end, start);
    const distance = offset.length();
    const limit = this.neckTotal * 0.998;
    if (distance > limit) end.copy(start).addScaledVector(offset, limit / distance);
    (Q[head] as THREE.Quaternion).copy(pose.headRotation);

    const d0 = vb.copy(this.neckStartDirection).applyQuaternion(pose.chestRotation);
    const d1 = vc.copy(this.neckEndDirection).applyQuaternion(pose.headRotation);
    this.chainOut.length = 0;
    for (let index = 2; index < neck.length - 1; index += 1) this.chainOut.push(P[neck[index] as number] as THREE.Vector3);
    solveSplineChain(this.chainOut, 0, start, d0, end, d1, this.neckLengths, this.neckTotal);
    this.orientChain(neck, 1, pose.chestRotation, pose.headRotation);
  }

  /**
   * Aims chain bones `from .. length-2` at their successors. Twist is taken
   * from a blend of the two end orientations, so roll is shared out along
   * the chain instead of landing on one joint.
   */
  private orientChain(chain: readonly number[], from: number, startRotation: THREE.Quaternion, endRotation: THREE.Quaternion): void {
    const P = this.positions;
    const Q = this.rotations;
    const last = chain.length - 1;
    for (let index = from; index < last; index += 1) {
      const bone = chain[index] as number;
      const t = (index - from + 0.5) / (last - from);
      const reference = qa.copy(startRotation).slerp(endRotation, t);
      const restDirection = va.copy(this.restDirections[bone] as THREE.Vector3).applyQuaternion(reference);
      const direction = vb.subVectors(P[chain[index + 1] as number] as THREE.Vector3, P[bone] as THREE.Vector3).normalize();
      (Q[bone] as THREE.Quaternion).setFromUnitVectors(restDirection, direction).multiply(reference);
    }
  }

  private solveHead(): void {
    const pose = this.pose;
    const P = this.positions;
    const Q = this.rotations;
    const head = this.neck[this.neck.length - 1] as number;
    const headPosition = P[head] as THREE.Vector3;
    const headRotation = Q[head] as THREE.Quaternion;
    const headRest = this.restOf(head);

    (P[this.jaw] as THREE.Vector3).subVectors(this.restOf(this.jaw), headRest).applyQuaternion(headRotation).add(headPosition);
    (Q[this.jaw] as THREE.Quaternion).copy(headRotation).multiply(qa.setFromAxisAngle(X_AXIS, pose.jaw - this.jawAjar));

    for (const { ear, tip, key } of this.ears) {
      const earRotation = (Q[ear] as THREE.Quaternion).copy(headRotation).multiply(qa.setFromEuler(pose.ears[key]));
      const earPosition = (P[ear] as THREE.Vector3).subVectors(this.restOf(ear), headRest).applyQuaternion(headRotation).add(headPosition);
      (P[tip] as THREE.Vector3).subVectors(this.restOf(tip), this.restOf(ear)).applyQuaternion(earRotation).add(earPosition);
      (Q[tip] as THREE.Quaternion).copy(earRotation).multiply(qa.setFromAxisAngle(X_AXIS, pose.earTips[key]));
    }
  }

  /**
   * Where the top joint of a leg would be with the chest or pelvis that
   * carries it at `position` and turned as `rotation`, its paw on the ground
   * at `paw` and carrying `weight` (as `LegTarget.weight`). A hip is wherever
   * the pelvis puts it; a shoulder is on the end of a blade that swings
   * after the paw and slides on the ribs, which is why whoever plans what a
   * paw can reach asks here and does not guess.
   */
  limbTop(id: LegId, position: THREE.Vector3, rotation: THREE.Quaternion, paw: THREE.Vector3, weight: number, out: THREE.Vector3): THREE.Vector3 {
    const chain = this.legs[LEG_IDS.indexOf(id)] as LegChain;
    const head = out.copy(chain.rootOffset).applyQuaternion(rotation).add(position);
    if (!chain.front) return head;
    const local = vf.copy(paw);
    local.y += chain.knuckleHeight;
    local.sub(head).applyQuaternion(qc.copy(rotation).invert());
    const angle = clamp(-SCAPULA_SWING * (Math.atan2(local.z, -local.y) - chain.restSwing), -0.5, 0.5);
    head.addScaledVector(vg.copy(Y_AXIS).applyQuaternion(rotation), scapulaLift(chain.restReach - local.length(), weight));
    return head.add(vg.copy(chain.shoulderOffset).applyQuaternion(qc.copy(rotation).multiply(qb.setFromAxisAngle(X_AXIS, angle))));
  }

  private solveLeg(chain: LegChain): void {
    const pose = this.pose;
    const P = this.positions;
    const Q = this.rotations;
    const target = pose.legs[chain.id];
    const girdlePosition = P[chain.girdle] as THREE.Vector3;
    const girdleRotation = Q[chain.girdle] as THREE.Quaternion;

    const knuckle = (P[chain.toes] as THREE.Vector3).copy(target.position).addScaledVector(target.normal, chain.knuckleHeight);
    const root = P[chain.upper] as THREE.Vector3;

    if (chain.front) {
      // The scapula swings with the limb and slides up the ribs as the leg shortens.
      const key = chain.id === "FL" ? "L" : "R";
      const scapulaHead = va.copy(chain.rootOffset).applyQuaternion(girdleRotation).add(girdlePosition);
      const local = vb.subVectors(knuckle, scapulaHead).applyQuaternion(qa.copy(girdleRotation).invert());
      const swing = Math.atan2(local.z, -local.y);
      const angle = clamp(-SCAPULA_SWING * (swing - chain.restSwing), -0.5, 0.5);
      const lift = scapulaLift(chain.restReach - local.length(), target.weight);
      this.scapulaLift[key] = lift;
      const scapulaRotation = (Q[chain.scapula] as THREE.Quaternion)
        .copy(girdleRotation)
        .multiply(qa.setFromAxisAngle(X_AXIS, angle));
      const scapulaPosition = (P[chain.scapula] as THREE.Vector3)
        .copy(scapulaHead)
        .addScaledVector(vb.copy(Y_AXIS).applyQuaternion(girdleRotation), lift);
      root.copy(chain.shoulderOffset).applyQuaternion(scapulaRotation).add(scapulaPosition);
    } else {
      root.copy(chain.rootOffset).applyQuaternion(girdleRotation).add(girdlePosition);
    }

    // ---- wrist / hock ------------------------------------------------------------
    // The metapodial stands as it does at rest, leans after the limb as the
    // limb swings, and folds forward in the air.
    const heading = surfaceQuaternion(qb, target.normal, headingOf(girdleRotation));
    const toRoot = va.subVectors(root, knuckle).normalize();
    const metaUp = vb.copy(chain.metaUpRest).applyQuaternion(heading);
    const toRootRest = vc.copy(chain.toRootRest).applyQuaternion(heading);
    const blend = chain.front ? FRONT_FOLLOW : HIND_FOLLOW;
    metaUp.addScaledVector(toRoot, blend).addScaledVector(toRootRest, -blend).normalize();
    if (target.flex > 0) {
      const lateral = vc.copy(X_AXIS).applyQuaternion(heading);
      metaUp.applyAxisAngle(lateral, target.flex * (chain.front ? FRONT_FLEX : HIND_FLEX));
    }
    if (target.heel > 0) {
      const back = vc.set(0, 0.1, -1).normalize().applyQuaternion(surfaceQuaternion(qa, target.normal, target.yaw));
      metaUp.lerp(back, clamp(target.heel, 0, 1)).normalize();
    }
    const joint = P[chain.meta] as THREE.Vector3;
    joint.copy(knuckle).addScaledVector(metaUp, chain.metaLength);

    // ---- two-bone IK from the shoulder/hip to the wrist/hock ---------------------
    const reach = (chain.upperLength + chain.lowerLength) * 0.9985;
    let axis = vd.subVectors(joint, root);
    let distance = axis.length();
    if (distance > reach * 0.93) {
      // Nearly out of reach: straighten the foot towards the limb to gain length.
      const straighten = smoothstep(reach * 0.93, reach * 1.08, distance);
      metaUp.lerp(toRoot, straighten).normalize();
      joint.copy(knuckle).addScaledVector(metaUp, chain.metaLength);
      axis = vd.subVectors(joint, root);
      distance = axis.length();
    }
    let error = 0;
    if (distance > reach) {
      // Still too far: the paw leaves its goal rather than the leg stretching.
      joint.copy(root).addScaledVector(axis, reach / distance);
      vc.copy(joint).addScaledVector(metaUp, -chain.metaLength);
      error = vc.distanceTo(knuckle);
      knuckle.copy(vc);
      distance = reach;
    }
    this.reachError[chain.id] = error;
    const minimum = Math.abs(chain.upperLength - chain.lowerLength) * 1.05 + 1e-4;
    if (distance < minimum) {
      distance = minimum;
      if (axis.lengthSq() < 1e-10) axis.set(0, -1, 0);
    }
    axis.normalize();
    const along = (chain.upperLength * chain.upperLength - chain.lowerLength * chain.lowerLength + distance * distance) / (2 * distance);
    const height = Math.sqrt(Math.max(0, chain.upperLength * chain.upperLength - along * along));
    const pole = ve.copy(chain.poleLocal).applyQuaternion(girdleRotation);
    if (target.overhead > 0) pole.lerp(vf.set(0, -1, 0), clamp(target.overhead, 0, 1));
    pole.addScaledVector(axis, -pole.dot(axis));
    if (pole.lengthSq() < 1e-8) pole.copy(Z_AXIS).applyQuaternion(girdleRotation).addScaledVector(axis, -axis.z);
    pole.normalize();
    const bend = (P[chain.lower] as THREE.Vector3).copy(root).addScaledVector(axis, along).addScaledVector(pole, height);
    const normal = vc.crossVectors(axis, pole).normalize();

    frameQuaternion(Q[chain.upper] as THREE.Quaternion, va.subVectors(bend, root), normal).multiply(chain.upperFrameInverse);
    frameQuaternion(Q[chain.lower] as THREE.Quaternion, va.subVectors(joint, bend), normal).multiply(chain.lowerFrameInverse);
    frameQuaternion(Q[chain.meta] as THREE.Quaternion, va.subVectors(knuckle, joint), normal).multiply(chain.metaFrameInverse);

    // ---- toes ---------------------------------------------------------------------
    const flat = surfaceQuaternion(Q[chain.toes] as THREE.Quaternion, target.normal, target.yaw);
    if (target.droop > 0) {
      const forward = va.copy(Z_AXIS).applyQuaternion(flat);
      const hanging = vb.subVectors(knuckle, joint).normalize();
      qa.setFromUnitVectors(forward, hanging).multiply(flat);
      flat.slerp(qa, clamp(target.droop, 0, 1) * 0.75);
    }
  }

  private solveTail(): void {
    const P = this.positions;
    const Q = this.rotations;
    const points = this.pose.tail;
    let reference = Q[this.spine[0] as number] as THREE.Quaternion;
    for (let index = 0; index < this.tail.length; index += 1) {
      const bone = this.tail[index] as number;
      const from = points[index] as THREE.Vector3;
      const to = points[index + 1] as THREE.Vector3;
      (P[bone] as THREE.Vector3).copy(from);
      const direction = va.subVectors(to, from);
      const rotation = Q[bone] as THREE.Quaternion;
      if (direction.lengthSq() < 1e-12) {
        rotation.copy(reference);
      } else {
        direction.normalize();
        const carried = vb.set(0, 0, -1).applyQuaternion(reference);
        rotation.setFromUnitVectors(carried, direction).multiply(reference);
      }
      reference = rotation;
    }
  }

  /** Converts the solved world-space joints into local bone transforms. */
  private commit(): void {
    const bones = this.skeleton.bones;
    const P = this.positions;
    const Q = this.rotations;
    for (let index = 1; index < this.jointCount; index += 1) {
      const bone = bones[index] as THREE.Bone;
      const parent = this.parents[index] as number;
      if (parent <= 0) {
        bone.position.copy(P[index] as THREE.Vector3);
        bone.quaternion.copy(Q[index] as THREE.Quaternion);
        continue;
      }
      const inverse = qa.copy(Q[parent] as THREE.Quaternion).invert();
      bone.position.subVectors(P[index] as THREE.Vector3, P[parent] as THREE.Vector3).applyQuaternion(inverse);
      bone.quaternion.copy(inverse).multiply(Q[index] as THREE.Quaternion);
    }
    // Breathing: the wall swings out sideways and downwards from the spine, and
    // not along it. Nothing hangs from these bones, so nothing else is scaled.
    const breath = this.pose.breath;
    for (const { bone, wide, deep } of this.wall) (bones[bone] as THREE.Bone).scale.set(1 + wide * breath, 1 + deep * breath, 1);
    this.skeleton.root.updateMatrixWorld(true);
  }
}
