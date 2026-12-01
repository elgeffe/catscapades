import * as THREE from "three";
import type { GroundSample } from "../cat/environment";
import { clamp, Random } from "../core/math";
import type { Physics } from "../physics/physics";

/**
 * The fly.
 *
 * The one thing in the flat that is alive, small, and not the cat's to knock
 * over. It buzzes about wherever the cat is, now and then right under its
 * nose, and every so often it comes down — on the floor for choice,
 * sometimes on a table top or a wall — and sits there. A cat that walks up
 * to it sees it go. One that creeps up, or springs from far enough off,
 * does not.
 *
 * Like the rest of the simulation it draws nothing and makes no sound: the
 * picture and the buzz are made elsewhere, from where it says it is.
 */

export type FlyState = "flying" | "perched" | "caught" | "away";

/** What a fly makes of a cat. */
export interface FlyThreat {
  /** Where its chest is. */
  readonly position: THREE.Vector3;
  /** Which way it is facing, radians about the vertical. */
  readonly yaw: number;
  /** How fast it is going over the ground, m/s. */
  readonly speed: number;
  /** True once it has sprung: by then it is too late to see it coming. */
  readonly sprung: boolean;
}

/** How fast it flies, m/s. */
const CRUISE = 1.5;
/** How far it will follow a cat about, metres. Beyond that it keeps to its own corner. */
const FOLLOW = 5;
/** Nearer than this, level with it, a cat is too close whatever it is doing. */
const TOO_CLOSE = 0.26;
/** A cat going faster than this is seen coming, from further off the faster it comes. */
const BRISK = 0.7;
const SEEN_FROM = 0.75;
/** How long what is left of it lies there once caught, seconds. */
const LIES = 1.3;
/** Its size, for keeping clear of things. */
const BODY = 0.02;
/** How often, of all the places it might make for next, it picks the end of the cat's nose. */
const CHEEK = 0.24;

const AXES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const ground: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const want = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Fly {
  /** What sort of thing it is. A bird is a fly as far as the cat's eyes and paws go, and nothing like one otherwise: see `bird.ts`. */
  readonly kind: "fly" | "bird" = "fly";
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  /** Which way is out from what it is sitting on: up on a table, sideways on a wall. */
  readonly normal = new THREE.Vector3(0, 1, 0);
  /** Which way it is pointing, radians about the vertical. */
  heading = 0;
  state: FlyState = "flying";
  /** Seconds it has been doing what it is doing. */
  age = 0;
  /** How many have been caught. */
  caught = 0;

  protected readonly random: Random;
  private readonly goal = new THREE.Vector3();
  private readonly perch = new THREE.Vector3();
  private readonly perchNormal = new THREE.Vector3(0, 1, 0);
  /** True while it is coming down to `perch`. */
  private landing = false;
  /** Seconds left of sitting, of flying before it looks for somewhere to sit, or of being away. */
  protected stay = 0;
  private retarget = 0;
  private weave = 0;
  private fidget = 0;

  /**
   * `haunt` is the corner of the flat it keeps to when there is no cat to
   * bother, and where the next one turns up when this one has been eaten.
   */
  constructor(protected readonly physics: Physics, protected readonly haunt: THREE.Vector3, seed = 0xf1a) {
    this.random = new Random(seed);
    this.arrive();
  }

  /** True when it is sitting on something a cat could come down on. */
  get grounded(): boolean {
    return this.state === "perched" && this.normal.y > 0.7;
  }

  /** True while there is a fly to be seen. */
  get about(): boolean {
    return this.state === "flying" || this.state === "perched";
  }

  update(dt: number, threat: FlyThreat | null): void {
    this.age += dt;
    switch (this.state) {
      case "away":
        // Another one finds its way in sooner or later.
        if (this.age >= this.stay) this.arrive();
        break;
      case "caught":
        this.drop(dt);
        if (this.age >= LIES) {
          this.state = "away";
          this.age = 0;
          this.stay = this.random.range(35, 60);
        }
        break;
      case "perched":
        this.sit(dt, threat);
        break;
      default:
        this.fly(dt, threat);
        break;
    }
  }

  /** Something loud, or something large, close by: off it goes. */
  scare(from: THREE.Vector3): void {
    if (this.state === "perched") this.takeOff(from);
  }

  /** Under a paw, or knocked out of the air by one. */
  catch(): void {
    if (!this.about) return;
    this.state = "caught";
    this.age = 0;
    this.landing = false;
    this.velocity.set(0, 0, 0);
    this.caught += 1;
  }

  /** Sits it down at a spot and keeps it there: for tests and for pictures. */
  perchAt(point: THREE.Vector3, seconds: number, normal = UP): void {
    this.state = "perched";
    this.age = 0;
    this.landing = false;
    this.position.copy(point);
    this.normal.copy(normal);
    this.velocity.set(0, 0, 0);
    this.stay = seconds;
  }

  // ---- in the air ------------------------------------------------------------------------

  private arrive(): void {
    this.state = "flying";
    this.age = 0;
    this.landing = false;
    this.position.copy(this.haunt);
    this.velocity.set(0, 0, 0);
    this.goal.copy(this.haunt);
    this.stay = this.random.range(2.5, 5);
    this.retarget = 0;
  }

  private fly(dt: number, threat: FlyThreat | null): void {
    const position = this.position;
    // Round the cat if there is one about and in sight, otherwise its own corner.
    let anchor = this.haunt;
    if (threat && threat.position.distanceToSquared(position) < FOLLOW * FOLLOW) {
      va.copy(threat.position);
      va.y += 0.25;
      if (this.clear(position, va)) anchor = threat.position;
    }
    this.stay -= dt;
    this.retarget -= dt;
    if (!this.landing && this.stay <= 0) {
      if (this.choosePerch(anchor)) {
        this.landing = true;
        this.goal.copy(this.perch).addScaledVector(this.perchNormal, 0.012);
      } else {
        this.stay = 0.7;
      }
    }
    if (!this.landing && (this.retarget <= 0 || position.distanceToSquared(this.goal) < 0.04)) this.chooseGoal(anchor, anchor === this.haunt ? null : threat);

    want.subVectors(this.goal, position);
    const distance = want.length();
    if (this.landing && distance < 0.035) {
      this.land();
      return;
    }
    // Coming in to land it slows; otherwise it goes flat out and never in a straight line.
    const pace = this.landing ? clamp(distance * 3.2, 0.22, CRUISE) : CRUISE;
    if (distance > 1e-6) want.multiplyScalar(pace / distance);
    this.weave += dt * 19;
    const loose = this.landing ? clamp(distance * 2, 0, 1) : 1;
    want.x += Math.sin(this.weave) * 0.5 * loose;
    want.y += Math.sin(this.weave * 1.37 + 1) * 0.35 * loose;
    want.z += Math.cos(this.weave * 0.81) * 0.5 * loose;
    this.velocity.lerp(want, 1 - Math.exp(-7 * dt));

    va.copy(position).addScaledVector(this.velocity, dt);
    if (this.physics.sweepBall(position, va, BODY, "solid") < 1) {
      // Something in the way: off it and think again.
      this.velocity.multiplyScalar(-0.4);
      this.landing = false;
      this.stay = Math.max(this.stay, 0.6);
      this.retarget = 0;
    } else {
      position.copy(va);
    }
    if (Math.hypot(this.velocity.x, this.velocity.z) > 0.05) this.heading = Math.atan2(this.velocity.x, this.velocity.z);
  }

  private clear(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return this.physics.sweepBall(from, to, BODY, "solid") >= 1;
  }

  /**
   * Somewhere to make for next: anywhere near `anchor` it can get to in a
   * straight line. With a cat to bother, every so often that is right under
   * its nose, which is where a paw can reach.
   */
  private chooseGoal(anchor: THREE.Vector3, cat: FlyThreat | null): void {
    const random = this.random;
    this.retarget = random.range(0.45, 1.1);
    if (cat && cat.speed < BRISK && random.next() < CHEEK) {
      const ahead = random.range(0.2, 0.3);
      const across = random.signed() * 0.07;
      const fx = Math.sin(cat.yaw);
      const fz = Math.cos(cat.yaw);
      va.set(cat.position.x + fx * ahead + fz * across, cat.position.y + random.range(-0.04, 0.12), cat.position.z + fz * ahead - fx * across);
      if (this.clear(this.position, va)) {
        this.goal.copy(va);
        return;
      }
    }
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const angle = random.range(0, Math.PI * 2);
      const radius = random.range(0.4, 1.9);
      va.set(anchor.x + Math.sin(angle) * radius, clamp(anchor.y + random.range(0.1, 1.1), 0.3, 1.9), anchor.z + Math.cos(angle) * radius);
      if (!this.clear(this.position, va)) continue;
      this.goal.copy(va);
      return;
    }
    // Hemmed in: hang about where it is.
    this.goal.copy(this.position);
    this.goal.y = clamp(this.goal.y + random.signed() * 0.15, 0.3, 1.9);
    this.retarget = 0.3;
  }

  /**
   * Somewhere to sit. The floor near `anchor` more often than not, with room
   * round it and nothing over it; otherwise the top of something, or a wall.
   */
  private choosePerch(anchor: THREE.Vector3): boolean {
    const random = this.random;
    const physics = this.physics;
    const position = this.position;
    const floor = physics.groundBelow(anchor.x, anchor.z, anchor.y + 0.1, anchor.y - 1.2, ground) ? ground.y : 0;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const kind = random.next();
      if (kind < 0.18) {
        // A wall, or the side of whatever is nearest that way.
        const [dx, dz] = random.pick(AXES);
        if (position.y < 0.6 || position.y > 1.8) continue;
        va.set(dx, 0, dz);
        const reach = physics.raycast(position, va, 4, "solid");
        if (reach >= 4 || reach < 0.1) continue;
        this.perch.copy(position).addScaledVector(va, reach - 0.004);
        this.perchNormal.set(-dx, 0, -dz);
        return true;
      }
      const angle = random.range(0, Math.PI * 2);
      const radius = random.range(0.85, 2.1);
      const x = anchor.x + Math.sin(angle) * radius;
      const z = anchor.z + Math.cos(angle) * radius;
      if (kind < 0.4) {
        // The top of a table, a counter, the arm of the sofa.
        if (!physics.groundBelow(x, z, 1.6, floor + 0.25, ground)) continue;
        va.set(x, ground.y + 0.03, z);
        if (!this.clear(position, va)) continue;
        this.perch.set(x, ground.y + 0.004, z);
        this.perchNormal.set(0, 1, 0);
        return true;
      }
      // The floor the cat is on: out in the open, where it can be got at.
      if (!physics.groundBelow(x, z, floor + 0.3, floor - 0.1, ground) || Math.abs(ground.y - floor) > 0.06) continue;
      va.set(x, ground.y + 0.08, z);
      if (physics.raycast(va, UP, 0.9, "solid") < 0.9) continue;
      let open = true;
      for (const [dx, dz] of AXES) {
        vb.set(x + dx * 0.24, va.y, z + dz * 0.24);
        if (physics.sweepBall(va, vb, 0.03, "solid") < 1) open = false;
      }
      if (!open || !this.clear(position, va)) continue;
      this.perch.set(x, ground.y + 0.004, z);
      this.perchNormal.set(0, 1, 0);
      return true;
    }
    return false;
  }

  private land(): void {
    this.state = "perched";
    this.age = 0;
    this.landing = false;
    this.position.copy(this.perch);
    this.normal.copy(this.perchNormal);
    this.velocity.set(0, 0, 0);
    // Longer on the floor than anywhere: it has found something.
    this.stay = this.normal.y > 0.7 && this.position.y < 0.2 ? this.random.range(7, 13) : this.random.range(4, 8);
    this.fidget = this.random.range(0.6, 1.6);
  }

  // ---- sitting ---------------------------------------------------------------------------

  private sit(dt: number, threat: FlyThreat | null): void {
    this.stay -= dt;
    // It turns about on the spot as it rubs its legs.
    this.fidget -= dt;
    if (this.fidget <= 0) {
      this.fidget = this.random.range(0.7, 2.2);
      this.heading += this.random.signed() * 1.4;
    }
    if (threat && !threat.sprung && Math.abs(threat.position.y - this.position.y) < 0.7) {
      const near = Math.hypot(threat.position.x - this.position.x, threat.position.z - this.position.z);
      if (near < TOO_CLOSE || (threat.speed > BRISK && near < SEEN_FROM + threat.speed * 0.3)) {
        this.takeOff(threat.position);
        return;
      }
    }
    if (this.stay <= 0) this.takeOff(null);
  }

  private takeOff(from: THREE.Vector3 | null): void {
    const random = this.random;
    this.state = "flying";
    this.age = 0;
    this.landing = false;
    this.stay = random.range(2.5, 6);
    // Up and out from what it was on, and away from whatever it was that came.
    this.velocity.copy(this.normal).multiplyScalar(0.9);
    if (from) {
      const dx = this.position.x - from.x;
      const dz = this.position.z - from.z;
      const length = Math.hypot(dx, dz);
      if (length > 1e-4) {
        this.velocity.x += (dx / length) * 1.1;
        this.velocity.z += (dz / length) * 1.1;
      }
    } else {
      const angle = random.range(0, Math.PI * 2);
      this.velocity.x += Math.sin(angle) * 0.6;
      this.velocity.z += Math.cos(angle) * 0.6;
    }
    this.velocity.y += 0.5;
    this.goal.copy(this.position).addScaledVector(this.velocity, 0.7);
    this.goal.y = clamp(this.goal.y, 0.45, 1.9);
    this.retarget = 0.5;
  }

  // ---- caught ----------------------------------------------------------------------------

  /** Knocked out of the air it falls to whatever is under it; under a paw it is already there. */
  private drop(dt: number): void {
    const position = this.position;
    if (!this.physics.groundBelow(position.x, position.z, position.y + 0.05, position.y - 3, ground)) return;
    const floor = ground.y + 0.004;
    if (position.y <= floor) {
      position.y = floor;
      this.velocity.set(0, 0, 0);
      this.normal.set(0, 1, 0);
      return;
    }
    this.velocity.y -= 9.81 * dt;
    position.y = Math.max(floor, position.y + this.velocity.y * dt);
  }
}
