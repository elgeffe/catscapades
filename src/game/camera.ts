import * as THREE from "three";
import { angleDelta, clamp, damp, dampAngle } from "../core/math";
import type { Physics } from "../physics/physics";

/**
 * A third-person camera on a boom behind the cat.
 *
 * The player swings it with the mouse or the right stick. Left alone while
 * the cat is on the move, it drifts round behind. The boom shortens rather
 * than let the camera pass through a wall, and comes back out slowly so that
 * brushing past a table leg does not make the picture lurch.
 */
export class FollowCamera {
  yaw = 0;
  pitch = 0.3;
  distance = 1.55;
  /** Seconds since the player last moved the camera. */
  hands = 10;
  private readonly focus = new THREE.Vector3();
  private boom = 1.55;
  private started = false;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly physics: Physics) {}

  /** Jumps straight to its resting place behind a cat facing `yaw`. */
  snap(target: THREE.Vector3, yaw: number): void {
    this.yaw = yaw;
    this.focus.copy(target);
    this.boom = this.distance;
    this.started = true;
    this.hands = 10;
  }

  /** Swings the camera: `x` to the right, `y` up, in radians. */
  look(x: number, y: number, zoom: number): void {
    if (x !== 0 || y !== 0) this.hands = 0;
    this.yaw -= x;
    this.pitch = clamp(this.pitch - y, -0.25, 1.25);
    this.distance = clamp(this.distance + zoom, 0.75, 2.8);
  }

  /**
   * Follows `target` (the middle of the cat). `heading` and `speed` let it
   * swing round behind a cat that is going somewhere.
   */
  update(dt: number, target: THREE.Vector3, heading: number, speed: number): void {
    if (!this.started) this.snap(target, heading);
    this.hands += dt;
    if (this.hands > 1.1 && speed > 0.4) {
      // Only chase the heading when the cat is moving away or across; never fight a cat walking towards the lens.
      const behind = angleDelta(this.yaw, heading);
      if (Math.abs(behind) < 2.4) this.yaw = dampAngle(this.yaw, heading, 0.5 + Math.min(1.3, speed * 0.45), dt);
    }
    this.focus.x = damp(this.focus.x, target.x, 14, dt);
    this.focus.z = damp(this.focus.z, target.z, 14, dt);
    // Height follows more lazily, so hops and stairs do not bounce the picture.
    this.focus.y = damp(this.focus.y, target.y + 0.1, 7, dt);

    const cosine = Math.cos(this.pitch);
    direction.set(-Math.sin(this.yaw) * cosine, Math.sin(this.pitch), -Math.cos(this.yaw) * cosine);
    wanted.copy(this.focus).addScaledVector(direction, this.distance);
    const clear = this.physics.sweepBall(this.focus, wanted, 0.11, "solid") * this.distance;
    const allowed = Math.max(0.28, clear - 0.02);
    this.boom = allowed < this.boom ? damp(this.boom, allowed, 30, dt) : damp(this.boom, allowed, 3.2, dt);
    this.camera.position.copy(this.focus).addScaledVector(direction, this.boom);
    this.camera.lookAt(this.focus);
  }

  /** The camera's heading: the direction "forward" on the stick means. */
  get forwardYaw(): number {
    return this.yaw;
  }
}

const direction = new THREE.Vector3();
const wanted = new THREE.Vector3();
