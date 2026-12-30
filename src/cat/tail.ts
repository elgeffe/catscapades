import * as THREE from "three";
import { clamp, lerp } from "../core/math";

/**
 * The tail: a chain of particles chasing a posed curve.
 *
 * Behaviour sets the *shape* the cat is holding (carried high and hooked when
 * pleased, low and straight when stalking, lashing when annoyed). The chain
 * follows that shape with stiffness that falls away towards the tip, so the
 * base is steered by the pelvis and the tip arrives late, overshoots and
 * settles. That lag is the whole character of a cat's tail.
 */
export class TailSim {
  readonly points: THREE.Vector3[] = [];
  /** Elevation of the tail base above straight-back, radians. */
  lift = 0.35;
  /** Upward curl spread along the whole tail, radians. Negative droops. */
  curl = 0.5;
  /** Sideways curve, radians; positive bends to the cat's left. */
  sway = 0;
  /** Extra curl in the last third: the question-mark tip. */
  hook = 0;
  /** Multiplier on how firmly the shape is held. */
  stiffness = 1;
  /** Bristle factor for the fur (read by the renderer); 0 sleek .. 1 bottle-brush. */
  puff = 0;

  /** How high the ground is under each point of it, base to tip, where that is known; what is not finite is taken from the height `step` is given. */
  readonly floors: number[] = [];

  private readonly previous: THREE.Vector3[] = [];
  private readonly goals: THREE.Vector3[] = [];
  private accumulator = 0;
  private readonly rootPrevious = new THREE.Vector3();
  private readonly rotationPrevious = new THREE.Quaternion();
  private started = false;

  constructor(readonly segments: number, readonly segmentLength: number, private readonly radius = 0.014) {
    for (let index = 0; index <= segments; index += 1) {
      this.points.push(new THREE.Vector3());
      this.previous.push(new THREE.Vector3());
      this.goals.push(new THREE.Vector3());
    }
  }

  /** Snaps the tail onto its goal shape. */
  reset(root: THREE.Vector3, rotation: THREE.Quaternion): void {
    this.computeGoals(root, rotation);
    for (let index = 0; index <= this.segments; index += 1) {
      (this.points[index] as THREE.Vector3).copy(this.goals[index] as THREE.Vector3);
      (this.previous[index] as THREE.Vector3).copy(this.goals[index] as THREE.Vector3);
    }
    this.rootPrevious.copy(root);
    this.rotationPrevious.copy(rotation);
    this.accumulator = 0;
    this.started = true;
  }

  /** Carries every particle by a displacement, e.g. when the cat is teleported. */
  translate(offset: THREE.Vector3): void {
    for (let index = 0; index <= this.segments; index += 1) {
      (this.points[index] as THREE.Vector3).add(offset);
      (this.previous[index] as THREE.Vector3).add(offset);
    }
    this.rootPrevious.add(offset);
  }

  step(dt: number, root: THREE.Vector3, rotation: THREE.Quaternion, groundHeight: number): void {
    if (!this.started) {
      this.reset(root, rotation);
      return;
    }
    const STEP = 1 / 120;
    this.accumulator = Math.min(this.accumulator + dt, STEP * 6);
    const steps = Math.floor(this.accumulator / STEP);
    if (steps === 0) return;
    this.accumulator -= steps * STEP;
    for (let step = 1; step <= steps; step += 1) {
      // Interpolate the root across the substeps so a fast turn does not arrive as one jolt.
      const t = step / steps;
      const stepRoot = scratchRoot.lerpVectors(this.rootPrevious, root, t);
      const stepRotation = scratchRotation.copy(this.rotationPrevious).slerp(rotation, t);
      this.substep(STEP, stepRoot, stepRotation, groundHeight);
    }
    this.rootPrevious.copy(root);
    this.rotationPrevious.copy(rotation);
  }

  private computeGoals(root: THREE.Vector3, rotation: THREE.Quaternion): void {
    const n = this.segments;
    const frame = scratchFrame.copy(rotation).multiply(scratchTurn.setFromAxisAngle(X_AXIS, this.lift));
    (this.goals[0] as THREE.Vector3).copy(root);
    for (let index = 1; index <= n; index += 1) {
      const t = index / n;
      // Curl is spread evenly; the hook is concentrated towards the tip.
      const hookShare = t > 0.6 ? (t - 0.6) / 0.4 : 0;
      const pitch = this.curl / n + (this.hook * hookShare * 2.5) / n;
      const yaw = -(this.sway / n) * (0.4 + 1.2 * t);
      frame.multiply(scratchTurn.setFromAxisAngle(X_AXIS, pitch)).multiply(scratchTurn.setFromAxisAngle(Y_AXIS, yaw));
      const direction = scratchDirection.set(0, 0, -1).applyQuaternion(frame);
      (this.goals[index] as THREE.Vector3)
        .copy(this.goals[index - 1] as THREE.Vector3)
        .addScaledVector(direction, this.segmentLength);
    }
  }

  private substep(dt: number, root: THREE.Vector3, rotation: THREE.Quaternion, groundHeight: number): void {
    const n = this.segments;
    this.computeGoals(root, rotation);
    (this.points[0] as THREE.Vector3).copy(root);
    (this.previous[0] as THREE.Vector3).copy(root);
    const retain = Math.exp(-4.2 * dt);
    for (let index = 1; index <= n; index += 1) {
      const t = index / n;
      const under = this.floors[index] ?? Number.NaN;
      const floor = (Number.isFinite(under) ? under : groundHeight) + this.radius;
      const point = this.points[index] as THREE.Vector3;
      const previous = this.previous[index] as THREE.Vector3;
      const vx = (point.x - previous.x) * retain;
      const vy = (point.y - previous.y) * retain;
      const vz = (point.z - previous.z) * retain;
      previous.copy(point);
      point.x += vx;
      point.y += vy - 1.6 * dt * dt * (0.3 + t);
      point.z += vz;
      // Muscle tone: strong at the root, a suggestion at the tip.
      const rate = this.stiffness * lerp(46, 6.5, Math.pow(t, 0.7));
      point.lerp(this.goals[index] as THREE.Vector3, clamp(1 - Math.exp(-rate * dt), 0, 1));
      if (point.y < floor) {
        point.y = floor;
        // Drag along the floor.
        previous.x = lerp(previous.x, point.x, 0.25);
        previous.z = lerp(previous.z, point.z, 0.25);
      }
    }
    // Vertebrae do not stretch.
    for (let index = 1; index <= n; index += 1) {
      const point = this.points[index] as THREE.Vector3;
      const parent = this.points[index - 1] as THREE.Vector3;
      const offset = scratchDirection.subVectors(point, parent);
      const length = offset.length();
      if (length < 1e-9) offset.set(0, 0, -1);
      else offset.multiplyScalar(1 / length);
      point.copy(parent).addScaledVector(offset, this.segmentLength);
    }
  }
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const scratchRoot = new THREE.Vector3();
const scratchRotation = new THREE.Quaternion();
const scratchFrame = new THREE.Quaternion();
const scratchTurn = new THREE.Quaternion();
const scratchDirection = new THREE.Vector3();
