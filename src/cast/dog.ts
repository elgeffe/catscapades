import * as THREE from "three";
import { angleDelta, clamp, damp } from "../core/math";
import type { CastWorld } from "./world";

/**
 * A dog on a rope. It would like to get at the cat and it cannot: the rope
 * is a known length, and everything about it is that length. Inside it a
 * cat is barked at, rushed at and sent off with a fright. A hand's breadth
 * outside it a cat can sit down and wash.
 */

export interface DogSpec {
  readonly id: string;
  /** What it is tied to, on the ground, and how much rope it has, metres. */
  readonly anchor: THREE.Vector3;
  readonly rope: number;
  /** Where it lies when there is nothing doing. */
  readonly bed: THREE.Vector3;
  /** How thick a cushion it has there, metres. */
  readonly cushion?: number;
  readonly tint?: number;
  /** How big it is, as a multiple of a terrier. */
  readonly size?: number;
}

/** How far outside its rope a cat gets it on its feet, metres; and how far outside it sets it off. */
const NOTICE = 3;
const PROVOKE = 0.9;
const RUSH = 4.6;
const WALK = 1.2;
/** A cat this near its teeth has had a fright. */
const SNAP = 0.5;

const va = new THREE.Vector3();

export class Dog {
  readonly id: string;
  readonly position = new THREE.Vector3();
  heading = 0;
  state: "down" | "up" | "rush" = "down";
  /** 0..1 as it is on its feet, and 0..1 as the rope is pulled tight. */
  stood = 0;
  taut = 0;
  /** Seconds since it last barked. */
  barked = 10;
  /** How many times it has gone for the cat. */
  rushes = 0;
  /** True once something has made it too busy to mind the cat. */
  busy = false;
  readonly spec: DogSpec;
  private growled = 10;

  constructor(private readonly world: CastWorld, spec: DogSpec) {
    this.id = spec.id;
    this.spec = spec;
    this.position.copy(spec.bed);
    this.heading = Math.atan2(spec.anchor.x - spec.bed.x, spec.anchor.z - spec.bed.z) + Math.PI;
  }

  /** How far the cat's middle is outside the reach of the rope: less than nothing is inside it. */
  get clearance(): number {
    const cat = this.world.player.centre;
    return Math.hypot(cat.x - this.spec.anchor.x, cat.z - this.spec.anchor.z) - this.spec.rope;
  }

  update(dt: number): void {
    const world = this.world;
    const cat = world.player;
    const spec = this.spec;
    this.barked += dt;
    this.growled += dt;
    const clear = this.clearance;
    // A cat up on something is another matter: it is looked at, and that is all.
    const reachable = cat.ground - spec.anchor.y < 0.5 && !this.busy;
    const was = this.state;
    this.state = !reachable || clear > NOTICE ? (reachable || clear > NOTICE ? "down" : "up") : clear < PROVOKE ? "rush" : "up";
    if (this.busy) this.state = "down";
    const to = this.state === "down" ? spec.bed : cat.centre;
    const dx = to.x - this.position.x;
    const dz = to.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    if (this.state !== "down" && distance > 0.05) this.heading += clamp(angleDelta(this.heading, Math.atan2(dx, dz)), -9 * dt, 9 * dt);
    if (this.state === "rush" || (this.state === "down" && distance > 0.1)) {
      const pace = this.state === "rush" ? RUSH : WALK;
      const step = Math.min(distance, pace * dt);
      if (distance > 0.3 || this.state === "down") {
        this.position.x += (dx / distance) * step;
        this.position.z += (dz / distance) * step;
        if (this.state === "down") this.heading = Math.atan2(dx, dz);
      }
    }
    // The rope: as far as it goes and no further.
    const ox = this.position.x - spec.anchor.x;
    const oz = this.position.z - spec.anchor.z;
    const out = Math.hypot(ox, oz);
    if (out > spec.rope) {
      this.position.x = spec.anchor.x + (ox / out) * spec.rope;
      this.position.z = spec.anchor.z + (oz / out) * spec.rope;
    }
    this.taut = damp(this.taut, out > spec.rope - 0.05 && this.state === "rush" ? 1 : 0, 12, dt);
    this.stood = damp(this.stood, this.state === "down" && distance < 0.15 ? 0 : 1, 7, dt);

    if (this.state === "rush") {
      if (was !== "rush") {
        this.rushes += 1;
        world.tell(`bark:${this.id}`, this.position);
      }
      if (this.barked > 0.55) {
        this.barked = 0;
        world.say(this.rushes % 2 ? "WUFF! WUFF!" : "RAFF!", "alarmed", va.copy(this.position).setY(this.position.y + 0.55));
        world.tell(`woof:${this.id}`, this.position);
      }
      if (!cat.airborne && Math.hypot(cat.centre.x - this.position.x, cat.centre.z - this.position.z) < SNAP) world.startleCat(this.position.x, this.position.z);
    } else if (this.state === "up" && this.growled > 5 && clear < NOTICE * 0.6 && reachable) {
      this.growled = 0;
      world.say("Grrrr.", "cross", va.copy(this.position).setY(this.position.y + 0.55));
    }
  }
}
