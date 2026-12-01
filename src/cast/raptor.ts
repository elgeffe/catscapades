import * as THREE from "three";
import type { GroundSample } from "../cat/environment";
import { angleDelta, clamp } from "../core/math";
import type { Zone } from "../world/level";
import type { BirdLike } from "./flock";
import type { CastWorld } from "./world";

/**
 * The big bird in the high country. It is the night shift's torch beam
 * again, with wings: a moving patch of ground where a cat must not be. It
 * goes round high up most of the time and is no trouble. Now and then it
 * comes over low: first there is a warning (the marmots see it before
 * anybody), and then its shadow crosses the hillside in a straight line,
 * aimed at wherever the cat was when it set off. A cat the shadow finds
 * out in the open is picked up and put down again at the last place it
 * was under something, which is the worst that happens.
 *
 * What counts as being under something is the scene's to say (`cover`).
 */

export interface RaptorSpec {
  readonly id: string;
  /** The ground it hunts over: it circles over the middle of it. */
  readonly hunt: Zone;
  /** How high it goes round, above the ground under it, metres. */
  readonly high?: number;
  /** How long it goes round between passes, seconds; and how long the warning is. */
  readonly between?: number;
  readonly warning?: number;
}

export type RaptorState = "circle" | "warn" | "pass" | "carry";

/** How fast its shadow crosses the ground on a pass, m/s, and how long a pass is from one side to the other, metres. */
const PASS_SPEED = 5.2;
const PASS_LENGTH = 16;
/** How near its shadow's middle has to come to a cat in the open, metres. */
const TAKE = 0.75;

const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };

export class Raptor implements BirdLike {
  readonly id: string;
  state: "flying" | "perched" | "caught" | "away" = "flying";
  /** Where it is in the air, and where its shadow is on the ground. */
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly shadow = new THREE.Vector3();
  heading = 0;
  readonly peck = 0;
  /** What it is up to. */
  phase: RaptorState = "circle";
  /** Whether it is anything to worry about just now: from the warning to the end of the pass. */
  get up(): boolean {
    return this.phase === "warn" || this.phase === "pass";
  }
  /** Set while something is keeping it off: it goes round, and does not come down. */
  kept = false;
  /** What says whether a point is under cover. Left unset, nowhere is. */
  cover: ((point: THREE.Vector3) => boolean) | null = null;
  /** How many times it has picked the cat up. */
  takes = 0;

  private timer: number;
  private readonly spec: RaptorSpec;
  private readonly centre = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private travelled = 0;
  private angle = 0;
  private passes = 0;

  constructor(private readonly world: CastWorld, spec: RaptorSpec) {
    this.id = spec.id;
    this.spec = spec;
    this.centre.set((spec.hunt.min.x + spec.hunt.max.x) / 2, spec.hunt.max.y, (spec.hunt.min.z + spec.hunt.max.z) / 2);
    this.timer = (spec.between ?? 16) * 0.6;
    this.position.copy(this.centre).setY(this.centre.y + (spec.high ?? 14));
  }

  /** Whether the cat is anywhere it hunts. */
  private over(point: THREE.Vector3): boolean {
    const hunt = this.spec.hunt;
    return point.x >= hunt.min.x && point.x <= hunt.max.x && point.z >= hunt.min.z && point.z <= hunt.max.z && point.y >= hunt.min.y - 0.5 && point.y <= hunt.max.y + 0.5;
  }

  update(dt: number): void {
    const world = this.world;
    const cat = world.player;
    const high = this.spec.high ?? 14;
    const last = this.position.clone();
    switch (this.phase) {
      case "circle": {
        // Round and round, over wherever the cat is if it is anywhere near.
        const at = this.over(cat.centre) ? cat.centre : this.centre;
        this.angle += dt * 0.25;
        this.position.set(at.x + Math.sin(this.angle) * 9, at.y + high, at.z + Math.cos(this.angle) * 9);
        this.shadow.set(this.position.x, -100, this.position.z);
        this.timer -= dt;
        if (this.timer <= 0 && !this.kept && this.over(cat.centre)) {
          this.phase = "warn";
          this.timer = this.spec.warning ?? 3.2;
          // It comes over from one side or the other, through where the cat is now.
          this.passes += 1;
          const across = (this.passes % 2 ? 1 : -1) * (0.6 + (this.passes % 3) * 0.35);
          this.way.set(Math.sin(across), 0, Math.cos(across));
          this.from.copy(cat.centre).addScaledVector(this.way, -PASS_LENGTH / 2);
          world.tell(`raptor:up:${this.id}`, this.position);
        } else if (this.timer <= 0) this.timer = 2;
        break;
      }
      case "warn": {
        // Dropping, and lining up.
        this.timer -= dt;
        const t = 1 - clamp(this.timer / (this.spec.warning ?? 3.2), 0, 1);
        this.position.lerp(new THREE.Vector3(this.from.x, cat.centre.y + high * (1 - 0.5 * t), this.from.z), 1 - Math.exp(-2 * dt));
        this.shadow.set(this.position.x, -100, this.position.z);
        if (this.kept) {
          this.phase = "circle";
          this.timer = this.spec.between ?? 16;
          world.tell(`raptor:off:${this.id}`, this.position);
        } else if (this.timer <= 0) {
          this.phase = "pass";
          this.travelled = 0;
        }
        break;
      }
      case "pass": {
        this.travelled += PASS_SPEED * dt;
        const ground = world.physics.groundBelow(this.from.x + this.way.x * this.travelled, this.from.z + this.way.z * this.travelled, cat.centre.y + 6, cat.centre.y - 8, sample) ? sample.y : cat.ground;
        this.shadow.set(this.from.x + this.way.x * this.travelled, ground + 0.02, this.from.z + this.way.z * this.travelled);
        this.position.set(this.shadow.x - this.way.x * 1.2, ground + 4.5, this.shadow.z - this.way.z * 1.2);
        const near = Math.hypot(cat.centre.x - this.shadow.x, cat.centre.z - this.shadow.z);
        if (!this.kept && near < TAKE && !cat.airborne && !(this.cover?.(cat.centre) ?? false)) {
          this.phase = "carry";
          this.timer = 1.4;
          this.takes += 1;
          world.tell(`raptor:took:${this.id}`, cat.centre);
          break;
        }
        if (this.travelled > PASS_LENGTH) {
          this.phase = "circle";
          this.timer = this.spec.between ?? 16;
          world.tell(`raptor:passed:${this.id}`, this.shadow);
        }
        break;
      }
      default: {
        // Up and away with nothing, as far as anybody can see: the scene has already put the cat back.
        this.timer -= dt;
        this.position.y += dt * 6;
        this.shadow.set(this.position.x, -100, this.position.z);
        if (this.timer <= 0) {
          this.phase = "circle";
          this.timer = this.spec.between ?? 16;
        }
        break;
      }
    }
    this.velocity.subVectors(this.position, last).multiplyScalar(1 / Math.max(dt, 1e-4));
    if (Math.hypot(this.velocity.x, this.velocity.z) > 0.2) this.heading += angleDelta(this.heading, Math.atan2(this.velocity.x, this.velocity.z));
  }
}
