import * as THREE from "three";
import { clamp, lerp } from "../core/math";
import type { CreatureSkeleton } from "./creature-skeleton";
import type { MuscleSpec, SoftMassSpec } from "./definition";

/**
 * Secondary motion: everything on the animal that is not bone.
 *
 * The skeleton is posed first. Then, each frame:
 *
 *  - every **muscle** is re-hung between its two attachment points. It
 *    stretches with the span, swells as it shortens (volume is roughly
 *    conserved) and swells again when its muscle group fires. Its belly is a
 *    sprung mass: slack muscle wobbles at a low frequency, tensed muscle is
 *    stiff, so a relaxed haunch ripples on landing and a driving one does not;
 *  - every **soft mass** (belly pouch, rump fat, cheeks, scruff) is a heavier,
 *    looser sprung mass on a single bone. It hangs with gravity as its host
 *    tips, lags behind accelerations, and squashes along its own motion;
 *  - every bone carries a spring for the **fur** rooted on it, so the coat
 *    trails and settles a beat behind the skin.
 *
 * A bone may be scaled as well as moved (a rib cage swells with each breath).
 * Whatever is attached to it or hangs from it is carried out with it.
 *
 * The springs are integrated in closed form, so the system stays stable at any
 * frame time and needs no substepping.
 */

interface MuscleState {
  readonly spec: MuscleSpec;
  readonly bone: THREE.Bone;
  readonly originBone: number;
  readonly insertionBone: number;
  readonly originLocal: THREE.Vector3;
  readonly insertionLocal: THREE.Vector3;
  readonly restU: THREE.Vector3;
  readonly kinematic: THREE.Vector3;
  readonly offset: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly centre: THREE.Vector3;
  tone: number;
}

interface SoftState {
  readonly spec: SoftMassSpec;
  readonly bone: THREE.Bone;
  readonly host: number;
  readonly local: THREE.Vector3;
  readonly kinematic: THREE.Vector3;
  readonly offset: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly centre: THREE.Vector3;
  readonly sag: number;
  readonly size: number;
}

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const rotationMatrix = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
/** How quickly loose flesh right under a hand takes up the hand's speed, per second; and how hard the hand bears down on it, m/s². */
const RUB_DRAG = 42;
const RUB_PRESS = 4.5;

/**
 * Advances a damped spring exactly. `y` is displacement from the target and
 * `w` velocity relative to the target; both are updated in place.
 */
function springStep(y: THREE.Vector3, w: THREE.Vector3, omega: number, zeta: number, dt: number): void {
  const z = Math.min(zeta, 0.98);
  const damped = omega * Math.sqrt(1 - z * z);
  const decay = Math.exp(-z * omega * dt);
  const c = Math.cos(damped * dt);
  const s = Math.sin(damped * dt);
  const zo = z * omega;
  const oo = omega * omega;
  const yx = y.x;
  const yy = y.y;
  const yz = y.z;
  y.x = decay * (yx * c + ((w.x + zo * yx) / damped) * s);
  y.y = decay * (yy * c + ((w.y + zo * yy) / damped) * s);
  y.z = decay * (yz * c + ((w.z + zo * yz) / damped) * s);
  w.x = decay * (w.x * c - ((zo * w.x + oo * yx) / damped) * s);
  w.y = decay * (w.y * c - ((zo * w.y + oo * yy) / damped) * s);
  w.z = decay * (w.z * c - ((zo * w.z + oo * yz) / damped) * s);
}

/** Keeps a displacement inside `limit` without a hard stop. */
function limitTravel(offset: THREE.Vector3, velocity: THREE.Vector3, limit: number): void {
  const length = offset.length();
  if (length <= limit || length < 1e-9) return;
  const scale = limit / length;
  // Remove the outward part of the velocity: the tissue has hit the end of its slack.
  const outward = (velocity.x * offset.x + velocity.y * offset.y + velocity.z * offset.z) / (length * length);
  if (outward > 0) velocity.addScaledVector(offset, -outward);
  offset.multiplyScalar(scale);
}

export class SoftTissue {
  /** Muscle group activation by channel name, 0..1. Channels not set read as 0. */
  readonly activation = new Map<string, number>();
  /** Scales every wobble amplitude; 0 freezes the flesh to the bones. */
  looseness = 1;
  /** How long the coat takes to catch up with the skin, in seconds of travel. */
  furDrag = 0.045;

  private readonly muscles: MuscleState[] = [];
  private readonly softs: SoftState[] = [];
  private readonly jointPositions: THREE.Vector3[] = [];
  private readonly jointRotations: THREE.Quaternion[] = [];
  private readonly jointScales: THREE.Vector3[] = [];
  private readonly anchors: THREE.Vector3[] = [];
  private readonly anchorsPrevious: THREE.Vector3[] = [];
  private readonly lag: THREE.Vector3[] = [];
  private readonly lagVelocity: THREE.Vector3[] = [];
  private readonly lagData: Float32Array | null;
  private primed = false;

  constructor(private readonly skeleton: CreatureSkeleton, private readonly lagTexture: THREE.DataTexture | null = null) {
    for (let index = 0; index < skeleton.jointCount; index += 1) {
      this.jointPositions.push(new THREE.Vector3());
      this.jointRotations.push(new THREE.Quaternion());
      this.jointScales.push(new THREE.Vector3(1, 1, 1));
    }
    for (let index = 0; index < skeleton.bones.length; index += 1) {
      this.anchors.push(new THREE.Vector3());
      this.anchorsPrevious.push(new THREE.Vector3());
      this.lag.push(new THREE.Vector3());
      this.lagVelocity.push(new THREE.Vector3());
    }
    this.lagData = lagTexture ? (lagTexture.image.data as Float32Array) : null;
    this.hang();
  }

  /**
   * The skeleton has been redefined: the muscles and soft masses are not
   * what they were or where they were. Everything is taken down and hung
   * again from the new definition, and comes to rest there on the next step.
   */
  rebind(): void {
    this.hang();
    this.primed = false;
  }

  private hang(): void {
    const skeleton = this.skeleton;
    const definition = skeleton.definition;
    const rest = skeleton.restPositions;
    this.muscles.length = 0;
    this.softs.length = 0;
    definition.muscles.forEach((spec, index) => {
      const originBone = skeleton.index(spec.originBone);
      const insertionBone = skeleton.index(spec.insertionBone);
      this.muscles.push({
        spec,
        bone: skeleton.muscleBones[index] as THREE.Bone,
        originBone,
        insertionBone,
        originLocal: new THREE.Vector3().fromArray(spec.origin).sub(rest[originBone] as THREE.Vector3),
        insertionLocal: new THREE.Vector3().fromArray(spec.insertion).sub(rest[insertionBone] as THREE.Vector3),
        restU: new THREE.Vector3().fromArray(spec.basis[0]),
        kinematic: new THREE.Vector3().fromArray(spec.restCentre),
        offset: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        centre: new THREE.Vector3().fromArray(spec.restCentre),
        tone: 0,
      });
    });
    definition.softMasses.forEach((spec, index) => {
      const host = skeleton.index(spec.hostBone);
      this.softs.push({
        spec,
        bone: skeleton.softBones[index] as THREE.Bone,
        host,
        local: new THREE.Vector3().fromArray(spec.restCentre).sub(rest[host] as THREE.Vector3),
        kinematic: new THREE.Vector3().fromArray(spec.restCentre),
        offset: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        centre: new THREE.Vector3().fromArray(spec.restCentre),
        sag: spec.gravity * spec.travel,
        size: (spec.radii[0] + spec.radii[1] + spec.radii[2]) / 3,
      });
    });
  }

  /** Drops all momentum and snaps the flesh onto the skeleton on the next step. */
  reset(): void {
    this.primed = false;
  }

  /**
   * Gives every loose mass a shove, in metres per second. Used for impacts the
   * skeleton does not show: a landing thump, being bumped by a door.
   */
  kick(velocity: THREE.Vector3, scale = 1): void {
    for (const soft of this.softs) soft.velocity.addScaledVector(velocity, scale);
    for (const muscle of this.muscles) muscle.velocity.addScaledVector(velocity, scale * (1 - 0.7 * muscle.tone));
  }

  /**
   * Something lying on the animal and moving over it: a hand. Whatever is
   * loose within `reach` of `point` goes along with it, more the nearer it
   * is, and is pressed in under it. `velocity` is how the thing is moving in
   * the world, m/s; `into` is the way it presses, of unit length; `grip` is
   * how firmly it lies, 0..1. Call it every frame the thing is there. What it
   * lets go of springs back, and takes a moment to settle.
   */
  rub(point: THREE.Vector3, velocity: THREE.Vector3, into: THREE.Vector3, reach: number, grip: number, dt: number): void {
    if (grip <= 0 || dt <= 0 || reach <= 0 || !this.primed) return;
    const carry = (centre: THREE.Vector3, moving: THREE.Vector3, slack: number): void => {
      const distance = centre.distanceTo(point);
      if (distance >= reach) return;
      const near = 1 - distance / reach;
      const hold = near * near * grip * slack;
      // Skin under a hand goes where the hand goes, as far as it has the slack to.
      moving.lerp(velocity, 1 - Math.exp(-RUB_DRAG * hold * dt));
      moving.addScaledVector(into, RUB_PRESS * hold * dt);
    };
    for (const soft of this.softs) carry(soft.centre, soft.velocity, 1);
    // A muscle that is working is not to be pushed about.
    for (const muscle of this.muscles) carry(muscle.centre, muscle.velocity, 1 - 0.6 * muscle.tone);
  }

  /** Current fur displacement of a bone, in strand lengths. */
  furLag(bone: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.lag[bone] as THREE.Vector3);
  }

  /** How far a named soft mass currently is from where its bone would hold it, metres. */
  displacement(name: string, out: THREE.Vector3): THREE.Vector3 {
    const soft = this.softs.find((entry) => entry.spec.name === name);
    if (soft) return out.copy(soft.offset);
    const muscle = this.muscles.find((entry) => entry.spec.name === name);
    return muscle ? out.copy(muscle.offset) : out.set(0, 0, 0);
  }

  step(dt: number): void {
    const skeleton = this.skeleton;
    const joints = skeleton.jointCount;
    for (let index = 0; index < joints; index += 1) {
      const matrix = (skeleton.bones[index] as THREE.Bone).matrixWorld;
      matrix.decompose(
        this.jointPositions[index] as THREE.Vector3,
        this.jointRotations[index] as THREE.Quaternion,
        this.jointScales[index] as THREE.Vector3,
      );
      (this.anchors[index] as THREE.Vector3).copy(this.jointPositions[index] as THREE.Vector3);
    }
    const snap = !this.primed || dt <= 0;
    const step = Math.min(dt, 1 / 20);

    this.muscles.forEach((muscle, index) => {
      this.stepMuscle(muscle, step, snap);
      (this.anchors[joints + index] as THREE.Vector3).copy(muscle.centre);
    });
    const firstSoft = joints + this.muscles.length;
    this.softs.forEach((soft, index) => {
      this.stepSoft(soft, step, snap);
      (this.anchors[firstSoft + index] as THREE.Vector3).copy(soft.centre);
    });
    this.stepFur(step, snap);
    this.primed = true;
  }

  private stepMuscle(muscle: MuscleState, dt: number, snap: boolean): void {
    const spec = muscle.spec;
    const origin = va.copy(muscle.originLocal)
      .multiply(this.jointScales[muscle.originBone] as THREE.Vector3)
      .applyQuaternion(this.jointRotations[muscle.originBone] as THREE.Quaternion)
      .add(this.jointPositions[muscle.originBone] as THREE.Vector3);
    const insertion = vb.copy(muscle.insertionLocal)
      .multiply(this.jointScales[muscle.insertionBone] as THREE.Vector3)
      .applyQuaternion(this.jointRotations[muscle.insertionBone] as THREE.Quaternion)
      .add(this.jointPositions[muscle.insertionBone] as THREE.Vector3);
    const axis = vc.subVectors(insertion, origin);
    const length = Math.max(axis.length(), 1e-6);
    axis.multiplyScalar(1 / length);
    const stretch = clamp(length / spec.restLength, 0.45, 1.7);

    const target = vd.copy(origin).addScaledVector(axis, length * spec.centre);
    const activation = clamp(this.activation.get(spec.channel) ?? 0, 0, 1);

    if (snap) {
      muscle.offset.set(0, 0, 0);
      muscle.velocity.set(0, 0, 0);
      muscle.tone = activation;
    } else {
      muscle.tone += (activation - muscle.tone) * (1 - Math.exp(-dt * 16));
      // Work in the frame of the moving attachment: displacement and relative velocity.
      const targetVelocity = ve.subVectors(target, muscle.kinematic).multiplyScalar(1 / dt);
      muscle.velocity.sub(targetVelocity);
      const hz = lerp(spec.relaxedHz, spec.tenseHz, muscle.tone);
      springStep(muscle.offset, muscle.velocity, hz * Math.PI * 2, spec.damping + 0.25 * muscle.tone, dt);
      // A muscle belly swings across its fibres far more easily than along them.
      const along = muscle.offset.dot(axis);
      muscle.offset.addScaledVector(axis, -along * 0.6);
      limitTravel(muscle.offset, muscle.velocity, spec.travel * (1 - 0.55 * muscle.tone));
      muscle.velocity.add(targetVelocity);
    }
    muscle.kinematic.copy(target);
    muscle.centre.copy(target).addScaledVector(muscle.offset, this.looseness);

    // Orientation: fibres along the span, cross-section carried by the bones it joins.
    const reference = qa.copy(this.jointRotations[muscle.originBone] as THREE.Quaternion)
      .slerp(this.jointRotations[muscle.insertionBone] as THREE.Quaternion, 0.5);
    const u = va.copy(muscle.restU).applyQuaternion(reference);
    u.addScaledVector(axis, -u.dot(axis));
    if (u.lengthSq() < 1e-10) u.set(1, 0, 0).addScaledVector(axis, -axis.x);
    u.normalize();
    const v = vb.crossVectors(axis, u);

    // Shortening and contraction both thicken the belly.
    const across = Math.pow(1 / stretch, 0.5) * (1 + spec.bulge * muscle.tone);
    const elements = muscle.bone.matrixWorld.elements;
    elements[0] = u.x * across;
    elements[1] = u.y * across;
    elements[2] = u.z * across;
    elements[3] = 0;
    elements[4] = v.x * across;
    elements[5] = v.y * across;
    elements[6] = v.z * across;
    elements[7] = 0;
    elements[8] = axis.x * stretch;
    elements[9] = axis.y * stretch;
    elements[10] = axis.z * stretch;
    elements[11] = 0;
    elements[12] = muscle.centre.x;
    elements[13] = muscle.centre.y;
    elements[14] = muscle.centre.z;
    elements[15] = 1;
  }

  private stepSoft(soft: SoftState, dt: number, snap: boolean): void {
    const spec = soft.spec;
    const hostRotation = this.jointRotations[soft.host] as THREE.Quaternion;
    const hostScale = this.jointScales[soft.host] as THREE.Vector3;
    const target = va.copy(soft.local).multiply(hostScale).applyQuaternion(hostRotation).add(this.jointPositions[soft.host] as THREE.Vector3);
    // Authored already hanging under gravity; tip the host and the hang moves with it.
    const hostUp = vb.copy(UP).applyQuaternion(hostRotation);
    target.addScaledVector(hostUp, soft.sag);
    target.y -= soft.sag;

    if (snap) {
      soft.offset.set(0, 0, 0);
      soft.velocity.set(0, 0, 0);
    } else {
      const targetVelocity = vc.subVectors(target, soft.kinematic).multiplyScalar(1 / dt);
      soft.velocity.sub(targetVelocity);
      springStep(soft.offset, soft.velocity, spec.hz * Math.PI * 2, spec.damping, dt);
      // Some directions are held by the body wall: scale the slack per host axis.
      const inverse = qb.copy(hostRotation).invert();
      soft.offset.applyQuaternion(inverse);
      soft.offset.set(soft.offset.x * spec.freedom[0], soft.offset.y * spec.freedom[1], soft.offset.z * spec.freedom[2]);
      soft.offset.applyQuaternion(hostRotation);
      limitTravel(soft.offset, soft.velocity, spec.travel);
      soft.velocity.add(targetVelocity);
    }
    soft.kinematic.copy(target);
    soft.centre.copy(target).addScaledVector(soft.offset, this.looseness);

    // Jelly: stretch along the displacement, thin across it.
    const displaced = soft.offset.length() * this.looseness;
    const stretch = 1 + 0.9 * (displaced / soft.size);
    const thin = 1 / Math.sqrt(stretch);
    // The mass swells with its host as well as riding out on it.
    rotationMatrix.makeRotationFromQuaternion(hostRotation).scale(hostScale);
    const elements = soft.bone.matrixWorld.elements;
    const source = rotationMatrix.elements;
    if (displaced > 1e-6) {
      const n = vd.copy(soft.offset).normalize();
      const gain = stretch - thin;
      // (thin * I + gain * n n^T) * R, column by column.
      for (let column = 0; column < 3; column += 1) {
        const rx = source[column * 4] as number;
        const ry = source[column * 4 + 1] as number;
        const rz = source[column * 4 + 2] as number;
        const projection = (rx * n.x + ry * n.y + rz * n.z) * gain;
        elements[column * 4] = rx * thin + n.x * projection;
        elements[column * 4 + 1] = ry * thin + n.y * projection;
        elements[column * 4 + 2] = rz * thin + n.z * projection;
        elements[column * 4 + 3] = 0;
      }
    } else {
      for (let index = 0; index < 12; index += 1) elements[index] = source[index] as number;
    }
    elements[12] = soft.centre.x;
    elements[13] = soft.centre.y;
    elements[14] = soft.centre.z;
    elements[15] = 1;
  }

  private stepFur(dt: number, snap: boolean): void {
    const data = this.lagData;
    const count = this.anchors.length;
    const omega = 3.4 * Math.PI * 2;
    for (let index = 0; index < count; index += 1) {
      const anchor = this.anchors[index] as THREE.Vector3;
      const previous = this.anchorsPrevious[index] as THREE.Vector3;
      const lag = this.lag[index] as THREE.Vector3;
      const lagVelocity = this.lagVelocity[index] as THREE.Vector3;
      if (snap) {
        lag.set(0, 0, 0);
        lagVelocity.set(0, 0, 0);
      } else {
        // The coat's resting bend is against the skin's velocity (drag).
        const target = va.subVectors(previous, anchor).multiplyScalar(this.furDrag / dt / 0.012);
        const magnitude = target.length();
        if (magnitude > 0.85) target.multiplyScalar(0.85 / magnitude);
        lag.sub(target);
        springStep(lag, lagVelocity, omega, 0.42, dt);
        lag.add(target);
      }
      previous.copy(anchor);
      if (data) {
        data[index * 4] = lag.x;
        data[index * 4 + 1] = lag.y;
        data[index * 4 + 2] = lag.z;
      }
    }
    if (this.lagTexture) this.lagTexture.needsUpdate = true;
  }
}
