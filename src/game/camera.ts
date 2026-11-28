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
 *
 * A short boom is a poor view: a cat with its back to a wall would fill the
 * picture. So when the camera is squeezed and nobody is steering it, it looks
 * for somewhere better to stand: round to one side, or higher up, whichever
 * gives the longest clear boom for the least turning. Whatever squeeze is
 * left is eased by widening the lens.
 *
 * The stick is relative to the camera, so a camera that steps aside by itself
 * would turn a cat that was only being walked along a worktop. While the
 * stick is held one way, "forwards" therefore keeps the meaning it had before
 * the camera moved; it takes the new one when the stick is let go or thrown
 * somewhere else.
 */

/** How thick the camera is: it keeps this far from anything solid, metres. */
const BODY = 0.11;
/** The boom never gets shorter than this, whatever is in the way. */
const SHORTEST = 0.28;
/** The camera is squeezed when it has less than this share of the boom it wants. */
const SQUEEZED = 0.75;
/** Seconds the player's hand must be off the camera before it moves of its own accord. */
const HANDS_OFF = 1.1;
/**
 * Ways to step aside, radians of yaw, and ways to rise, radians of pitch. One
 * of them is a way down: under a wall cupboard the only long view is a low one.
 */
const SWINGS = [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5] as const;
const LIFTS = [0, 0.35, 0.7, 1.05, -0.3] as const;
/** What turning aside and rising cost, in metres of boom per radian: a small gain is not worth a big swing. */
const SWING_COST = 0.3;
const LIFT_COST = 0.45;
/** Extra cost of leaving where the camera already is, so it does not hop from side to side. */
const MOVE_COST = 0.15;
const STEEPEST = 1.4;
const SHALLOWEST = -0.25;
/** Degrees the lens opens by when the boom is at its shortest. */
const WIDEN = 16;

export class FollowCamera {
  yaw = 0;
  pitch = 0.3;
  distance = 1.4;
  /** Seconds since the player last moved the camera. */
  hands = 10;
  private readonly focus = new THREE.Vector3();
  private boom = 1.4;
  /** Pitch added to see over whatever is behind the cat. It goes away again once there is room. */
  private lift = 0;
  /** How far the camera has stepped aside since the stick was last pushed: yaw the controls do not follow. */
  private slip = 0;
  private pushed = false;
  private pushedTowards = 0;
  private started = false;
  private readonly lens: number;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly physics: Physics) {
    this.lens = camera.fov;
  }

  /** Jumps straight to its resting place behind a cat facing `yaw`. */
  snap(target: THREE.Vector3, yaw: number): void {
    this.yaw = yaw;
    this.focus.copy(target);
    this.boom = this.distance;
    this.lift = 0;
    this.slip = 0;
    this.started = true;
    this.hands = 10;
  }

  /** Swings the camera: `x` to the right, `y` up, in radians. */
  look(x: number, y: number, zoom: number): void {
    if (x !== 0 || y !== 0) {
      this.hands = 0;
      // The player takes over from what is on screen, not from where the camera would rather be.
      this.pitch += this.lift;
      this.lift = 0;
      this.slip = 0;
    }
    this.yaw -= x;
    this.pitch = clamp(this.pitch - y, SHALLOWEST, 1.25);
    this.distance = clamp(this.distance + zoom, 0.75, 2.8);
  }

  /**
   * Follows `target` (the middle of the cat). `heading` and `speed` let it
   * swing round behind a cat that is going somewhere.
   */
  update(dt: number, target: THREE.Vector3, heading: number, speed: number): void {
    if (!this.started) this.snap(target, heading);
    this.hands += dt;
    this.focus.x = damp(this.focus.x, target.x, 14, dt);
    this.focus.z = damp(this.focus.z, target.z, 14, dt);
    // Height follows more lazily, so hops and stairs do not bounce the picture.
    this.focus.y = damp(this.focus.y, target.y + 0.1, 7, dt);

    const free = this.hands > HANDS_OFF;
    // Only chase the heading when the cat is moving away or across; never fight a cat walking towards the lens.
    const chasing = free && speed > 0.4 && Math.abs(angleDelta(this.yaw, heading)) < 2.4;
    let aim = chasing ? heading : this.yaw;
    let rate = chasing ? 0.5 + Math.min(1.3, speed * 0.45) : 0;
    let lift = 0;
    let stepping = false;
    if (free && this.reach(aim, this.pitch) < this.distance * SQUEEZED) {
      let best = -Infinity;
      let swing = 0;
      for (const sideways of SWINGS) {
        for (const upwards of LIFTS) {
          const turned = Math.abs(angleDelta(this.yaw, aim + sideways));
          const score = this.reach(aim + sideways, this.pitch + upwards) - SWING_COST * Math.abs(sideways) - LIFT_COST * Math.abs(upwards) - MOVE_COST * turned;
          if (score > best + 1e-4) {
            best = score;
            swing = sideways;
            lift = upwards;
          }
        }
      }
      aim += swing;
      // Stepping aside is done briskly: every moment spent squeezed is a moment of bad picture.
      if (swing !== 0) {
        rate = Math.max(rate, 3);
        stepping = true;
      }
    }
    if (rate > 0) {
      const before = this.yaw;
      this.yaw = dampAngle(this.yaw, aim, rate, dt);
      if (stepping && this.pushed) this.slip += angleDelta(before, this.yaw);
    }
    if (free) this.lift = damp(this.lift, lift, Math.abs(lift) > Math.abs(this.lift) ? 5 : 1.4, dt);

    aimAlong(direction, this.yaw, clamp(this.pitch + this.lift, SHALLOWEST, STEEPEST));
    wanted.copy(this.focus).addScaledVector(direction, this.distance);
    const clear = this.physics.sweepBall(this.focus, wanted, BODY, "solid") * this.distance;
    const allowed = Math.max(SHORTEST, clear - 0.02);
    this.boom = allowed < this.boom ? damp(this.boom, allowed, 30, dt) : damp(this.boom, allowed, 3.2, dt);
    this.camera.position.copy(this.focus).addScaledVector(direction, this.boom);

    // Close in, look a little over the cat's back and through a wider lens, so that there is still a room to see.
    const squeeze = clamp(1 - this.boom / Math.max(this.distance, 1e-3), 0, 1);
    wanted.copy(this.focus);
    wanted.y += 0.09 * squeeze;
    this.camera.lookAt(wanted);
    const fov = this.lens + WIDEN * squeeze * squeeze;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * The direction "forward" on the stick means, given where the stick is now
   * (`x` to the right, `y` forwards). It is the way the camera faces, less
   * whatever the camera has turned by itself while the stick was held.
   */
  steer(x: number, y: number): number {
    if (Math.hypot(x, y) < 0.2) {
      this.pushed = false;
      this.slip = 0;
      return this.yaw;
    }
    const towards = Math.atan2(x, y);
    if (!this.pushed || Math.abs(angleDelta(this.pushedTowards, towards)) > 0.9) {
      this.pushed = true;
      this.pushedTowards = towards;
      this.slip = 0;
    }
    return this.yaw - this.slip;
  }

  /** How long a boom could be in this direction before something solid stopped it, metres. */
  private reach(yaw: number, pitch: number): number {
    aimAlong(direction, yaw, clamp(pitch, SHALLOWEST, STEEPEST));
    wanted.copy(this.focus).addScaledVector(direction, this.distance);
    return this.physics.sweepBall(this.focus, wanted, BODY, "solid") * this.distance;
  }
}

/** The way from the cat to a camera at this yaw and pitch. */
function aimAlong(out: THREE.Vector3, yaw: number, pitch: number): THREE.Vector3 {
  const cosine = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cosine, Math.sin(pitch), -Math.cos(yaw) * cosine);
}

const direction = new THREE.Vector3();
const wanted = new THREE.Vector3();
