import * as THREE from "three";
import type { GroundSample } from "../cat/environment";
import { angleDelta, Random } from "../core/math";
import type { Physics } from "../physics/physics";

/**
 * The red dot.
 *
 * A spot of light that the person shines from their hand and leads the cat
 * about with. It is wherever the beam first meets something. It sits still a
 * little way in front of the cat for long enough to be sprung at, waits while
 * the cat winds itself up, and is somewhere else the instant the paws come
 * down. There is nothing there to catch, and no cat has ever been put off by
 * that. Whoever is holding it does not get up: it is kept to the floor in
 * front of them, and a cat that has wandered off is called back with it.
 *
 * Like the rest of the simulation it draws nothing.
 */

/** What whoever is holding the light can see of the cat. */
export interface DotCat {
  /** Where its chest is. */
  readonly position: THREE.Vector3;
  /** The height of whatever it is standing on. */
  readonly floor: number;
  /** Which way it is facing, radians about the vertical. */
  readonly yaw: number;
  /** True while it is gathered to spring at the dot. */
  readonly committed: boolean;
  /** True from when it lets fly until it is down again. */
  readonly sprung: boolean;
}

/** How far in front of the cat the dot is put down, metres: near enough to spring at, too far to walk onto. */
const TEASE = [0.7, 1.1] as const;
/** How long it is left where it is, seconds. */
const REST = [1.7, 3.1] as const;
/** How much longer than that it will wait for a cat that is winding itself up. */
const PATIENCE = 3.5;
/** A cat's chest nearer than this, and the dot is moved on before it is trodden on. */
const SHY = 0.34;
/** How fast it is swept from one place to the next, m/s: at leisure, and out from under a paw. */
const SWEEP = 3.4;
const SNATCH = 6;
/** How far the light carries well enough to play with, metres. */
const RANGE = 4.8;
/** How near their own feet it is put down, and how far out across the floor, metres. */
const REACH = [0.9, 4.2] as const;
/** How far round to either side of the way they are facing it is pointed, radians. */
const SECTOR = 1.3;
/** A hand is never quite steady: how far the light wanders about where it is pointed, metres. */
const TREMBLE = 0.003;
/**
 * How much room there has to be round a spot for it to be chosen: nothing
 * within the width of a paw. The light will wander by the tremble once it is
 * there, so the room is asked for that much wider than it is promised.
 */
const CLEAR = 0.03 + 2 * TREMBLE;

const AXES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const ground: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Dot {
  /** Where the light falls, and which way the surface it falls on is facing. Only meaningful while it is `on`. */
  readonly position = new THREE.Vector3();
  readonly normal = new THREE.Vector3(0, 1, 0);
  on = false;
  /** How many times the cat has come down on it. */
  pounced = 0;

  private readonly random: Random;
  /** Where the light comes from, and which way whoever holds it is facing. */
  readonly hand = new THREE.Vector3();
  private facing = 0;
  /** Where it is pointed, and where it is being moved to. */
  private readonly aim = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private resting = false;
  private rest = 0;
  private waited = 0;
  private speed = SWEEP;
  private fresh = false;
  private time = 0;

  constructor(private readonly physics: Physics, seed = 0xd07) {
    this.random = new Random(seed);
  }

  /** True while it is being held still on the spot it was pointed at: the only time there is any use in springing at it. */
  get still(): boolean {
    return this.on && this.resting && !this.fresh && this.position.distanceToSquared(this.aim) < 0.05 * 0.05;
  }

  /** Switches the light on, or moves the hand that is holding it. `facing` is the way its owner is turned. */
  shine(from: THREE.Vector3, facing: number): void {
    this.hand.copy(from);
    this.facing = facing;
    if (this.on) return;
    this.on = true;
    this.fresh = true;
    this.resting = false;
  }

  switchOff(): void {
    this.on = false;
  }

  update(dt: number, cat: DotCat): void {
    if (!this.on) return;
    this.time += dt;
    if (this.fresh) {
      // It comes on at their feet and is swept out to the cat from there.
      this.fresh = false;
      this.aim.set(this.hand.x, 0, this.hand.z);
      if (this.physics.groundBelow(this.hand.x, this.hand.z, this.hand.y, -0.5, ground)) this.aim.y = ground.y;
      this.move(cat, null, SWEEP);
    }
    if (this.resting) {
      this.rest -= dt;
      if (cat.committed) this.waited += dt;
      const near = Math.hypot(cat.position.x - this.aim.x, cat.position.z - this.aim.z);
      const crowded = !cat.committed && !cat.sprung && near < SHY && Math.abs(cat.floor - this.aim.y) < 0.3;
      // It is kept still for a cat that is about to spring, within reason, and for one that is
      // already in the air whatever happens: that is the whole game.
      const awaited = cat.sprung || (cat.committed && this.waited <= PATIENCE);
      if (crowded || (this.rest <= 0 && !awaited)) this.move(cat, this.aim, SWEEP);
    } else {
      va.subVectors(this.goal, this.aim);
      const left = va.length();
      const step = this.speed * dt;
      if (left <= step) {
        this.aim.copy(this.goal);
        this.resting = true;
        this.rest = this.random.range(REST[0], REST[1]);
        this.waited = 0;
      } else {
        this.aim.addScaledVector(va, step / left);
      }
    }
    this.fall();
  }

  /** The cat has come down on it: it is whisked away, and that is one more to the cat. */
  flee(paws: THREE.Vector3, cat: DotCat): void {
    if (!this.on) return;
    this.pounced += 1;
    this.move(cat, paws, SNATCH);
  }

  /** Starts it off for somewhere new, well away from `away`. Stays where it is if there is nowhere to go. */
  private move(cat: DotCat, away: THREE.Vector3 | null, speed: number): void {
    if (!this.choose(cat, away)) {
      // Left where it is, and thought about again in a moment.
      this.resting = true;
      this.rest = 0.5;
      return;
    }
    this.resting = false;
    this.speed = speed;
  }

  /**
   * Somewhere to put it next: in front of the cat for choice, a little to one
   * side or the other, where the beam can get at it and a cat could land.
   */
  private choose(cat: DotCat, away: THREE.Vector3 | null): boolean {
    const random = this.random;
    // A cat that has got up on something is led back down to the floor, if there is floor to lead it to.
    for (let pass = cat.floor > 0.15 ? 0 : 1; pass < 2; pass += 1) {
      const floor = pass === 0 ? 0 : cat.floor;
      for (let attempt = 0; attempt < 14; attempt += 1) {
        // Try in front first, then anywhere round it.
        const angle = cat.yaw + random.signed() * (attempt < 8 ? 0.8 : Math.PI);
        const radius = random.range(TEASE[0], TEASE[1]);
        const x = cat.position.x + Math.sin(angle) * radius;
        const z = cat.position.z + Math.cos(angle) * radius;
        if (away && Math.hypot(x - away.x, z - away.z) < 0.55) continue;
        if (this.lit(x, z, floor)) return true;
      }
    }
    // No cat within reach of the light: it is played about on the floor in front of them instead.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const angle = random.range(0, Math.PI * 2);
      const radius = random.range(1.3, 2.8);
      if (this.lit(this.hand.x + Math.sin(angle) * radius, this.hand.z + Math.cos(angle) * radius, 0)) return true;
    }
    return false;
  }

  /** True, and `goal` set, if the light can be put down at this spot on a floor at this height with room for a cat. */
  private lit(x: number, z: number, floor: number): boolean {
    const physics = this.physics;
    // Out in front of them, where it can be pointed without getting up or turning round.
    const out = Math.hypot(x - this.hand.x, z - this.hand.z);
    if (out < REACH[0] || out > REACH[1]) return false;
    if (Math.abs(angleDelta(this.facing, Math.atan2(x - this.hand.x, z - this.hand.z))) > SECTOR) return false;
    if (!physics.groundBelow(x, z, floor + 0.25, floor - 0.1, ground) || Math.abs(ground.y - floor) > 0.05) return false;
    const y = ground.y;
    const spot = va.set(x, y + 0.012, z);
    const beam = vb.subVectors(spot, this.hand);
    const length = beam.length();
    if (length > RANGE || length < 0.4) return false;
    beam.multiplyScalar(1 / length);
    if (physics.raycast(this.hand, beam, length, "solid") < length - 0.03) return false;
    // Nothing low overhead, and nothing right beside it.
    spot.y = y + 0.06;
    if (physics.raycast(spot, UP, 0.5, "solid") < 0.5) return false;
    for (const [dx, dz] of AXES) {
      vb.set(x + dx * 0.2, spot.y, z + dz * 0.2);
      if (physics.sweepBall(spot, vb, CLEAR, "solid") < 1) return false;
    }
    this.goal.set(x, y + 0.004, z);
    return true;
  }

  /** Works out where the light falls: on the first thing between the hand and where it is pointed. */
  private fall(): void {
    va.set(this.aim.x + Math.sin(this.time * 31) * TREMBLE, this.aim.y, this.aim.z + Math.cos(this.time * 27) * TREMBLE);
    const beam = vb.subVectors(va, this.hand);
    const length = beam.length();
    if (length < 1e-4) return;
    beam.multiplyScalar(1 / length);
    this.normal.copy(UP);
    const reach = Math.min(length, this.physics.raycast(this.hand, beam, length + 0.02, "solid", this.normal));
    this.position.copy(this.hand).addScaledVector(beam, reach);
  }
}
