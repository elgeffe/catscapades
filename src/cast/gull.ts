import * as THREE from "three";
import type { Prop } from "../world/props";
import type { BirdLike } from "./flock";
import type { CastWorld } from "./world";

/**
 * A thief with wings: a gull on an awning, a heron in a fountain. It sits
 * where it can see, and a cat that crosses open ground with something it
 * wants in its mouth has that thing taken out of it. Under cover, nothing
 * happens. Nobody is hurt; the thing goes back where it came from, and the
 * cat can try again by another way.
 */

export interface GullSpec {
  readonly id: string;
  readonly perch: THREE.Vector3;
  /** What it will take. */
  wants(prop: Prop): boolean;
  /** How far off it will come from, metres. */
  readonly range?: number;
}

/** How long a cat has to be out in the open with it before the gull comes, seconds; and how fast it comes, m/s. */
const PATIENCE = 0.8;
const SWOOP = 7.5;
/** How much sky there has to be over a cat for it to be in the open, metres. */
const SKY = 7;

const UP = new THREE.Vector3(0, 1, 0);
const va = new THREE.Vector3();
const hold = new THREE.Quaternion();

export class Gull implements BirdLike {
  readonly id: string;
  state: "flying" | "perched" | "caught" | "away" = "perched";
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  heading = 0;
  peck = 0;
  /** How many things it has had off the cat. */
  taken = 0;
  /** 0..1 as it makes up its mind: for whoever wants to warn the player. */
  eyeing = 0;
  private stage: "watch" | "swoop" | "off" | "home" = "watch";
  private has: Prop | null = null;
  private wait = 0;

  constructor(private readonly world: CastWorld, private readonly spec: GullSpec) {
    this.id = spec.id;
    this.position.copy(spec.perch);
  }

  /** Whether there is nothing over the cat's head. */
  private exposed(): boolean {
    const cat = this.world.player;
    va.copy(cat.centre);
    va.y += 0.25;
    return this.world.physics.raycast(va, UP, SKY, "solid") >= SKY;
  }

  update(dt: number): void {
    const world = this.world;
    const cat = world.player;
    const perch = this.spec.perch;
    switch (this.stage) {
      case "watch": {
        this.state = "perched";
        this.velocity.set(0, 0, 0);
        const carried = cat.carrying;
        const tempting = carried !== null && this.spec.wants(carried) && cat.centre.distanceTo(perch) < (this.spec.range ?? 16) && this.exposed();
        this.eyeing = tempting ? this.eyeing + dt / PATIENCE : 0;
        // It looks at what it wants.
        this.heading = Math.atan2(cat.centre.x - perch.x, cat.centre.z - perch.z);
        if (this.eyeing >= 1) {
          this.stage = "swoop";
          this.eyeing = 0;
          world.say("Kyaaa!", "alarmed", va.copy(this.position).setY(this.position.y + 0.3));
          world.tell(`gull:coming:${this.id}`, this.position);
        }
        break;
      }
      case "swoop": {
        if (this.fly(cat.head, dt, 0.28)) {
          const carried = cat.carrying;
          if (carried && this.spec.wants(carried) && this.exposed()) {
            const prop = world.snatch();
            if (prop) {
              world.props.hold(prop);
              this.has = prop;
              this.taken += 1;
              world.tell(`gull:took:${this.id}`, this.position);
            }
          }
          this.stage = "off";
        } else if (!cat.carrying || !this.exposed()) {
          // Gone under something: round, and back up.
          this.stage = "off";
        }
        break;
      }
      case "off": {
        if (this.fly(perch, dt, 0.05)) {
          this.stage = "home";
          this.wait = 1.6;
        }
        break;
      }
      default: {
        this.state = "perched";
        this.velocity.set(0, 0, 0);
        this.wait -= dt;
        if (this.wait > 0) break;
        // Having got it, it has no idea what to do with it. It is back where it came from.
        const prop = this.has;
        if (prop) {
          world.props.release(prop, va.set(0, 0, 0));
          world.props.place(prop, prop.home, prop.homeYaw);
          world.tell(`gull:dropped:${this.id}`, prop.home);
        }
        this.has = null;
        this.stage = "watch";
        break;
      }
    }
    const prop = this.has;
    if (prop) world.props.carry(prop, va.copy(this.position).setY(this.position.y - 0.06), hold.setFromAxisAngle(UP, this.heading));
  }

  /** Flies at a point. True once it is there. */
  private fly(to: THREE.Vector3, dt: number, within: number): boolean {
    this.state = "flying";
    const dx = to.x - this.position.x;
    const dy = to.y - this.position.y;
    const dz = to.z - this.position.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance <= Math.max(within, SWOOP * dt)) {
      this.velocity.set(0, 0, 0);
      return true;
    }
    this.velocity.set(dx, dy, dz).multiplyScalar(SWOOP / distance);
    this.position.addScaledVector(this.velocity, dt);
    this.heading = Math.atan2(dx, dz);
    return false;
  }
}
